import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import SearchMenu from '@/layouts/components/Header/components/SearchMenu';
import type { RouteObjectType } from '@/routers/interface';
import { useAuthStore } from '@/stores';

const menus: RouteObjectType[] = [
  {
    path: '/audit',
    meta: { title: '审计中心' },
    children: [
      { path: '/gone', element: '/removed/index', meta: { title: '失效菜单' } },
      { path: '/reports', element: '/home/index', meta: { title: '月度报表' } },
      { path: '/logs', element: '/home/index', meta: { title: '操作日志' } }
    ]
  },
  {
    path: '/private',
    meta: { title: '内部目录', isHide: true },
    children: [{ path: '/hidden', element: '/home/index', meta: { title: '隐藏报表' } }]
  },
  { path: '/help', meta: { title: '帮助文档', isLink: 'https://example.org/help' } }
];

function renderSearch(items = menus) {
  useAuthStore.getState().setAuthMenuList(items);
  const router = createMemoryRouter([{ path: '*', element: <SearchMenu /> }]);
  render(<RouterProvider router={router} />);
  fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
  const input = screen.getByPlaceholderText(/菜单搜索/);
  function search(value: string) {
    fireEvent.change(input, { target: { value } });
  }
  return { input, router, search };
}

describe('menu search', () => {
  beforeEach(() => {
    const getStyle = window.getComputedStyle;
    vi.spyOn(window, 'getComputedStyle').mockImplementation(el => getStyle(el));
  });

  afterEach(() => {
    cleanup();
    useAuthStore.getState().setAuthMenuList([]);
  });

  it('opens menu search from the toolbar with the keyboard', async () => {
    const user = userEvent.setup();
    const router = createMemoryRouter([{ path: '*', element: <SearchMenu /> }]);
    render(<RouterProvider router={router} />);
    await user.tab();
    expect(screen.getByRole('button', { name: '搜索菜单' })).toHaveFocus();
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.getByPlaceholderText(/菜单搜索/)).toHaveFocus());
    router.dispose();
  });

  it('uses the latest keyword on Enter and ignores IME confirmation', async () => {
    const { input, router, search } = renderSearch();
    search('日志');
    await screen.findByText('操作日志');
    fireEvent.keyDown(input, { key: 'Enter', isComposing: true });
    expect(router.state.location.pathname).toBe('/');
    search('  REPOrts ');
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/reports'));
  });

  it('skips hidden branches and unusable targets and opens the first available page in a directory', async () => {
    const { router, search } = renderSearch();
    search('报表');
    await screen.findByText('月度报表');
    expect(screen.queryByText('隐藏报表')).not.toBeInTheDocument();
    search('审计');
    fireEvent.click(await screen.findByText('审计中心'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/reports'));
  });

  it('wraps keyboard selection and clears the keyword after reopening', async () => {
    const { input, router, search } = renderSearch();
    search('/');
    fireEvent.keyDown(input, { key: 'ArrowUp' });
    expect(screen.getByText('帮助文档').closest('.menu-item')).toHaveClass('menu-active');
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    expect(screen.getByText('审计中心').closest('.menu-item')).toHaveClass('menu-active');
    fireEvent.keyDown(input, { key: 'Enter' });
    await waitFor(() => expect(router.state.location.pathname).toBe('/reports'));
    fireEvent.keyDown(window, { key: 'k', metaKey: true });
    expect(screen.getByPlaceholderText(/菜单搜索/)).toHaveValue('');
  });

  it('does not navigate on missing fields, and opens an external result once', async () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const { input, router, search } = renderSearch([...menus, { path: '/no-title' }, { meta: { title: '无路径' } }]);
    search('帮助');
    await screen.findByText('帮助文档');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(open).toHaveBeenCalledExactlyOnceWith('https://example.org/help', '_blank', 'noopener,noreferrer');
    expect(router.state.location.pathname).toBe('/');
  });
});
