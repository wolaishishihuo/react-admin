import { create } from 'zustand';
import { persist } from 'zustand/middleware';

import { getStorageKey } from '@/config/storage';
import type { UserAction, UserState } from '@/stores/interface';

export const useUserStore = create<UserState & UserAction>()(
  persist(
    set => ({
      token: '',
      refreshToken: '',
      userInfo: { name: '' },
      setTokens: (token, refreshToken) => set({ token, refreshToken }),
      setUserInfo: userInfo => set({ userInfo })
    }),
    { name: getStorageKey('user'), version: 1 }
  )
);
