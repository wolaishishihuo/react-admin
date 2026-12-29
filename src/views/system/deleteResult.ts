import { message } from '@/hooks/useMessage';

export function reportDeleteResult(results: PromiseSettledResult<void>[]) {
  const failed = results.filter(result => result.status === 'rejected').length;
  // 全部失败时请求层已提示，保留原选择以便重试。
  if (failed === results.length) return false;
  if (!failed) message.success('删除成功');
  else message.warning(`已删除 ${results.length - failed} 项，${failed} 项删除失败`);
  return true;
}
