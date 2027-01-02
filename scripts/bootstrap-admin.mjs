// One-time ADMIN bootstrap for the D1 CMS.
//
// Usage (PowerShell):
//   node scripts/bootstrap-admin.mjs --email you@example.com --name "Your Name"
// It generates a strong random password, prints it ONCE, and writes
// `scripts/bootstrap-admin.sql` containing the INSERT you apply with Wrangler:
//   npx wrangler d1 execute aspirea-cms-db --local --config worker/wrangler.jsonc --file scripts/bootstrap-admin.sql
//   npx wrangler d1 execute aspirea-cms-db --remote --config worker/wrangler.jsonc --file scripts/bootstrap-admin.sql
// Delete the generated SQL and note the password securely afterwards.
//
// The hash format mirrors the Worker (PBKDF2-SHA256, salt$hex, 100k iterations),
// so it can be verified in a Cloudflare Worker with Web Crypto.

import { writeFileSync } from 'node:fs';
import { webcrypto } from 'node:crypto';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, arg, i, arr) => {
    if (arg.startsWith('--')) acc.push([arg.slice(2), arr[i + 1]]);
    return acc;
  }, []),
);

const email = (args.email ?? '').trim().toLowerCase();
const name = (args.name ?? 'Site Administrator').trim();
if (!email) {
  console.error('Usage: node scripts/bootstrap-admin.mjs --email you@example.com --name "Your Name"');
  process.exit(1);
}

const crypto = webcrypto;
const toHex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const randomHex = (n) => toHex(crypto.getRandomValues(new Uint8Array(n)));

// Random per run, generated from a cryptographic source. Never hardcoded.
const password = toHex(crypto.getRandomValues(new Uint8Array(18)));

const saltHex = randomHex(16);
const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
const bits = await crypto.subtle.deriveBits(
  { name: 'PBKDF2', salt: new TextEncoder().encode(saltHex), iterations: 100_000, hash: 'SHA-256' },
  key,
  256,
);
const passwordHash = `${saltHex}$${toHex(new Uint8Array(bits))}`;

const id = randomHex(8);
const now = new Date().toISOString();
const sql = `INSERT INTO "User" ("id","name","email","passwordHash","active","role","isGenericAdmin","requestedRole","createdAt","updatedAt")
VALUES ('${id}','${name.replace(/'/g, "''")}','${email.replace(/'/g, "''")}','${passwordHash}',1,'ADMIN',1,'ADMIN','${now}','${now}');\n`;
writeFileSync('scripts/bootstrap-admin.sql', sql);

console.log('ADMIN account SQL written to scripts/bootstrap-admin.sql');
console.log(`Email:    ${email}`);
console.log(`Password: ${password}   <-- store this now; it is not saved anywhere else`);
console.log('\nApply locally: npx wrangler d1 execute aspirea-cms-db --local --config worker/wrangler.jsonc --file scripts/bootstrap-admin.sql');
console.log('Apply remote:  npx wrangler d1 execute aspirea-cms-db --remote --config worker/wrangler.jsonc --file scripts/bootstrap-admin.sql');
console.log('Then delete scripts/bootstrap-admin.sql.');
