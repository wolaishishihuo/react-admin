import { existsSync } from 'node:fs';
import { readdir, readFile, unlink, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

import { normalizePath, type PluginOption } from 'vite';

const compressGzip = promisify(gzip);
const compressBrotli = promisify(brotliCompress);

export function createCompression(mode: ViteEnv['VITE_BUILD_COMPRESS'] = 'none', deleteOriginal = false): PluginOption {
  const formats = mode.split(',').map(format => format.trim());
  const useGzip = formats.includes('gzip');
  const useBrotli = formats.includes('brotli');
  if (!useGzip && !useBrotli) return false;

  return {
    name: 'compress-assets',
    apply: 'build',
    enforce: 'post',
    async writeBundle({ dir }, bundle) {
      if (!dir) return;
      const { publicDir, build } = this.environment.config;
      const files = await readdir(dir, { recursive: true, withFileTypes: true });
      const originals: string[] = [];
      const jobs = files.map(async entry => {
        if (!entry.isFile() || !/\.(js|mjs|json|css|html)$/i.test(entry.name)) return;
        const file = join(entry.parentPath, entry.name);
        const name = normalizePath(relative(dir, file));
        // Vite 会展开 public 中的软链接。只处理已输出的资源，跳过其他遗留文件。
        if (!Object.hasOwn(bundle, name) && !(build.copyPublicDir && publicDir && existsSync(join(publicDir, name)))) return;

        const data = await readFile(file);
        if (data.length <= 1024) return;
        if (useGzip) await writeFile(file + '.gz', await compressGzip(data, { level: constants.Z_BEST_COMPRESSION }));
        if (useBrotli) {
          const params = { [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT };
          await writeFile(file + '.br', await compressBrotli(data, { params }));
        }
        originals.push(file);
      });

      // 等待所有写入结束再报告失败，避免构建退出后继续写文件。
      const failed = (await Promise.allSettled(jobs)).find(result => result.status === 'rejected');
      if (failed) throw failed.reason;
      if (deleteOriginal) {
        for (const file of originals) await unlink(file);
      }
    }
  };
}
