import { message } from '@/hooks/useMessage';

export function reportDeleteResult(results: PromiseSettledResult<void>[]) {
  const failures = results.filter(result => result.status === 'rejected');
  const succeeded = results.length - failures.length;
  // 请求错误已由 HTTP 层提示，只补充本地校验的原因。
  const reason = failures.find(item => item.reason instanceof RangeError)?.reason;
  if (!succeeded) {
    if (reason) message.warning(reason.message);
    return false;
  }
  if (!failures.length) message.success('删除成功');
  else message.warning(`已删除 ${succeeded} 项，${failures.length} 项删除失败${reason ? '。' + reason.message : ''}`);
  return true;
}
