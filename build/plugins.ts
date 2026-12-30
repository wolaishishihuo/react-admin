import react from '@vitejs/plugin-react';
import { visualizer } from 'rollup-plugin-visualizer';
import UnoCSS from 'unocss/vite';
import { PluginOption } from 'vite';
import checker from 'vite-plugin-checker';
import { createHtmlPlugin } from 'vite-plugin-html';

import { getStorageKey } from '../src/config/storage.ts';
import { createCompression } from './compression.ts';

/**
 * Create vite plugin
 * @param viteEnv
 */
export const createVitePlugins = (viteEnv: ViteEnv): (PluginOption | PluginOption[])[] => {
  const { VITE_GLOB_APP_TITLE, VITE_REPORT } = viteEnv;

  return [
    // Before React so attributify / JSX transforms stay available later
    UnoCSS(),
    react(),
    // TypeScript error overlay in dev; build scripts already run `tsc` before `vite build`
    checker({ typescript: true, enableBuild: false }),
    createCompression(viteEnv.VITE_BUILD_COMPRESS, viteEnv.VITE_BUILD_COMPRESS_DELETE_ORIGIN_FILE),
    // Inject variable into html file
    createHtmlPlugin({
      minify: true,
      inject: {
        data: { title: VITE_GLOB_APP_TITLE, themeKey: getStorageKey('global', viteEnv.VITE_STORAGE_PREFIX ?? '') }
      }
    }),
    // Whether to generate package preview, analyze dependent package size for optimization
    VITE_REPORT && (visualizer({ filename: 'stats.html', gzipSize: true, brotliSize: true }) as PluginOption)
  ];
};
