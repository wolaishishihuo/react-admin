import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';

import LayoutIndex from '@/layouts';
import { useGlobalStore } from '@/stores';

vi.mock('@/layouts/components/Header/ToolBarRight', () => ({ default: () => null }));
vi.mock('@/layouts/components/Menu', () => ({ default: () => null }));
vi.mock('@/layouts/components/ThemeDrawer', () => ({ default: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderLayout(width: number, isCollapse = false) {
  const media = Object.assign(new EventTarget(), { matches: width < 1200 });
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => media)
  );
  useGlobalStore.setState({ layout: 'vertical', isCollapse, watermark: false, tabs: false });
  const router = createMemoryRouter([{ path: '*', element: <LayoutIndex /> }]);
  onTestFinished(() => router.dispose());
  const { container } = render(
    <div id='root'>
      <RouterProvider router={router} />
    </div>
  );
  expect(window.matchMedia).toHaveBeenCalledWith('(width < 1200px)');

  function resize(next: number) {
    act(() => {
      window.dispatchEvent(new Event('resize'));
      const narrow = next < 1200;
      if (media.matches === narrow) return;
      media.matches = narrow;
      media.dispatchEvent(new Event('change'));
    });
  }

  return {
    sidebar: () => container.querySelector('aside'),
    toggle: () => fireEvent.click(container.querySelector('.collapsed')!),
    resize
  };
}

it('starts collapsed on narrow screens and keeps manual changes within the same breakpoint', () => {
  const { sidebar, toggle, resize } = renderLayout(1024);
  expect(sidebar()).toHaveClass('ant-layout-sider-collapsed');
  expect(useGlobalStore.getState().isCollapse).toBe(false);
  toggle();
  resize(1100);
  expect(sidebar()).not.toHaveClass('ant-layout-sider-collapsed');
  act(() => useGlobalStore.setState({ layout: 'classic', menuSplit: false }));
  expect(sidebar()).not.toHaveClass('ant-layout-sider-collapsed');
});

it('keeps the desktop preference across resizing and temporary narrow-screen overrides', () => {
  const { sidebar, toggle, resize } = renderLayout(1440);
  toggle();
  resize(1430);
  expect(sidebar()).toHaveClass('ant-layout-sider-collapsed');
  resize(1199);
  toggle();
  expect(sidebar()).not.toHaveClass('ant-layout-sider-collapsed');
  resize(1200);
  expect(sidebar()).toHaveClass('ant-layout-sider-collapsed');
});

it('does not overwrite another window’s saved sidebar preference when opening the drawer or maximizing', () => {
  const { toggle } = renderLayout(1024);
  const key = useGlobalStore.persist.getOptions().name!;
  const saved = JSON.stringify({ version: 1, state: { isCollapse: true } });
  localStorage.setItem(key, saved);
  const { setGlobalState } = useGlobalStore.getState();
  act(() => setGlobalState('themeDrawerVisible', true));
  toggle();
  act(() => {
    setGlobalState('themeDrawerVisible', false);
    setGlobalState('maximize', true);
    setGlobalState('maximize', false);
  });
  expect(localStorage.getItem(key)).toBe(saved);
});

it('respects a saved desktop preference and auto-collapses only when crossing below 1200px', () => {
  const { sidebar, toggle, resize } = renderLayout(1200, true);
  expect(sidebar()).toHaveClass('ant-layout-sider-collapsed');
  toggle();
  expect(sidebar()).not.toHaveClass('ant-layout-sider-collapsed');
  resize(1199);
  expect(sidebar()).toHaveClass('ant-layout-sider-collapsed');
  resize(1200);
  expect(sidebar()).not.toHaveClass('ant-layout-sider-collapsed');
});
