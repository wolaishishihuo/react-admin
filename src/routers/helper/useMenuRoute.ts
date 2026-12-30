import { useLocation, useMatches } from 'react-router-dom';

import type { MetaProps } from '@/routers/interface';
import { useAuthStore } from '@/stores';

import { getPagePath } from './menuRoutes';

/** 菜单树按路由实际匹配的配置路径定位，地址栏和页面参数保持原样。 */
export function useMenuRoute() {
  const { pathname, search } = useLocation();
  const meta = useMatches().at(-1)?.data as (MetaProps & { menuPath?: string; redirect?: boolean }) | undefined;
  const menuPath = meta?.menuPath ?? pathname;
  const menus = useAuthStore(state => state.flatMenuList);
  const pagePath = getPagePath(menus, menuPath, pathname);
  const activePath = meta?.activeMenu ?? menuPath;
  return {
    activePath,
    breadcrumbPath: pagePath === menuPath ? menuPath : activePath,
    tabPath: pagePath + search,
    isKeepAlive: !!meta?.isKeepAlive && !meta.redirect
  };
}
