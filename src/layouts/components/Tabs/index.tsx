import './index.css';
import { Dropdown } from 'antd';
import type { MouseEvent } from 'react';
import { useContext, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useShallow } from 'zustand/react/shallow';

import { Icon } from '@/components/Icon';
import { RefreshContext } from '@/context/Refresh';
import { getLandingPath, resolveTab } from '@/routers/helper/menuRoutes';
import { useMenuRoute } from '@/routers/helper/useMenuRoute';
import { useAuthStore, useGlobalStore, useTabsStore } from '@/stores';
import { getFlatMenuList } from '@/utils';

import { buildTabMenuItems } from './tabMenu';

const LayoutTabs = () => {
  const { tabPath: path } = useMenuRoute();
  const navigate = useNavigate();

  const scrollRef = useRef<HTMLDivElement>(null);

  const { tabs, tabsIcon } = useGlobalStore(
    useShallow(state => ({
      tabs: state.tabs,
      tabsIcon: state.tabsIcon
    }))
  );
  const setGlobalState = useGlobalStore(state => state.setGlobalState);
  const { tabsList, addTab, removeTab, closeTabsOnSide, closeMultipleTab } = useTabsStore(
    useShallow(state => ({
      tabsList: state.tabsList,
      addTab: state.addTab,
      removeTab: state.removeTab,
      closeTabsOnSide: state.closeTabsOnSide,
      closeMultipleTab: state.closeMultipleTab
    }))
  );
  const { flatMenuList, showMenuList } = useAuthStore(
    useShallow(state => ({ flatMenuList: state.flatMenuList, showMenuList: state.showMenuList }))
  );
  const { refresh } = useContext(RefreshContext);

  useEffect(() => {
    const visible = getFlatMenuList(showMenuList);
    for (const item of visible) {
      if (!item.meta.isAffix) continue;
      const tab = resolveTab(visible, item.path);
      if (tab) addTab(tab);
    }
  }, [showMenuList, addTab]);

  useEffect(() => {
    const tab = resolveTab(flatMenuList, path);
    if (tab) addTab(tab);
  }, [flatMenuList, path, addTab]);

  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;

    const onWheel = (event: WheelEvent) => {
      if (scroller.scrollWidth <= scroller.clientWidth) return;
      event.preventDefault();
      scroller.scrollLeft += event.deltaY + event.deltaX;
    };

    scroller.addEventListener('wheel', onWheel, { passive: false });
    return () => scroller.removeEventListener('wheel', onWheel);
  }, [tabs]);

  useEffect(() => {
    const active = scrollRef.current?.querySelector<HTMLElement>('.work-tab-item.is-active');
    active?.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: 'smooth' });
  }, [path, tabsList]);

  function removeAndNavigate(tabPath: string) {
    if (tabsList.length < 2) return;
    const nextPath = removeTab(tabPath, tabPath === path);
    if (nextPath) navigate(nextPath, { replace: true });
  }

  function closeRelated(target: string, side?: 'left' | 'right') {
    if (side) closeTabsOnSide(target, side);
    else closeMultipleTab(target);
    if (!useTabsStore.getState().tabsList.some(tab => tab.path === path)) {
      navigate(target, { replace: true });
    }
  }

  const handlers = {
    currentPath: path,
    refresh,
    maximize: (target: string) => {
      if (target !== path) navigate(target);
      setGlobalState('maximize', true);
    },
    closeCurrent: removeAndNavigate,
    closeLeft: (tabPath: string) => closeRelated(tabPath, 'left'),
    closeRight: (tabPath: string) => closeRelated(tabPath, 'right'),
    closeOther: (tabPath: string) => closeRelated(tabPath),
    closeAll: () => {
      const landing = getLandingPath(showMenuList);
      closeMultipleTab(resolveTab(flatMenuList, landing)?.path ?? landing);
      if (path !== landing) navigate(landing, { replace: true });
    }
  };

  function closeTab(event: MouseEvent, tabPath: string) {
    event.stopPropagation();
    removeAndNavigate(tabPath);
  }

  if (!tabs) return null;

  const canCloseCurrent = tabsList.length > 1 && tabsList.some(tab => tab.path === path && tab.closable);

  return (
    <div className='work-tab'>
      <div className='work-tab-scroll' ref={scrollRef}>
        <ul className='work-tab-list'>
          {tabsList.map(item => {
            const active = item.path === path;
            const showClose = item.closable && tabsList.length > 1;

            return (
              <Dropdown
                key={item.path}
                trigger={['contextMenu']}
                menu={{ items: buildTabMenuItems(item.path, handlers, showClose) }}
              >
                <li className={`work-tab-item${active ? ' is-active' : ''}`} onClick={() => navigate(item.path)}>
                  {tabsIcon && item.icon && <Icon className='work-tab-icon' icon={item.icon} />}
                  <span className='work-tab-title'>{item.title}</span>
                  {showClose && (
                    <span className='work-tab-close' onClick={event => closeTab(event, item.path)}>
                      <Icon icon='ri:close-line' />
                    </span>
                  )}
                </li>
              </Dropdown>
            );
          })}
        </ul>
      </div>
      <Dropdown trigger={['click']} menu={{ items: buildTabMenuItems(path, handlers, canCloseCurrent) }}>
        <button className='work-tab-more' type='button'>
          <Icon icon='ri:arrow-down-s-line' />
        </button>
      </Dropdown>
    </div>
  );
};

export default LayoutTabs;
