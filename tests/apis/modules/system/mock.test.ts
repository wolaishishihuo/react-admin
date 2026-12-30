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
    it('rejects edits and status changes to an account that has already been deleted', () => {
      const account = mock.getAccounts().find(item => item.username === 'tom')!;
      mock.deleteAccount(account.id);
      expect(() => mock.updateAccount(account)).toThrow('账号已不存在');
      expect(() => mock.updateAccount({ id: account.id, status: 1 })).toThrow('账号已不存在');
    });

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

    it('normalizes usernames and rejects blank or duplicate values without rejecting the same account', () => {
      const linda = mock.getAccounts().find(item => item.username === 'linda')!;
      const draft = { ...linda, password: 'example' };
      expect(() => mock.createAccount({ ...draft, username: ' admin ' })).toThrow('用户名已存在');
      expect(() => mock.createAccount({ ...draft, username: '  ' })).toThrow('用户名不能为空');
      expect(() => mock.updateAccount({ ...linda, username: ' user ' })).toThrow('用户名已存在');
      mock.updateAccount({ ...linda, username: ' linda ', nickName: '改名' });
      expect(mock.getAccounts().find(item => item.id === linda.id)).toMatchObject({ username: 'linda', nickName: '改名' });
      expect(mock.createAccount({ ...draft, username: ' amy ' }).username).toBe('amy');
    });

    it('does not restore a deleted role from a cached account', () => {
      const account = mock.getAccounts().find(item => item.username === 'linda')!;
      for (const item of mock.getAccounts().filter(item => item.roleIds.includes('2'))) {
        mock.updateAccount({ ...item, roleIds: ['3'] });
      }
      mock.deleteRole('2');
      mock.updateAccount({ id: account.id, status: 0 });
      expect(() => mock.updateAccount(account)).toThrow('角色');
      expect(mock.getAccounts().find(item => item.id === account.id)).toMatchObject({ roleIds: ['3'], status: 0 });
    });
  });

  describe('roles', () => {
    it('rebuilds only the ancestors of granted leaves after moves and deletion', () => {
      const grants = () => mock.getRoles().find(role => role.roleCode === 'user')!.menuIds;
      const system = mock.getMenuTree().find(menu => menu.id === 'system')!;
      const [account, role] = system.children!;
      const target = mock.createMenu({ ...system, id: undefined, title: '其他目录', path: '/other', redirect: undefined });
      mock.createMenu({ ...account, id: undefined, parentId: target.id, title: '未授权菜单', path: '/other/page' });

      mock.updateMenu({ ...account, parentId: target.id });
      expect(grants()).toEqual(['home', 'system', 'roleManage', target.id, 'accountManage']);
      mock.updateMenu({ ...role, parentId: target.id });
      expect(grants()).toEqual(['home', target.id, 'accountManage', 'roleManage']);
      mock.deleteMenu(target.id);
      expect(grants()).toEqual(['home']);
    });

    it('never turns a former parent into a grant when the last child leaves', () => {
      const system = mock.getMenuTree().find(menu => menu.id === 'system')!;
      const grants = () => mock.getRoles().find(role => role.roleCode === 'user')!.menuIds;
      mock.deleteMenu('menuManage');
      mock.deleteMenu('roleManage');
      mock.updateMenu({ ...system.children![0], parentId: '' });
      expect(grants()).toEqual(['home', 'accountManage']);
      mock.updateMenu({ ...system, type: 'menu', element: '/system/index' });
      expect(grants()).toEqual(['home', 'accountManage']);
    });

    it('does not grant new descendants or restore an old grant when the child is removed', () => {
      const guest = () => mock.getRoles().find(role => role.roleCode === 'guest')!;
      const original = guest();
      const home = mock.getMenuTree()[0];
      const child = mock.createMenu({ ...home, id: 'child', parentId: home.id });
      expect(guest().menuIds).toEqual([]);
      expect(() => mock.updateRole(original)).toThrow('菜单权限');
      mock.updateRole({ ...guest(), menuIds: [child.id] });
      expect(guest().menuIds).toEqual(['home', 'child']);
      mock.deleteMenu(child.id);
      expect(guest().menuIds).toEqual([]);
    });

    it('keeps sibling grants but drops a half-checked directory when its last granted child is removed', () => {
      const grants = () => mock.getRoles().find(item => item.roleCode === 'user')!.menuIds;
      mock.deleteMenu('accountManage');
      expect(grants()).toEqual(['home', 'system', 'roleManage']);
      mock.deleteMenu('roleManage');
      expect(grants()).toEqual(['home']);
      expect(mock.getRoles().find(item => item.roleCode === 'admin')!.menuIds).toContain('menuManage');
    });

    it('keeps rapid creations independent and refuses to save a deleted role', () => {
      vi.spyOn(Date, 'now').mockReturnValue(100);
      const fields = { roleName: '新角色', menuIds: ['home'], status: 1 as const, remark: '' };
      const a = mock.createRole({ ...fields, roleCode: 'one' });
      const b = mock.createRole({ ...fields, roleCode: 'two' });
      expect(a.id).not.toBe(b.id);
      mock.deleteRole(a.id);
      expect(mock.getRoles()).toContainEqual(b);
      expect(() => mock.updateRole(a)).toThrow('角色已不存在');
    });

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

    it('normalizes unique role codes and prevents a second admin role on create or edit', () => {
      const guest = mock.getRoles().find(item => item.roleCode === 'guest')!;
      expect(() => mock.createRole({ ...guest, roleCode: ' user ' })).toThrow('角色标识已存在');
      expect(() => mock.updateRole({ ...guest, roleCode: ' admin ' })).toThrow('角色标识已存在');
      expect(() => mock.updateRole({ ...guest, roleCode: ' ' })).toThrow('角色标识不能为空');
      mock.updateRole({ ...guest, roleCode: ' guest ', roleName: '访客组' });
      expect(mock.getRoles().find(item => item.id === guest.id)).toMatchObject({ roleCode: 'guest', roleName: '访客组' });
      expect(mock.createRole({ ...guest, roleCode: ' ops ' }).roleCode).toBe('ops');
    });

    it('removes only the deleted menu subtree from grants, including across later status updates', () => {
      const user = mock.getRoles().find(item => item.roleCode === 'user')!;
      const guest = mock.getRoles().find(item => item.roleCode === 'guest')!;
      mock.deleteMenu('system');
      expect(mock.getRoles().find(item => item.id === user.id)?.menuIds).toEqual(['home']);
      expect(mock.getRoles().find(item => item.id === guest.id)).toEqual(guest);
      mock.updateRole({ id: user.id, status: 0 });
      expect(() => mock.updateRole(user)).toThrow('菜单');
      expect(mock.getRoles().find(item => item.id === user.id)).toMatchObject({ menuIds: ['home'], status: 0 });
      mock.deleteMenu('home');
      expect(mock.getRoles().find(item => item.id === guest.id)?.menuIds).toEqual([]);
    });
  });

  describe('menus', () => {
    it('creates only the new directory when the input comes from an existing row', () => {
      const [, system] = mock.getMenuTree();
      const original = mock.getRoles().find(role => role.roleCode === 'user')!.menuIds;
      const copy = mock.createMenu({ ...system, id: undefined, path: '/copy' });
      expect(copy.children).toBeUndefined();
      expect(system.children).toHaveLength(3);
      expect(mock.getRoles().find(role => role.roleCode === 'user')!.menuIds).toEqual(original);
    });

    it('keeps generated menu IDs distinct from existing menu keys', () => {
      const home = mock.getMenuTree().find(menu => menu.id === 'home')!;
      const existing = mock.createMenu({ ...home, id: 'menu_1', path: '/first' });
      expect(() => mock.createMenu(existing)).toThrow('菜单 ID 已存在');
      const created = mock.createMenu({ ...home, id: undefined, path: '/second' });
      expect(created.id).not.toBe(existing.id);
      mock.deleteMenu(created.id);
      expect(mock.getMenuTree()).toContain(existing);
    });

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
      expect(home?.element).toBeUndefined();
      expect(home?.children?.some(item => item.id === created.id)).toBe(true);
    });

    it('clears the previous type fields on both explicit and implicit conversions', () => {
      const [home, system] = mock.getMenuTree();
      mock.updateMenu({ ...home, type: 'directory', redirect: '/system' });
      expect(home.element).toBeUndefined();
      mock.updateMenu({ ...home, type: 'menu', element: '/home/index' });
      expect(home.redirect).toBeUndefined();
      mock.updateMenu({ ...system, parentId: home.id });
      expect(home.type).toBe('directory');
      expect(home.element).toBeUndefined();
      expect(system.children).toHaveLength(3);
      expect(mock.getRoles().find(role => role.roleCode === 'guest')!.menuIds).toEqual([]);
    });

    it('rejects converting a filtered directory before promoting or moving anything', () => {
      const [home, system] = mock.getMenuTree();
      for (const child of system.children!) mock.updateMenu({ ...child, status: 0 });
      const filtered = mock.filterMenuTree(mock.getMenuTree(), { status: 1 }).find(menu => menu.id === 'system')!;
      expect(filtered.children).toBeUndefined();
      const snapshot = structuredClone(mock.getMenuTree());
      expect(() => mock.updateMenu({ ...filtered, parentId: home.id, type: 'menu' })).toThrow('子菜单');
      expect(mock.getMenuTree()).toEqual(snapshot);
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
