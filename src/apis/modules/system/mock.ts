import type {
  AccountItem,
  MenuItem,
  ReqCreateAccount,
  ReqCreateMenu,
  ReqCreateRole,
  ReqMenuList,
  ReqUpdateAccount,
  ReqUpdateRole,
  RoleItem
} from '@/apis/interface';
import authMenuList from '@/assets/json/authMenuList.json';
import { RouteObjectType } from '@/routers/interface';

import { resolveMenuGrants } from './menuGrants';

const USER_MENU_IDS = ['home', 'system', 'accountManage', 'roleManage'];

function formatTime(date = new Date()) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function convertRouteToMenu(routes: RouteObjectType[], parentId = ''): MenuItem[] {
  return routes.map((item, index) => {
    const id = item.meta?.key || item.path || `${parentId}-${index}`;
    const children = item.children?.length ? convertRouteToMenu(item.children, id) : undefined;
    return {
      id,
      parentId,
      title: item.meta?.title || '',
      path: item.path || '',
      icon: item.meta?.icon || '',
      type: children?.length ? 'directory' : 'menu',
      redirect: item.redirect,
      element: typeof item.element === 'string' ? item.element : undefined,
      isLink: item.meta?.isLink || '',
      isHide: !!item.meta?.isHide,
      isFull: !!item.meta?.isFull,
      isAffix: !!item.meta?.isAffix,
      isKeepAlive: !!item.meta?.isKeepAlive,
      status: 1,
      sort: index + 1,
      children
    };
  });
}

function createSeedMenus() {
  return convertRouteToMenu(authMenuList.data as RouteObjectType[]);
}

function createSeedRoles(): RoleItem[] {
  return [
    {
      id: '1',
      roleName: '超级管理员',
      roleCode: 'admin',
      status: 1,
      remark: '拥有系统全部菜单权限',
      menuIds: resolveMenuGrants(menuList, 'all').menuIds,
      createTime: '2024-01-01 10:00:00'
    },
    {
      id: '2',
      roleName: '普通用户',
      roleCode: 'user',
      status: 1,
      remark: '可访问首页与账号、角色管理',
      menuIds: USER_MENU_IDS,
      createTime: '2024-03-12 09:30:00'
    },
    {
      id: '3',
      roleName: '访客',
      roleCode: 'guest',
      status: 1,
      remark: '仅可访问首页',
      menuIds: ['home'],
      createTime: '2024-06-20 14:00:00'
    }
  ];
}

function createSeedAccounts(): AccountItem[] {
  return [
    {
      id: '1',
      username: 'admin',
      nickName: '管理员',
      gender: 1,
      phone: '18888888888',
      email: 'admin@example.com',
      roleIds: ['1'],
      status: 1,
      remark: '系统内置超级管理员',
      createTime: '2024-01-01 10:00:00'
    },
    {
      id: '2',
      username: 'user',
      nickName: '普通用户',
      gender: 2,
      phone: '16666666666',
      email: 'user@example.com',
      roleIds: ['2'],
      status: 1,
      remark: '系统内置普通用户',
      createTime: '2024-03-12 09:30:00'
    },
    {
      id: '3',
      username: 'guest',
      nickName: '访客',
      gender: 1,
      phone: '15555555555',
      email: 'guest@example.com',
      roleIds: ['3'],
      status: 1,
      remark: '只读访客',
      createTime: '2024-06-20 14:20:00'
    },
    {
      id: '4',
      username: 'linda',
      nickName: '林黛',
      gender: 2,
      phone: '13700001111',
      email: 'linda@example.com',
      roleIds: ['2'],
      status: 1,
      remark: '',
      createTime: '2025-02-18 11:06:00'
    },
    {
      id: '5',
      username: 'tom',
      nickName: '汤姆',
      gender: 1,
      phone: '13700002222',
      email: 'tom@example.com',
      roleIds: ['3'],
      status: 0,
      remark: '已停用',
      createTime: '2025-08-03 16:40:00'
    }
  ];
}

const menuList: MenuItem[] = createSeedMenus();
let roleList: RoleItem[] = createSeedRoles();
let accountList: AccountItem[] = createSeedAccounts();
// 同一毫秒内创建的记录也要有独立的 ID。
let nextId = 1;

function findMenu(id: string, tree = menuList): MenuItem | undefined {
  for (const item of tree) {
    if (item.id === id) return item;
    if (item.children) {
      const found = findMenu(id, item.children);
      if (found) return found;
    }
  }
}

function syncRoleMenus(previousParentId?: string) {
  roleList = roleList.map(role => {
    // 最后一个子项移走或删除后，原上级不能从半选目录变成已授权叶子。
    const ids = role.menuIds.filter(id => id !== previousParentId);
    const { menuIds } = resolveMenuGrants(menuList, role.roleCode === 'admin' ? 'all' : ids);
    return { ...role, menuIds };
  });
}

export function getMenuTree() {
  return menuList;
}

export function matchStatus(value: number, status?: number | string) {
  return status === undefined || status === '' ? true : value === Number(status);
}

export function filterMenuTree(tree: MenuItem[], params: ReqMenuList = {}): MenuItem[] {
  const { title, status } = params;
  const filterStatus = status !== undefined && status !== '';
  if (!title && !filterStatus) return tree;

  const result: MenuItem[] = [];
  for (const item of tree) {
    const matches = (!title || item.title.includes(title)) && matchStatus(item.status, status);
    // 仅按名称查找时沿用目录命中后展示整棵子树的行为。
    if (matches && !filterStatus) {
      result.push(item);
      continue;
    }
    const children = item.children && filterMenuTree(item.children, params);
    if (matches || children?.length) result.push({ ...item, children: children?.length ? children : undefined });
  }
  return result;
}

