import type { ActionType } from '@ant-design/pro-components';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { message } from '@/hooks/useMessage';
import { useTableSelection } from '@/views/system/useTableSelection';

vi.mock('@/hooks/useMessage', () => ({ message: { success: vi.fn(), warning: vi.fn() } }));

describe('system table selection', () => {
  afterEach(cleanup);

  it.each(['onChange', 'onSubmit', 'onReset', 'reload'] as const)('clears batch targets after %s', event => {
    const { result } = renderHook(() => useTableSelection());
    const rows = [{ id: '1' }, { id: '2' }];
    act(() => result.current.tableProps.rowSelection.onChange(['1', '2'], rows));
    expect(result.current.selectedRows).toEqual(rows);
    act(() => {
      if (event === 'reload') result.current.reload();
      else result.current.tableProps[event]();
    });
    expect(result.current.selectedRows).toEqual([]);
    expect(result.current.tableProps.rowSelection.selectedRowKeys).toEqual([]);
  });

  it('keeps only fresh selected records when the ProTable toolbar reloads the page', () => {
    const { result } = renderHook(() => useTableSelection<{ id: string; name: string }>());
    const rows = [
      { id: '1', name: 'before' },
      { id: '2', name: 'removed' }
    ];
    act(() => result.current.tableProps.rowSelection.onChange(['1', '2'], rows));
    act(() =>
      result.current.tableProps.onLoad([
        { id: '1', name: 'after' },
        { id: '3', name: 'new' }
      ])
    );
    expect(result.current.selectedRows).toEqual([{ id: '1', name: 'after' }]);
    act(() => result.current.tableProps.onLoad([]));
    expect(result.current.selectedRows).toEqual([]);
  });

  it('disables protected rows and drops a selection that becomes protected on reload', () => {
    const row = { id: '1', username: 'linda' };
    const protectedRow = { ...row, username: 'admin' };
    const { result } = renderHook(() => useTableSelection((item: typeof row) => item.username === 'admin'));
    const { rowSelection } = result.current.tableProps;
    expect(rowSelection.getCheckboxProps(row).disabled).toBe(false);
    expect(rowSelection.getCheckboxProps(protectedRow).disabled).toBe(true);
    act(() => rowSelection.onChange([row.id], [row]));
    act(() => result.current.tableProps.onLoad([protectedRow]));
    expect(result.current.selectedRows).toEqual([]);
    expect(result.current.tableProps.rowSelection.selectedRowKeys).toEqual([]);
  });

  it('returns to the first row after paging only when the whole list has scrolled', () => {
    const { result } = renderHook(() => useTableSelection());
    const { actionRef, onChange } = result.current.tableProps;
    const nativeElement = document.createElement('div');
    const scrollTo = vi.fn();
    const action: Partial<ActionType> = { nativeElement, scrollTo };
    actionRef.current = action as ActionType;
    act(() => onChange());
    expect(scrollTo).not.toHaveBeenCalled();
    nativeElement.scrollTop = 300;
    act(() => onChange());
    expect(scrollTo).toHaveBeenCalledWith({ index: 0 });
  });

  it('refreshes only successful late deletions without reporting them or clearing a new selection', async () => {
    const { result } = renderHook(() => useTableSelection());
    const { onDeleteResult, tableProps } = result.current;
    const action: Partial<ActionType> = { reload: vi.fn() };
    tableProps.actionRef.current = action as ActionType;
    const failed = { status: 'rejected', reason: new RangeError('删除失败') } as const;
    act(() => tableProps.rowSelection.onChange(['2'], [{ id: '2' }]));
    await onDeleteResult([failed], false);
    expect(action.reload).not.toHaveBeenCalled();
    await onDeleteResult([failed, { status: 'fulfilled', value: undefined }], false);
    expect(action.reload).toHaveBeenCalledOnce();
    expect(result.current.selectedRows).toEqual([{ id: '2' }]);
    expect(message.success).not.toHaveBeenCalled();
    expect(message.warning).not.toHaveBeenCalled();
  });

  it('steps back only when a later page becomes empty', () => {
    const { result } = renderHook(() => useTableSelection());
    const { actionRef, onLoad } = result.current.tableProps;
    const setPageInfo = vi.fn();
    const pageInfo = { current: 3, pageSize: 10, total: 20 };
    const action: Partial<ActionType> = { pageInfo, setPageInfo };
    actionRef.current = action as ActionType;
    onLoad([{ id: '21' }]);
    expect(setPageInfo).not.toHaveBeenCalled();
    onLoad([]);
    expect(setPageInfo).toHaveBeenCalledWith({ current: 2 });
    pageInfo.current = 1;
    onLoad([]);
    expect(setPageInfo).toHaveBeenCalledOnce();
  });
});
