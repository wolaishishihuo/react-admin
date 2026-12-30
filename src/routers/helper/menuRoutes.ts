import type { ComponentType } from 'react';
import { createPath, matchPath, matchRoutes, parsePath } from 'react-router-dom';

import { HOME_URL, LOGIN_URL } from '@/config';
import type { NavigationItem, RouteObjectType } from '@/routers/interface';
import { getFlatMenuList, getShowMenuList } from '@/utils';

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
  // 严格区分大小写的路由和可选参数都可能影响优先级，交给路由器选择。
  const routes = menus.map(menu => ({ path: menu.path, caseSensitive: menu.caseSensitive, menu }));
  const match = matchRoutes(routes, pathname)?.[0]?.route.menu;
  // 首页允许路由本身支持的大小写和尾斜杠变化，但不能被动态详情路由代替。
  if (!match?.path || (matchPath(HOME_URL, pathname) && !matchPath(HOME_URL, match.path))) return;
  return match;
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
    if (!menu || menu.meta?.isLink?.trim()) return;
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

function getTarget(item: RouteObjectType, visible: RouteObjectType[]): NavigationItem['target'] | undefined {
  const href = item.meta?.isLink?.trim();
  if (href) {
    if (!/^(?:https?:)?\/\//i.test(href)) return;
    try {
      new URL(href, window.location.href);
      return { href };
    } catch {
      return;
    }
  }
  // 只有重定向需要在整棵可见菜单中查找目标。
  const page = resolveMenuPage(item.redirect ? visible : [item], item.path);
  if (page) return { to: page.path };
}

/** 只在权限变化时解析一次，隐藏分支不能作为目录跳转或搜索的候选项。 */
export function getNavigationMenus(menus: RouteObjectType[]) {
  const visible = getShowMenuList(menus);
  const flat = getFlatMenuList(visible);

  function collect(items: RouteObjectType[]): NavigationItem[] {
    const result: NavigationItem[] = [];
    for (const item of items) {
      const children = item.children ? collect(item.children) : [];
      const { path, meta } = item;
      if (!path) {
        result.push(...children);
        continue;
      }
      const title = meta?.title?.trim() || path;
      const target = getTarget(item, flat) ?? children[0]?.target;
      if (!target) continue;
      result.push({ ...item, path, meta: { ...meta, title }, target, children: children.length ? children : undefined });
    }
    return result;
  }

  return collect(visible);
}

function comparablePath(path: string) {
  return path.replace(/\/+$/, '').toLowerCase();
}

/** 仅合并大小写和尾斜杠差异，且点击合并后的页签仍须命中同一页。 */
export function getPagePath(menus: RouteObjectType[], menuPath: string | undefined, pathname: string) {
  if (!menuPath || menuPath === pathname || comparablePath(menuPath) !== comparablePath(pathname)) return pathname;
  return findMenu(menus, menuPath)?.path === menuPath ? menuPath : pathname;
}

/** 新开和恢复页签使用同一份权限与固定规则，只有菜单原路径可以固定。 */
export function resolveTab(menus: RouteObjectType[], path: string) {
  const page = resolveMenuPage(menus, path);
  if (!page || page.path !== path) return;
  const { meta, path: menuPath } = page.menu;
  if (meta?.isFull) return;
  const title = meta?.title?.trim() || menuPath || path;
  const { pathname, search } = parsePath(path);
  const tabPath = getPagePath(menus, menuPath, pathname ?? path) + (search ?? '');
  return { path: tabPath, title, icon: meta?.icon ?? '', closable: !meta?.isAffix || tabPath !== menuPath };
}

/** 登录和关闭所有页签只使用已解析的站内目标，不自动打开外链。 */
export function getLandingPath(showMenuList: NavigationItem[]) {
  const menus = getFlatMenuList(showMenuList);
  const home = menus.find(item => matchPath(HOME_URL, item.path));
  if (home && 'to' in home.target) return home.target.to;
  for (const { target } of menus) {
    if ('to' in target) return target.to;
  }
  return '/403';
}
