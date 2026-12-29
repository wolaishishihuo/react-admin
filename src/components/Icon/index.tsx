import { addCollection, Icon as IconifyIcon, type IconifyJSON } from '@iconify/react/offline';
import { useEffect, useState } from 'react';

declare const __RI_ICONS__: IconifyJSON;
const bundled = __RI_ICONS__;
addCollection(bundled);
let collectionReady = false;
let pending: Promise<boolean> | undefined;

function loadCollection() {
  pending ??= import('@iconify-json/ri/icons.json')
    .then(module => {
      addCollection(module.default as IconifyJSON);
      collectionReady = true;
      return true;
    })
    .catch(() => {
      // 异步包不可用时保留占位，不影响页面，之后挂载可重新尝试。
      pending = undefined;
      return false;
    });
  return pending;
}

interface IconProps {
  /** Remix Icon，如 `ri:home-line`。大小 / 颜色用 className（`text-18px`、`text-icon`） */
  icon: string;
  className?: string;
}

const DynamicIcon = (props: IconProps) => {
  const { icon, className } = props;
  const [ready, setReady] = useState(collectionReady);

  useEffect(() => {
    if (ready) return;
    let active = true;
    void loadCollection().then(loaded => {
      if (active) setReady(loaded);
    });
    return () => {
      active = false;
    };
  }, [icon, ready]);

  if (!ready) return <span aria-hidden className={className} style={{ display: 'inline-block', width: '1em', height: '1em' }} />;
  return <IconifyIcon icon={icon} className={className} width='1em' height='1em' />;
};

const Icon = (props: IconProps) => {
  const { icon, className } = props;
  if (!icon) return null;
  const name = icon.slice(3);
  if (icon.startsWith('ri:') && name && !Object.hasOwn(bundled.icons, name) && !bundled.aliases?.[name]) {
    return <DynamicIcon icon={icon} className={className} />;
  }
  return <IconifyIcon icon={icon} className={className} width='1em' height='1em' />;
};

export { Icon };
