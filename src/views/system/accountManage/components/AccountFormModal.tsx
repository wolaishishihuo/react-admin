import { Button, Col, Form, Input, Modal, Radio, Row, Select, Switch } from 'antd';
import { useEffect } from 'react';

import { AccountItem } from '@/apis/interface';
import { useRoleOptionsQuery } from '@/apis/modules/system';

import { BUILTIN_USERNAMES } from '../../constants';
import { useModalSubmit, enableStatusSwitchProps, formModalClassName, formModalStyles, formModalWidth } from '../../formModal';

export type AccountFormValues = Omit<AccountItem, 'id' | 'createTime'> & { password?: string };

interface AccountFormModalProps {
  open: boolean;
  current: AccountItem | null;
  onSubmit: (values: AccountFormValues) => Promise<void>;
  onCancel: () => void;
}

const emptyAccount: AccountFormValues = {
  username: '',
  nickName: '',
  gender: 1,
  phone: '',
  email: '',
  roleIds: [],
  status: 1,
  remark: '',
  password: '123456'
};

const AccountFormModal = (props: AccountFormModalProps) => {
  const { open, current, onSubmit, onCancel } = props;
  const [form] = Form.useForm<AccountFormValues>();
  const { data: roleOptions, isFetching: loadingRoles, isError, refetch } = useRoleOptionsQuery(open);
  const isBuiltin = !!current && BUILTIN_USERNAMES.includes(current.username);

  const submitProps = useModalSubmit(form, onSubmit, onCancel);

  useEffect(() => {
    if (!open) return;
    form.resetFields();
    form.setFieldsValue(current ?? emptyAccount);
  }, [open, current, form]);

  return (
    <Modal
      title={current ? '编辑账号' : '新增账号'}
      open={open}
      {...submitProps}
      okButtonProps={{ disabled: !roleOptions }}
      width={formModalWidth.account}
      className={formModalClassName}
      destroyOnHidden
      styles={formModalStyles}
    >
      <Form
        form={form}
        name='account-manage-form'
        disabled={submitProps.confirmLoading}
        layout='vertical'
        preserve={false}
        initialValues={emptyAccount}
      >
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item label='用户名' name='username' rules={[{ required: true, message: '请输入用户名' }]}>
              <Input placeholder='请输入用户名' disabled={isBuiltin || submitProps.confirmLoading} />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item label='昵称' name='nickName' rules={[{ required: true, message: '请输入昵称' }]}>
              <Input placeholder='请输入昵称' />
            </Form.Item>
          </Col>
        </Row>
        {current ? null : (
          <Form.Item label='密码' name='password' rules={[{ required: true, message: '请输入密码' }]}>
            <Input.Password placeholder='默认 123456' />
          </Form.Item>
        )}
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item label='手机号' name='phone' rules={[{ required: true, message: '请输入手机号' }]}>
              <Input placeholder='请输入手机号' />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item label='邮箱' name='email' rules={[{ type: 'email', message: '邮箱格式不正确' }]}>
              <Input placeholder='请输入邮箱' />
            </Form.Item>
          </Col>
        </Row>
        <Row gutter={16}>
          <Col span={12}>
            <Form.Item label='性别' name='gender'>
              <Radio.Group
                className='system-form-radios'
                optionType='button'
                options={[
                  { label: '男', value: 1 },
                  { label: '女', value: 2 }
                ]}
              />
            </Form.Item>
          </Col>
          <Col span={12}>
            <Form.Item label='状态' name='status' {...enableStatusSwitchProps}>
              <Switch size='small' disabled={isBuiltin || submitProps.confirmLoading} />
            </Form.Item>
          </Col>
        </Row>
        <Form.Item
          label='角色'
          name='roleIds'
          extra={
            isError && (
              <Button type='link' onClick={() => refetch()}>
                角色加载失败，点击重试
              </Button>
            )
          }
          rules={[{ required: true, type: 'array', min: 1, message: '请选择角色' }]}
        >
          <Select mode='multiple' placeholder='请选择角色' loading={loadingRoles} options={roleOptions} />
        </Form.Item>
        <Form.Item label='备注' name='remark' className='mb-0'>
          <Input.TextArea rows={2} placeholder='请输入备注' />
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default AccountFormModal;
