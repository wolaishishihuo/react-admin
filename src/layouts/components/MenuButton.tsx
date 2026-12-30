import { Dropdown, type DropdownProps, type MenuProps } from 'antd';
import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react';

interface MenuButtonProps extends Pick<DropdownProps, 'placement' | 'arrow'> {
  label: string;
  className: string;
  items: MenuProps['items'];
  children: ReactNode;
}

const MenuButton = (props: MenuButtonProps) => {
  const { label, className, items, children, ...dropdown } = props;
  const trigger = useRef<HTMLButtonElement>(null);
  const [focusMenu, setFocusMenu] = useState(false);

  function handleMenuKeyDown(event: KeyboardEvent) {
    if (event.key !== 'Escape' && event.key !== 'Enter') return;
    // 在菜单执行前回焦，弹窗关闭后才能回到触发按钮。避免同一次 Enter 再点击新焦点。
    if (event.key === 'Enter') event.preventDefault();
    trigger.current?.focus({ preventScroll: true });
  }

  return (
    <Dropdown
      {...dropdown}
      trigger={['click']}
      menu={{ items, onKeyDownCapture: handleMenuKeyDown }}
      autoFocus={focusMenu}
      destroyOnHidden
    >
      <button
        ref={trigger}
        type='button'
        className={className}
        aria-label={label}
        aria-haspopup='menu'
        // 在 Dropdown 打开前区分键盘和鼠标，鼠标打开时不预选首项。
        onClickCapture={event => setFocusMenu(event.detail === 0)}
      >
        {children}
      </button>
    </Dropdown>
  );
};

export default MenuButton;
