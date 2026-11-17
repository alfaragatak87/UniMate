import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const repositoryRoot = fileURLToPath(new URL('../', import.meta.url));

async function listFiles(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await listFiles(target));
    else if (entry.isFile() && entry.name.endsWith('.cjs')) files.push(target);
  }
  return files;
}

// Aplikasi terpasang hanya memuat folder yang terdaftar di build.files. Kode Electron yang merujuk
// shared/<folder>/ harus punya padanannya di daftar itu, atau fiturnya gagal setelah dikemas.
test('setiap folder shared yang dirujuk kode Electron terdaftar di build.files', async () => {
  const packageJson = JSON.parse(await fs.readFile(path.join(repositoryRoot, 'package.json'), 'utf8'));
  const buildFiles = packageJson.build.files;

  const referenced = new Set();
  for (const file of await listFiles(path.join(repositoryRoot, 'electron'))) {
    const source = await fs.readFile(file, 'utf8');
    for (const match of source.matchAll(/shared\/([a-z-]+)\//gu)) referenced.add(match[1]);
  }

  assert.equal(referenced.has('office'), true);
  for (const folder of referenced) {
    assert.equal(buildFiles.includes(`shared/${folder}/**/*`), true, `shared/${folder} belum ada di build.files`);
  }
});

test('folder Electron, gateway, dan dist tetap ikut paket', async () => {
  const packageJson = JSON.parse(await fs.readFile(path.join(repositoryRoot, 'package.json'), 'utf8'));
  for (const pattern of ['dist/**/*', 'electron/**/*', 'gateway/**/*']) {
    assert.equal(packageJson.build.files.includes(pattern), true, pattern);
  }
});
