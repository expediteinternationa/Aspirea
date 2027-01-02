import { execSync, spawn } from 'node:child_process';
import { webcrypto } from 'node:crypto';
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';

const ROOT = process.cwd();
const PERSIST_REL = '.tmp-wrangler-test';
const PERSIST_DIR = join(ROOT, PERSIST_REL);
const TEST_WORKER_PORT = 8788;
const TEST_WEB_PORT = 3100;
const TEST_EMAIL_RELAY_PORT = 3199;
const TEST_API_BASE = `http://127.0.0.1:${TEST_WORKER_PORT}`;
const TEST_WEB_BASE = `http://127.0.0.1:${TEST_WEB_PORT}`;
const TEST_EMAIL_RELAY_BASE = `http://127.0.0.1:${TEST_EMAIL_RELAY_PORT}`;
const OBS_TOKEN = 'test-obs-token';

const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';
const npxCmd = isWin ? 'npx.cmd' : 'npx';

function run(command, env = process.env) {
  console.log(`\n> ${command}`);
  execSync(command, { stdio: 'inherit', env, shell: true });
}

function runAsync(command, env = process.env) {
  console.log(`\n> ${command}`);
  return new Promise((resolve, reject) => {
    const child = spawn(command, { stdio: 'inherit', env, shell: true });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`Command exited with code ${code}: ${command}`));
    });
  });
}

function killTree(child) {
  if (!child || child.killed || !child.pid) return;
  try {
    if (isWin) {
      execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: 'ignore' });
    } else {
      child.kill('SIGTERM');
    }
  } catch {
    // ignore cleanup error
  }
}

async function waitForHttp(url, timeoutMs = 45_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function hashPassword(password) {
  const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  const saltBytes = webcrypto.getRandomValues(new Uint8Array(16));
  const salt = toHex(saltBytes);
  const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await webcrypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: new TextEncoder().encode(salt), iterations: 100_000, hash: 'SHA-256' },
    key,
    256,
  );
  return `${salt}$${toHex(new Uint8Array(bits))}`;
}

async function seedTestUsers() {
  const now = new Date().toISOString();
  const expiredAt = new Date(Date.now() - 95 * 86_400_000).toISOString();
  const adminHash = await hashPassword('AdminPass!2026');
  const qaAdminHash = await hashPassword('QaAdmin!2026');
  const subHash = await hashPassword('SubAdmin!2026');
  const empHash = await hashPassword('Employee!2026');
  const expHash = await hashPassword('ExpiredPass!2025');

  const sql = [
    `INSERT OR REPLACE INTO "User" ("id","name","username","email","passwordHash","active","role","isGenericAdmin","disableIdleTimeout","disablePasswordExpiry","requestedRole","accountStatus","emailVerified","passwordChangedAt","createdAt","updatedAt")`,
    `VALUES`,
    `('user-test-admin','Test Main Admin','test-admin','admin@aspirea.test','${adminHash}',1,'ADMIN',1,0,0,'ADMIN','ACTIVE',1,'${now}','${now}','${now}'),`,
    `('qa-admin-temp','QA Admin','qa-admin','qa-admin@test.local','${qaAdminHash}',1,'ADMIN',1,1,1,'ADMIN','ACTIVE',1,'${expiredAt}','${expiredAt}','${now}'),`,
    `('user-test-subadmin','Test Sub Admin','test-subadmin','subadmin@aspirea.test','${subHash}',1,'SUB_ADMIN',0,0,0,'SUB_ADMIN','ACTIVE',1,'${now}','${now}','${now}'),`,
    `('user-test-employee','Test Employee','test-employee','employee@aspirea.test','${empHash}',1,'EMPLOYEE',0,0,0,'EMPLOYEE','ACTIVE',1,'${now}','${now}','${now}'),`,
    `('user-test-expired','Expired Password User','test-expired','expired@aspirea.test','${expHash}',1,'EMPLOYEE',0,0,0,'EMPLOYEE','ACTIVE',1,'${expiredAt}','${expiredAt}','${expiredAt}');`,
  ].join('\n');

  const sqlPath = join(PERSIST_DIR, 'seed-test-users.sql');
  writeFileSync(sqlPath, sql, 'utf8');
  run(
    `${npxCmd} wrangler d1 execute aspirea-cms-db --local --config worker/wrangler.jsonc --persist-to "${PERSIST_DIR}" --file "${sqlPath}"`,
  );
}

let workerProc = null;
let webProc = null;
let emailRelayServer = null;
let builtForTest = false;

