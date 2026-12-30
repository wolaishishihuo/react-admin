import type { ActionType } from '@ant-design/pro-components';
import { ProTable } from '@ant-design/pro-components';
import { Button } from 'antd';
import { type Key, useRef, useState } from 'react';

import { MenuItem, ReqCreateMenu, ReqMenuList } from '@/apis/interface';
import { fetchGetMenuList, useMenuMutations } from '@/apis/modules/system';
import AuthButton from '@/components/AuthButton';
import { Icon } from '@/components/Icon';
import useAuthButton from '@/hooks/useAuthButton';
import { message } from '@/hooks/useMessage';
import { formatDataForProTable } from '@/utils';

import { MENU_PERMS } from '../constants';
import { usePageConfirm } from '../usePageConfirm';
import { useTableStatus } from '../useTableStatus';
import MenuFormModal from './components/MenuFormModal';
import { getMenuColumns } from './config/columns';

const defaultFormValues: Partial<MenuItem> = {
  type: 'menu',
  status: 1,
  sort: 1,
  isHide: false,
  isFull: false,
  isAffix: false,
  isKeepAlive: true,
  isLink: '',
  parentId: ''
};

function getParentIds(rows: MenuItem[]): string[] {
  return rows.flatMap(row => (row.children?.length ? [row.id, ...getParentIds(row.children)] : []));
}

const MenuManage = () => {
  const actionRef = useRef<ActionType>(undefined);
  const [open, setOpen] = useState(false);
  const [initialValues, setInitialValues] = useState<Partial<MenuItem>>(defaultFormValues);
  const [expandedRowKeys, setExpandedRowKeys] = useState<readonly Key[]>([]);
  const expandOnLoad = useRef(true);
  const { hasPerm } = useAuthButton();
  const confirm = usePageConfirm();
  const { saveMenu, deleteMenu } = useMenuMutations();
  const status = useTableStatus<MenuItem>(
    hasPerm(MENU_PERMS.UPDATE),
    (record, status) => saveMenu({ ...record, status }),
    () => actionRef.current?.reload()
  );

  function resetExpansion() {
    // 重复重置时 ProTable 可能不发请求，保留当前展开状态直到新数据到达。
    expandOnLoad.current = true;
  }

  function handleLoad(rows: MenuItem[]) {
    status.onLoad();
    if (!expandOnLoad.current) return;
    expandOnLoad.current = false;
    setExpandedRowKeys(getParentIds(rows));
  }

  function openModal(record?: Partial<MenuItem>) {
    setInitialValues({ ...defaultFormValues, ...record });
    setOpen(true);
  }

  async function handleSubmit(values: ReqCreateMenu) {
    const { id } = initialValues;
    if (!hasPerm(id ? MENU_PERMS.UPDATE : MENU_PERMS.CREATE)) return;
    await saveMenu({ ...values, id });
    if (values.parentId) {
      setExpandedRowKeys(keys => (keys.includes(values.parentId) ? keys : [...keys, values.parentId]));
    }
    setOpen(false);
    message.success(id ? '编辑菜单成功' : '新增菜单成功');
    status.reloadAfterSave(id, values.status);
  }

  function handleDelete(record: MenuItem) {
    if (!hasPerm(MENU_PERMS.DELETE)) return;
    confirm(
      `确认删除「${record.title}」？如有子菜单，将一并删除。`,
      () => deleteMenu(record.id),
      async (_, isCurrent) => {
        if (isCurrent) message.success('删除成功');
        await actionRef.current?.reload();
      }
    );
  }

  async function requestMenus(params: ReqMenuList) {
    return formatDataForProTable(await fetchGetMenuList(params));
  }

  const columns = getMenuColumns({
    status,
    onAddChild: record => openModal({ parentId: record.id }),
    onEdit: openModal,
    onDelete: handleDelete
  });

  return (
    <>
      <ProTable<MenuItem>
        className='ant-pro-table-scroll'
        columns={columns}
        actionRef={actionRef}
        bordered
        cardBordered
        rowKey='id'
        pagination={false}
        scroll={{ x: 1400, y: '100%' }}
        search={{ labelWidth: 'auto' }}
        form={{ name: 'menu-manage-search' }}
        expandable={{ expandedRowKeys, onExpandedRowsChange: setExpandedRowKeys }}
        onSubmit={resetExpansion}
        onReset={resetExpansion}
        onLoad={handleLoad}
        onRequestError={status.onRequestError}
        request={requestMenus}
        toolBarRender={() => [
          <AuthButton key='add' authority={MENU_PERMS.CREATE}>
            <Button type='primary' icon={<Icon icon='ri:add-line' />} onClick={() => openModal()}>
              新增菜单
            </Button>
          </AuthButton>
        ]}
      />
      <MenuFormModal open={open} initialValues={initialValues} onSubmit={handleSubmit} onCancel={() => setOpen(false)} />
    </>
  );
};

export default MenuManage;
