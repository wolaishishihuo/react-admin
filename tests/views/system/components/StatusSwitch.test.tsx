import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { message } from '@/hooks/useMessage';
import StatusSwitch from '@/views/system/components/StatusSwitch';

import { deferred } from '../../../helpers/deferred';

afterEach(cleanup);

vi.mock('@/hooks/useMessage', () => ({ message: { warning: vi.fn() } }));

it('shows a local validation failure without changing the switch', async () => {
  const onChange = vi.fn().mockRejectedValue(new RangeError('角色已不存在，请刷新后重试'));
  render(<StatusSwitch checked disabled={false} onChange={onChange} />);
  const row = screen.getByRole('switch');
  await act(async () => {
    fireEvent.click(row);
  });
  expect(message.warning).toHaveBeenCalledExactlyOnceWith('角色已不存在，请刷新后重试');
  expect(row).toBeChecked();
  expect(row).toBeEnabled();
});

it('locks only the pending row and allows retry with the original value after failure', async () => {
  const request = deferred<void>();
  const onChange = vi.fn().mockReturnValueOnce(request.promise).mockResolvedValue(undefined);
  const other = vi.fn().mockResolvedValue(undefined);
  vi.spyOn(console, 'error').mockImplementation(() => {});
  render(
    <>
      <StatusSwitch checked disabled={false} onChange={onChange} />
      <StatusSwitch checked={false} disabled={false} onChange={other} />
    </>
  );
  const [row, second] = screen.getAllByRole('switch');
  fireEvent.click(row);
  fireEvent.click(row);
  expect(row).toBeDisabled();
  expect(second).toBeEnabled();
  expect(onChange).toHaveBeenCalledExactlyOnceWith(false);
  await act(async () => request.reject(new Error('offline')));
  expect(message.warning).not.toHaveBeenCalled();
  expect(row).toBeEnabled();
  expect(row).toBeChecked();
  await act(async () => {
    fireEvent.click(row);
  });
  expect(onChange).toHaveBeenCalledTimes(2);
});
