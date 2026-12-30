import { ProTable } from '@ant-design/pro-components';
import { Button } from 'antd';
import { useState } from 'react';

import { ReqCreateRole, ReqRoleList, RoleItem } from '@/apis/interface';
import { fetchGetRoleList, useDeleteRolesMutation, useSaveRoleMutation } from '@/apis/modules/system';
import AuthButton from '@/components/AuthButton';
import { Icon } from '@/components/Icon';
import { pagination } from '@/config/proTable';
import useAuthButton from '@/hooks/useAuthButton';
import { message } from '@/hooks/useMessage';
import { formatDataForProTable } from '@/utils';

import { ROLE_PERMS, BUILTIN_ROLE_CODES } from '../constants';
import { reportDeleteResult } from '../deleteResult';
import { usePageConfirm } from '../usePageConfirm';
import { useTableSelection } from '../useTableSelection';
import { useTableStatus } from '../useTableStatus';
import RoleFormModal from './components/RoleFormModal';
import { getRoleColumns } from './config/columns';

const RoleManage = () => {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<RoleItem | null>(null);
  const { selectedRows, reload, tableProps } = useTableSelection<RoleItem>();
  const { hasPerm } = useAuthButton();
  const confirm = usePageConfirm();
  const { mutateAsync: saveRole } = useSaveRoleMutation();
  const { mutateAsync: deleteRoles } = useDeleteRolesMutation();
  const status = useTableStatus<RoleItem>(
    hasPerm(ROLE_PERMS.UPDATE),
    (record, status) => saveRole({ id: record.id, status }),
    reload
  );

  function openModal(record?: RoleItem) {
    setCurrent(record ?? null);
    setOpen(true);
  }

  async function handleSubmit(values: ReqCreateRole) {
    if (!hasPerm(current ? ROLE_PERMS.UPDATE : ROLE_PERMS.CREATE)) return;
    await saveRole(current ? { ...current, ...values } : values);
    setOpen(false);
    message.success(current ? '编辑角色成功' : '新增角色成功');
    status.reloadAfterSave(current?.id, values.status);
  }

  function handleDelete(rows: RoleItem[]) {
    if (!hasPerm(ROLE_PERMS.DELETE)) return;
    const builtin = rows.some(row => BUILTIN_ROLE_CODES.includes(row.roleCode));
    if (builtin) {
      message.warning('系统内置角色不可删除');
      return;
    }
    confirm(
      `确认删除角色 ${rows.map(row => `「${row.roleName}」`).join('、')} ？`,
      () => deleteRoles(rows.map(row => row.id)),
      async results => {
        if (reportDeleteResult(results)) await reload();
      }
    );
  }

  async function requestRoles(params: ReqRoleList) {
    return formatDataForProTable(await fetchGetRoleList(params));
  }

  const columns = getRoleColumns({
    status,
    onEdit: openModal,
    onDelete: handleDelete
  });

  return (
    <>
      <ProTable<RoleItem>
        className='ant-pro-table-scroll'
        columns={columns}
        {...tableProps}
        onLoad={rows => {
          status.onLoad();
          tableProps.onLoad(rows);
        }}
        onRequestError={status.onRequestError}
        bordered
        cardBordered
        rowKey='id'
        scroll={{ x: 1100, y: '100%' }}
        search={{ labelWidth: 'auto' }}
        form={{ name: 'role-manage-search' }}
        pagination={pagination}
        request={requestRoles}
        toolBarRender={() => [
          <AuthButton key='add' authority={ROLE_PERMS.CREATE}>
            <Button type='primary' icon={<Icon icon='ri:add-line' />} onClick={() => openModal()}>
              新增角色
            </Button>
          </AuthButton>,
          <AuthButton key='delete' authority={ROLE_PERMS.DELETE}>
            <Button
              danger
              disabled={!selectedRows.length}
              icon={<Icon icon='ri:delete-bin-line' />}
              onClick={() => handleDelete(selectedRows)}
            >
              批量删除
            </Button>
          </AuthButton>
        ]}
      />
      <RoleFormModal open={open} current={current} onSubmit={handleSubmit} onCancel={() => setOpen(false)} />
    </>
  );
};

export default RoleManage;
