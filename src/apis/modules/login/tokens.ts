import type { ResLogin } from '@/apis/interface';

export function readTokens(data?: ResLogin | null) {
  const accessToken = [data?.access_token, data?.accessToken].find(value => typeof value === 'string' && value.trim());
  return {
    accessToken: accessToken?.trim() ?? '',
    refreshToken: typeof data?.refreshToken === 'string' ? data.refreshToken.trim() : ''
  };
}
