import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { fetchGetAccountList } from '@/apis/modules/system';
import { createQueryClient } from '@/apis/query';
import AccountFormModal from '@/views/system/accountManage/components/AccountFormModal';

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
