import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Fragment, isValidElement } from 'react';
import { afterEach, expect, it, vi } from 'vitest';

import type { AccountItem } from '@/apis/interface';
import { getAccounts } from '@/apis/modules/system/mock';
import { message } from '@/hooks/useMessage';
import { getAccountColumns } from '@/views/system/accountManage/config/columns';
import { useTableStatus } from '@/views/system/useTableStatus';

import { deferred } from '../../helpers/deferred';

vi.mock('@/hooks/useAuthButton', () => ({ default: () => ({ hasPerm: () => true }) }));
vi.mock('@/hooks/useMessage', () => ({ message: { warning: vi.fn() } }));

afterEach(cleanup);

const save = vi.fn();
const edit = vi.fn();
const reload = vi.fn();
const accounts = getAccounts().filter(row => row.username === 'linda' || row.username === 'tom');

// 只渲染真实的状态和操作列，手动控制列表加载完成的时机。
const AccountRows = () => {
  const status = useTableStatus<AccountItem>(true, save, reload);
  const columns = getAccountColumns({
    status,
    roleNames: new Map(),
    onEdit: edit,
    onResetPassword: vi.fn(),
    onDelete: vi.fn()
  }).filter(column => column.dataIndex === 'status' || column.key === 'option');

  return (
    <>
      {accounts.map((row, index) => (
        <div key={row.id} role='group' aria-label={row.username}>
          {columns.map(column => {
            const cell = column.render?.(null, row, index, undefined, { type: 'table' });
            return <Fragment key={column.key ?? 'status'}>{isValidElement(cell) && cell}</Fragment>;
          })}
        </div>
      ))}
      <button onClick={status.onLoad}>刷新完成</button>
      <button onClick={status.onRequestError}>刷新失败</button>
      <button onClick={() => status.reloadAfterSave(accounts[0].id, 1)}>表单保存启用</button>
    </>
  );
};

function controls(name: string) {
  const row = within(screen.getByRole('group', { name }));
  return { edit: row.getByRole('button', { name: /编\s*辑/ }), toggle: row.getByRole('switch') };
}

it('locks the status and edit buttons until a shared reload finishes for both rows', async () => {
  const write = deferred<void>();
  save.mockReturnValueOnce(write.promise).mockReturnValueOnce(write.promise);
  render(<AccountRows />);
  const first = controls('linda');
  const second = controls('tom');
  fireEvent.click(first.toggle);
  fireEvent.click(first.toggle);
  expect(save).toHaveBeenCalledExactlyOnceWith(accounts[0], 0);
  expect(first.toggle).toBeDisabled();
  expect(first.edit).toBeDisabled();
  expect(second.edit).toBeEnabled();
  fireEvent.click(second.toggle);
  fireEvent.click(screen.getByText('刷新完成'));
  expect(first.edit).toBeDisabled();
  await act(async () => write.resolve());
  expect(reload).toHaveBeenCalledTimes(2);
  expect(first.edit).toBeDisabled();
  expect(second.edit).toBeDisabled();
  fireEvent.click(screen.getByText('刷新完成'));
  expect(first.edit).toBeEnabled();
  expect(second.edit).toBeEnabled();
  expect(first.toggle).toBeEnabled();
});

it('uses the latest status from the switch or the form after consecutive reload failures', async () => {
  save.mockResolvedValueOnce(undefined);
  render(<AccountRows />);
  const first = controls('linda');
  await act(async () => {
    fireEvent.click(first.toggle);
  });
  fireEvent.click(screen.getByText('刷新失败'));
  expect(first.toggle).not.toBeChecked();
  fireEvent.click(first.edit);
  expect(edit).toHaveBeenCalledExactlyOnceWith({ ...accounts[0], status: 0 });
  fireEvent.click(screen.getByText('表单保存启用'));
  expect(first.edit).toBeDisabled();
  fireEvent.click(screen.getByText('刷新失败'));
  expect(first.toggle).toBeChecked();
  fireEvent.click(first.edit);
  expect(edit).toHaveBeenLastCalledWith({ ...accounts[0], status: 1 });
});

it('does not lock a recovered row again when a different row is saved', async () => {
  save.mockResolvedValueOnce(undefined).mockResolvedValueOnce(undefined);
  render(<AccountRows />);
  const first = controls('linda');
  const second = controls('tom');
  await act(async () => {
    fireEvent.click(first.toggle);
  });
  fireEvent.click(screen.getByText('刷新失败'));
  await act(async () => {
    fireEvent.click(second.toggle);
  });
  expect(first.edit).toBeEnabled();
  expect(first.toggle).not.toBeChecked();
  expect(second.edit).toBeDisabled();
});

it('restores the previous status on failure and reports local validation errors only', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
  save.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new RangeError('账号已不存在'));
  render(<AccountRows />);
  const first = controls('linda');
  await act(async () => {
    fireEvent.click(first.toggle);
  });
  expect(message.warning).not.toHaveBeenCalled();
  expect(first.toggle).toBeChecked();
  expect(first.toggle).toBeEnabled();
  expect(first.edit).toBeEnabled();
  await act(async () => {
    fireEvent.click(first.toggle);
  });
  expect(message.warning).toHaveBeenCalledExactlyOnceWith('账号已不存在');
});
