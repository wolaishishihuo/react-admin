import type { ComponentType } from 'react';
import { createPath, matchPath, matchRoutes, parsePath } from 'react-router-dom';

import { HOME_URL, LOGIN_URL } from '@/config';
import type { RouteObjectType } from '@/routers/interface';
import { getFlatMenuList } from '@/utils';

const staticPaths = ['/', LOGIN_URL, '/403', '/404', '/500'];
const views = import.meta.glob<{ default: ComponentType }>(['@/views/**/index.tsx', '!@/views/login/**']);

export function getViewLoader(element: string): (typeof views)[string] | undefined {
  return views[`/src/views${element}.tsx`];
}

function isInternalPath(pathname: string) {
  try {
    const decoded = decodeURIComponent(pathname);
    return (
      decoded.startsWith('/') &&
      !staticPaths.some(path => matchPath(path, decoded)) &&
      !decoded.startsWith('//') &&
      !/[\\\p{Cc}]/u.test(decoded) &&
      !decoded.split('/').some(part => part === '.' || part === '..' || part.startsWith(':') || part === '*')
    );
  } catch {
    return false;
  }
}

function findMenu(menus: RouteObjectType[], pathname: string) {
  // 首页必须有对应菜单，不能把它当成动态详情页的参数。
  if (matchPath(HOME_URL, pathname)) return menus.find(item => item.path === HOME_URL);
  const exact = menus.find(item => item.path === pathname);
  if (exact) return exact;
  const routes = menus.map(menu => ({ path: menu.path, caseSensitive: menu.caseSensitive, menu }));
  return matchRoutes(routes, pathname)?.[0]?.route.menu;
}

/** 只接受当前账号可访问、且存在本地组件的站内页面。目录重定向必须最终指向此类页面。 */
export function resolveMenuPage(menus: RouteObjectType[], target: unknown) {
  if (typeof target !== 'string') return;
  let { pathname, search, hash } = parsePath(target);
  const visited = new Set<string>();
  while (pathname && !visited.has(pathname)) {
    if (!isInternalPath(pathname)) return;
    visited.add(pathname);
    const menu = findMenu(menus, pathname);
    if (!menu || menu.meta?.isLink) return;
    if (!menu.redirect) {
      if (typeof menu.element !== 'string' || !getViewLoader(menu.element)) return;
      return { menu, path: createPath({ pathname, search, hash }) };
    }
    const next = parsePath(menu.redirect);
    pathname = next.pathname;
    search = next.search ?? search;
    hash = next.hash ?? hash;
  }
}

/** 新开和恢复页签使用同一份权限与固定规则，只有菜单原路径可以固定。 */
export function resolveTab(menus: RouteObjectType[], path: string) {
  const page = resolveMenuPage(menus, path);
  if (!page || page.path !== path) return;
  const { meta } = page.menu;
  if (!meta?.title || meta.isFull) return;
  return { path, title: meta.title, icon: meta.icon ?? '', closable: !meta.isAffix || path !== page.menu.path };
}

/** 默认入口只从可见菜单树选取，避免误入隐藏目录下的详情页。 */
export function getLandingPath(showMenuList: RouteObjectType[]) {
  const menus = getFlatMenuList(showMenuList);
  const home = resolveMenuPage(menus, HOME_URL);
  if (home) return home.path;
  for (const item of menus) {
    if (!item.path || item.meta?.isLink) continue;
    const page = resolveMenuPage(menus, item.path);
    if (page) return page.path;
  }
  return '/403';
}
