import { resolve } from 'path';

import { ConfigEnv, defineConfig, loadEnv, UserConfig } from 'vite';

import { wrapperEnv } from './build/getEnv.ts';
import { getStaticIcons } from './build/icons.ts';
import { createVitePlugins } from './build/plugins.ts';
import { createProxy } from './build/proxy.ts';

// @see: https://vitejs.dev/config/
export default defineConfig(({ mode }: ConfigEnv): UserConfig => {
  const root = process.cwd();
  const env = loadEnv(mode, root);
  const viteEnv = wrapperEnv(env);
  const base = viteEnv.VITE_PUBLIC_PATH;
  // React Router 跳转时会合并重复斜杠，站内资源和 History 路由需使用同一目录。
  const localHistory = viteEnv.VITE_ROUTER_MODE === 'history' && /^\/(?!\/)/.test(base);

  return {
    base: localHistory ? base.replace(/\/{2,}/g, '/') : base,
    define: { __RI_ICONS__: JSON.stringify(getStaticIcons(root)) },
    root,
    resolve: {
      alias: {
        '@': resolve(import.meta.dirname, './src')
      }
    },
    css: {
      transformer: 'lightningcss'
    },
    server: {
      host: '0.0.0.0',
      port: viteEnv.VITE_PORT,
      open: viteEnv.VITE_OPEN,
      cors: true,
      // Load proxy configuration from .env.development
      proxy: createProxy(viteEnv.VITE_PROXY)
    },
    plugins: createVitePlugins(viteEnv),
    build: {
      outDir: 'dist',
      // Vite 8 default minifier; `esbuild` requires a separate esbuild install
      minify: 'oxc',
      sourcemap: false,
      // Disable gzip compressed size reporting, which slightly reduces pack time
      reportCompressedSize: false,
      // Determine the chunk size that triggers the warning
      chunkSizeWarningLimit: 2000,
      rolldownOptions: {
        output: {
          // Static resource classification and packaging
          chunkFileNames: 'assets/js/[name]-[hash].js',
          entryFileNames: 'assets/js/[name]-[hash].js',
          assetFileNames: 'assets/[ext]/[name]-[hash].[ext]',
          codeSplitting: {
            // 仅拆出高频稳定基础包，保留 Rolldown 对 antd/pro-components 各懒加载页面的自动按需拆分
            includeDependenciesRecursively: false,
            groups: [
              // 离线全集与渲染组件分开，动态菜单用到未预注册的图标时才加载。
              { name: 'vendor-icons', test: /node_modules[\\/]@iconify-json[\\/]/, priority: 30 },
              // tslib 必须随图表引擎初始化，否则引擎会反向依赖注册图表的业务分包。
              {
                name: 'vendor-echarts',
                test: /node_modules[\\/](echarts|zrender)[\\/]/,
                priority: 25,
                includeDependenciesRecursively: true
              },
              // React / Router 运行时内核（严格匹配包边界，不吞入 react-countup 等页面按需库）
              {
                name: 'vendor-react',
                test: /node_modules[\\/](react|react-dom|scheduler|react-router|react-router-dom)[\\/]/,
                priority: 20
              }
            ]
          }
        }
      }
    }
  };
});
