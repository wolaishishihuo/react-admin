/** 启动页在构建时传入前缀，浏览器端读取同一个环境变量。 */
export function getStorageKey(key: string, prefix = import.meta.env.VITE_STORAGE_PREFIX): string {
  return `${prefix?.trim() || 'react-admin'}:${key}`;
}
