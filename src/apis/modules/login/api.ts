import http from '@/apis/http';
import { ReqLogin, ResLogin } from '@/apis/interface';
import authMenuList from '@/assets/json/authMenuList.json';
import { AuthState } from '@/stores/interface';

import { readTokens } from './tokens';
import { LOGIN_URLS } from './urls';

export async function fetchLogin(params: ReqLogin) {
  const response = await http.post<ResLogin>(LOGIN_URLS.LOGIN, params, { skipAuthRefresh: true });
  return readTokens(response?.data);
}

export async function fetchGetAuthMenuList() {
  return authMenuList.data as AuthState['authMenuList'];
}

export async function fetchLogout() {
  await http.post(LOGIN_URLS.LOGOUT, {}, { loading: true, silent: true, skipAuthRefresh: true });
}