function clearIncompatibleFields(menu: MenuItem) {
  if (menu.type === 'directory') delete menu.element;
  else {
    delete menu.redirect;
    delete menu.children;
  }
}

function getTargetList(parentId: string, current?: MenuItem): MenuItem[] {
  if (!parentId) return menuList;
  const parent = findMenu(parentId);
  if (!parent || (current && findMenu(parentId, [current]))) {
    throw new RangeError('上级菜单无效，请重新选择');
  }
  parent.type = 'directory';
  clearIncompatibleFields(parent);
  parent.children ??= [];
  return parent.children;
}

function removeMenuFromTree(list: MenuItem[], id: string): MenuItem | undefined {
  const index = list.findIndex(item => item.id === id);
  if (index !== -1) return list.splice(index, 1)[0];
  for (const item of list) {
    const removed = item.children && removeMenuFromTree(item.children, id);
    if (removed) return removed;
  }
}

export function createMenu(record: ReqCreateMenu) {
  let id = record.id;
  if (id && findMenu(id)) throw new RangeError('菜单 ID 已存在');
  while (!id || findMenu(id)) id = `menu_${nextId++}`;
  const menu: MenuItem = { ...record, parentId: record.parentId || '', id, children: undefined };
  clearIncompatibleFields(menu);
  getTargetList(menu.parentId).push(menu);
  syncRoleMenus();
  return menu;
}

export function updateMenu(record: MenuItem) {
  const current = findMenu(record.id);
  if (!current) throw new RangeError('菜单已不存在，请刷新后重试');
  if (record.type === 'menu' && current.children?.length) {
    throw new RangeError('请先移走或删除子菜单，再将目录改为菜单');
  }
  const parentId = record.parentId || '';
  if (current.parentId !== parentId) {
    // 校验目标后才移除原节点，避免上级已删除或选择子节点时丢失整棵子树。
    const target = getTargetList(parentId, current);
    removeMenuFromTree(menuList, record.id);
    target.push(current);
    syncRoleMenus(current.parentId);
  }
  Object.assign(current, record, { parentId, children: current.children });
  clearIncompatibleFields(current);
}

export function deleteMenu(id: string) {
  const menu = removeMenuFromTree(menuList, id);
  if (!menu) return false;
  syncRoleMenus(menu.parentId);
  return true;
}

export function getRoles() {
  return roleList;
}

export function getAccounts() {
  return accountList;
}

function roleFields(record: ReqCreateRole, id?: string) {
  const roleCode = record.roleCode.trim();
  if (!roleCode) throw new RangeError('角色标识不能为空');
  if (roleList.some(item => item.id !== id && item.roleCode === roleCode)) throw new RangeError('角色标识已存在');
  const { menuIds } = resolveMenuGrants(menuList, roleCode === 'admin' ? 'all' : record.menuIds);
  if (roleCode !== 'admin') {
    if (record.menuIds.some(key => !findMenu(key))) throw new RangeError('所选菜单已不存在，请重新选择菜单权限');
    if (!menuIds.length) throw new RangeError('请选择菜单权限');
  }
  return { ...record, roleCode, menuIds };
}

export function createRole(record: ReqCreateRole) {
  const role: RoleItem = { ...roleFields(record), id: `role_${nextId++}`, createTime: formatTime() };
  roleList = [role, ...roleList];
  return role;
}

export function updateRole(record: ReqUpdateRole) {
  const index = roleList.findIndex(item => item.id === record.id);
  if (index < 0) throw new RangeError('角色已不存在，请刷新后重试');
  const patch = 'roleCode' in record ? roleFields(record, record.id) : { status: record.status };
  roleList[index] = { ...roleList[index], ...patch };
}

export function deleteRole(id: string) {
  if (accountList.some(account => account.roleIds.includes(id))) throw new RangeError('角色已分配给账号，请先解除关联');
  roleList = roleList.filter(item => item.id !== id);
}

function accountFields(record: Omit<ReqCreateAccount, 'password'>, id?: string) {
  const username = record.username.trim();
  if (!username) throw new RangeError('用户名不能为空');
  if (accountList.some(item => item.id !== id && item.username === username)) throw new RangeError('用户名已存在');
  const available = new Set(roleList.map(role => role.id));
  if (record.roleIds.some(key => !available.has(key))) throw new RangeError('所选角色已不存在，请重新选择角色');
  return { ...record, username };
}

export function createAccount({ password: _password, ...record }: ReqCreateAccount) {
  const account: AccountItem = { ...accountFields(record), id: `user_${nextId++}`, createTime: formatTime() };
  accountList = [account, ...accountList];
  return account;
}

export function updateAccount(record: ReqUpdateAccount) {
  const index = accountList.findIndex(item => item.id === record.id);
  if (index < 0) throw new RangeError('账号已不存在，请刷新后重试');
  const patch = 'username' in record ? accountFields(record, record.id) : { status: record.status };
  accountList[index] = { ...accountList[index], ...patch };
}

export function deleteAccount(id: string) {
  accountList = accountList.filter(item => item.id !== id);
}
