// Next.js static export writes per-route prefetch payloads inside nested
// `__next.*` directories (e.g. `careers/__next.careers/__PAGE__.txt` or
// `corporate/about-us/__next.corporate/about-us/__PAGE__.txt`) instead of the
// dotted file names (`__next.careers.__PAGE__.txt`,
// `__next.corporate.about-us.__PAGE__.txt`) the client requests on static hosts.
// This script copies each payload to the flat path so prefetch does not 404.
import { copyFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const outDir = join(process.cwd(), 'out');
let fixed = 0;

function flattenNextDir(parentDir, nextRoot) {
  for (const entry of readdirSync(nextRoot, { withFileTypes: true })) {
    const full = join(nextRoot, entry.name);
    if (entry.isDirectory()) {
      flattenNextDir(parentDir, full);
    } else if (entry.name.endsWith('.txt')) {
      const rel = relative(parentDir, full).split(sep).join('.');
      const target = join(parentDir, rel);
      if (target !== full && !existsSync(target)) {
        copyFileSync(full, target);
        fixed += 1;
      }
    }
  }
}

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry.startsWith('__next.')) {
        flattenNextDir(dir, full);
      } else {
        walk(full);
      }
    }
  }
}

if (existsSync(outDir)) {
  walk(outDir);
  console.log(`Flattened ${fixed} prefetch payload file(s) for static hosting.`);
}
