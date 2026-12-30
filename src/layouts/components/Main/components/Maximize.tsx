import { Icon } from '@/components/Icon';
import { useGlobalStore } from '@/stores';

const Maximize = () => {
  const maximize = useGlobalStore(state => state.maximize);
  const setGlobalState = useGlobalStore(state => state.setGlobalState);

  if (!maximize) return null;

  return (
    <button
      type='button'
      className='maximize-icon'
      aria-label='退出最大化'
      autoFocus
      onClick={() => setGlobalState('maximize', false)}
    >
      <span className='h-full block'>
        <Icon icon='ri:fullscreen-exit-line' />
      </span>
    </button>
  );
};

export default Maximize;
