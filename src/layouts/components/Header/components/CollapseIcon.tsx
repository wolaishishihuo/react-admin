import { useContext } from 'react';

import { SidebarContext } from '@/layouts/Sidebar';

import IconButton from './IconButton';

const CollapseIcon = () => {
  const { isCollapse, setCollapse } = useContext(SidebarContext);

  return (
    <IconButton
      icon='ri:menu-2-fill'
      className='collapsed'
      aria-label={isCollapse ? '展开侧边栏' : '折叠侧边栏'}
      onClick={() => setCollapse(!isCollapse)}
    />
  );
};

export default CollapseIcon;
