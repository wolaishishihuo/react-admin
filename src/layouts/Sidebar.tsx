import { createContext, type ReactNode, useEffect, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

import { useGlobalStore } from '@/stores';

interface SidebarState {
  isCollapse: boolean;
  setCollapse: (value: boolean) => void;
}

interface SidebarProviderProps {
  children: ReactNode;
}

export const SidebarContext = createContext<SidebarState>({ isCollapse: false, setCollapse: () => {} });

export const SidebarProvider = (props: SidebarProviderProps) => {
  const { children } = props;
  const { desktopCollapse, setGlobalState } = useGlobalStore(
    useShallow(state => ({ desktopCollapse: state.isCollapse, setGlobalState: state.setGlobalState }))
  );
  const [narrow] = useState(() => window.matchMedia('(width < 1200px)'));
  // 窄屏的临时选择只属于当前窗口，不覆盖持久化的桌面偏好。
  const [narrowCollapse, setNarrowCollapse] = useState(narrow.matches ? true : null);

  useEffect(() => {
    function onChange() {
      setNarrowCollapse(narrow.matches ? true : null);
    }
    narrow.addEventListener('change', onChange);
    return () => narrow.removeEventListener('change', onChange);
  }, [narrow]);

  const value = useMemo<SidebarState>(
    () => ({
      isCollapse: narrowCollapse ?? desktopCollapse,
      setCollapse: narrowCollapse === null ? value => setGlobalState('isCollapse', value) : setNarrowCollapse
    }),
    [desktopCollapse, narrowCollapse, setGlobalState]
  );
  return <SidebarContext value={value}>{children}</SidebarContext>;
};
