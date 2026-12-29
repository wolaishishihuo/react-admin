import { describe, expect, it } from 'vitest';

import type { RouteObjectType } from '@/routers/interface';
import { findMenuBranch, getFlatMenuList, getShowMenuList } from '@/utils';

const sampleMenus: RouteObjectType[] = [
  {
    path: '/home/index',
    meta: { title: '首页' }
  },
  {
    path: '/ops',
    meta: { title: '运维中心' },
    children: [
      {
        path: '/audit',
        meta: { title: '审计管理' },
        children: [
          {
            path: '/system/log',
            meta: { title: '操作日志' }
          },
          {
            path: '/system/logDetail',
            meta: { title: '日志详情', isHide: true }
          }
        ]
      }
    ]
  },
  {
    path: '/system',
    meta: { title: '系统管理' },
    children: [
      {
        path: '/system/accountManage',
        meta: { title: '账号管理' }
      }
    ]
  }
];

describe('menu projections', () => {
  it('keeps hidden routes in order while filtering entire hidden branches from navigation', () => {
    const menus = [...sampleMenus, { path: '/hidden', meta: { isHide: true }, children: [{ path: '/child' }] }];
    const original = structuredClone(menus);
    const shown = getShowMenuList(menus);
    expect(getFlatMenuList(menus).map(item => item.path)).toEqual([
      '/home/index',
      '/ops',
      '/audit',
      '/system/log',
      '/system/logDetail',
      '/system',
      '/system/accountManage',
      '/hidden',
      '/child'
    ]);
    expect(getFlatMenuList(shown).map(item => item.path)).toEqual([
      '/home/index',
      '/ops',
      '/audit',
      '/system/log',
      '/system',
      '/system/accountManage'
    ]);
    expect(menus).toEqual(original);
  });
});

describe('findMenuBranch', () => {
  it('ignores pathless wrappers so a promoted directory stays active in split layouts', () => {
    const wrapped = [{ children: sampleMenus }];
    expect(findMenuBranch(wrapped, '/system/log').map(item => item.path)).toEqual(['/ops', '/audit', '/system/log']);
  });

  it('finds full ancestor chain for non-prefix multi-level menus without relying on meta.key', () => {
    const branch = findMenuBranch(sampleMenus, '/system/log');
    expect(branch.map(item => item.path)).toEqual(['/ops', '/audit', '/system/log']);
  });

  it('finds hidden child menus inside authMenuList so sidebars stay visible', () => {
    const branch = findMenuBranch(sampleMenus, '/system/logDetail');
    expect(branch.map(item => item.path)).toEqual(['/ops', '/audit', '/system/logDetail']);
  });

  it('falls back to first path segment for unlisted dynamic sub-routes', () => {
    const branch = findMenuBranch(sampleMenus, '/system/custom/123');
    expect(branch.map(item => item.path)).toEqual(['/system']);
  });

  it('returns empty array when neither exact path nor top segment matches', () => {
    expect(findMenuBranch(sampleMenus, '/unknown/page')).toEqual([]);
  });
});
