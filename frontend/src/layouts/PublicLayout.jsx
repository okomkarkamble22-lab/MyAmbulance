// Shared shell for publicly accessible pages.
import { Outlet, useLocation } from 'react-router-dom';
import PublicHeader from '../components/public/PublicHeader.jsx';
import PublicFooter from '../components/public/PublicFooter.jsx';

const PublicLayout = () => {
  const { pathname } = useLocation();
  const sharedShell = pathname === '/find-ambulance' || pathname.startsWith('/ambulance/');
  return sharedShell ? <><PublicHeader active="booking" /><Outlet /><PublicFooter /></> : <Outlet />;
};

export default PublicLayout;
