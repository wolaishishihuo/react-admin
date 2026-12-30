import axios, { AxiosError, AxiosInstance, AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig } from 'axios';

import type { ResLogin, ResultData } from '@/apis/interface';
import { readTokens } from '@/apis/modules/login/tokens';
import { LOGIN_URLS } from '@/apis/modules/login/urls';
import { queryClient } from '@/apis/query';
import { showFullScreenLoading, tryHideFullScreenLoading } from '@/components/Loading/fullScreen';
import { enableRefreshToken, LOGIN_URL } from '@/config';
import { getStorageKey } from '@/config/storage';
import { ResultEnum } from '@/constants';
import { message } from '@/hooks/useMessage';
import { getCurrentRoute } from '@/routers/helper/location';
import { getSessionKey, readStoredUser, useAuthStore, useGlobalStore, useTabsStore, useUserStore } from '@/stores';

import { checkStatus } from './helper/checkStatus';

class ApiError extends Error {
  code: string | number;
  data: unknown;

  constructor(msg: string, code: string | number, data?: unknown) {
    super(msg);
    this.name = 'ApiError';
    this.code = code;
    this.data = data;
  }
}

declare module 'axios' {
  interface AxiosRequestConfig {
    /** 续签后的重放标记：带此标记的 401 不再二次刷新 */
    __isRetryRequest?: boolean;
    /** 是否展示全屏 loading */
    loading?: boolean;
    /** 是否静默错误提示（适合后台刷新、登出等场景） */
    silent?: boolean;
    /** 401 时是否跳过自动续签与强制登出（如登出或登录接口自身） */
    skipAuthRefresh?: boolean;
  }
}

const config = {
  baseURL: import.meta.env.VITE_API_URL as string,
  timeout: ResultEnum.TIMEOUT as number,
  withCredentials: false
};

function formatToken(token: null | string) {
  return token ? `Bearer ${token}` : null;
}

/** 兼容未提供业务码的响应。显式的 0 也要与成功码比较。 */
function hasBusinessError(code: unknown) {
  if (code == null) return false;
  return typeof code === 'string' ? code.trim() !== String(ResultEnum.SUCCESS) : code !== ResultEnum.SUCCESS;
}

/** 只读取 JSON 错误信息，正常下载仍返回原始 Blob。 */
async function readJsonBlob(blob: Blob): Promise<unknown> {
  if (!blob.type.toLowerCase().includes('application/json')) return;
  try {
    return JSON.parse(await blob.text());
  } catch {
    // 文件内容可能不是合法 JSON，按原文件处理。
  }
}

function getResponseMessage(payload: unknown) {
  if (payload && typeof payload === 'object' && 'msg' in payload && typeof payload.msg === 'string') {
    return payload.msg.trim();
  }
}

/** 仅 4xx 展示后端提示，避免 5xx 暴露内部堆栈。 */
async function extractClientErrorMessage(response: AxiosResponse<unknown>) {
  const { status, data } = response;
  if (status < 400 || status >= 500) return;
  const payload = data instanceof Blob ? await readJsonBlob(data) : data;
  return getResponseMessage(payload);
}

function mergeAbortSignals(primary: AbortSignal, external?: AxiosRequestConfig['signal']): AxiosRequestConfig['signal'] {
  if (!external || external === primary) return primary;
  if (typeof AbortSignal.any === 'function' && external instanceof AbortSignal) {
    return AbortSignal.any([primary, external]);
  }

  const controller = new AbortController();
  const abort = () => controller.abort();

  if (primary.aborted || external.aborted) {
    controller.abort();
    return controller.signal;
  }

  primary.addEventListener('abort', abort, { once: true });
  if (external instanceof AbortSignal) {
    external.addEventListener('abort', abort, { once: true });
  }
  return controller.signal;
}

/** 浏览器可能暴露 Web Locks 但拒绝访问。只有尚未执行续签时才能降级，避免重复提交。 */
async function withRefreshLock(sessionId: string, signal: AbortSignal, renew: () => Promise<void>) {
  let started = false;
  try {
    if (navigator.locks) {
      return await navigator.locks.request(getStorageKey(`refresh:${sessionId}`), { signal }, () => {
        started = true;
        return renew();
      });
    }
  } catch (error) {
    if (started || signal.aborted) throw error;
  }
  return renew();
}

class RequestHttp {
  service: AxiosInstance;
  /** 刷新接口单独实例，避免 401 再次走进续签 */
  refreshService: AxiosInstance;
  private refreshing?: Promise<void>;
  private lastRefreshedToken?: string;
  private abortController = new AbortController();

