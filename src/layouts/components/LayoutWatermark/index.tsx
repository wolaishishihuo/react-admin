import { Watermark } from 'antd';
import type { ReactNode } from 'react';

import { useGlobalStore, useUserStore } from '@/stores';

interface LayoutWatermarkProps {
  /** 受水印包裹的布局内容 */
  children: ReactNode;
}

const APP_TITLE = import.meta.env.VITE_GLOB_APP_TITLE || 'React Admin';

const LayoutWatermark = (props: LayoutWatermarkProps) => {
  const { children } = props;
  const watermark = useGlobalStore(state => state.watermark);
  const userName = useUserStore(state => state.userInfo.name);

  // 只切换覆盖层，避免更换父节点时卸载整个工作区。保留固定尺寸，防止空内容生成零尺寸画布。
  return (
    <div className='watermark-content relative'>
      {children}
      {watermark && (
        <Watermark
          zIndex={1001}
          inherit={false}
          width={120}
          height={64}
          content={userName ? [APP_TITLE, userName] : [APP_TITLE]}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
        />
      )}
    </div>
  );
};

export default LayoutWatermark;
