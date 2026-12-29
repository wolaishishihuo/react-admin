import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';

import { Icon } from '@/components/Icon';

afterEach(cleanup);

it('renders static page and menu icons synchronously', () => {
  const { container } = render(
    <>
      <Icon icon='ri:user-line' />
      <Icon icon='ri:home-smile-2-line' />
    </>
  );
  expect(container.querySelectorAll('svg')).toHaveLength(2);
});

it('resolves dynamic names offline and keeps the current icon when props change', async () => {
  const { container, rerender } = render(<Icon icon='ri:24-hours-fill' />);
  rerender(<Icon icon='ri:4k-line' className='menu-icon' />);
  await waitFor(() => expect(container.querySelector('svg.menu-icon')).toBeInTheDocument());
  const current = container.innerHTML;
  rerender(<Icon icon='ri:24-hours-fill' className='menu-icon' />);
  expect(container.querySelector('svg')).toBeInTheDocument();
  expect(container.innerHTML).not.toBe(current);
  rerender(<Icon icon='' />);
  expect(container).toBeEmptyDOMElement();
  rerender(<Icon icon='ri:4k-line' />);
  expect(container.querySelector('svg')).toBeInTheDocument();
});
