import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { fetchGetAccountList, fetchGetMenuOptions, fetchGetRoleList, SYSTEM_QUERY_KEYS } from '@/apis/modules/system';
import { createQueryClient } from '@/apis/query';
import AccountFormModal from '@/views/system/accountManage/components/AccountFormModal';
import MenuFormModal from '@/views/system/menuManage/components/MenuFormModal';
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

function checkbox(label: string) {
  return screen.getByText(label).closest('.ant-tree-treenode')!.querySelector('.ant-tree-checkbox')!;
}

async function renderRole(roleCode: string) {
  const save = vi.fn().mockResolvedValue(undefined);
  const client = createQueryClient();
  const {
    list: [role]
  } = await fetchGetRoleList({ roleCode });
  render(
    <QueryClientProvider client={client}>
      <RoleFormModal open current={role} onSubmit={save} onCancel={vi.fn()} />
    </QueryClientProvider>
  );
  await screen.findByText('菜单管理');
  return { client, role, save };
}

it('shows only granted leaves and sends partial parents without granting sibling menus', async () => {
  const { save } = await renderRole('user');
  expect(checkbox('系统管理')).toHaveClass('ant-tree-checkbox-indeterminate');
  expect(checkbox('账号管理')).toHaveClass('ant-tree-checkbox-checked');
  expect(checkbox('菜单管理')).not.toHaveClass('ant-tree-checkbox-checked');
  fireEvent.click(checkbox('角色管理'));
  fireEvent.click(screen.getByRole('button', { name: 'OK' }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0].menuIds.sort()).toEqual(['accountManage', 'home', 'system']);
});

it('validates current leaves without resetting the draft or granting a newly added child', async () => {
  const { client, save } = await renderRole('guest');
  fireEvent.change(screen.getByPlaceholderText('请输入备注'), { target: { value: '草稿' } });
  const menus = await fetchGetMenuOptions();
  const home = menus[0];
  home.children = [{ ...home, id: 'child', parentId: home.id, title: '子页面' }];
  home.type = 'directory';
  act(() => client.setQueryData(SYSTEM_QUERY_KEYS.MENU_OPTIONS, menus));
  await waitFor(() => expect(checkbox('首页')).not.toHaveClass('ant-tree-checkbox-checked'));
  const submit = screen.getByRole('button', { name: 'OK' });
  fireEvent.click(submit);
  await screen.findByText('请选择菜单权限');
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(checkbox('账号管理'));
  fireEvent.click(submit);
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ remark: '草稿', menuIds: ['system', 'accountManage'] }))
  );
});

it('does not turn a half-checked parent into a grant when its children move during editing', async () => {
  const { client, save } = await renderRole('user');
  expect(checkbox('系统管理')).toHaveClass('ant-tree-checkbox-indeterminate');
  const menus = await fetchGetMenuOptions();
  const system = menus.find(menu => menu.id === 'system')!;
  const target = { ...system, id: 'other', title: '其他目录', path: '/other', redirect: undefined };
  target.children = system.children!.map(item => ({ ...item, parentId: target.id }));
  system.children = [];
  menus.push(target);
  act(() => client.setQueryData(SYSTEM_QUERY_KEYS.MENU_OPTIONS, menus));
  await waitFor(() => expect(checkbox(target.title)).toHaveClass('ant-tree-checkbox-indeterminate'));
  expect(checkbox('系统管理')).not.toHaveClass('ant-tree-checkbox-checked');
  fireEvent.click(screen.getByRole('button', { name: 'OK' }));
  await waitFor(() => expect(save).toHaveBeenCalledOnce());
  expect(save.mock.calls[0][0].menuIds).toEqual(['home', target.id, 'accountManage', 'roleManage']);
});

it('keeps all administrator grants read-only while allowing remark changes', async () => {
  const { role, save } = await renderRole('admin');
  fireEvent.click(checkbox('首页'));
  expect(checkbox('首页')).toHaveClass('ant-tree-checkbox-checked');
  expect(screen.getByText(/超级管理员拥有全部菜单权限/)).toBeInTheDocument();
  fireEvent.change(screen.getByPlaceholderText('请输入备注'), { target: { value: '更新备注' } });
  fireEvent.click(screen.getByRole('button', { name: 'OK' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith(expect.objectContaining({ remark: '更新备注', menuIds: role.menuIds })));
});

it('protects a directory even if a list filter has hidden every child', async () => {
  const menus = await fetchGetMenuOptions();
  const system = menus.find(menu => menu.id === 'system')!;
  const client = createQueryClient();
  render(
    <QueryClientProvider client={client}>
      <MenuFormModal open initialValues={{ ...system, children: undefined }} onSubmit={vi.fn()} onCancel={vi.fn()} />
    </QueryClientProvider>
  );
  await waitFor(() => expect(screen.getByRole('button', { name: 'OK' })).toBeEnabled());
  expect(screen.getByRole('radio', { name: '菜单' })).toBeDisabled();
  fireEvent.mouseDown(screen.getByRole('combobox'));
  await screen.findByText('首页');
  expect(screen.queryByText('系统管理')).not.toBeInTheDocument();
  expect(screen.queryByText('账号管理')).not.toBeInTheDocument();
  expect(client.getQueryData(SYSTEM_QUERY_KEYS.MENU_OPTIONS)).toContainEqual(system);
});
