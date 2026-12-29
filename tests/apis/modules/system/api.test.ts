import { describe, expect, it } from 'vitest';

import { fetchGetAccountList, fetchGetMenuList, fetchGetRoleList, fetchResetAccountPassword } from '@/apis/modules/system';
import { formatDataForProTable } from '@/utils';

describe('system mock api', () => {
  it('returns a ResPage that ProTable can consume', async () => {
    const page = await fetchGetAccountList({ current: 2, pageSize: 2, username: '' });

    expect(page.current).toBe(2);
    expect(page.pageSize).toBe(2);
    expect(page.total).toBe(5);
    expect(page.list).toHaveLength(2);
    expect(page.list[0].username).toBe('guest');

    const table = formatDataForProTable(page);
    expect(table).toEqual({
      success: true,
      data: page.list,
      total: 5
    });
  });

  it('filters accounts by username and status', async () => {
    const page = await fetchGetAccountList({ current: 1, pageSize: 10, username: 'tom', status: 0 });
    expect(page.total).toBe(1);
    expect(page.list[0].username).toBe('tom');
  });

  it('combines form fields and treats cleared filters as unset', async () => {
    const accounts = await fetchGetAccountList({ nickName: '林', gender: '2', status: '1' });
    expect(accounts.list.map(item => item.username)).toEqual(['linda']);
    expect((await fetchGetAccountList({ gender: '', status: '' })).total).toBe(5);
    const roles = await fetchGetRoleList({ roleName: '普通', roleCode: 'user', status: '1' });
    expect(roles.list.map(item => item.roleCode)).toEqual(['user']);
    expect((await fetchGetRoleList({ roleCode: 'user', status: 0 })).total).toBe(0);
  });

  it('applies the menu status filter including a string zero, then resets it', async () => {
    expect((await fetchGetMenuList({ status: '0' })).list).toEqual([]);
    const reset = await fetchGetMenuList({ status: '' });
    expect(reset.list.map(item => item.id)).toContain('system');
    expect(reset).toEqual(await fetchGetMenuList({}));
  });

  it('checks the selected account still exists before reporting a password reset', async () => {
    await expect(fetchResetAccountPassword('5')).resolves.toBe(true);
    await expect(fetchResetAccountPassword('missing')).resolves.toBe(false);
  });
});
