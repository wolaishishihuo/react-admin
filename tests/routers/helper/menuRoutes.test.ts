import { describe, expect, it } from 'vitest';

import { HOME_URL } from '@/config';
import { getLandingPath, resolveMenuPage } from '@/routers/helper/menuRoutes';
import { getShowMenuList } from '@/utils';

const home = { path: HOME_URL, element: '/home/index' };
const roles = { path: '/system/roleManage', element: '/system/roleManage/index' };
const detail = { path: '/roles/:id', element: roles.element, meta: { isHide: true } };

describe('login destination', () => {
  it('restores an authorized detail with search and hash but never selects a hidden or parameterized default', () => {
    const from = '/roles/42?x=1#name';
    expect(resolveMenuPage([roles, home, detail], from)?.path).toBe(from);
    expect(getLandingPath([roles, home])).toBe(HOME_URL);
    const hiddenFolder = { path: '/system', meta: { isHide: true }, children: [roles] };
    expect(getLandingPath(getShowMenuList([hiddenFolder, detail, { ...detail, meta: {} }]))).toBe('/403');
  });

  it.each(['//host', 'https://host', '/%2Fhost', '/roles/%5Ctest', '/roles/%2E%2E', '/roles/%', '/login', '/removed', null])(
    'ignores an invalid or unavailable destination %j',
    from => expect(resolveMenuPage([roles, detail, home], from)).toBeUndefined()
  );

  it('skips external, missing and cyclic routes and follows an accessible directory without home permission', () => {
    const invalid = [
      { ...home, meta: { isLink: 'https://example.com' } },
      { path: '/gone', element: '/gone/index' },
      { path: '/a', redirect: '/b' },
      { path: '/b', redirect: '/a' },
      { path: '/c', redirect: '/missing' },
      detail
    ];
    expect(getLandingPath(getShowMenuList(invalid))).toBe('/403');
    expect(getLandingPath(getShowMenuList([...invalid, { path: '/system', redirect: roles.path }, roles]))).toBe(roles.path);
  });

  it('does not invent a home permission from a parameterized route or fall back to login', () => {
    const dynamic = { ...roles, path: '/:group/:id' };
    expect(getLandingPath([dynamic, roles])).toBe(roles.path);
    expect(getLandingPath([dynamic, { ...home, path: '/LOGIN/' }])).toBe('/403');
    expect(resolveMenuPage([dynamic], '/accounts/7')?.path).toBe('/accounts/7');
  });

  it('keeps the original search and fragment through directory redirects, respecting explicit overrides', () => {
    const directory = { path: '/directory', redirect: '/system' };
    const menus = [directory, { path: '/system', redirect: roles.path }, roles];
    expect(resolveMenuPage(menus, '/directory?x=1#details')?.path).toBe(roles.path + '?x=1#details');
    directory.redirect = '/system?x=2';
    expect(resolveMenuPage(menus, '/directory?x=1#details')?.path).toBe(roles.path + '?x=2#details');
  });
});
