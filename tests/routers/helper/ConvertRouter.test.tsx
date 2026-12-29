import { cleanup, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { convertToDynamicRouterFormat } from '@/routers/helper/ConvertRouter';
import { useAuthStore, useUserStore } from '@/stores';

describe('convertToDynamicRouterFormat', () => {
  afterEach(() => {
    cleanup();
    useUserStore.getState().setTokens('', '');
    useAuthStore.getState().setAuthMenuList([]);
    vi.restoreAllMocks();
  });

  it('builds flat routes without modifying shared menus or dropping hidden children', () => {
    useAuthStore.getState().setAuthMenuList([
      {
        path: '/group',
        redirect: '/home/index',
        children: [{ path: '/home/index', element: '/home/index', meta: { isHide: true } }]
      }
    ]);
    const { flatMenuList, authMenuList } = useAuthStore.getState();
    const routes = convertToDynamicRouterFormat([...flatMenuList, { path: '/standalone', meta: { isFull: true } }]);
    expect(routes[1]?.path).toBe('/standalone');
    expect(routes[0].children?.map(route => route.path)).toEqual(['/group', '/home/index']);
    expect(routes[0].children?.[0].children).toBeUndefined();
    expect(authMenuList[0].children).toHaveLength(1);
    expect(flatMenuList[1].element).toBe('/home/index');
    expect(flatMenuList[0].loader).toBeUndefined();
  });

  it('falls back to NotFound instead of throwing when backend returns an unknown element path', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    useUserStore.getState().setTokens('valid-token', '');

    const routes = convertToDynamicRouterFormat([
      {
        path: '/ghost/page',
        element: '/ghost/missing/index',
        meta: {
          key: 'ghost',
          title: '不存在的菜单',
          isFull: true
        }
      }
    ]);

    const router = createMemoryRouter(routes as RouteObject[], { initialEntries: ['/ghost/page'] });
    render(<RouterProvider router={router} />);

    expect(await screen.findByText('404')).toBeInTheDocument();
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('/src/views/ghost/missing/index.tsx'));
    router.dispose();
  });
});
