import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App, ConfigProvider } from 'antd';
import { Activity } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import useMessage, { modal } from '@/hooks/useMessage';
import { usePageConfirm } from '@/views/system/usePageConfirm';

import { deferred } from '../../helpers/deferred';

interface PageProps {
  submit: () => Promise<string>;
  onSuccess: (result: string) => void;
}

const Page = (props: PageProps) => {
  const { submit, onSuccess } = props;
  useMessage();
  const confirm = usePageConfirm();
  return <button onClick={() => confirm('删除该记录？', submit, onSuccess)}>删除</button>;
};

function renderPage(submit = vi.fn(async () => 'done')) {
  const onSuccess = vi.fn();
  function tree(mode: 'visible' | 'hidden' | 'unmounted') {
    return (
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          {mode !== 'unmounted' && (
            <Activity mode={mode}>
              <Page submit={submit} onSuccess={onSuccess} />
            </Activity>
          )}
        </App>
      </ConfigProvider>
    );
  }
  const { rerender } = render(tree('visible'));
  const confirm = vi.spyOn(modal, 'confirm');
  fireEvent.click(screen.getByText('删除'));
  return { submit, onSuccess, confirm, show: (mode: Parameters<typeof tree>[0]) => rerender(tree(mode)) };
}

beforeEach(() => {
  const getStyle = window.getComputedStyle;
  vi.spyOn(window, 'getComputedStyle').mockImplementation(el => getStyle(el));
});

afterEach(cleanup);

it('allows a new confirmation after cancelling without submitting', async () => {
  const { submit, onSuccess } = renderPage();
  fireEvent.click(await screen.findByRole('button', { name: /取\s*消/ }));
  await waitFor(() => expect(screen.queryByText('删除该记录？')).not.toBeInTheDocument());
  expect(submit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('删除'));
  fireEvent.click(await screen.findByRole('button', { name: /确\s*认/ }));
  await waitFor(() => expect(onSuccess).toHaveBeenCalledExactlyOnceWith('done'));
});

it.each(['hidden', 'unmounted'] as const)('dismisses only its own confirmation when %s and rejects stale clicks', async mode => {
  const { submit, confirm, show } = renderPage();
  const stale = confirm.mock.calls[0][0];
  act(() => {
    modal.confirm({ content: '其他确认框' });
  });
  expect(await screen.findByText('删除该记录？')).toBeInTheDocument();
  show(mode);
  await waitFor(() => expect(screen.queryByText('删除该记录？')).not.toBeInTheDocument());
  expect(screen.getByText('其他确认框')).toBeInTheDocument();
  await stale.onOk?.();
  expect(submit).not.toHaveBeenCalled();
});

it('does not apply an old result to a reopened page or close its new confirmation', async () => {
  const pending = deferred<string>();
  const { submit, onSuccess, show } = renderPage(vi.fn(async () => 'new').mockReturnValueOnce(pending.promise));
  const ok = await screen.findByRole('button', { name: /确\s*认/ });
  fireEvent.click(ok);
  fireEvent.click(ok);
  expect(submit).toHaveBeenCalledOnce();
  expect(screen.getByRole('button', { name: /取\s*消/ })).toBeDisabled();
  show('hidden');
  show('visible');
  fireEvent.click(screen.getByText('删除'));
  await act(async () => pending.resolve('old'));
  expect(onSuccess).not.toHaveBeenCalled();
  fireEvent.click(await screen.findByRole('button', { name: /确\s*认/ }));
  await waitFor(() => expect(onSuccess).toHaveBeenCalledExactlyOnceWith('new'));
});
