import { expect, it, vi } from 'vitest';

import { message } from '@/hooks/useMessage';
import { reportDeleteResult } from '@/views/system/deleteResult';

vi.mock('@/hooks/useMessage', () => ({ message: { success: vi.fn(), warning: vi.fn() } }));

const deleted = { status: 'fulfilled', value: undefined } as const;
const failed = { status: 'rejected', reason: new Error('rejected') } as const;

it('refreshes the table after partial success and reports the counts', () => {
  expect(reportDeleteResult([deleted, failed, deleted])).toBe(true);
  expect(message.warning).toHaveBeenCalledWith('已删除 2 项，1 项删除失败');
  expect(message.success).not.toHaveBeenCalled();
});

it('keeps the selection on total failure without duplicating request errors', () => {
  expect(reportDeleteResult([failed])).toBe(false);
  expect(message.warning).not.toHaveBeenCalled();
  expect(message.success).not.toHaveBeenCalled();
});
