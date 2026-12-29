import { onlineManager, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createQueryClient } from '@/apis/query';

function createWrapper() {
  const queryClient = createQueryClient();
  return ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>;
}

describe('system queries and mutations', () => {
  afterEach(cleanup);

  let hooks: typeof import('@/apis/modules/system/hooks');
  beforeEach(async () => {
    vi.resetModules();
    hooks = await import('@/apis/modules/system/hooks');
  });

  it('does not pause local menu options and writes while the browser is offline', async () => {
    onlineManager.setOnline(false);
    try {
      const { result } = renderHook(
        () => ({
          menus: hooks.useMenuOptionsQuery(true),
          roles: hooks.useRoleOptionsQuery(),
          actions: hooks.useMenuMutations()
        }),
        { wrapper: createWrapper() }
      );
      expect(result.current.menus.isPaused).toBe(false);
      expect(result.current.roles.isPaused).toBe(false);
      await waitFor(() => expect(result.current.menus.isSuccess).toBe(true));
      const home = result.current.menus.data![0];
      await act(async () => {
        await result.current.actions.saveMenu({ ...home, title: '本地首页' });
      });
      await waitFor(() => expect(result.current.menus.data?.[0].title).toBe('本地首页'));
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it('excludes the current menu and descendants only from its parent picker', async () => {
    const { result } = renderHook(
      () => ({
        parents: hooks.useMenuOptionsQuery(true, 'system'),
        all: hooks.useMenuOptionsQuery(true)
      }),
      { wrapper: createWrapper() }
    );
    await waitFor(() => expect(result.current.parents.isSuccess).toBe(true));
    expect(result.current.parents.data).toEqual(result.current.all.data?.filter(item => item.id !== 'system'));
    expect(result.current.all.data?.find(item => item.id === 'system')?.children?.[0].id).toBe('accountManage');
  });

  it('refreshes the menu picker after edits and deletions without mutating cached snapshots', async () => {
    const { result } = renderHook(
      () => ({
        menus: hooks.useMenuOptionsQuery(true),
        actions: hooks.useMenuMutations()
      }),
      { wrapper: createWrapper() }
    );
    await waitFor(() => expect(result.current.menus.isSuccess).toBe(true));
    const home = result.current.menus.data![0];
    await act(async () => {
      await result.current.actions.saveMenu({ ...home, title: '新首页' });
    });
    await waitFor(() => expect(result.current.menus.data?.[0].title).toBe('新首页'));
    expect(home.title).toBe('首页');
    await act(async () => {
      await result.current.actions.deleteMenu(home.id);
    });
    await waitFor(() => expect(result.current.menus.data?.some(item => item.id === home.id)).toBe(false));
  });

  it('refreshes role options for partial batch success and reports both outcomes', async () => {
    const { fetchCreateRole } = await import('@/apis/modules/system/api');
    const unused = await fetchCreateRole({ roleCode: 'unused', roleName: '未分配', status: 1, menuIds: ['home'], remark: '' });
    const { result } = renderHook(
      () => ({
        roles: hooks.useRoleOptionsQuery(),
        remove: hooks.useDeleteRolesMutation()
      }),
      { wrapper: createWrapper() }
    );
    await waitFor(() => expect(result.current.roles.isSuccess).toBe(true));
    expect(result.current.roles.data?.map(role => role.value)).toContain(unused.id);
    await act(async () => {
      const results = await result.current.remove.mutateAsync(['2', unused.id]);
      expect(results.map(item => item.status)).toEqual(['rejected', 'fulfilled']);
      expect(results[0]).toMatchObject({ reason: expect.objectContaining({ message: expect.stringContaining('账号') }) });
    });
    await waitFor(() => expect(result.current.roles.data?.map(role => role.value)).toEqual(['1', '2', '3']));
  });

  it('fetches role options and refreshes them after creating or deleting a role', async () => {
    const wrapper = createWrapper();
    const { result } = renderHook(
      () => ({
        optionsQuery: hooks.useRoleOptionsQuery(true),
        saveRole: hooks.useSaveRoleMutation(),
        deleteRoles: hooks.useDeleteRolesMutation()
      }),
      { wrapper }
    );

    await waitFor(() => {
      expect(result.current.optionsQuery.isSuccess).toBe(true);
    });
    const initialCount = result.current.optionsQuery.data?.length ?? 0;

    let createdId = '';
    await act(async () => {
      const created = await result.current.saveRole.mutateAsync({
        roleName: '审计员',
        roleCode: 'auditor',
        status: 1,
        remark: '',
        menuIds: ['home']
      });
      createdId = created?.id ?? '';
    });

    await waitFor(() => {
      expect(result.current.optionsQuery.data?.some(item => item.label === '审计员')).toBe(true);
    });

    await act(async () => {
      await result.current.deleteRoles.mutateAsync([createdId]);
    });

    await waitFor(() => {
      expect(result.current.optionsQuery.data?.length).toBe(initialCount);
    });
  });
});
