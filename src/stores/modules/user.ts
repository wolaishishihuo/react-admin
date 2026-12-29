import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';

import { getStorageKey } from '@/config/storage';
import { UserAction, UserState } from '@/stores/interface';

type UserStoreState = UserState & UserAction;

export const useUserStore = create<UserStoreState>()(
  immer(
    persist(
      set => ({
        token: '',
        refreshToken: '',
        userInfo: { name: '' },
        setToken: token =>
          set((state: UserState) => {
            state.token = token;
          }),
        setRefreshToken: refreshToken =>
          set((state: UserState) => {
            state.refreshToken = refreshToken;
          }),
        setUserInfo: userInfo =>
          set((state: UserState) => {
            state.userInfo = userInfo;
          })
      }),
      {
        name: getStorageKey('user'),
        version: 1.0
      }
    )
  )
);
