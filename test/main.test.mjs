// Tests for the entry program (main.ts): it copies game/ + screenshots/ to the
// output dir and writes a deterministic dossier.json via the vendored library.
// Run: node --test test/main.test.mjs   (from the repository root)
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const mainTs = join(repoRoot, 'main.ts');

// A minimal but real JPEG (1280x720, solid colour) for the screenshots fixture.
function makeJpeg(path) {
  const py = `from PIL import Image; Image.new('RGB',(1280,720),(12,18,40)).save(${JSON.stringify(path)},'JPEG',quality=80)`;
  return run('python3', ['-c', py]);
}

async function fixtureRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'voidlight-main-test-'));
  mkdirSync(join(dir, 'game', 'src'), { recursive: true });
  mkdirSync(join(dir, 'screenshots'), { recursive: true });
  mkdirSync(join(dir, 'vendor'), { recursive: true });
  // main.ts resolves its files beside itself, so the fixture carries a verbatim
  // copy of the real main.ts and its vendored library.
  copyFileSync(mainTs, join(dir, 'main.ts'));
  copyFileSync(join(repoRoot, 'vendor', 'makefun-game.ts'), join(dir, 'vendor', 'makefun-game.ts'));
  writeFileSync(join(dir, 'game', 'index.html'),
    '<!doctype html><html><head><meta charset="utf-8"><title>t</title></head>' +
    '<body><canvas id="game"></canvas><script type="module" src="./src/main.js"></script></body></html>');
  writeFileSync(join(dir, 'game', 'src', 'main.js'), 'export function boot(){ return 1; }\n');
  await makeJpeg(join(dir, 'screenshots', '1-cover.jpg'));
  return dir;
}

async function runMain(repoDir, outDir) {
  return run(process.execPath, [join(repoDir, 'main.ts')], {
    cwd: repoDir,
    env: { ...process.env, MAKEFUN_OUTPUT_DIR: outDir },
  });
}

test('main.ts copies game and screenshots and writes dossier.json', async () => {
  const repo = fixtureRepo ? await fixtureRepo() : null;
  const out = join(repo, 'out');
  await runMain(repo, out);
  assert.ok(existsSync(join(out, 'game', 'index.html')), 'game/index.html copied');
  assert.ok(existsSync(join(out, 'screenshots', '1-cover.jpg')), 'screenshot copied');
  const dossier = JSON.parse(readFileSync(join(out, 'dossier.json'), 'utf8'));
  assert.equal(dossier.schema, 'makefun/dossier/v1');
  rmSync(repo, { recursive: true, force: true });
});

test('main.ts is deterministic: two runs write byte-identical dossier.json', async () => {
  const repo = await fixtureRepo();
  const outA = join(repo, 'outA');
  const outB = join(repo, 'outB');
  await runMain(repo, outA);
  await runMain(repo, outB);
  const a = readFileSync(join(outA, 'dossier.json'));
  const b = readFileSync(join(outB, 'dossier.json'));
  assert.ok(a.equals(b), 'dossier bytes differ between runs');
  rmSync(repo, { recursive: true, force: true });
});

test('main.ts fails (exit 1, no dossier) when screenshots/ is empty', async () => {
  const repo = await fixtureRepo();
  rmSync(join(repo, 'screenshots', '1-cover.jpg'));
  const out = join(repo, 'out');
  await assert.rejects(runMain(repo, out), /Command failed/);
  assert.ok(!existsSync(join(out, 'dossier.json')), 'dossier must not be written on refusal');
  rmSync(repo, { recursive: true, force: true });
});
