import './index.css';
import { Menu, type MenuProps } from 'antd';
import { useContext, useEffect, useMemo, useState } from 'react';
import { useLocation, useMatches } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';

import { Icon } from '@/components/Icon';
import { SidebarContext } from '@/layouts/Sidebar';
import { useMenuNavigation } from '@/layouts/useMenuNavigation';
import type { MetaProps, NavigationItem } from '@/routers/interface';
import { useAuthStore, useGlobalStore } from '@/stores';
import { findMenuBranch, getFlatMenuList } from '@/utils';

type MenuItem = Required<MenuProps>['items'][number];

function renderMenuIcon(name?: string) {
  if (!name) return undefined;
  return (
    <span className='menu-icon'>
      <Icon icon={name} />
    </span>
  );
}

function handleMenuAsAntdFormat(list: NavigationItem[], split = false): MenuItem[] {
  return list.map(({ path, meta, children }) => ({
    key: path,
    label: meta.title,
    icon: renderMenuIcon(meta.icon),
    ...(!split && children?.length ? { children: handleMenuAsAntdFormat(children) } : {})
  }));
}

interface LayoutMenuProps {
  /** 菜单排版方向 */
  mode: MenuProps['mode'];
  /** 自定义菜单列表（分栏模式传入子菜单） */
  menuList?: NavigationItem[];
  /** 是否在顶部栏展示分割菜单 */
  menuSplit?: boolean;
}

const LayoutMenu = (props: LayoutMenuProps) => {
  const { mode, menuList, menuSplit } = props;
  const matches = useMatches();
  const openMenu = useMenuNavigation();
  const { pathname } = useLocation();

  const { isCollapse } = useContext(SidebarContext);
  const { layout, isDark, accordion, siderInverted, headerInverted } = useGlobalStore(
    useShallow(state => ({
      layout: state.layout,
      isDark: state.isDark,
      accordion: state.accordion,
      siderInverted: state.siderInverted,
      headerInverted: state.headerInverted
    }))
  );
  const { authMenuList, showMenuList } = useAuthStore(
    useShallow(state => ({
      authMenuList: state.authMenuList,
      showMenuList: state.showMenuList
    }))
  );

  const [openKeys, setOpenKeys] = useState<string[]>([]);

  const items = menuList ?? showMenuList;
  // 稳定 antd Menu items 引用，避免展开/折叠子菜单时重建整棵菜单配置
  const antdMenuList = useMemo(() => handleMenuAsAntdFormat(items, menuSplit), [items, menuSplit]);

  const meta = matches[matches.length - 1]?.data as MetaProps | undefined;
  const activePath = meta?.activeMenu ?? pathname;
  const splitKey = findMenuBranch(authMenuList, activePath)[0]?.path ?? activePath;
  const selectedKeys = [menuSplit ? splitKey : activePath];

  const isClassicLayout = layout === 'classic';
  const isTransverseLayout = layout === 'transverse';
  const isDarkTheme =
    isDark ||
    (headerInverted && isTransverseLayout) ||
    (headerInverted && isClassicLayout && Boolean(menuSplit)) ||
    (siderInverted && !isTransverseLayout && !menuSplit);

  function onOpenChange(nextOpenKeys: string[]) {
    if (nextOpenKeys.length <= 1) return setOpenKeys(nextOpenKeys);
    const latestOpenKey = nextOpenKeys[nextOpenKeys.length - 1];
    const branchKeys = findMenuBranch(items, latestOpenKey)
      .map(item => item.path)
      .filter((key): key is string => Boolean(key));
    setOpenKeys(branchKeys.length ? branchKeys : [latestOpenKey]);
  }

  function clickMenu({ key }: { key: string }) {
    const item = getFlatMenuList(items).find(menu => menu.path === key);
    if (item) openMenu(item);
  }

  useEffect(() => {
    // Use setTimeout to prevent style exceptions from menu expansion
    if (!accordion || isCollapse || mode === 'horizontal') return;
    const branch = findMenuBranch(items, activePath);
    const resolvedBranch = branch.length || menuList ? branch : findMenuBranch(authMenuList, activePath);
    const nextOpenKeys = resolvedBranch
      .slice(0, -1)
      .map(item => item.path)
      .filter((key): key is string => Boolean(key));
    const timer = window.setTimeout(() => setOpenKeys(nextOpenKeys));
    return () => window.clearTimeout(timer);
  }, [accordion, isCollapse, mode, activePath, items, menuList, authMenuList]);

  return (
    <Menu
      theme={isDarkTheme ? 'dark' : 'light'}
      mode={mode}
      selectedKeys={selectedKeys}
      onClick={clickMenu}
      items={antdMenuList}
      {...(!isTransverseLayout && accordion && { openKeys, onOpenChange })}
    />
  );
};

export default LayoutMenu;
