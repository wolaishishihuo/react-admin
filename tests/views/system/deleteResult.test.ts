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

it('reports local role conflicts once while preserving partial success and retry behavior', () => {
  const assigned = { status: 'rejected', reason: new RangeError('角色已分配给账号，请先解除关联') } as const;
  expect(reportDeleteResult([assigned, assigned])).toBe(false);
  expect(message.warning).toHaveBeenCalledExactlyOnceWith(assigned.reason.message);
  expect(reportDeleteResult([deleted, assigned])).toBe(true);
  expect(message.warning).toHaveBeenLastCalledWith('已删除 1 项，1 项删除失败。角色已分配给账号，请先解除关联');
});
