// @vitest-environment node
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

import { build } from 'vite';
import { expect, it, onTestFinished } from 'vitest';

import { createCompression } from '../../build/compression';
import { wrapperEnv } from '../../build/getEnv';

async function fixture() {
  const root = await mkdtemp(join(tmpdir(), 'admin-compression-'));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'public/data'), { recursive: true });
  await writeFile(join(root, 'index.html'), '<main>' + 'test'.repeat(300) + '</main>');
  await writeFile(join(root, 'public/data/large.json'), JSON.stringify('x'.repeat(1024)));
  await writeFile(join(root, 'public/small.js'), 'x'.repeat(1024));
  return { root, configFile: false, logLevel: 'silent' } as const;
}

it.each([
  ['gzip,brotli', false],
  ['brotli,gzip', true]
] as const)('compresses the same build and public assets with %s (delete originals: %s)', async (mode, remove) => {
  const config = await fixture();
  await build({ ...config, plugins: [createCompression(mode, remove)] });
  const dist = join(config.root, 'dist');
  for (const name of ['index.html', 'data/large.json']) {
    const file = join(dist, name);
    const data = gunzipSync(await readFile(file + '.gz'));
    expect(brotliDecompressSync(await readFile(file + '.br'))).toEqual(data);
    const original = existsSync(file) ? await readFile(file) : null;
    expect(original).toEqual(remove ? null : data);
  }
  expect(existsSync(join(dist, 'small.js'))).toBe(true);
  expect(existsSync(join(dist, 'small.js.gz'))).toBe(false);
  expect(existsSync(join(dist, 'small.js.br'))).toBe(false);
});

it('only deletes originals on explicit opt-in and treats the compression mode as text', () => {
  const env = wrapperEnv({ VITE_BUILD_COMPRESS: 'false', VITE_BUILD_COMPRESS_DELETE_ORIGIN_FILE: '0' });
  expect(env.VITE_BUILD_COMPRESS_DELETE_ORIGIN_FILE).toBe(false);
  expect(createCompression(env.VITE_BUILD_COMPRESS)).toBe(false);
  expect(wrapperEnv({ VITE_BUILD_COMPRESS_DELETE_ORIGIN_FILE: 'true' }).VITE_BUILD_COMPRESS_DELETE_ORIGIN_FILE).toBe(true);
});

it('includes linked public assets without processing unrelated files left in the output directory', async () => {
  const config = await fixture();
  const dist = join(config.root, 'dist');
  await mkdir(dist);
  await writeFile(join(dist, 'existing.js'), 'x'.repeat(2048));
  await symlink(join(config.root, 'public/data'), join(config.root, 'public/shared'), 'junction');
  await build({ ...config, build: { emptyOutDir: false }, plugins: [createCompression('gzip', true)] });
  const original = await readFile(join(config.root, 'public/data/large.json'));
  expect(gunzipSync(await readFile(join(dist, 'shared/large.json.gz')))).toEqual(original);
  expect(existsSync(join(dist, 'existing.js'))).toBe(true);
  expect(existsSync(join(dist, 'existing.js.gz'))).toBe(false);
});

it('keeps originals when one compressed output cannot be written', async () => {
  const config = await fixture();
  await mkdir(join(config.root, 'public/data/large.json.gz'));
  await expect(build({ ...config, plugins: [createCompression('gzip,brotli', true)] })).rejects.toThrow(/large\.json\.gz/);
  // 报错时其他文件的写入也已结束，下一次构建可以安全清空目录。
  expect(existsSync(join(config.root, 'dist/index.html.br'))).toBe(true);
  expect(existsSync(join(config.root, 'dist/index.html'))).toBe(true);
  expect(existsSync(join(config.root, 'dist/data/large.json'))).toBe(true);
});
