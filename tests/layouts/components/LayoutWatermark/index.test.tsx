import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import LayoutWatermark from '@/layouts/components/LayoutWatermark';
import { useGlobalStore } from '@/stores';

afterEach(cleanup);

it('keeps the workspace draft and focus when the watermark is toggled off and on', () => {
  // jsdom 没有 Canvas，保留真实的 antd Watermark 容器。
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  useGlobalStore.setState({ watermark: true });
  render(
    <LayoutWatermark>
      <input aria-label='草稿' />
    </LayoutWatermark>
  );
  const draft = screen.getByRole('textbox');
  draft.focus();
  fireEvent.change(draft, { target: { value: '未保存' } });

  for (const watermark of [false, true]) {
    act(() => useGlobalStore.setState({ watermark }));
    expect(screen.getByRole('textbox')).toHaveValue('未保存');
    expect(draft).toHaveFocus();
  }
});
