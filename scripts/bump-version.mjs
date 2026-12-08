#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SEMVER_RE = /^\d+\.\d+\.\d+(?:[-.][A-Za-z0-9.]+)?$/;

function resolveRepoRoot() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, '..');
}

function normalizeVersion(raw) {
  const clean = String(raw || '').trim().replace(/^v/i, '');
  if (!SEMVER_RE.test(clean)) {
    throw new Error(`Invalid version "${raw}". Expected X.Y.Z or vX.Y.Z (e.g. 0.1.5 or v0.1.5).`);
  }
  return clean;
}

function updateJsonVersion(filePath, nextVersion) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const eol = raw.includes('\r\n') ? '\r\n' : '\n';
  const obj = JSON.parse(raw);
  const prevVersion = String(obj.version || '');
  obj.version = nextVersion;
  const serialized = `${JSON.stringify(obj, null, 2).replace(/\n/g, eol)}${raw.endsWith('\n') ? eol : ''}`;
  fs.writeFileSync(filePath, serialized, 'utf8');
  return { prevVersion, nextVersion };
}

function updateConstantsVersion(filePath, nextVersion) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const re = /(export\s+const\s+PLUGIN_VERSION\s*=\s*['"])([^'"]+)(['"])/;
  const match = re.exec(raw);
  if (!match) {
    throw new Error(`Could not find PLUGIN_VERSION in ${filePath}`);
  }
  const prevVersion = match[2];
  const updated = raw.replace(re, `$1${nextVersion}$3`);
  fs.writeFileSync(filePath, updated, 'utf8');
  return { prevVersion, nextVersion };
}

export function bumpVersion(rawVersion, rootDir = resolveRepoRoot()) {
  const version = normalizeVersion(rawVersion);
  const pkgPath = path.join(rootDir, 'package.json');
  const pluginPath = path.join(rootDir, 'plugin.json');
  const constPath = path.join(rootDir, 'src', 'shared', 'constants.mjs');

  const pkgRes = updateJsonVersion(pkgPath, version);
  const pluginRes = updateJsonVersion(pluginPath, version);
  const constRes = updateConstantsVersion(constPath, version);

  return {
    ok: true,
    version,
    tag: `v${version}`,
    updated: [
      { file: 'package.json', from: pkgRes.prevVersion, to: pkgRes.nextVersion },
      { file: 'plugin.json', from: pluginRes.prevVersion, to: pluginRes.nextVersion },
      { file: 'src/shared/constants.mjs', from: constRes.prevVersion, to: constRes.nextVersion },
    ],
  };
}

const isMain =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const arg = process.argv[2];
  if (!arg || arg === '-h' || arg === '--help') {
    console.error('Usage: npm run version:bump -- <version>   (e.g. 0.1.5 or v0.1.5)');
    process.exit(arg ? 0 : 1);
  }
  try {
    const res = bumpVersion(arg);
    console.log(JSON.stringify(res, null, 2));
  } catch (err) {
    console.error(err && err.message ? err.message : String(err));
    process.exit(1);
  }
}
