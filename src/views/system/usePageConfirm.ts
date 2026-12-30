import { useLayoutEffect, useRef } from 'react';

import { message, modal } from '@/hooks/useMessage';

export function usePageConfirm() {
  const dialogRef = useRef<ReturnType<typeof modal.confirm> | null>(null);

  useLayoutEffect(() => {
    // App 持有确认框，页面卸载或被 Activity 隐藏时不会自动关闭。
    return () => {
      const dialog = dialogRef.current;
      dialogRef.current = null;
      dialog?.destroy();
    };
  }, []);

  return function confirm<T>(
    content: string,
    submit: () => Promise<T>,
    onResult: (result: T, isCurrent: boolean) => void | Promise<void>
  ) {
    if (dialogRef.current) return;
    const dialog = modal.confirm({
      title: '温馨提示',
      content,
      okText: '确认',
      cancelText: '取消',
      onOk: async () => {
        if (dialogRef.current !== dialog) return;
        dialog.update({ keyboard: false, cancelButtonProps: { disabled: true } });
        try {
          const result = await submit();
          // 切回页面后才完成的写入仍要刷新列表，提示和勾选只归原确认框。
          await onResult(result, dialogRef.current === dialog);
        } catch (error) {
          if (dialogRef.current !== dialog) return;
          if (error instanceof RangeError) message.warning(error.message);
          else if (import.meta.env.DEV) console.error(error);
        }
      },
      afterClose: () => {
        if (dialogRef.current === dialog) dialogRef.current = null;
      }
    });
    dialogRef.current = dialog;
  };
}
