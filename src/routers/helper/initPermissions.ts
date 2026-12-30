import http, { clearAuthSession } from '@/apis/http';
import { fetchGetAuthMenuList } from '@/apis/modules/login';
import { fetchGetCurrentUser } from '@/apis/modules/user';
import { notification } from '@/hooks/useMessage';
import { useAuthStore, useTabsStore, useUserStore } from '@/stores';

import { resolveTab } from './menuRoutes';

let inFlight: { token: string; signal: AbortSignal; promise: Promise<boolean> } | null = null;

/** 登录页和路由同时初始化时共用请求。再次登录即使 token 相同，也属于不同会话。 */
export function initPermissions(token: string): Promise<boolean> {
  if (!token) return Promise.resolve(false);
  const signal = http.sessionSignal;
  if (inFlight?.token === token && inFlight.signal === signal) return inFlight.promise;

  const promise = loadPermissions(token, signal).finally(() => {
    if (inFlight?.promise === promise) inFlight = null;
  });
  inFlight = { token, signal, promise };
  return promise;
}

async function loadPermissions(token: string, signal: AbortSignal) {
  function isCurrent() {
    return !signal.aborted && http.syncSession() && useUserStore.getState().token === token;
  }

  try {
    const [currentUser, menuList] = await Promise.all([fetchGetCurrentUser(), fetchGetAuthMenuList()]);
    if (!isCurrent()) return false;

    if (!menuList.length) {
      notification.warning({
        title: '无权限访问',
        description: '当前账号无任何菜单权限，请联系系统管理员！'
      });
      throw new Error('No permission');
    }

    useUserStore.getState().setUserInfo({ name: currentUser.name ?? '' });
    useAuthStore.getState().setAuthButtons(currentUser.buttons ?? []);
    useAuthStore.getState().setAuthMenuList(menuList);
    const { tabsList, setTabsList } = useTabsStore.getState();
    if (tabsList.length) {
      const { flatMenuList } = useAuthStore.getState();
      const restored = tabsList.flatMap(({ path }) => resolveTab(flatMenuList, path) ?? []);
      setTabsList([...new Map(restored.map(tab => [tab.path, tab])).values()]);
    }
    return true;
  } catch (error) {
    if (isCurrent()) clearAuthSession();
    throw error;
  }
}
