import { Avatar, type MenuProps } from 'antd';
import { useLayoutEffect, useRef } from 'react';
import { useLocation } from 'react-router-dom';

import http, { cancelActiveRequests, clearAuthSession } from '@/apis/http';
import { fetchLogout } from '@/apis/modules/login';
import avatar from '@/assets/images/avatar.png';
import { Icon } from '@/components/Icon';
import { message, modal } from '@/hooks/useMessage';
import MenuButton from '@/layouts/components/MenuButton';
import { useUserStore } from '@/stores';

const AvatarIcon = () => {
  const { key } = useLocation();
  const userName = useUserStore(state => state.userInfo.name);
  const dialog = useRef<ReturnType<typeof modal.confirm> | null>(null);

  useLayoutEffect(() => {
    return () => {
      dialog.current?.destroy();
      dialog.current = null;
    };
  }, [key]);

  function logout() {
    const confirm = modal.confirm({
      title: '温馨提示 🧡',
      icon: <Icon icon='ri:error-warning-line' className='anticon text-22px text-warning' />,
      content: '是否确认退出登录？',
      okText: '确认',
      cancelText: '取消',
      mask: { closable: true },
      onOk: async () => {
        if (dialog.current !== confirm || !http.syncSession()) return;
        cancelActiveRequests();
        const signal = http.sessionSignal;
        try {
          await fetchLogout();
        } catch {
          // 服务端登出失败不阻塞本地会话清理
        }
        if (!signal.aborted && clearAuthSession()) message.success('退出登录成功！');
      },
      afterClose: () => {
        if (dialog.current === confirm) dialog.current = null;
      }
    });
    dialog.current = confirm;
  }

  const items: MenuProps['items'] = [
    ...(userName
      ? [
          {
            key: 'user',
            label: <span className='font-medium'>{userName}</span>,
            disabled: true
          },
          { type: 'divider' as const }
        ]
      : []),
    {
      key: 'logout',
      label: <span className='dropdown-item'>退出登录</span>,
      icon: <Icon className='text-14px' icon='ri:logout-box-r-line' />,
      onClick: logout
    }
  ];

  return (
    <MenuButton items={items} className='avatar' label='用户菜单' placement='bottom' arrow>
      <Avatar size={34} src={avatar} alt={userName || 'avatar'} />
    </MenuButton>
  );
};

export default AvatarIcon;