  get sessionSignal() {
    return this.abortController.signal;
  }

  public constructor(axiosConfig: AxiosRequestConfig) {
    this.service = axios.create(axiosConfig);
    this.refreshService = axios.create(axiosConfig);

    this.service.interceptors.request.use(
      (requestConfig: InternalAxiosRequestConfig) => {
        if (!this.syncSession('request')) throw new axios.CanceledError('Session changed');
        if (requestConfig.loading) showFullScreenLoading();
        requestConfig.signal = mergeAbortSignals(this.sessionSignal, requestConfig.signal);
        requestConfig.headers.set('Authorization', formatToken(useUserStore.getState().token));
        return requestConfig;
      },
      undefined,
      // 立即绑定发起请求时的会话，不能等到下一次微任务才读取凭证。
      { synchronous: true }
    );

    this.service.interceptors.response.use(
      async (response: AxiosResponse) => {
        const { config: reqConfig, data } = response;
        if (reqConfig.loading) tryHideFullScreenLoading();
        const payload = data instanceof Blob ? await readJsonBlob(data) : data;
        this.assertCurrentSession(reqConfig.signal);
        if (hasBusinessError(payload?.code)) {
          const msg = getResponseMessage(payload) || '请求失败';
          if (!reqConfig.silent) message.error(msg);
          throw new ApiError(msg, payload.code, payload);
        }
        return data;
      },
      async (error: AxiosError) => {
        const { config: reqConfig, response } = error;
        if (reqConfig?.loading) tryHideFullScreenLoading();

        if (axios.isCancel(error)) {
          return Promise.reject(error);
        }
        this.assertCurrentSession(reqConfig?.signal);

        if (response?.status === 401 && !reqConfig?.skipAuthRefresh) {
          return this.handleHttpUnauthorized(error, reqConfig);
        }

        if (!reqConfig?.silent) {
          if (error.message.includes('timeout')) message.error('请求超时！请您稍后重试');
          else if (error.message.includes('Network Error')) message.error('网络错误！请您稍后重试');
          else if (response) {
            const clientMsg = await extractClientErrorMessage(response);
            this.assertCurrentSession(reqConfig?.signal);
            if (clientMsg) message.error(clientMsg);
            else checkStatus(response.status);
          }
        }
        return Promise.reject(error);
      }
    );
  }

  /** 中止所有在途请求并重建控制器，供登出或强制重置会话调用 */
  cancelAllRequests() {
    this.abortController.abort();
    this.abortController = new AbortController();
    this.refreshing = undefined;
    this.lastRefreshedToken = undefined;
  }

  private assertCurrentSession(signal?: AxiosRequestConfig['signal']) {
    if (signal?.aborted || !this.syncSession()) throw new axios.CanceledError('Session changed');
  }

  /** 返回当前操作能否继续。换号时只读取另一页的凭证和标签，不把旧页面的清理结果写回。 */
  syncSession(source?: 'request') {
    const stored = readStoredUser();
    if (!stored) return true;
    const current = useUserStore.getState();
    if (getSessionKey(current) === getSessionKey(stored)) {
      if (current.token !== stored.token || current.refreshToken !== (stored.refreshToken ?? '')) {
        this.lastRefreshedToken = stored.token;
        void useUserStore.persist.rehydrate();
      }
      return true;
    }

    // 同一批操作可能连续发起多条请求，不能在其中一条请求里同步换成新账号。
    if (source === 'request') {
      queueMicrotask(() => this.syncSession());
      return false;
    }
    resetWorkspace();
    void useUserStore.persist.rehydrate();
    if (stored.token) void useTabsStore.persist.rehydrate();
    else useTabsStore.getState().setTabsList([]);
    window.$navigate?.(stored.token ? '/' : LOGIN_URL, { replace: true });
    return false;
  }

  private async refreshAccessToken() {
    const { token, refreshToken, sessionId } = useUserStore.getState();
    const signal = this.sessionSignal;
    const renewedElsewhere = () => {
      this.assertCurrentSession(signal);
      const current = useUserStore.getState();
      return current.token !== token || current.refreshToken !== refreshToken;
    };

    const renew = async () => {
      if (renewedElsewhere()) return;
      const { data } = await this.refreshService.post<ResultData<ResLogin>>(LOGIN_URLS.REFRESH, { refreshToken }, { signal });
      if (renewedElsewhere()) return;

      const next = readTokens(data?.data);
      if (!next.accessToken || hasBusinessError(data?.code)) {
        throw new Error('Refresh token failed');
      }
      this.lastRefreshedToken = next.accessToken;
      useUserStore.getState().setTokens(next.accessToken, next.refreshToken || refreshToken, sessionId);
    };

    try {
      // 多页同时收到 401 时，等前一页完成后再核对凭证，避免重复使用一次性的 refreshToken。
      await withRefreshLock(sessionId, signal, renew);
    } catch (error) {
      if (renewedElsewhere()) return;
      if (!axios.isCancel(error) && clearAuthSession('expired')) {
        message.error('登录失效！请您重新登录');
      }
      throw error;
    } finally {
      // 旧会话异步结束时，新会话可能已开始自己的续签。
      if (!signal.aborted) this.refreshing = undefined;
    }
  }

