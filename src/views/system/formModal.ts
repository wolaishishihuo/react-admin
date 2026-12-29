import './form-modal.css';
import { useLockFn } from 'ahooks';
import type { FormInstance } from 'antd';
import { type CSSProperties, useState } from 'react';

import type { EnableStatus } from '@/apis/interface';
import { message } from '@/hooks/useMessage';

export const formModalClassName = 'system-form-modal';

export const formModalWidth = {
  account: 720,
  role: 760,
  menu: 800
} as const;

export const formModalStyles: { body: CSSProperties } = {
  body: { overflow: 'hidden' }
};

/** 启用 / 停用：表里是 1 | 0，开关是 boolean */
export const enableStatusSwitchProps = {
  valuePropName: 'checked' as const,
  getValueFromEvent: (checked: boolean): EnableStatus => (checked ? 1 : 0),
  getValueProps: (value: EnableStatus | undefined) => ({ checked: value === 1 })
};

/** 开关开 = 显示，写入 isHide = false */
export const visibleSwitchProps = {
  valuePropName: 'checked' as const,
  getValueFromEvent: (checked: boolean) => !checked,
  getValueProps: (value: boolean | undefined) => ({ checked: !value })
};

/** 校验和保存共用一次提交锁，避免重复提交或旧请求关闭重新打开的表单。 */
export function useModalSubmit<T>(form: FormInstance<T>, onSubmit: (values: T) => Promise<void>, onCancel: () => void) {
  const [saving, setSaving] = useState(false);
  const onOk = useLockFn(async () => {
    setSaving(true);
    try {
      const values = await form.validateFields();
      await onSubmit(values);
    } catch (error) {
      // Form 展示字段错误，HTTP 层展示请求错误。失败时保持弹窗和草稿。
      if (error instanceof RangeError) message.warning(error.message);
      else if (import.meta.env.DEV && error instanceof Error) console.error(error);
    } finally {
      setSaving(false);
    }
  });

  return {
    confirmLoading: saving,
    cancelButtonProps: { disabled: saving },
    closable: !saving,
    keyboard: !saving,
    mask: { closable: !saving },
    onCancel: saving ? undefined : onCancel,
    onOk
  };
}
