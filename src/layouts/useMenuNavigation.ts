import { useNavigate } from 'react-router-dom';

import type { NavigationItem } from '@/routers/interface';

export function useMenuNavigation() {
  const navigate = useNavigate();

  return function openMenu(item: NavigationItem) {
    const { target } = item;
    if ('href' in target) window.open(target.href, '_blank', 'noopener,noreferrer');
    else navigate(target.to);
  };
}
