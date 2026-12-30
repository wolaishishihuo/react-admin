import { describe, expect, it } from 'vitest';

import { HOME_URL } from '@/config';
import { getLandingPath, getNavigationMenus, resolveMenuPage, resolveTab } from '@/routers/helper/menuRoutes';

const home = { path: HOME_URL, element: '/home/index' };
const roles = { path: '/roles', element: home.element };
const detail = { path: '/roles/:id', element: roles.element, meta: { isHide: true } };

it('uses the configured tab path only for matched static routes and preserves concrete parameters', () => {
  const strict = { ...roles, caseSensitive: true };
  expect(resolveTab([strict], '/ROLES')).toBeUndefined();
  expect(resolveTab([strict], '/roles/')?.path).toBe('/roles');
  expect(resolveTab([{ ...roles, path: 'roles' }], '/roles')?.path).toBe('/roles');
  expect(resolveTab([{ ...roles, path: '/docs/100%' }], '/docs/100%25')?.path).toBe('/docs/100%25');
  expect(resolveTab([detail], '/roles/Ab%2BC?x=1')?.path).toBe('/roles/Ab%2BC?x=1');
  expect(resolveTab([{ ...roles, path: '/files/*' }], '/files/Ab/C')?.path).toBe('/files/Ab/C');
});

describe('visible navigation', () => {
  it('accepts a configured home alias and ignores a blank external link', () => {
    const alias = { ...home, path: '/HOME/INDEX/' };
    expect(getLandingPath(getNavigationMenus([alias]))).toBe(alias.path);
    expect(resolveMenuPage([alias], HOME_URL)?.menu).toBe(alias);
    const menus = [{ ...home, meta: { isLink: ' ' } }, roles];
    expect(getLandingPath(getNavigationMenus(menus))).toBe(HOME_URL);
    expect(resolveMenuPage(menus, HOME_URL)?.path).toBe(HOME_URL);
  });

  it('prefers an explicit redirect and falls back to the first usable descendant when it is hidden', () => {
    const group = {
      path: '/group',
      redirect: '/roles?from=group',
      children: [
        { path: '/empty' },
        {
          path: '/archive',
          children: [{ ...roles, path: '/old', meta: { isHide: true } }, { path: '/unknown', element: '/gone/index' }, home]
        },
        roles
      ]
    };
    const [visible] = getNavigationMenus([group]);
    expect(visible.target).toEqual({ to: '/roles?from=group' });
    expect(visible.children?.map(item => item.path)).toEqual(['/archive', '/roles']);
    expect(getNavigationMenus([{ ...group, redirect: '/old' }])[0].target).toEqual({ to: HOME_URL });
    expect(group.children).toHaveLength(3);
  });

  it('ignores broken links and placeholders, and keeps a usable child of a pathless group', () => {
    const external = { path: '/docs', meta: { title: '文档', isLink: 'https://example.org/docs' } };
    const visible = getNavigationMenus([
      { path: '/bad', meta: { isLink: 'invalid' } },
      { path: '/loop', redirect: '/loop' },
      { ...detail, meta: {} },
      { children: [external, roles] }
    ]);
    expect(visible).toMatchObject([
      { path: '/docs', target: { href: external.meta.isLink } },
      { path: '/roles', meta: { title: '/roles' }, target: { to: '/roles' } }
    ]);
  });

  it('uses the same destination at login when an explicit redirect supplies a detail ID', () => {
    const visible = getNavigationMenus([
      { path: '/reports', redirect: '/roles/42?view=report' },
      { ...detail, meta: {} }
    ]);
    expect(visible).toHaveLength(1);
    expect(getLandingPath(visible)).toBe('/roles/42?view=report');
  });
});

describe('login destination', () => {
  it('restores an authorized detail with search and hash but never selects a hidden or parameterized default', () => {
    const from = '/roles/42?x=1#name';
    expect(resolveMenuPage([roles, home, detail], from)?.path).toBe(from);
    expect(getLandingPath(getNavigationMenus([roles, home]))).toBe(HOME_URL);
    const hiddenFolder = { path: '/system', meta: { isHide: true }, children: [roles] };
    expect(getLandingPath(getNavigationMenus([hiddenFolder, detail, { ...detail, meta: {} }]))).toBe('/403');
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
    expect(getLandingPath(getNavigationMenus(invalid))).toBe('/403');
    expect(getLandingPath(getNavigationMenus([...invalid, { path: '/system', redirect: roles.path }, roles]))).toBe(roles.path);
  });

  it('does not invent a home permission from a parameterized route or fall back to login', () => {
    const dynamic = { ...roles, path: '/:group/:id' };
    expect(getLandingPath(getNavigationMenus([dynamic, roles]))).toBe(roles.path);
    expect(getLandingPath(getNavigationMenus([dynamic, { ...home, path: '/LOGIN/' }]))).toBe('/403');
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
