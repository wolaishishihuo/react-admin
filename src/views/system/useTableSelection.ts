import type { ActionType } from '@ant-design/pro-components';
import { type Key, useRef, useState } from 'react';

import { reportDeleteResult } from './deleteResult';

/** 账号和角色的批量操作只作用于当前页。 */
export function useTableSelection<T extends { id: string }>(isDisabled?: (row: T) => boolean) {
  const actionRef = useRef<ActionType>(undefined);
  const [selectedRows, setSelectedRows] = useState<T[]>([]);

  function clearSelection() {
    setSelectedRows([]);
  }

  function reload() {
    clearSelection();
    return actionRef.current?.reload();
  }

  async function onDeleteResult(results: PromiseSettledResult<void>[], isCurrent: boolean) {
    if (isCurrent) {
      if (reportDeleteResult(results)) await reload();
    } else if (results.some(result => result.status === 'fulfilled')) {
      await actionRef.current?.reload();
    }
  }

  function onLoad(rows: T[]) {
    // 工具栏刷新也可能移除或更新已勾选的行，批量操作只能使用本次返回的数据。
    setSelectedRows(selected => {
      if (!selected.length) return selected;
      const ids = new Set(selected.map(row => row.id));
      return rows.filter(row => ids.has(row.id) && !isDisabled?.(row));
    });

    // 删除或编辑后，当前筛选下的末页可能已不存在。翻页会触发 ProTable 重新请求。
    const action = actionRef.current;
    const current = action?.pageInfo?.current ?? 1;
    if (!rows.length && current > 1) action?.setPageInfo?.({ current: current - 1 });
  }

  return {
    selectedRows,
    reload,
    onDeleteResult,
    tableProps: {
      actionRef,
      onLoad,
      onSubmit: clearSelection,
      onReset: clearSelection,
      onChange() {
        clearSelection();
        // 小窗口滚动的是整个列表，antd 默认只重置表体内部的滚动位置。
        const action = actionRef.current;
        if (action?.nativeElement?.scrollTop) action.scrollTo?.({ index: 0 });
      },
      rowSelection: {
        selectedRowKeys: selectedRows.map(row => row.id),
        getCheckboxProps: (row: T) => ({ disabled: isDisabled?.(row) }),
        onChange: (_keys: Key[], rows: T[]) => setSelectedRows(rows)
      }
    }
  };
}
