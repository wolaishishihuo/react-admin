import axios, { AxiosError, AxiosInstance, AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig } from 'axios';

import type { ResLogin, ResultData } from '@/apis/interface';
import { readTokens } from '@/apis/modules/login/tokens';
import { LOGIN_URLS } from '@/apis/modules/login/urls';
import { queryClient } from '@/apis/query';
import { showFullScreenLoading, tryHideFullScreenLoading } from '@/components/Loading/fullScreen';
import { enableRefreshToken, LOGIN_URL } from '@/config';
import { ResultEnum } from '@/constants';
import { message } from '@/hooks/useMessage';
import { getCurrentRoute } from '@/routers/helper/location';
import { useAuthStore, useGlobalStore, useTabsStore, useUserStore } from '@/stores';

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

/** 解析下载接口返回 JSON 业务错误 Blob（仅当含非成功 code 时判错，不误伤普通 .json 文件下载） */
async function extractBlobApiError(blob: Blob): Promise<ApiError | null> {
  if (!blob.type.toLowerCase().includes('application/json')) return null;
  try {
    const parsed = JSON.parse(await blob.text()) as Record<string, unknown>;
    if (parsed && typeof parsed === 'object' && 'code' in parsed && parsed.code !== ResultEnum.SUCCESS) {
      const msg = typeof parsed.msg === 'string' && parsed.msg.trim() ? parsed.msg.trim() : '请求失败';
      return new ApiError(msg, parsed.code as string | number, parsed);
    }
  } catch {
    // 非合法 JSON，按正常文件流放行
  }
  return null;
}

/** 仅 4xx 响应优先展示后端短 msg；5xx 统一走友好文案避免暴露内部堆栈 */
async function extractClientErrorMessage(response?: AxiosResponse): Promise<string | undefined> {
  if (!response || response.status < 400 || response.status >= 500) return undefined;
  let payload: unknown = response.data;
  if (payload instanceof Blob && payload.type.toLowerCase().includes('application/json')) {
    try {
      payload = JSON.parse(await payload.text());
    } catch {
      return undefined;
    }
  }
  if (payload && typeof payload === 'object' && 'msg' in payload) {
    const msg = (payload as { msg?: unknown }).msg;
    if (typeof msg === 'string' && msg.trim()) return msg.trim();
  }
  return undefined;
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
        if (data instanceof Blob) {
          const blobError = await extractBlobApiError(data);
          if (blobError) {
            if (!reqConfig.silent) message.error(blobError.message);
            return Promise.reject(blobError);
          }
          return data;
        }
        if (data?.code && data.code !== ResultEnum.SUCCESS) {
          const msg = typeof data.msg === 'string' && data.msg ? data.msg : '请求失败';
          if (!reqConfig.silent) message.error(msg);
          return Promise.reject(new ApiError(msg, data.code, data));
        }
        return data;
      },
      async (error: AxiosError) => {
        const { config: reqConfig, response } = error;
        if (reqConfig?.loading) tryHideFullScreenLoading();

        if (axios.isCancel(error)) {
          return Promise.reject(error);
        }

        if (response?.status === 401 && !reqConfig?.skipAuthRefresh) {
          return this.handleHttpUnauthorized(error, reqConfig);
        }

        if (!reqConfig?.silent) {
          if (error.message.includes('timeout')) message.error('请求超时！请您稍后重试');
          else if (error.message.includes('Network Error')) message.error('网络错误！请您稍后重试');
          else if (response) {
            const clientMsg = await extractClientErrorMessage(response);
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

  private async refreshAccessToken() {
    const { token, refreshToken } = useUserStore.getState();
    const signal = this.sessionSignal;
    try {
      const { data } = await this.refreshService.post<ResultData<ResLogin>>(LOGIN_URLS.REFRESH, { refreshToken }, { signal });
      if (signal.aborted || useUserStore.getState().token !== token) throw new axios.CanceledError('Session changed');

      const next = readTokens(data?.data);
      if (!next.accessToken || (data?.code != null && Number(data.code) !== ResultEnum.SUCCESS)) {
        throw new Error('Refresh token failed');
      }
      this.lastRefreshedToken = next.accessToken;
      useUserStore.getState().setTokens(next.accessToken, next.refreshToken || refreshToken);
    } catch (error) {
      if (!signal.aborted && !axios.isCancel(error) && useUserStore.getState().token === token && clearAuthSession('expired')) {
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

/**
 * 清理本地会话状态并跳转登录页（主动登出与 401 强制登出共用）。
 * Query 缓存在受保护路由随 token 清空完成卸载后，由 RouterProvider 统一 clear，
 * 避免在页面卸载前清空缓存触发活跃 useQuery 立即重发导致 401。
 */
export function clearAuthSession(reason: 'logout' | 'expired' = 'logout'): boolean {
  const userState = useUserStore.getState();
  const authState = useAuthStore.getState();
  const hasSession = Boolean(
    userState.token || userState.refreshToken || authState.authMenuList.length || authState.authButtons.length
  );

  if (!hasSession) return false;

  cancelActiveRequests();

  userState.setTokens('', '');
  userState.setUserInfo({ name: '' });
  authState.setAuthMenuList([]);
  authState.setAuthButtons([]);
  useTabsStore.getState().setTabsList([]);

  useGlobalStore.getState().setGlobalState('maximize', false);
  const from = reason === 'expired' ? getCurrentRoute() : undefined;
  window.$navigate?.(LOGIN_URL, { replace: true, state: from && from !== '/' ? { from } : undefined });
  return true;
}

export default http;
