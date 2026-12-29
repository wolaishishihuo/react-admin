import { useLockFn } from 'ahooks';
import { Switch } from 'antd';
import { useState } from 'react';

interface StatusSwitchProps {
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => Promise<void>;
}

const StatusSwitch = (props: StatusSwitchProps) => {
  const { checked, disabled, onChange } = props;
  const [loading, setLoading] = useState(false);
  const toggle = useLockFn(async (next: boolean) => {
    setLoading(true);
    try {
      await onChange(next);
    } catch (error) {
      // 请求层已提示，保留列表的原状态以便重试。
      if (import.meta.env.DEV) console.error(error);
    } finally {
      setLoading(false);
    }
  });

  return <Switch disabled={disabled} loading={loading} checked={checked} onChange={toggle} />;
};

export default StatusSwitch;
