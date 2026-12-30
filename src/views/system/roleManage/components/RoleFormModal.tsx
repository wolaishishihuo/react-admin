import { Button, Col, Spin, Form, Input, Modal, Row, Switch, Tree } from 'antd';
import { useEffect } from 'react';

import { MenuItem, ReqCreateRole, RoleItem } from '@/apis/interface';
import { resolveMenuGrants, useMenuOptionsQuery } from '@/apis/modules/system';

import { BUILTIN_ROLE_CODES } from '../../constants';
import { useModalSubmit, enableStatusSwitchProps, formModalClassName, formModalStyles, formModalWidth } from '../../formModal';

interface RoleFormModalProps {
  open: boolean;
  current: RoleItem | null;
  onSubmit: (values: ReqCreateRole) => Promise<void>;
  onCancel: () => void;
}

const emptyRole: ReqCreateRole = { roleName: '', roleCode: '', status: 1, menuIds: [], remark: '' };

const RoleFormModal = (props: RoleFormModalProps) => {
  const { open, current, onSubmit, onCancel } = props;
  const [form] = Form.useForm<ReqCreateRole>();
  const { data: menus, isLoading, isError, refetch } = useMenuOptionsQuery(open);
  const isBuiltin = !!current && BUILTIN_ROLE_CODES.includes(current.roleCode);
  // 等菜单树加载后再初始化权限草稿，避免半选目录在子项移走后变成授权叶子。
  const { menuIds: initialMenuIds, ...initialValues } = current ?? emptyRole;

  const submitProps = useModalSubmit(form, handleSubmit, onCancel);

  function checkedLeaves(ids: string[] = []) {
    return resolveMenuGrants(menus ?? [], isBuiltin ? 'all' : ids).checkedKeys;
  }

  function handleSubmit(values: ReqCreateRole) {
    const { menuIds } = resolveMenuGrants(menus ?? [], isBuiltin ? 'all' : values.menuIds);
    return onSubmit({ ...values, menuIds });
  }

  useEffect(() => {
    if (open) form.resetFields();
  }, [open, current, form]);

  return (
    <Modal
      title={current ? '编辑角色' : '新增角色'}
      open={open}
      {...submitProps}
      okButtonProps={{ disabled: !menus }}
      width={formModalWidth.role}
      className={formModalClassName}
      destroyOnHidden
      styles={formModalStyles}
    >
      <Form
        form={form}
        name='role-manage-form'
        disabled={submitProps.confirmLoading}
        layout='vertical'
        preserve={false}
        initialValues={initialValues}
      >
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item label='角色名称' name='roleName' rules={[{ required: true, message: '请输入角色名称' }]}>
              <Input placeholder='请输入角色名称' />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item label='角色标识' name='roleCode' rules={[{ required: true, message: '请输入角色标识' }]}>
              <Input placeholder='例如 admin / user' disabled={isBuiltin || submitProps.confirmLoading} />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={16}>
            <Form.Item label='备注' name='remark'>
              <Input.TextArea rows={1} placeholder='请输入备注' />
            </Form.Item>
          </Col>
          <Col span={8}>
            <Form.Item label='状态' name='status' {...enableStatusSwitchProps}>
              <Switch size='small' disabled={isBuiltin || submitProps.confirmLoading} />
            </Form.Item>
          </Col>
        </Row>
        {isLoading && <Spin size='small' />}
        {isError && (
          <Button type='link' onClick={() => refetch()}>
            菜单加载失败，点击重试
          </Button>
        )}
        {menus && (
          <Form.Item
            className='mb-0'
            label='菜单权限'
            name='menuIds'
            initialValue={checkedLeaves(initialMenuIds)}
            extra={isBuiltin && '超级管理员拥有全部菜单权限，无需单独分配。'}
            trigger='onCheck'
            validateTrigger='onCheck'
            getValueProps={ids => ({ checkedKeys: checkedLeaves(ids) })}
            getValueFromEvent={checkedLeaves}
            rules={
              isBuiltin ? [] : [{ required: true, type: 'array', min: 1, transform: checkedLeaves, message: '请选择菜单权限' }]
            }
          >
            <Tree<MenuItem>
              className='system-form-tree'
              checkable
              blockNode
              defaultExpandAll
              disabled={isBuiltin || submitProps.confirmLoading}
              fieldNames={{ key: 'id' }}
              treeData={menus}
            />
          </Form.Item>
        )}
      </Form>
    </Modal>
  );
};

export default RoleFormModal;
