import './index.css';
import { Layout } from 'antd';
import { useContext } from 'react';
import { useLocation, useMatches } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';

import logo from '@/assets/images/logo.png';
import { Icon } from '@/components/Icon';
import ToolBarLeft from '@/layouts/components/Header/ToolBarLeft';
import ToolBarRight from '@/layouts/components/Header/ToolBarRight';
import LayoutMain from '@/layouts/components/Main';
import LayoutMenu from '@/layouts/components/Menu';
import { LAYOUT_SIDER_COLLAPSED_WIDTH, LAYOUT_SIDER_WIDTH } from '@/layouts/constants';
import { SidebarContext } from '@/layouts/Sidebar';
import { useMenuNavigation } from '@/layouts/useMenuNavigation';
import type { MetaProps } from '@/routers/interface';
import { useAuthStore } from '@/stores';
import { findMenuBranch } from '@/utils';

const { Sider } = Layout;

const APP_TITLE = import.meta.env.VITE_GLOB_APP_TITLE;

const LayoutColumns = () => {
  const matches = useMatches();
  const openMenu = useMenuNavigation();
  const { pathname } = useLocation();

  const { isCollapse } = useContext(SidebarContext);
  const { authMenuList, showMenuList } = useAuthStore(
    useShallow(state => ({
      authMenuList: state.authMenuList,
      showMenuList: state.showMenuList
    }))
  );

  const meta = matches[matches.length - 1]?.data as MetaProps | undefined;
  const activePath = meta?.activeMenu ?? pathname;
  const activeTopPath = findMenuBranch(authMenuList, activePath)[0]?.path;
  const activeMenu = activeTopPath ? showMenuList.find(item => item.path === activeTopPath) : undefined;
  const subMenuList = activeMenu?.children ?? [];

  return (
    <section className='layout-columns'>
      <div className='sider-split'>
        <div className='logo'>
          <img src={logo} alt='logo' className='logo-img' />
        </div>
        <div className='menu-list'>
          {showMenuList.map(item => {
            const isActive = item.path === activeTopPath;
            return (
              <div key={item.path} className={`menu-item${isActive ? ' menu-active' : ''}`} onClick={() => openMenu(item)}>
                {item.meta.icon && <Icon icon={item.meta.icon} />}
                <span className='title sle'>{item.meta.title}</span>
              </div>
            );
          })}
        </div>
      </div>
      <Sider
        width={LAYOUT_SIDER_WIDTH}
        collapsedWidth={LAYOUT_SIDER_COLLAPSED_WIDTH}
        collapsed={isCollapse}
        className={!subMenuList.length ? 'not-sider' : ''}
      >
        {subMenuList.length ? (
          <>
            <div className='logo'>
              <span className='logo-text'>{isCollapse ? 'R' : APP_TITLE}</span>
            </div>
            <LayoutMenu mode='inline' menuList={subMenuList} />
          </>
        ) : null}
      </Sider>
      <LayoutMain
        header={
          <>
            <ToolBarLeft />
            <ToolBarRight />
          </>
        }
      />
    </section>
  );
};

export default LayoutColumns;
