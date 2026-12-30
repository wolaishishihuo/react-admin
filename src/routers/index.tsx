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
import RouterGuard from './helper/RouterGuard';
import type { RouteObjectType } from './interface';
import { staticRouter } from './modules/staticRouter';

const createRouter = import.meta.env.VITE_ROUTER_MODE === RouterModeEnum.HASH ? createHashRouter : createBrowserRouter;

function createAppRouter(menus: RouteObjectType[] | null) {
  const dynamic = menus ? convertToDynamicRouterFormat(menus) : [];
  return createRouter([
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
  ]);
}

const RouterProvider = () => {
  useTheme();
  useMessage();

  const client = useQueryClient();
  const token = useUserStore(state => state.token);
  const session = useUserStore(getSessionKey);
  const flatMenuList = useAuthStore(state => state.flatMenuList);
  const prevSession = useRef(session);
  const menus = token && flatMenuList.length ? flatMenuList : null;
  const [active, setActive] = useState<{ menus: typeof menus; router: ReturnType<typeof createRouter> }>();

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
    if (prevSession.current !== null && prevSession.current !== session) client.clear();
    prevSession.current = session;
  }, [client, session]);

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
