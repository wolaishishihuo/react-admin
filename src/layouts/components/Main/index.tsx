import './index.css';
import type { ReactNode } from 'react';
import { useEffect } from 'react';

import KeepAliveOutlet from '@/components/KeepAlive';
import LayoutFooter from '@/layouts/components/Footer';
import LayoutTabs from '@/layouts/components/Tabs';
import { useGlobalStore } from '@/stores';

import Maximize from './components/Maximize';

interface LayoutMainProps {
  /** 顶部栏内容 */
  header?: ReactNode;
}

const LayoutMain = (props: LayoutMainProps) => {
  const { header } = props;
  const maximize = useGlobalStore(state => state.maximize);

  useEffect(() => {
    const root = document.getElementById('root') as HTMLElement;
    const tabMenu = maximize ? root.querySelector<HTMLButtonElement>('.work-tab-more') : null;
    root.classList.toggle('main-maximize', maximize);
    return () => {
      root.classList.remove('main-maximize');
      // 退出按钮随最大化结束卸载，等页签栏重新可见后再回焦。
      tabMenu?.focus({ preventScroll: true });
    };
  }, [maximize]);

  return (
    <main className='app-main'>
      <header className='app-header'>
        {header && <div className='app-header-bar'>{header}</div>}
        <LayoutTabs />
      </header>
      <Maximize />
      <div className='app-content'>
        <KeepAliveOutlet />
      </div>
      <LayoutFooter />
    </main>
  );
};

export default LayoutMain;
