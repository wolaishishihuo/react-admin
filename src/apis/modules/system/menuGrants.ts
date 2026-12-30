import type { MenuItem } from '@/apis/interface';

/** 目录 ID 可能只是半选，只有勾选的叶子能决定权限，上级按当前层级补齐。 */
export function resolveMenuGrants(menus: MenuItem[], ids: string[] | 'all') {
  const selected = ids === 'all' ? null : new Set(ids);
  const checkedKeys: string[] = [];

  function collect(items: MenuItem[]): string[] {
    return items.flatMap(item => {
      if (item.children?.length) {
        const children = collect(item.children);
        return children.length ? [item.id, ...children] : [];
      }
      if (selected && !selected.has(item.id)) return [];
      checkedKeys.push(item.id);
      return [item.id];
    });
  }

  const menuIds = collect(menus);
  return { menuIds, checkedKeys };
}
