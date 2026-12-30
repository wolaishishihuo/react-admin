/** 将 Vite loadEnv 读取的字符串映射解析为带类型的 ViteEnv */
export function wrapperEnv(envConf: Record<string, string>): ViteEnv {
  const ret: Record<string, unknown> = {};

  for (const envName of Object.keys(envConf)) {
    if (envName === 'VITE_STORAGE_PREFIX' || envName === 'VITE_BUILD_COMPRESS') {
      ret[envName] = envConf[envName];
      continue;
    }
    let realValue: unknown = envConf[envName].replace(/\\n/g, '\n');
    if (realValue === 'true') realValue = true;
    else if (realValue === 'false') realValue = false;

    if (envName === 'VITE_PORT') realValue = Number(realValue);
    // 只有显式配置 true 才删除原件，不能把 "0"、"FALSE" 等非空字符串当成开启。
    if (envName === 'VITE_BUILD_COMPRESS_DELETE_ORIGIN_FILE') realValue = realValue === true;
    if (envName === 'VITE_PROXY' && typeof realValue === 'string') {
      try {
        realValue = JSON.parse(realValue);
      } catch (error) {
        console.error(error);
      }
    }
    ret[envName] = realValue;
  }

  return ret as unknown as ViteEnv;
}
