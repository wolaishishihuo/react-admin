import type { ProColumns } from '@ant-design/pro-components';
import { Button, Space, Switch, Tag } from 'antd';

import { AccountItem } from '@/apis/interface';
import AuthButton from '@/components/AuthButton';
import { Icon } from '@/components/Icon';

import { ACCOUNT_PERMS, BUILTIN_USERNAMES, STATUS_ENUM } from '../../constants';
import type { TableStatus } from '../../useTableStatus';

interface AccountColumnHandlers {
  status: TableStatus<AccountItem>;
  roleNames: Map<string, string>;
  onEdit: (record: AccountItem) => void;
  onResetPassword: (record: AccountItem) => void;
  onDelete: (rows: AccountItem[]) => void;
}

export function getAccountColumns(handlers: AccountColumnHandlers): ProColumns<AccountItem>[] {
  const { status, roleNames, onEdit, onResetPassword, onDelete } = handlers;

  return [
    { title: '用户名', dataIndex: 'username', width: 140, copyable: true },
    { title: '昵称', dataIndex: 'nickName', width: 140 },
    {
      title: '性别',
      dataIndex: 'gender',
      width: 90,
      valueEnum: {
        1: { text: '男' },
        2: { text: '女' }
      }
    },
    { title: '手机号', dataIndex: 'phone', width: 140, search: false },
    { title: '邮箱', dataIndex: 'email', width: 200, ellipsis: true, search: false },
    {
      title: '角色',
      dataIndex: 'roleIds',
      width: 200,
      search: false,
      render: (_, record) => {
        if (!record.roleIds.length) return <Tag>未分配</Tag>;
        return record.roleIds.map(id => (
          <Tag key={id} color='blue'>
            {roleNames.get(id) || id}
          </Tag>
        ));
      }
    },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      valueEnum: STATUS_ENUM,
      render: (_, record) => <Switch {...status.switchProps(record, BUILTIN_USERNAMES.includes(record.username))} />
    },
    { title: '创建时间', dataIndex: 'createTime', width: 180, search: false },
    {
      title: '操作',
      key: 'option',
      width: 240,
      fixed: 'right',
      search: false,
      render: (_, record) => (
        <Space>
          <AuthButton authority={ACCOUNT_PERMS.UPDATE}>
            <Button
              type='link'
              size='small'
              icon={<Icon className='text-14px' icon='ri:edit-line' />}
              {...status.editProps(record, onEdit)}
            >
              编辑
            </Button>
          </AuthButton>
          <AuthButton authority={ACCOUNT_PERMS.RESET}>
            <Button
              type='link'
              size='small'
              icon={<Icon className='text-14px' icon='ri:loop-left-line' />}
              onClick={() => onResetPassword(record)}
            >
              重置密码
            </Button>
          </AuthButton>
          <AuthButton authority={ACCOUNT_PERMS.DELETE}>
            <Button
              type='link'
              size='small'
              danger
              icon={<Icon className='text-14px' icon='ri:delete-bin-line' />}
              disabled={BUILTIN_USERNAMES.includes(record.username)}
              onClick={() => onDelete([record])}
            >
              删除
            </Button>
          </AuthButton>
        </Space>
      )
    }
  ];
}
