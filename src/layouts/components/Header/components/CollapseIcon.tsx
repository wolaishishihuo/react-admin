import { useContext } from 'react';

import { SidebarContext } from '@/layouts/Sidebar';

import IconButton from './IconButton';

const CollapseIcon = () => {
  const { isCollapse, setCollapse } = useContext(SidebarContext);

  return <IconButton icon='ri:menu-2-fill' className='collapsed' onClick={() => setCollapse(!isCollapse)} />;
};

export default CollapseIcon;
