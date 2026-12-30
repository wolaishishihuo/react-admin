import { useMap, useSet } from 'ahooks';
import { useState } from 'react';

import type { EnableStatus } from '@/apis/interface';
import { message } from '@/hooks/useMessage';

interface StatusRow {
  id: string;
  status: EnableStatus;
}

export type TableStatus<T extends StatusRow> = ReturnType<typeof useTableStatus<T>>;

export function useTableStatus<T extends StatusRow>(
  canUpdate: boolean,
  save: (row: T, status: EnableStatus) => Promise<unknown>,
  reload: () => void
) {
  const [saving, writes] = useSet<string>();
  const [confirmed, changes] = useMap<string, EnableStatus>();
  const [reloadFailed, setReloadFailed] = useState(false);

  function pending(id: string) {
    return saving.has(id) || (confirmed.has(id) && !reloadFailed);
  }

  async function toggle(row: T, checked: boolean) {
    if (!canUpdate || pending(row.id)) return;
    const status = checked ? 1 : 0;
    writes.add(row.id);
    try {
      await save(row, status);
      changes.set(row.id, status);
      setReloadFailed(false);
      // ProTable 会合并或取消连续刷新，只有 onLoad 能确认新数据已到达。
      reload();
    } catch (error) {
      if (error instanceof RangeError) message.warning(error.message);
      else if (import.meta.env.DEV) console.error(error);
    } finally {
      writes.remove(row.id);
    }
  }

  function switchProps(row: T, disabled = false) {
    return {
      disabled: disabled || !canUpdate,
      loading: pending(row.id),
      checked: (confirmed.get(row.id) ?? row.status) === 1,
      onChange: (checked: boolean) => toggle(row, checked)
    };
  }

  function editProps(row: T, onEdit: (row: T) => void) {
    return {
      disabled: pending(row.id),
      // 刷新失败时用已写入的状态打开表单，避免旧行覆盖成功的切换。
      onClick: () => onEdit({ ...row, status: confirmed.get(row.id) ?? row.status })
    };
  }

  return {
    switchProps,
    editProps,
    onLoad: changes.reset,
    onRequestError: () => setReloadFailed(true)
  };
}
