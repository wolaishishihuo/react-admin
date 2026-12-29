import { RouteObject } from 'react-router-dom';

export interface MetaProps {
  key?: string;
  icon?: string;
  title?: string;
  activeMenu?: string;
  isLink?: string;
  isHide?: boolean;
  isFull?: boolean;
  isAffix?: boolean;
  isKeepAlive?: boolean;
}

export type RouteObjectType = Omit<RouteObject, 'children'> & {
  redirect?: string;
  meta?: MetaProps;
  children?: RouteObjectType[];
};

/** 目录保留自身路径用于高亮，点击时使用已解析的可见目标。 */
export interface NavigationItem extends RouteObjectType {
  path: string;
  meta: MetaProps & { title: string };
  target: { to: string } | { href: string };
  children?: NavigationItem[];
}
