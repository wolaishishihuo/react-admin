import { useGlobalStore } from '@/stores';

import IconButton from './IconButton';

const ThemeSetting = () => {
  const setGlobalState = useGlobalStore(state => state.setGlobalState);

  function setThemeDrawerVisible() {
    setGlobalState('themeDrawerVisible', true);
  }

  return <IconButton icon='ri:settings-line' className='setting-btn' aria-label='主题设置' onClick={setThemeDrawerVisible} />;
};

export default ThemeSetting;
