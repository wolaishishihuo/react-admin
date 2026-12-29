import { create } from 'zustand';
import { immer } from 'zustand/middleware/immer';

import { getNavigationMenus } from '@/routers/helper/menuRoutes';
import { AuthAction, AuthState } from '@/stores/interface';
import { getFlatMenuList } from '@/utils';

type AuthStoreState = AuthState & AuthAction;

export const useAuthStore = create<AuthStoreState>()(
  immer(set => ({
    // List of menu permissions
    authMenuList: [],
    // 仅用于可见的导航入口，完整路由仍使用 flatMenuList。
    showMenuList: [],
    // Menu permission list ==> flattened one-dimensional array menu, mainly used to add dynamic routing
    flatMenuList: [],
    // Flat button codes from GET /users/me
    authButtons: [],
    setAuthButtons: authButtons =>
      set((state: AuthState) => {
        state.authButtons = authButtons;
      }),
    setAuthMenuList: authMenuList =>
      set((state: AuthState) => {
        state.authMenuList = authMenuList;
        state.flatMenuList = getFlatMenuList(authMenuList);
        state.showMenuList = getNavigationMenus(authMenuList);
      })
  }))
);
