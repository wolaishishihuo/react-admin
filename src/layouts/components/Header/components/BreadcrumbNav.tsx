import { Breadcrumb } from 'antd';
import type { ItemType } from 'antd/es/breadcrumb/Breadcrumb';
import { Link, useLocation, useMatches } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';

import { HOME_URL } from '@/config';
import { resolveMenuPage } from '@/routers/helper/menuRoutes';
import type { MetaProps, RouteObjectType } from '@/routers/interface';
import { useAuthStore, useGlobalStore } from '@/stores';
import { findMenuBranch, getFlatMenuList } from '@/utils';

function renderTitle(item: RouteObjectType, isLink: boolean) {
  const title = item.meta?.title;
  return isLink ? <Link to={item.path!}>{title}</Link> : title;
}

function buildBreadcrumbItems(source: RouteObjectType[], showHome: boolean): ItemType[] {
  const breadcrumbList = [...source];

  if (showHome && breadcrumbList[0]?.path !== HOME_URL) {
    breadcrumbList.unshift({ path: HOME_URL, meta: { title: '首页' } });
  }

  // Processed into the format required by antd breadcrumbs
  return breadcrumbList.map((item, index) => {
    const isLast = index === breadcrumbList.length - 1;

    // The last breadcrumb is not clickable
    if (isLast) return { title: renderTitle(item, false) };

    // Render breadcrumb children
    if (item.children) {
      const items = item.children.filter(child => !child.meta?.isHide);
      return items.length
        ? {
            dropdownProps: { arrow: true },
            title: <a>{renderTitle(item, false)}</a>,
            menu: {
              items: items.map(child => ({ title: renderTitle(child, true) }))
            }
          }
        : { title: renderTitle(item, true) };
    }

    // Other breadcrumb
    return { title: renderTitle(item, true) };
  });
}

const BreadcrumbNav = () => {
  const matches = useMatches();
  const { pathname } = useLocation();
  const { authMenuList, showMenuList } = useAuthStore(
    useShallow(state => ({ authMenuList: state.authMenuList, showMenuList: state.showMenuList }))
  );
  const breadcrumb = useGlobalStore(state => state.breadcrumb);

  if (!breadcrumb) return null;

  const meta = matches[matches.length - 1]?.data as MetaProps | undefined;
  const showHome = !!resolveMenuPage(getFlatMenuList(showMenuList), HOME_URL);
  const pathBranch = findMenuBranch(authMenuList, pathname);
  const isExactMatch = pathBranch.at(-1)?.path === pathname;
  const branch = isExactMatch ? pathBranch : meta?.activeMenu ? findMenuBranch(authMenuList, meta.activeMenu) : pathBranch;
  const items = branch.length ? buildBreadcrumbItems(branch, showHome) : [];

  return <Breadcrumb items={items} />;
};

export default BreadcrumbNav;
