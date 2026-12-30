import type { HTMLAttributes } from 'react';

import { Icon } from '@/components/Icon';

interface IconButtonProps extends HTMLAttributes<HTMLButtonElement> {
  'aria-label': string;
  /** Remix Icon 名，如 `ri:search-line` */
  icon: string;
}

const IconButton = (props: IconButtonProps) => {
  const { icon, className = '', children, ...rest } = props;

  return (
    <button type='button' className={`icon-btn ${className}`.trim()} {...rest}>
      <Icon icon={icon} />
      {children}
    </button>
  );
};

export default IconButton;
