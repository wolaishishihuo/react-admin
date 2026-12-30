import { RouterModeEnum } from '@/constants';

/** 只有站内绝对路径同时作为 History 路由前缀，CDN 地址仅影响资源加载。 */
export function getHistoryBasename() {
  const base = import.meta.env.BASE_URL;
  if (!base.startsWith('/') || base.startsWith('//')) return '/';
  return base.replace(/\/+$/, '') || '/';
}

export function getCurrentRoute() {
  const { pathname, search, hash } = window.location;
  if (import.meta.env.VITE_ROUTER_MODE === RouterModeEnum.HASH) return hash.slice(1) || '/';

  // 过期回跳和路由守卫使用相同的站内地址，按完整路径段去掉一次前缀，保留原始编码。
  const base = getHistoryBasename();
  const inBase = base !== '/' && `${pathname}/`.toLowerCase().startsWith(`${base}/`.toLowerCase());
  return (inBase ? pathname.slice(base.length) || '/' : pathname) + search + hash;
}