  private async handleHttpUnauthorized(error: AxiosError, reqConfig?: InternalAxiosRequestConfig) {
    const { token, refreshToken } = useUserStore.getState();
    const stale = reqConfig && reqConfig.headers.get('Authorization') !== formatToken(token);
    // 只有本会话续签引起的凭证变化允许重放，切号或已取消的请求直接丢弃。
    if (reqConfig?.signal?.aborted || (stale && (token !== this.lastRefreshedToken || reqConfig.__isRetryRequest))) {
      throw new axios.CanceledError('Session changed');
    }

    if (!reqConfig || !enableRefreshToken || reqConfig.__isRetryRequest || !refreshToken) {
      if (clearAuthSession('expired')) message.error('登录失效！请您重新登录');
      throw error;
    }

    // 迟到的 401 可直接使用已续签的 token。其他并发请求共享同一个续签结果。
    if (!stale) this.refreshing ??= this.refreshAccessToken();
    if (this.refreshing) await this.refreshing;
    if (reqConfig.signal?.aborted || useUserStore.getState().token !== this.lastRefreshedToken) {
      throw new axios.CanceledError('Session changed');
    }
    reqConfig.__isRetryRequest = true;
    return this.service.request(reqConfig);
  }

  get<T>(url: string, params?: object, axiosConfig: AxiosRequestConfig = {}): Promise<ResultData<T>> {
    return this.service.get(url, params !== undefined ? { ...axiosConfig, params } : axiosConfig);
  }
  post<T>(url: string, params?: object | string, axiosConfig: AxiosRequestConfig = {}): Promise<ResultData<T>> {
    return this.service.post(url, params, axiosConfig);
  }
  put<T>(url: string, params?: object, axiosConfig: AxiosRequestConfig = {}): Promise<ResultData<T>> {
    return this.service.put(url, params, axiosConfig);
  }
  delete<T>(url: string, params?: object, axiosConfig: AxiosRequestConfig = {}): Promise<ResultData<T>> {
    return this.service.delete(url, params !== undefined ? { ...axiosConfig, params } : axiosConfig);
  }
  download(url: string, params?: object, axiosConfig: AxiosRequestConfig = {}): Promise<Blob> {
    return this.service.post(url, params, { ...axiosConfig, responseType: 'blob' });
  }
}

const http = new RequestHttp(config);

/** 中止所有在途 HTTP 请求与进行中的 Query（不清理缓存，避免已挂载页面重发） */
export function cancelActiveRequests() {
  http.cancelAllRequests();
  void queryClient.cancelQueries();
}

function resetWorkspace() {
  cancelActiveRequests();
  const auth = useAuthStore.getState();
  auth.setAuthMenuList([]);
  auth.setAuthButtons([]);
  const { maximize, themeDrawerVisible } = useGlobalStore.getState();
  if (maximize || themeDrawerVisible) {
    if (useGlobalStore.persist) void useGlobalStore.persist.rehydrate();
    else useGlobalStore.setState({ maximize: false, themeDrawerVisible: false });
  }
}

/**
 * 清理本地会话状态并跳转登录页（主动登出与 401 强制登出共用）。
 * Query 缓存在受保护路由随 token 清空完成卸载后，由 RouterProvider 统一 clear，
 * 避免在页面卸载前清空缓存触发活跃 useQuery 立即重发导致 401。
 */
export function clearAuthSession(reason: 'logout' | 'expired' = 'logout'): boolean {
  if (!http.syncSession()) return false;
  const userState = useUserStore.getState();
  const authState = useAuthStore.getState();
  const hasSession = Boolean(
    userState.token || userState.refreshToken || authState.authMenuList.length || authState.authButtons.length
  );

  if (!hasSession) return false;

  resetWorkspace();
  useTabsStore.getState().setTabsList([]);
  userState.setTokens('', '');
  const from = reason === 'expired' ? getCurrentRoute() : undefined;
  window.$navigate?.(LOGIN_URL, { replace: true, state: from && from !== '/' ? { from } : undefined });
  return true;
}

export default http;
