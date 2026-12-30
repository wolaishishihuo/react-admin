# React Admin

### 介绍 📖

React Admin 一款基于 React 19、React-Router v7、TanStack Query v5、Zustand 5、TypeScript、Vite 8、Ant Design 6、UnoCSS 的后台管理框架。

仓库：[https://github.com/wolaishishihuo/react-admin](https://github.com/wolaishishihuo/react-admin)

### 主要功能 🔨

- 使用 React 19 + TypeScript 开发，整个项目使用 Hooks + TypeScript 完成
- 使用 Vite 8（Oxc + Lightning CSS）作为开发、打包工具（配置 Gzip / Brotli 压缩打包、Visualizer 包分析…）
- 使用 React-Router v7 数据路由，项目支持多路由（Hash | History）切换、路由懒加载配置与同步渲染级守卫
- 项目菜单、路由权限使用 **动态路由** 控制，完全根据后端菜单数据动态生成路由
- 基于 React 19 `Activity` 实现页面 **KeepAlive**，通过路由 `meta.isKeepAlive` 开关，与多标签页同步缓存 / 关闭 / 刷新
- 使用 Zustand 5 管理全局与会话状态，集成 persist 持久化；使用 TanStack Query v5 管理声明式服务端状态
- 使用 Ant Design 6 + ProComponents 开发，将 Design Token 与明暗自适应灰阶注入 CSS 变量，配合 UnoCSS + 原生现代 CSS
- 项目支持多主题：主题颜色、暗黑模式、灰色模式、色弱模式、紧凑主题、圆角大小配置
- 项目支持多布局：横向布局、经典布局（可开启菜单分割功能）、纵向布局、分栏布局配置
- 项目其它功能：菜单手风琴模式、无限级菜单、多标签页、面包屑导航、页面水印、ECharts 组件封装、Remix Icon 统一图标组件…
- 使用 Oxc（`oxlint` + `oxfmt`）统一代码静态检查（含 `unocss/order`）与极速格式化
- 使用 husky、lint-staged、commitlint、czg、cz-git 规范代码提交信息

### 构建预览与提交

- 使用 pnpm 安装依赖。Node.js 版本需满足 `^22.22.2 || ^24.15.0 || >=26.0.0`，以兼容项目的构建、测试和提交工具。
- 发布前执行 `pnpm build:pro && pnpm preview`。`pnpm preview` 只预览已有的 `dist/`，修改源码或环境配置后需重新构建。
- 用 `git add <文件路径>` 暂存文件，或用 `git add -p` 选择改动片段。执行 `git diff --cached` 核对后，运行 `pnpm commit` 交互式提交。按功能分批提交后，再按需执行 `git push`。

### 部署路径与压缩

- 部署到 `/admin/` 时，构建前设置 `VITE_PUBLIC_PATH=/admin/`。使用 `VITE_ROUTER_MODE=history` 时，服务器需将该目录内未匹配静态文件的页面请求回退到 `/admin/index.html`。默认 Hash 模式的地址形如 `/admin/#/home/index`。两种模式的菜单路径都保持 `/home/index`。
- `VITE_BUILD_COMPRESS` 默认是 `none`，可选 `gzip`、`brotli` 或 `gzip,brotli`。仅压缩大于 1 KiB 的 JS、MJS、JSON、CSS 和 HTML 文件。
- 默认保留原件。仅当服务器能按客户端支持的编码提供预压缩文件时，才考虑设置 `VITE_BUILD_COMPRESS_DELETE_ORIGIN_FILE=true`。全部压缩成功后才删除对应的未压缩文件。

### 资源与演示数据

- 图标统一使用 `<Icon icon="ri:home-line" />`。Vite 启动或构建时扫描 `src` 中的 TS、TSX、JSON 文件，预注册静态图标。首次遇到其他 `ri:*` 名称时才加载本地全集，无需 CDN 或手动维护清单。
- 登录、退出和续签地址由环境配置决定。当前生产配置也指向演示服务，菜单与用户权限读取本地 JSON，系统管理使用内存 Mock。新增账号和密码重置仅演示交互，不保存密码，也不会改变登录服务。
- 同域部署多个项目时，分别设置 `VITE_STORAGE_PREFIX`。启动页主题和应用内的用户、标签页、界面设置共用同一前缀。

### 派生业务项目清理演示页 🧹

保留首页时，可按下表独立移除任一模块，或同时移除两者。使用本地菜单时，在 `src/assets/json/authMenuList.json` 的 `data` 数组中删除对应的顶级菜单及其子项，保留 `home`。

| 模块     | 删除的目录                                                                                           | 菜单 `meta.key` |
| -------- | ---------------------------------------------------------------------------------------------------- | --------------- |
| 组件示例 | `src/views/template/`                                                                                | `template`      |
| 系统管理 | `src/views/system/`、`src/apis/modules/system/`、`tests/views/system/`、`tests/apis/modules/system/` | `system`        |

清理后执行 `pnpm test:run` 和 `pnpm build:pro`，验证保留的测试、类型检查和生产构建。

接入后端时，替换 `src/apis/modules/login/api.ts` 的 `fetchGetAuthMenuList` 和 `src/apis/modules/user/api.ts` 的 `fetchGetCurrentUser`。若更改首页路径，同步更新 `src/config/index.ts` 的 `HOME_URL`。