function startTestEmailRelay() {
  const state = {
    forceFail: false,
    failReason: '550 5.7.1 Simulated Gmail SMTP failure',
    oauthRequests: [],
    smtpChecks: [],
    sentEmails: [],
  };

  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
    req.on('end', () => {
      const sendJson = (status, data) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(data));
      };

      if (req.method === 'POST' && req.url === '/oauth2/token') {
        const params = new URLSearchParams(raw);
        const clientId = params.get('client_id') ?? '';
        const clientSecret = params.get('client_secret') ?? '';
        const refreshToken = params.get('refresh_token') ?? '';
        state.oauthRequests.push({ clientId, grantType: params.get('grant_type'), timestamp: new Date().toISOString() });
        if (!clientId || !clientSecret || !refreshToken || refreshToken.includes('bad-refresh')) {
          return sendJson(400, { error: 'invalid_grant', error_description: 'Simulated invalid OAuth refresh token' });
        }
        return sendJson(200, { access_token: `ya29.test-token-${Date.now()}`, expires_in: 3599, token_type: 'Bearer' });
      }

      if (req.method === 'POST' && req.url === '/smtp') {
        const payload = JSON.parse(raw || '{}');
        if (state.forceFail || payload.smtpHost === 'fail.smtp.test') {
          return sendJson(502, { ok: false, error: state.failReason });
        }
        if (payload.authMode === 'APP_PASSWORD' && payload.senderEmail === 'bad-auth@gmail.com') {
          return sendJson(401, { ok: false, error: '535 5.7.8 Username and Password not accepted.' });
        }
        if (payload.mode === 'CHECK') {
          state.smtpChecks.push({ ...payload, checkedAt: new Date().toISOString() });
          return sendJson(200, {
            ok: true,
            smtpResponse: `235 2.7.0 Accepted (${payload.smtpHost}:${payload.smtpPort} ${payload.encryption} ${payload.authMode})`,
          });
        }
        state.sentEmails.push({ ...payload, receivedAt: new Date().toISOString() });
        return sendJson(200, { ok: true, smtpResponse: `250 2.0.0 OK mock-gmail-id-${state.sentEmails.length}` });
      }

      if (req.method === 'GET' && req.url === '/_inspect') {
        return sendJson(200, state);
      }
      if (req.method === 'POST' && req.url === '/_control') {
        const body = JSON.parse(raw || '{}');
        if (typeof body.forceFail === 'boolean') state.forceFail = body.forceFail;
        if (typeof body.failReason === 'string') state.failReason = body.failReason;
        if (body.reset) {
          state.oauthRequests = [];
          state.smtpChecks = [];
          state.sentEmails = [];
          state.forceFail = false;
        }
        return sendJson(200, { ok: true, forceFail: state.forceFail });
      }
      return sendJson(404, { error: 'Not found' });
    });
  });

  return new Promise((resolve) => {
    server.listen(TEST_EMAIL_RELAY_PORT, '127.0.0.1', () => {
      emailRelayServer = server;
      resolve(server);
    });
  });
}

try {
  if (existsSync(PERSIST_DIR)) {
    rmSync(PERSIST_DIR, { recursive: true, force: true });
  }
  mkdirSync(PERSIST_DIR, { recursive: true });

  console.log('1) Applying D1 schema, seeding base content, and applying post-seed migrations...');
  const sqlSequence = [
    'migrations/0001_initial.sql',
    'migrations/0002_enterprise_cms.sql',
    'scripts/seed.sql',
    'migrations/0003_safety_sections.sql',
    'migrations/0004_ethics_and_home.sql',
    'migrations/0005_hide_ethics_brochure.sql',
    'migrations/0006_sync_awards_clients.sql',
    'migrations/0007_dashboard_enhancement.sql',
    'migrations/0008_gmail_enquiries.sql',
    'migrations/0009_mobile_and_email_otp.sql',
    'migrations/0010_auth_policy_and_session.sql',
    'migrations/0011_user_security_exemptions.sql',
  ];
  for (const file of sqlSequence) {
    run(
      `${npxCmd} wrangler d1 execute aspirea-cms-db --local --config worker/wrangler.jsonc --persist-to "${PERSIST_DIR}" --file "${file}"`,
    );
  }
  await seedTestUsers();

  console.log('2) Building static export wired to isolated test worker...');
  const testBuildEnv = {
    ...process.env,
    NEXT_PUBLIC_CMS_API: TEST_API_BASE,
  };
  run(`${npmCmd} run build`, testBuildEnv);
  builtForTest = true;

  console.log('3) Starting local SMTP/OAuth2 test relay (port 3199), Worker (port 8788), and web server (port 3100)...');
  await startTestEmailRelay();
  const wranglerCmd = [
    npxCmd,
    'wrangler',
    'dev',
    '--config',
    'worker/wrangler.jsonc',
    '--local',
    '--port',
    String(TEST_WORKER_PORT),
    '--persist-to',
    PERSIST_REL,
    '--var',
    `"OBSERVABILITY_TOKEN:${OBS_TOKEN}"`,
    '--var',
    `"EMAIL_TEST_RELAY_URL:${TEST_EMAIL_RELAY_BASE}"`,
    '--var',
    '"LOG_ENVIRONMENT:test"',
    '--var',
    `"ALLOWED_ORIGINS:${TEST_WEB_BASE},http://localhost:${TEST_WEB_PORT}"`,
  ].join(' ');
  workerProc = spawn(wranglerCmd, {
    stdio: 'inherit',
    shell: true,
  });

  webProc = spawn('node tests/e2e/serve-out.mjs', {
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
      TEST_WEB_PORT: String(TEST_WEB_PORT),
    },
  });

  await Promise.all([
    waitForHttp(`${TEST_API_BASE}/api/public/settings`),
    waitForHttp(`${TEST_WEB_BASE}/`),
  ]);

  console.log('4) Running Playwright A-to-Z test suite...');
  const extraArgs = process.argv.slice(2).join(' ');
  const testEnv = {
    ...process.env,
    TEST_BASE_URL: TEST_WEB_BASE,
    TEST_API_BASE,
    TEST_OBS_TOKEN: OBS_TOKEN,
    TEST_EMAIL_RELAY: TEST_EMAIL_RELAY_BASE,
  };
  await runAsync(`${npxCmd} playwright test ${extraArgs}`.trim(), testEnv);
} finally {
  console.log('\n5) Stopping test servers and cleaning up...');
  emailRelayServer?.close();
  killTree(webProc);
  killTree(workerProc);

  if (builtForTest) {
    console.log('Restoring default static build (.env.local)...');
    try {
      run(`${npmCmd} run build`, process.env);
    } catch (err) {
      console.error('Warning: failed to restore default build:', err);
    }
  }

  if (existsSync(PERSIST_DIR)) {
    try {
      rmSync(PERSIST_DIR, { recursive: true, force: true });
    } catch {
      // ignore if Windows holds a brief handle on sqlite file
    }
  }
}
