import type { ProColumns } from '@ant-design/pro-components';
import { Button, Space, Switch, Tag } from 'antd';

import { RoleItem } from '@/apis/interface';
import AuthButton from '@/components/AuthButton';
import { Icon } from '@/components/Icon';

import { ROLE_PERMS, BUILTIN_ROLE_CODES, STATUS_ENUM } from '../../constants';
import type { TableStatus } from '../../useTableStatus';

interface RoleColumnHandlers {
  status: TableStatus<RoleItem>;
  onEdit: (record: RoleItem) => void;
  onDelete: (rows: RoleItem[]) => void;
}

export function getRoleColumns(handlers: RoleColumnHandlers): ProColumns<RoleItem>[] {
  const { status, onEdit, onDelete } = handlers;

  return [
    { title: '角色名称', dataIndex: 'roleName', width: 160, ellipsis: true },
    { title: '角色标识', dataIndex: 'roleCode', width: 140, copyable: true },
    {
      title: '状态',
      dataIndex: 'status',
      width: 100,
      valueEnum: STATUS_ENUM,
      render: (_, record) => <Switch {...status.switchProps(record, BUILTIN_ROLE_CODES.includes(record.roleCode))} />
    },
    {
      title: '菜单权限',
      dataIndex: 'menuIds',
      width: 120,
      search: false,
      render: (_, record) => <Tag color='blue'>{record.menuIds.length} 项</Tag>
    },
    { title: '备注', dataIndex: 'remark', ellipsis: true, search: false },
    { title: '创建时间', dataIndex: 'createTime', width: 180, search: false },
    {
      title: '操作',
      key: 'option',
      width: 160,
      fixed: 'right',
      search: false,
      render: (_, record) => (
        <Space>
          <AuthButton authority={ROLE_PERMS.UPDATE}>
            <Button
              type='link'
              size='small'
              icon={<Icon className='text-14px' icon='ri:edit-line' />}
              {...status.editProps(record, onEdit)}
            >
              编辑
            </Button>
          </AuthButton>
          <AuthButton authority={ROLE_PERMS.DELETE}>
            <Button
              type='link'
              size='small'
              danger
              icon={<Icon className='text-14px' icon='ri:delete-bin-line' />}
              disabled={BUILTIN_ROLE_CODES.includes(record.roleCode)}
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
