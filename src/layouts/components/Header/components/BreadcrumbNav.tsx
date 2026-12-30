import { Breadcrumb } from 'antd';
import type { ItemType } from 'antd/es/breadcrumb/Breadcrumb';
import { Link, matchPath } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';

import { HOME_URL } from '@/config';
import { useMenuRoute } from '@/routers/helper/useMenuRoute';
import type { NavigationItem, RouteObjectType } from '@/routers/interface';
import { useAuthStore, useGlobalStore } from '@/stores';
import { findMenuBranch, getFlatMenuList } from '@/utils';

function renderLink(item: NavigationItem) {
  const { target, meta } = item;
  return 'href' in target ? (
    <a href={target.href} target='_blank' rel='noopener noreferrer'>
      {meta.title}
    </a>
  ) : (
    <Link to={target.to}>{meta.title}</Link>
  );
}

function buildBreadcrumbItems(branch: RouteObjectType[], menus: NavigationItem[]): ItemType[] {
  const visible = getFlatMenuList(menus);
  const home = visible.find(menu => matchPath(HOME_URL, menu.path) && 'to' in menu.target);
  const items = home && branch[0]?.path !== home.path ? [home, ...branch] : branch;

  return items.map((item, index) => {
    const menu = visible.find(candidate => candidate.path === item.path);
    const title = menu?.meta.title ?? item.meta?.title;
    if (!menu || index === items.length - 1) return { title };
    if (!menu.children?.length) return { title: renderLink(menu) };
    return {
      dropdownProps: { arrow: true },
      title: <a>{title}</a>,
      menu: { items: menu.children.map(child => ({ key: child.path, label: renderLink(child) })) }
    };
  });
}

const BreadcrumbNav = () => {
  const { breadcrumbPath } = useMenuRoute();
  const { authMenuList, showMenuList } = useAuthStore(
    useShallow(state => ({ authMenuList: state.authMenuList, showMenuList: state.showMenuList }))
  );
  const breadcrumb = useGlobalStore(state => state.breadcrumb);

  if (!breadcrumb) return null;

  const branch = findMenuBranch(authMenuList, breadcrumbPath);
  const items = branch.length ? buildBreadcrumbItems(branch, showMenuList) : [];

  return <Breadcrumb items={items} />;
};

export default BreadcrumbNav;
