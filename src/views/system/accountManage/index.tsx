import type { ActionType } from '@ant-design/pro-components';
import { ProTable } from '@ant-design/pro-components';
import { Button } from 'antd';
import { useRef, useState } from 'react';

import { AccountItem, ReqAccountList } from '@/apis/interface';
import {
  fetchCreateAccount,
  fetchDeleteAccount,
  fetchGetAccountList,
  fetchResetAccountPassword,
  fetchUpdateAccount,
  useRoleOptionsQuery
} from '@/apis/modules/system';
import AuthButton from '@/components/AuthButton';
import { Icon } from '@/components/Icon';
import { pagination } from '@/config/proTable';
import useAuthButton from '@/hooks/useAuthButton';
import { message, modal } from '@/hooks/useMessage';
import { formatDataForProTable } from '@/utils';

import { ACCOUNT_PERMS, BUILTIN_USERNAMES } from '../constants';
import { reportDeleteResult } from '../deleteResult';
import AccountFormModal, { AccountFormValues } from './components/AccountFormModal';
import { getAccountColumns } from './config/columns';

const AccountManage = () => {
  const actionRef = useRef<ActionType>(undefined);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<AccountItem | null>(null);
  const [selectedRows, setSelectedRows] = useState<AccountItem[]>([]);
  const { hasPerm } = useAuthButton();
  const { data: roles = [] } = useRoleOptionsQuery();

  function reload() {
    setSelectedRows([]);
    return actionRef.current?.reload();
  }

  function openModal(record?: AccountItem) {
    setCurrent(record ?? null);
    setOpen(true);
  }

  async function handleSubmit(values: AccountFormValues) {
    if (!hasPerm(current ? ACCOUNT_PERMS.UPDATE : ACCOUNT_PERMS.CREATE)) return;
    const { password, ...fields } = values;
    const payload = { ...fields, remark: fields.remark || '' };
    if (current) await fetchUpdateAccount({ ...current, ...payload });
    else if (password) await fetchCreateAccount({ ...payload, password });
    else return;
    setOpen(false);
    message.success(current ? '编辑账号成功' : '新增账号成功');
    reload();
  }

  function handleDelete(rows: AccountItem[]) {
    if (!hasPerm(ACCOUNT_PERMS.DELETE)) return;
    const builtin = rows.some(row => BUILTIN_USERNAMES.includes(row.username));
    if (builtin) {
      message.warning('系统内置账号不可删除');
      return;
    }
    modal.confirm({
      title: '温馨提示',
      content: `确认删除账号 ${rows.map(row => `「${row.username}」`).join('、')} ？`,
      okText: '确认',
      cancelText: '取消',
      onOk: async () => {
        const results = await Promise.allSettled(rows.map(row => fetchDeleteAccount(row.id)));
        if (reportDeleteResult(results)) await reload();
      }
    });
  }

  function handleResetPassword(record: AccountItem) {
    if (!hasPerm(ACCOUNT_PERMS.RESET)) return;
    modal.confirm({
      title: '温馨提示',
      content: `确认将「${record.username}」的密码重置为 123456 ？`,
      okText: '确认',
      cancelText: '取消',
      onOk: async () => {
        const exists = await fetchResetAccountPassword(record.id);
        if (!exists) {
          message.warning('账号已不存在，请刷新后重试');
          return;
        }
        message.success('密码已重置为 123456');
      }
    });
  }

  async function handleToggleStatus(record: AccountItem, checked: boolean) {
    if (!hasPerm(ACCOUNT_PERMS.UPDATE)) return;
    await fetchUpdateAccount({ ...record, status: checked ? 1 : 0 });
    await reload();
  }

  async function requestAccounts(params: ReqAccountList) {
    return formatDataForProTable(await fetchGetAccountList(params));
  }

  const columns = getAccountColumns({
    roleNames: new Map(roles.map(role => [role.value, role.label])),
    canUpdate: hasPerm(ACCOUNT_PERMS.UPDATE),
    onEdit: openModal,
    onResetPassword: handleResetPassword,
    onDelete: handleDelete,
    onToggleStatus: handleToggleStatus
  });

  return (
    <>
      <ProTable<AccountItem>
        className='ant-pro-table-scroll'
        columns={columns}
        actionRef={actionRef}
        bordered
        cardBordered
        rowKey='id'
        scroll={{ x: 1400, y: '100%' }}
        search={{ labelWidth: 'auto' }}
        form={{ name: 'account-manage-search' }}
        pagination={pagination}
        rowSelection={{
          selectedRowKeys: selectedRows.map(row => row.id),
          onChange: (_, rows) => setSelectedRows(rows)
        }}
        request={requestAccounts}
        toolBarRender={() => [
          <AuthButton key='add' authority={ACCOUNT_PERMS.CREATE}>
            <Button type='primary' icon={<Icon icon='ri:add-line' />} onClick={() => openModal()}>
              新增账号
            </Button>
          </AuthButton>,
          <AuthButton key='delete' authority={ACCOUNT_PERMS.DELETE}>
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
      <AccountFormModal open={open} current={current} onSubmit={handleSubmit} onCancel={() => setOpen(false)} />
    </>
  );
};

export default AccountManage;
