import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { fetchGetAccountList, fetchGetRoleList } from '@/apis/modules/system';
import { createQueryClient } from '@/apis/query';
import AccountFormModal from '@/views/system/accountManage/components/AccountFormModal';
import RoleFormModal from '@/views/system/roleManage/components/RoleFormModal';

import { deferred } from '../../helpers/deferred';

beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn() }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  const getStyle = window.getComputedStyle;
  vi.spyOn(window, 'getComputedStyle').mockImplementation(el => getStyle(el));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('blocks duplicate saves and dismissal, then preserves the draft for retry after failure', async () => {
  const pending = deferred<void>();
  const save = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue(undefined);
  const cancel = vi.fn();
  const { list } = await fetchGetAccountList({ username: 'linda' });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <AccountFormModal open current={list[0]} onSubmit={save} onCancel={cancel} />
    </QueryClientProvider>
  );
  const field = screen.getByPlaceholderText('请输入昵称');
  fireEvent.change(field, { target: { value: 'draft' } });
  const submit = screen.getByRole('button', { name: 'OK' });
  const dismiss = screen.getByRole('button', { name: 'Cancel' });
  await waitFor(() => expect(submit).toBeEnabled());
  fireEvent.click(submit);
  fireEvent.click(submit);
  await waitFor(() => expect(save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ nickName: 'draft' })));
  expect(dismiss).toBeDisabled();
  expect(field).toBeDisabled();
  fireEvent.click(dismiss);
  expect(cancel).not.toHaveBeenCalled();
  await act(async () => pending.reject({ code: 400 }));
  expect(dismiss).toBeEnabled();
  expect(field).toBeEnabled();
  expect(field).toHaveValue('draft');
  fireEvent.click(submit);
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
});

it('shows only granted leaves and sends partial parents without granting sibling menus', async () => {
  const save = vi.fn().mockResolvedValue(undefined);
  const { list } = await fetchGetRoleList({ roleCode: 'user' });
  render(
    <QueryClientProvider client={createQueryClient()}>
      <RoleFormModal open current={list[0]} onSubmit={save} onCancel={vi.fn()} />
    </QueryClientProvider>
  );
  await screen.findByText('菜单管理');
  function checkbox(label: string) {
    return screen.getByText(label).closest('.ant-tree-treenode')!.querySelector('.ant-tree-checkbox')!;
  }
  expect(checkbox('系统管理')).toHaveClass('ant-tree-checkbox-indeterminate');
  expect(checkbox('账号管理')).toHaveClass('ant-tree-checkbox-checked');
  expect(checkbox('菜单管理')).not.toHaveClass('ant-tree-checkbox-checked');
  fireEvent.click(checkbox('角色管理'));
  fireEvent.click(screen.getByRole('button', { name: 'OK' }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0].menuIds.sort()).toEqual(['accountManage', 'home', 'system']);
});
