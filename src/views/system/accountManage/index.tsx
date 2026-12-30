import { ProTable } from '@ant-design/pro-components';
import { Button } from 'antd';
import { useState } from 'react';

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
import { message } from '@/hooks/useMessage';
import { formatDataForProTable } from '@/utils';

import { ACCOUNT_PERMS, BUILTIN_USERNAMES } from '../constants';
import { reportDeleteResult } from '../deleteResult';
import { usePageConfirm } from '../usePageConfirm';
import { useTableSelection } from '../useTableSelection';
import { useTableStatus } from '../useTableStatus';
import AccountFormModal, { AccountFormValues } from './components/AccountFormModal';
import { getAccountColumns } from './config/columns';

const AccountManage = () => {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState<AccountItem | null>(null);
  const { selectedRows, reload, tableProps } = useTableSelection<AccountItem>();
  const { hasPerm } = useAuthButton();
  const confirm = usePageConfirm();
  const { data: roles = [] } = useRoleOptionsQuery();
  const status = useTableStatus<AccountItem>(
    hasPerm(ACCOUNT_PERMS.UPDATE),
    (record, status) => fetchUpdateAccount({ id: record.id, status }),
    reload
  );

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
    status.reloadAfterSave(current?.id, values.status);
  }

  function handleDelete(rows: AccountItem[]) {
    if (!hasPerm(ACCOUNT_PERMS.DELETE)) return;
    const builtin = rows.some(row => BUILTIN_USERNAMES.includes(row.username));
    if (builtin) {
      message.warning('系统内置账号不可删除');
      return;
    }
    confirm(
      `确认删除账号 ${rows.map(row => `「${row.username}」`).join('、')} ？`,
      () => Promise.allSettled(rows.map(row => fetchDeleteAccount(row.id))),
      async results => {
        if (reportDeleteResult(results)) await reload();
      }
    );
  }

  function handleResetPassword(record: AccountItem) {
    if (!hasPerm(ACCOUNT_PERMS.RESET)) return;
    confirm(
      `确认将「${record.username}」的密码重置为 123456 ？`,
      () => fetchResetAccountPassword(record.id),
      exists => {
        if (!exists) {
          message.warning('账号已不存在，请刷新后重试');
          return;
        }
        message.success('密码已重置为 123456');
      }
    );
  }

  async function requestAccounts(params: ReqAccountList) {
    return formatDataForProTable(await fetchGetAccountList(params));
  }

  const columns = getAccountColumns({
    roleNames: new Map(roles.map(role => [role.value, role.label])),
    status,
    onEdit: openModal,
    onResetPassword: handleResetPassword,
    onDelete: handleDelete
  });

  return (
    <>
      <ProTable<AccountItem>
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
        scroll={{ x: 1400, y: '100%' }}
        search={{ labelWidth: 'auto' }}
        form={{ name: 'account-manage-search' }}
        pagination={pagination}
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
