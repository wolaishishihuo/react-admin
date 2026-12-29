import { beforeEach, describe, expect, it, vi } from 'vitest';

import authMenuList from '@/assets/json/authMenuList.json';
import { getFlatMenuList } from '@/utils';

let mock: typeof import('@/apis/modules/system/mock');

describe('system mock store', () => {
  beforeEach(async () => {
    vi.resetModules();
    mock = await import('@/apis/modules/system/mock');
  });

  describe('accounts', () => {
    it('seeds builtin admin and user accounts', () => {
      expect(mock.getAccounts().map(item => item.username)).toEqual(['admin', 'user', 'guest', 'linda', 'tom']);
    });

    it('prepends a created account with id and createTime', () => {
      const created = mock.createAccount({
        password: 'example',
        username: 'amy',
        nickName: '艾米',
        gender: 2,
        phone: '13700003333',
        email: 'amy@example.com',
        roleIds: ['2'],
        status: 1,
        remark: ''
      });

      expect(created.id.startsWith('user_')).toBe(true);
      expect(created.createTime).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
      expect(mock.getAccounts()[0]).toEqual(created);
      expect(created).not.toHaveProperty('password');
    });

    it('updates and deletes an account by id', () => {
      mock.updateAccount({ ...mock.getAccounts()[4], status: 1, nickName: '汤姆启用' });
      expect(mock.getAccounts().find(item => item.id === '5')?.nickName).toBe('汤姆启用');

      mock.deleteAccount('5');
      expect(mock.getAccounts().some(item => item.id === '5')).toBe(false);
    });
  });

  describe('roles', () => {
    it('keeps admin menuIds in sync with the full menu tree', () => {
      const before = mock.getRoles().find(item => item.roleCode === 'admin')?.menuIds ?? [];
      expect(before).toEqual(getFlatMenuList(mock.getMenuTree()).map(menu => menu.id));

      mock.createMenu({
        id: 'audit',
        parentId: '',
        title: '审计',
        path: '/audit',
        icon: 'ri:file-list-line',
        type: 'menu',
        isLink: '',
        isHide: false,
        isFull: false,
        isAffix: false,
        isKeepAlive: true,
        status: 1,
        sort: 9
      });

      const after = mock.getRoles().find(item => item.roleCode === 'admin')?.menuIds ?? [];
      expect(after).toContain('audit');
      expect(after.length).toBe(before.length + 1);
    });

    it('creates, updates and deletes a custom role', () => {
      const created = mock.createRole({
        roleName: '运营',
        roleCode: 'ops',
        status: 1,
        remark: '',
        menuIds: ['home']
      });

      expect(created.id.startsWith('role_')).toBe(true);
      expect(mock.getRoles()[0]).toEqual(created);

      mock.updateRole({ ...created, roleName: '运营主管' });
      expect(mock.getRoles().find(item => item.id === created.id)?.roleName).toBe('运营主管');

      mock.deleteRole(created.id);
      expect(mock.getRoles().some(item => item.id === created.id)).toBe(false);
    });
  });

  describe('menus', () => {
    it('builds the tree from authMenuList keys', () => {
      expect(mock.getMenuTree().map(item => item.id)).toEqual(authMenuList.data.map(item => item.meta.key));
      const system = mock.getMenuTree().find(item => item.id === 'system');
      expect(system?.children?.find(item => item.id === 'accountManage')?.title).toBe('账号管理');
      expect(system?.type).toBe('directory');
    });

    it('inserts a child and promotes the parent to directory', () => {
      const created = mock.createMenu({
        parentId: 'home',
        title: '工作台',
        path: '/home/workbench',
        icon: 'ri:dashboard-line',
        type: 'menu',
        isLink: '',
        isHide: false,
        isFull: false,
        isAffix: false,
        isKeepAlive: true,
        status: 1,
        sort: 2
      });

      const home = mock.getMenuTree().find(item => item.id === 'home');
      expect(home?.type).toBe('directory');
      expect(home?.children?.some(item => item.id === created.id)).toBe(true);
    });

    it('moves a menu to a new parent', () => {
      const created = mock.createMenu({
        parentId: 'system',
        title: '字典',
        path: '/system/dict',
        icon: 'ri:book-2-line',
        type: 'menu',
        isLink: '',
        isHide: false,
        isFull: false,
        isAffix: false,
        isKeepAlive: true,
        status: 1,
        sort: 4
      });

      mock.updateMenu({ ...created, parentId: '' });
      expect(mock.getMenuTree().find(item => item.id === created.id)?.parentId).toBe('');
      expect(
        mock
          .getMenuTree()
          .find(item => item.id === 'system')
          ?.children?.some(item => item.id === created.id)
      ).toBe(false);
    });

    it.each(['missing', 'accountManage', 'system'])('retains the original subtree on invalid move to %s', parentId => {
      const snapshot = structuredClone(mock.getMenuTree());
      const system = mock.getMenuTree().find(item => item.id === 'system')!;
      expect(() => mock.updateMenu({ ...system, parentId })).toThrow();
      expect(mock.getMenuTree()).toEqual(snapshot);
    });

    it('deletes a node from the tree', () => {
      mock.deleteMenu('menuManage');
      expect(
        mock
          .getMenuTree()
          .find(item => item.id === 'system')
          ?.children?.some(item => item.id === 'menuManage')
      ).toBe(false);
    });

    it('filters by title and keeps unmatched parents that have hits', () => {
      const filtered = mock.filterMenuTree(mock.getMenuTree(), { title: '账号' });
      expect(filtered.map(item => item.id)).toEqual(['system']);
      expect(filtered[0].children?.map(item => item.id)).toEqual(['accountManage']);
    });

    it('matches title and status on the same node without losing ancestors or changing the source', () => {
      const system = mock.getMenuTree().find(item => item.id === 'system')!;
      const account = system.children![0];
      mock.updateMenu({ ...account, status: 0 });
      const matches = mock.filterMenuTree(mock.getMenuTree(), { status: '0', title: '账号' });
      expect(matches.map(item => item.id)).toEqual(['system']);
      expect(matches[0].children?.map(item => item.id)).toEqual(['accountManage']);
      expect(mock.filterMenuTree(mock.getMenuTree(), { status: 0, title: '角色' })).toEqual([]);
      expect(mock.filterMenuTree(mock.getMenuTree(), { status: 1 })[1].children?.map(item => item.id)).toEqual([
        'roleManage',
        'menuManage'
      ]);
      expect(system.children).toHaveLength(3);
    });

    it('returns the original tree when the keyword is empty', () => {
      expect(mock.filterMenuTree(mock.getMenuTree())).toBe(mock.getMenuTree());
    });
  });
});
