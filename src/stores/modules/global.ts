import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';

import { DEFAULT_PRIMARY } from '@/config';
import { getStorageKey } from '@/config/storage';
import { GlobalAction, GlobalState } from '@/stores/interface';

type GlobalStoreState = GlobalState & GlobalAction;

export const useGlobalStore = create<GlobalStoreState>()(
  immer<GlobalStoreState, [], [['zustand/persist', Partial<GlobalState>]]>((set, get, api) =>
    persist(
      (save): GlobalStoreState => ({
        // layout mode (vertical | classic | transverse | columns)
        layout: 'vertical',
        // antd component size ("small" | "middle" | "large")
        componentSize: 'middle',
        // antd compact theme
        compactAlgorithm: false,
        // antd border radius
        borderRadius: 6,
        // Whether the current page is full screen
        maximize: false,
        // theme color
        primary: DEFAULT_PRIMARY,
        // dark mode
        isDark: false,
        // gray mode
        isGrey: false,
        // weakness mode
        isWeak: false,
        // happy mode
        isHappy: false,
        // menu splitting
        menuSplit: true,
        // sidebar Invert Color
        siderInverted: false,
        // head Inverted Color
        headerInverted: false,
        // menu collapse
        isCollapse: false,
        // menu accordion
        accordion: true,
        // water mark
        watermark: true,
        // breadcrumb
        breadcrumb: true,
        // tabs
        tabs: true,
        // tabs icon
        tabsIcon: true,
        // footer
        footer: true,
        // theme box display status
        themeDrawerVisible: false,
        setGlobalState: (key, value) => {
          // 窗口临时状态不能把旧偏好写回其他窗口。
          const update = key === 'maximize' || key === 'themeDrawerVisible' ? set : save;
          update({ [key]: value });
        }
      }),
      {
        name: getStorageKey('global'),
        version: 1,
        // 切换会话时只恢复已保存的偏好，避免把旧页面里的主题写回另一页。
        merge: (saved, current) => ({
          ...current,
          ...(saved as Partial<GlobalState>),
          themeDrawerVisible: false,
          maximize: false
        }),
        partialize: state => {
          const { themeDrawerVisible: _drawer, maximize: _maximize, ...persisted } = state;
          return persisted;
        }
      }
    )(set, get, api)
  )
);
