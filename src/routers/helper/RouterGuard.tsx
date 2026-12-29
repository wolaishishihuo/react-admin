import type { ReactNode } from 'react';
import { useEffect, useLayoutEffect } from 'react';
import { matchPath, Navigate, useMatches, useLocation, useNavigate } from 'react-router-dom';

import { HOME_URL, LOGIN_URL, ROUTER_WHITE_LIST } from '@/config';
import { MetaProps } from '@/routers/interface';
import { useAuthStore, useUserStore } from '@/stores';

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

  const token = useUserStore(state => state.token);
  const flatMenuList = useAuthStore(state => state.flatMenuList);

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
  if (!token && !isLogin) return <Navigate to={LOGIN_URL} replace />;
  if (token && flatMenuList.length && (isLogin || pathname === '/')) return <Navigate to={HOME_URL} replace />;

  return children;
};

export default RouterGuard;
