import './index.css';
import { Button, Result } from 'antd';
import { useNavigate } from 'react-router-dom';

import { clearAuthSession } from '@/apis/http';
import { getLandingPath } from '@/routers/helper/menuRoutes';
import { useAuthStore } from '@/stores';

const NotAuth = () => {
  const navigate = useNavigate();
  const menus = useAuthStore(state => state.showMenuList);
  const landing = getLandingPath(menus);

  function handleBack() {
    if (landing === '/403') clearAuthSession();
    else if (window.history.length > 1) navigate(-1);
    else navigate(landing, { replace: true });
  }

  return (
    <Result
      className='error-page'
      status='403'
      title='403'
      subTitle='抱歉，您没有权限访问该页面。'
      extra={
        <Button type='primary' onClick={handleBack}>
          {landing === '/403' ? '重新登录' : '返回'}
        </Button>
      }
    />
  );
};

export default NotAuth;
