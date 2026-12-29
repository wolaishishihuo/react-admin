import { RouterModeEnum } from '@/constants';

export function getCurrentRoute() {
  const { pathname, search, hash } = window.location;
  return import.meta.env.VITE_ROUTER_MODE === RouterModeEnum.HASH ? hash.slice(1) || '/' : pathname + search + hash;
}
