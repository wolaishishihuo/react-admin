import { lazy } from 'react';
import { createPath, Navigate, useLocation } from 'react-router-dom';

import NotFound from '@/components/Error/404';
import LazyComponent from '@/components/Lazy';
import LayoutIndex from '@/layouts';
import { useAuthStore } from '@/stores';

import { RouteObjectType } from '../interface';
import { getViewLoader, resolveMenuPage } from './menuRoutes';

const MenuRedirect = () => {
  const location = useLocation();
  const menus = useAuthStore(state => state.flatMenuList);
  const page = resolveMenuPage(menus, createPath(location));
  return page ? <Navigate to={page.path} replace /> : <NotFound />;
};

/** 复用权限仓库的扁平菜单。路由字段只写入副本，保留导航树和页面路径。 */
export const convertToDynamicRouterFormat = (flatMenuList: RouteObjectType[]) => {
  const children: RouteObjectType[] = [];
  const routes: RouteObjectType[] = [{ element: <LayoutIndex />, children }];
  for (const { children: _children, ...item } of flatMenuList) {
    if (item.redirect) {
      item.element = <MenuRedirect />;
    } else if (item.element && typeof item.element === 'string') {
      const loader = getViewLoader(item.element);
      if (loader) {
        item.element = LazyComponent(lazy(loader));
      } else {
        if (import.meta.env.DEV) {
          console.warn(`[ConvertRouter] 未找到页面组件：/src/views${item.element}.tsx`);
        }
        item.element = <NotFound />;
      }
    }

    item.loader = () => ({ ...item.meta, menuPath: item.path, redirect: !!item.redirect });
    if (item.meta?.isFull) routes.push(item);
    else children.push(item);
  }
  return routes;
};
