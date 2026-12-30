import { Empty, Input, Modal } from 'antd';
import { type KeyboardEvent as ReactKeyboardEvent, useEffect, useRef, useState } from 'react';

import { Icon } from '@/components/Icon';
import { useMenuNavigation } from '@/layouts/useMenuNavigation';
import type { NavigationItem } from '@/routers/interface';
import { useAuthStore } from '@/stores';
import { getFlatMenuList } from '@/utils';

const IS_MAC = typeof navigator !== 'undefined' && /mac/i.test(navigator.userAgent);

const SearchMenu = () => {
  const openMenu = useMenuNavigation();
  const menus = useAuthStore(state => state.showMenuList);
  const menuListRef = useRef<HTMLDivElement>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [searchValue, setSearchValue] = useState('');

  const keyword = searchValue.trim().toLowerCase();
  const searchList = keyword
    ? getFlatMenuList(menus).filter(
        item => item.path.toLowerCase().includes(keyword) || item.meta.title.toLowerCase().includes(keyword)
      )
    : [];
  const activeIndex = selectedIndex < searchList.length ? selectedIndex : 0;

  function closeModal() {
    setIsModalOpen(false);
    setSearchValue('');
    setSelectedIndex(0);
  }

  function selectMenuItem(item: NavigationItem) {
    openMenu(item);
    closeModal();
  }

  function handleKeyDown(event: ReactKeyboardEvent<HTMLInputElement>) {
    // 输入法选词时，方向键和回车留给输入法处理。
    if (event.nativeEvent.isComposing || event.keyCode === 229 || !searchList.length) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      selectMenuItem(searchList[activeIndex]);
      return;
    }
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
    event.preventDefault();
    const direction = event.key === 'ArrowUp' ? -1 : 1;
    const next = (activeIndex + direction + searchList.length) % searchList.length;
    setSelectedIndex(next);
    menuListRef.current?.children[next]?.scrollIntoView?.({ block: 'nearest' });
  }

  useEffect(() => {
    function onShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setIsModalOpen(true);
      }
    }

    window.addEventListener('keydown', onShortcut);
    return () => window.removeEventListener('keydown', onShortcut);
  }, []);

  return (
    <>
      <button
        type='button'
        aria-label='搜索菜单'
        aria-haspopup='dialog'
        className='text-13px text-content-pale px-10px py-0 text-left border border-line-box rounded-[8px] border-solid bg-transparent flex gap-8px h-36px w-160px cursor-pointer transition-colors items-center box-border hover:border-primary max-md:hidden'
        onClick={() => setIsModalOpen(true)}
      >
        <Icon className='text-16px text-icon' icon='ri:search-line' />
        <span className='flex-1'>搜索</span>
        <span className='text-12px text-icon leading-[18px] px-6px border border-line-box rounded-[4px] border-solid inline-flex h-20px items-center'>
          {IS_MAC ? '⌘ K' : 'Ctrl K'}
        </span>
      </button>
      <Modal
        className='search-modal'
        width={600}
        footer={null}
        closable={false}
        open={isModalOpen}
        onCancel={closeModal}
        destroyOnHidden
      >
        <Input
          autoFocus
          placeholder='菜单搜索：支持菜单名称、路径'
          size='large'
          prefix={<Icon className='text-18px' icon='ri:search-line' />}
          allowClear={true}
          value={searchValue}
          onKeyDown={handleKeyDown}
          onChange={event => {
            setSearchValue(event.target.value);
            setSelectedIndex(0);
          }}
        />
        {searchList.length ? (
          <div className='menu-list' ref={menuListRef}>
            {searchList.map((item, index) => (
              <div
                key={item.path}
                className={`menu-item${index === activeIndex ? ' menu-active' : ''}`}
                onMouseMove={() => setSelectedIndex(index)}
                onClick={() => selectMenuItem(item)}
              >
                {item.meta.icon && <Icon className='menu-icon' icon={item.meta.icon} />}
                <span className='menu-title'>{item.meta.title}</span>
                <Icon className='menu-enter' icon='ri:corner-down-left-line' />
              </div>
            ))}
          </div>
        ) : (
          <Empty className='mb-30px mt-40px' description='暂无菜单' />
        )}
      </Modal>
    </>
  );
};

export default SearchMenu;
