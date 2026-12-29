import type { RouteObject } from 'react-router-dom';

import NotAuth from '@/components/Error/403';
import NotFound from '@/components/Error/404';
import NotNetwork from '@/components/Error/500';
import { Loading } from '@/components/Loading';
import { LOGIN_URL } from '@/config';
import Login from '@/views/login/index';

// 静态标题无需 loader，退出时可在切换路由表前完成登录页跳转。
export const staticRouter: RouteObject[] = [
  { path: '/', element: <Loading /> },
  { path: LOGIN_URL, element: <Login />, handle: { title: '登录' } },
  { path: '/403', element: <NotAuth />, handle: { title: '403页面' } },
  { path: '/404', element: <NotFound />, handle: { title: '404页面' } },
  { path: '/500', element: <NotNetwork />, handle: { title: '500页面' } }
];
