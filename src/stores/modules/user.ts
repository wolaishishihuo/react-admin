import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { getStorageKey } from '@/config/storage';
import type { UserAction, UserState } from '@/stores/interface';

const userKey = getStorageKey('user');
const version = 1;
const storage = createJSONStorage<UserState>(() => localStorage);
const emptyUser: UserState = { sessionId: '', token: '', refreshToken: '', userInfo: { name: '' } };

function createSessionId() {
  return crypto.getRandomValues(new Uint32Array(4)).join('-');
}

/** 旧版存储没有登录标识，凭证变化时保守地隔离工作区。 */
export function getSessionKey(user: UserState) {
  return user.token ? user.sessionId || user.token : null;
}

/** storage 事件可能晚于异步请求完成，写回凭证前以当前存储为准。 */
export function readStoredUser() {
  if (!storage) return;
  try {
    const raw = localStorage.getItem(userKey);
    if (!raw) return emptyUser;
    const saved = JSON.parse(raw) as { state?: UserState; version?: number };
    if (saved.version === version && typeof saved.state?.token === 'string') return saved.state;
  } catch {
    // 浏览器禁用存储时仍允许在当前页面内登录。
  }
}

export const useUserStore = create<UserState & UserAction>()(
  persist(
    set => ({
      ...emptyUser,
      setTokens: (token, refreshToken, sessionId) => {
        if (!token) return set(emptyUser);
        // 每次登录分配新标识，即使演示服务返回相同凭证也能识别换号。
        set({ token, refreshToken, sessionId: sessionId ?? createSessionId() });
      },
      setUserInfo: userInfo => set({ userInfo })
    }),
    {
      name: userKey,
      version,
      storage: storage && {
        ...storage,
        getItem(name) {
          const state = readStoredUser();
          if (!state?.token) return null;
          if (state.sessionId) return { version, state };
          // 老版本的会话先写入共享标识，再在本页采用。写入失败时仍沿用旧凭证。
          const upgraded = { version, state: { ...state, sessionId: createSessionId() } };
          try {
            storage.setItem(name, upgraded);
            return upgraded;
          } catch {
            return { version, state };
          }
        },
        // 退出直接删除凭证，避免存储已满时写空对象失败，旧登录被重新恢复。
        setItem: (name, value) => (value.state.token ? storage.setItem(name, value) : storage.removeItem(name))
      },
      // 另一页删除存储时，rehydrate 也要清空本页内存，且不回写。
      merge: (saved, current) => ({ ...current, ...emptyUser, ...(saved as Partial<UserState>) })
    }
  )
);
