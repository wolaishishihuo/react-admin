import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createBrowserRouter, createHashRouter, Outlet, type RouteObject, RouterProvider as Router } from 'react-router-dom';

import http from '@/apis/http';
import NotFound from '@/components/Error/404';
import RouteError from '@/components/Error/RouteError';
import { Loading } from '@/components/Loading';
import { RouterModeEnum } from '@/constants';
import useMessage from '@/hooks/useMessage';
import useTheme from '@/hooks/useTheme';
import { getSessionKey, useAuthStore, useUserStore } from '@/stores';

import { convertToDynamicRouterFormat } from './helper/ConvertRouter';
import { initPermissions } from './helper/initPermissions';
import { getHistoryBasename } from './helper/location';
import RouterGuard from './helper/RouterGuard';
import type { RouteObjectType } from './interface';
import { staticRouter } from './modules/staticRouter';

function createAppRouter(menus: RouteObjectType[] | null) {
  const dynamic = menus ? convertToDynamicRouterFormat(menus) : [];
  const routes: RouteObject[] = [
    {
      element: (
        <RouterGuard>
          <Outlet />
        </RouterGuard>
      ),
      errorElement: <RouteError />,
      hydrateFallbackElement: <Loading />,
      children: [
        ...staticRouter,
        ...(dynamic as RouteObject[]),
        // 权限初始化完成前，刷新业务页不能短暂显示 404。
        { path: '*', element: menus ? <NotFound /> : <Loading /> }
      ]
    }
  ];
  return import.meta.env.VITE_ROUTER_MODE === RouterModeEnum.HASH
    ? createHashRouter(routes)
    : createBrowserRouter(routes, { basename: getHistoryBasename() });
}

const RouterProvider = () => {
  useTheme();
  useMessage();

  const client = useQueryClient();
  const token = useUserStore(state => state.token);
  const session = useUserStore(getSessionKey);
  const flatMenuList = useAuthStore(state => state.flatMenuList);
  const menus = token && flatMenuList.length ? flatMenuList : null;
  const hadWorkspace = useRef(!!menus);
  const [active, setActive] = useState<{ menus: typeof menus; router: ReturnType<typeof createAppRouter> }>();

  // 创建路由会监听浏览器历史。菜单更换和卸载时同步释放旧实例，包括 StrictMode 的试挂载。
  useLayoutEffect(() => {
    const router = createAppRouter(menus);
    setActive({ menus, router });
    return () => router.dispose();
  }, [menus]);

  useEffect(() => {
    function sync() {
      http.syncSession();
    }
    function onStorage(event: StorageEvent) {
      if (event.key === null || event.key === useUserStore.persist?.getOptions().name) sync();
    }
    window.addEventListener('storage', onStorage);
    window.addEventListener('pageshow', sync);
    sync();
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pageshow', sync);
    };
  }, []);

  // 受保护页面卸载后再清理 Query 缓存，避免触发活跃查询重发。
  useEffect(() => {
    if (hadWorkspace.current && !menus) client.clear();
    hadWorkspace.current = !!menus;
  }, [client, menus]);

  useEffect(() => {
    if (token && !flatMenuList.length) {
      initPermissions(token).catch(() => {});
    }
  }, [flatMenuList.length, token, session]);

  // React Router 会保留首次匹配结果，权限变化时先卸载旧页面再挂载新的路由表。
  if (active?.menus !== menus) return <Loading />;
  return <Router router={active.router} />;
};

export default RouterProvider;
