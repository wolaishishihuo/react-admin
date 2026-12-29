import type { ReactNode } from 'react';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import { createPath, matchPath, Navigate, useMatches, useLocation, useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';

import { HOME_URL, LOGIN_URL, ROUTER_WHITE_LIST } from '@/config';
import { MetaProps } from '@/routers/interface';
import { useAuthStore, useUserStore } from '@/stores';

import { getLandingPath, resolveMenuPage } from './menuRoutes';

interface RouterGuardProps {
  /** 受路由守卫保护的子节点 */
  children: ReactNode;
}

const RouterGuard = (props: RouterGuardProps) => {
  const { children } = props;
  const match = useMatches().at(-1);
  const meta = (match?.handle ?? match?.data) as MetaProps | undefined;
  const navigate = useNavigate();
  const location = useLocation();
  const { pathname } = location;
  // Navigate 依赖 state 的引用，路由加载期间的重渲染不能重复发起跳转。
  const loginState = useMemo(() => ({ from: createPath(location) }), [location]);

  const token = useUserStore(state => state.token);
  const { flatMenuList, showMenuList } = useAuthStore(
    useShallow(state => ({ flatMenuList: state.flatMenuList, showMenuList: state.showMenuList }))
  );

  useLayoutEffect(() => {
    window.$navigate = navigate;
    return () => {
      if (window.$navigate === navigate) delete window.$navigate;
    };
  }, [navigate]);

  useEffect(() => {
    const title = import.meta.env.VITE_GLOB_APP_TITLE;
    document.title = meta?.title ? `${meta.title} - ${title}` : title;
  }, [meta?.title]);

  if (ROUTER_WHITE_LIST.some(path => matchPath(path, pathname))) return children;
  const isLogin = !!matchPath(LOGIN_URL, pathname);
  if (!token && !isLogin) {
    return <Navigate to={LOGIN_URL} replace state={loginState} />;
  }

  if (token && flatMenuList.length) {
    if (isLogin || pathname === '/') {
      const from = isLogin ? location.state?.from : undefined;
      const target = resolveMenuPage(flatMenuList, from)?.path ?? getLandingPath(showMenuList);
      return <Navigate to={target} replace />;
    }
    if (matchPath(HOME_URL, pathname) && !resolveMenuPage(flatMenuList, pathname)) {
      return <Navigate to={getLandingPath(showMenuList)} replace />;
    }
  }

  return children;
};

export default RouterGuard;
