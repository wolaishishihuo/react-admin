import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';

import SwitchDark from '@/components/SwitchDark';
import { modal } from '@/hooks/useMessage';
import AvatarIcon from '@/layouts/components/Header/components/AvatarIcon';
import CollapseIcon from '@/layouts/components/Header/components/CollapseIcon';
import DarkModeToggle from '@/layouts/components/Header/components/DarkModeToggle';
import Fullscreen from '@/layouts/components/Header/components/Fullscreen';
import ThemeSetting from '@/layouts/components/Header/components/ThemeSetting';
import { SidebarProvider } from '@/layouts/Sidebar';
import { useGlobalStore } from '@/stores';

vi.mock('@/hooks/useMessage', () => ({ modal: { confirm: vi.fn() } }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  useGlobalStore.setState(useGlobalStore.getInitialState());
});

it('reaches the sidebar, fullscreen and settings controls by keyboard', async () => {
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }));
  const user = userEvent.setup();
  render(
    <SidebarProvider>
      <CollapseIcon />
      <Fullscreen />
      <ThemeSetting />
    </SidebarProvider>
  );

  await user.tab();
  expect(screen.getByRole('button', { name: '折叠侧边栏' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: '展开侧边栏' })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('button', { name: '进入全屏' })).toHaveFocus();
  await user.tab();
  expect(screen.getByRole('button', { name: '主题设置' })).toHaveFocus();
  await user.keyboard(' ');
  expect(useGlobalStore.getState().themeDrawerVisible).toBe(true);
});

it.each([
  ['header', <DarkModeToggle />],
  ['login', <SwitchDark />]
] as const)('names the %s theme button after its next action', async (_, control) => {
  const user = userEvent.setup();
  render(control);
  await user.tab();
  expect(screen.getByRole('button', { name: '切换到深色模式' })).toHaveFocus();
  await user.keyboard(' ');
  expect(screen.getByRole('button', { name: '切换到浅色模式' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(useGlobalStore.getState().isDark).toBe(false);
});

it('dismisses the user menu on Escape and opens logout confirmation once on Enter', async () => {
  vi.stubGlobal('matchMedia', () => Object.assign(new EventTarget(), { matches: false }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  // antd 仅把实际可见的菜单项作为焦点目标。
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 100, 32));
  const user = userEvent.setup();
  render(
    <MemoryRouter>
      <AvatarIcon />
    </MemoryRouter>
  );
  const trigger = screen.getByRole('button', { name: '用户菜单' });
  await user.tab();
  expect(trigger).toHaveFocus();
  await user.keyboard('{Enter}');
  const logout = () => screen.getByRole('menuitem', { name: '退出登录' });
  await waitFor(() => expect(logout()).toHaveFocus());
  fireEvent.keyDown(logout(), { key: 'Escape', keyCode: 27 });
  expect(trigger).toHaveFocus();
  expect(modal.confirm).not.toHaveBeenCalled();
  await user.keyboard(' ');
  await waitFor(() => expect(logout()).toHaveFocus());
  expect(fireEvent.keyDown(logout(), { key: 'Enter', keyCode: 13 })).toBe(false);
  expect(modal.confirm).toHaveBeenCalledOnce();
});
