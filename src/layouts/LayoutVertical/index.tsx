import './index.css';
import { Layout } from 'antd';
import { useContext } from 'react';

import logo from '@/assets/images/logo.png';
import ToolBarLeft from '@/layouts/components/Header/ToolBarLeft';
import ToolBarRight from '@/layouts/components/Header/ToolBarRight';
import LayoutMain from '@/layouts/components/Main';
import LayoutMenu from '@/layouts/components/Menu';
import { LAYOUT_SIDER_COLLAPSED_WIDTH, LAYOUT_SIDER_WIDTH } from '@/layouts/constants';
import { SidebarContext } from '@/layouts/Sidebar';

const { Sider } = Layout;

const APP_TITLE = import.meta.env.VITE_GLOB_APP_TITLE;

const LayoutVertical = () => {
  const { isCollapse } = useContext(SidebarContext);

  return (
    <section className='layout-vertical'>
      <Sider width={LAYOUT_SIDER_WIDTH} collapsedWidth={LAYOUT_SIDER_COLLAPSED_WIDTH} collapsed={isCollapse}>
        <div className='logo'>
          <img src={logo} alt='logo' className='logo-img' />
          {!isCollapse && <h2 className='logo-text'>{APP_TITLE}</h2>}
        </div>
        <LayoutMenu mode='inline' />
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

export default LayoutVertical;
