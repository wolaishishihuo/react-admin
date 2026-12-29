import { lazy } from 'react';
import { Navigate } from 'react-router-dom';

import NotFound from '@/components/Error/404';
import LazyComponent from '@/components/Lazy';
import LayoutIndex from '@/layouts';

import { RouteObjectType } from '../interface';
import RouterGuard from './RouterGuard';

// Only match route entry files (`**/index.tsx`) so page-private components/configs stay bundled with their page
const modules = import.meta.glob(['@/views/**/index.tsx', '!@/views/login/**']) as Record<
  string,
  Parameters<typeof lazy>[number]
>;

/** 复用权限仓库的扁平菜单。路由字段只写入副本，保留导航树和页面路径。 */
export const convertToDynamicRouterFormat = (flatMenuList: RouteObjectType[]) => {
  const children: RouteObjectType[] = [];
  const routes: RouteObjectType[] = [{ element: <LayoutIndex />, children }];
  for (const { children: _children, ...item } of flatMenuList) {
    if (item.redirect) {
      item.element = <Navigate to={item.redirect} />;
    } else if (item.element && typeof item.element === 'string') {
      const modulePath = `/src/views${item.element}.tsx`;
      const loader = modules[modulePath];
      if (loader) {
        const Component = LazyComponent(lazy(loader));
        item.element = <RouterGuard>{Component}</RouterGuard>;
      } else {
        if (import.meta.env.DEV) {
          console.warn(`[ConvertRouter] 未找到页面组件：${modulePath}`);
        }
        item.element = (
          <RouterGuard>
            <NotFound />
          </RouterGuard>
        );
      }
    }

    item.loader = () => ({ ...item.meta, redirect: !!item.redirect });
    if (item.meta?.isFull) routes.push(item);
    else children.push(item);
  }
  return routes;
};
