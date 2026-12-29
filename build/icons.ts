import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { icons as remix, type IconifyJSON } from '@iconify-json/ri';

/** 只把源码和本地菜单中出现的图标放进入口，动态名称由离线包兜底。 */
export function getStaticIcons(root: string): IconifyJSON {
  const src = join(root, 'src');
  const icons: IconifyJSON['icons'] = {};
  const aliases: IconifyJSON['aliases'] = {};
  for (const file of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
    if (!/\.(?:tsx?|json)$/.test(file)) continue;
    const source = readFileSync(join(src, file), 'utf8');
    for (const [, name] of source.matchAll(/\bri:([a-z0-9-]+)/g)) {
      const alias = remix.aliases?.[name];
      if (alias) aliases[name] = alias;
      const key = alias?.parent ?? name;
      if (Object.hasOwn(remix.icons, key)) icons[key] = remix.icons[key];
    }
  }
  return { prefix: remix.prefix, width: remix.width, height: remix.height, icons, aliases };
}
