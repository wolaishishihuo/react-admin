import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import http from '@/apis/http';
import * as loginApi from '@/apis/modules/login';
import { HOME_URL, LOGIN_URL } from '@/config';
import RouterGuard from '@/routers/helper/RouterGuard';
import { useAuthStore, useTabsStore, useUserStore } from '@/stores';
import LoginForm from '@/views/login/components/LoginForm';

const { success, error } = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('@/hooks/useMessage', () => ({
  message: { open: vi.fn(), destroy: vi.fn(), error },
  notification: { success }
}));

const originalAdapter = http.service.defaults.adapter;

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() }));
  vi.spyOn(loginApi, 'fetchGetAuthMenuList').mockResolvedValue([
    { path: HOME_URL, element: '/home/index' },
    { path: '/reports', element: '/home/index' }
  ]);
  useUserStore.setState({ token: '', refreshToken: '' });
  useAuthStore.getState().setAuthMenuList([]);
  useTabsStore.setState({ tabsList: [{ path: '/previous', title: '之前的页面', icon: '', closable: true }] });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  http.service.defaults.adapter = originalAdapter;
});

function submitLogin(response: unknown, from?: string) {
  http.service.defaults.adapter = async config => ({
    config,
    status: 200,
    statusText: 'OK',
    headers: {},
    data: response
  });
  const router = createMemoryRouter(
    [
      {
        path: LOGIN_URL,
        element: (
          <RouterGuard>
            <LoginForm />
          </RouterGuard>
        )
      },
      { path: '/reports', element: <div>报表</div> },
      { path: HOME_URL, element: <div>首页</div> }
    ],
    { initialEntries: [{ pathname: LOGIN_URL, state: { from } }] }
  );
  render(<RouterProvider router={router} />);
  fireEvent.change(screen.getByPlaceholderText(/用户名/), { target: { value: 'example' } });
  fireEvent.change(screen.getByPlaceholderText(/密码/), { target: { value: 'test' } });
  fireEvent.submit(screen.getByPlaceholderText(/密码/).closest('form')!);
  return router;
}

describe('LoginForm', () => {
  it('replaces login with the original authorized page after permissions load', async () => {
    const router = submitLogin({ code: '200', data: { accessToken: 'token' } }, '/reports?id=42#profile');
    expect(await screen.findByText('报表')).toBeInTheDocument();
    expect(router.state.location).toMatchObject({ pathname: '/reports', search: '?id=42', hash: '#profile' });
    expect(router.state.historyAction).toBe('REPLACE');
    router.dispose();
  });

  it('ignores tokens on business failure and shows a single fallback message for blank msg', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const router = submitLogin({ code: 0, msg: '   ', data: { accessToken: 'token', refreshToken: 'refresh' } });
    await waitFor(() => expect(error).toHaveBeenCalledExactlyOnceWith('请求失败'));
    expect(useUserStore.getState()).toMatchObject({ token: '', refreshToken: '' });
    expect(loginApi.fetchGetAuthMenuList).not.toHaveBeenCalled();
    expect(router.state.location.pathname).toBe(LOGIN_URL);
    router.dispose();
  });

  it.each([
    null,
    { code: 200, data: null },
    { code: 200, data: {} },
    { code: 200, data: { access_token: '   ', refreshToken: 'invalid' } }
  ])('rejects a missing or blank token in %j', async response => {
    const router = submitLogin(response);
    await waitFor(() => expect(error).toHaveBeenCalledOnce());
    expect(success).not.toHaveBeenCalled();
    expect(useUserStore.getState()).toMatchObject({ token: '', refreshToken: '' });
    expect(useTabsStore.getState().tabsList).toHaveLength(1);
    expect(router.state.location.pathname).toBe(LOGIN_URL);
    router.dispose();
  });

  it.each(['accessToken', 'access_token'])('accepts %s after checking permissions', async key => {
    const router = submitLogin({ code: 200, data: { [key]: 'token', refreshToken: 'refresh' } });
    expect(await screen.findByText('首页')).toBeInTheDocument();
    expect(success).toHaveBeenCalledOnce();
    expect(useUserStore.getState()).toMatchObject({ token: 'token', refreshToken: 'refresh' });
    expect(useTabsStore.getState().tabsList).toHaveLength(0);
    router.dispose();
  });
});
