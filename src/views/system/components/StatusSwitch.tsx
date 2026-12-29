import { useLockFn } from 'ahooks';
import { Switch } from 'antd';
import { useState } from 'react';

import { message } from '@/hooks/useMessage';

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
      if (error instanceof RangeError) message.warning(error.message);
      else if (import.meta.env.DEV) console.error(error);
    } finally {
      setLoading(false);
    }
  });

  return <Switch disabled={disabled} loading={loading} checked={checked} onChange={toggle} />;
};

export default StatusSwitch;
