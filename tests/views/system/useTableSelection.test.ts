import type { ActionType } from '@ant-design/pro-components';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useTableSelection } from '@/views/system/useTableSelection';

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
