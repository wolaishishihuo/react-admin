import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import type { MenuItem, ReqCreateMenu, ReqCreateRole, ReqUpdateRole, RoleItem } from '@/apis/interface';

import {
  fetchCreateMenu,
  fetchCreateRole,
  fetchDeleteMenu,
  fetchDeleteRole,
  fetchGetMenuOptions,
  fetchGetRoleOptions,
  fetchUpdateMenu,
  fetchUpdateRole
} from './api';
import { SYSTEM_QUERY_KEYS } from './keys';

// 系统管理示例只读写本地内存，离线时无需暂停。真实接口沿用 QueryClient 默认策略。
const networkMode = 'always';

function excludeMenuTree(tree: MenuItem[], id: string): MenuItem[] {
  return tree
    .filter(item => item.id !== id)
    .map(item => (item.children ? { ...item, children: excludeMenuTree(item.children, id) } : item));
}

export function useMenuOptionsQuery(enabled: boolean, excludeId?: string) {
  return useQuery({
    networkMode,
    queryKey: SYSTEM_QUERY_KEYS.MENU_OPTIONS,
    queryFn: ({ signal }) => fetchGetMenuOptions(signal),
    enabled,
    select: excludeId ? tree => excludeMenuTree(tree, excludeId) : undefined
  });
}

export function useMenuMutations() {
  const queryClient = useQueryClient();

  function refreshOptions() {
    return queryClient.invalidateQueries({ queryKey: SYSTEM_QUERY_KEYS.MENU_OPTIONS });
  }

  const { mutateAsync: saveMenu } = useMutation({
    networkMode,
    mutationFn: async (record: ReqCreateMenu) => {
      if (record.id) await fetchUpdateMenu({ ...record, id: record.id });
      else await fetchCreateMenu(record);
    },
    onSuccess: refreshOptions
  });
  const { mutateAsync: deleteMenu } = useMutation({ networkMode, mutationFn: fetchDeleteMenu, onSuccess: refreshOptions });

  return { saveMenu, deleteMenu };
}

export function useRoleOptionsQuery(enabled = true) {
  return useQuery({
    networkMode,
    queryKey: SYSTEM_QUERY_KEYS.ROLE_OPTIONS,
    queryFn: ({ signal }) => fetchGetRoleOptions(signal),
    enabled
  });
}

export function useSaveRoleMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    networkMode,
    mutationFn: (payload: ReqCreateRole | ReqUpdateRole): Promise<RoleItem | void> =>
      'id' in payload ? fetchUpdateRole(payload) : fetchCreateRole(payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: SYSTEM_QUERY_KEYS.ROLE_OPTIONS })
  });
}

export function useDeleteRolesMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    networkMode,
    mutationFn: (ids: string[]) => Promise.allSettled(ids.map(id => fetchDeleteRole(id))),
    onSuccess: async results => {
      if (results.every(result => result.status === 'rejected')) return;
      await queryClient.invalidateQueries({ queryKey: SYSTEM_QUERY_KEYS.ROLE_OPTIONS });
    }
  });
}
