// Shared shell for publicly accessible pages.
import { Outlet, useLocation } from 'react-router-dom';
import PublicHeader from '../components/public/PublicHeader.jsx';
import PublicFooter from '../components/public/PublicFooter.jsx';

const PublicLayout = () => {
  const { pathname } = useLocation();
  const isDetails = pathname === '/ambulance-details' || pathname.startsWith('/ambulance/');
  const isBooking = pathname === '/find-ambulance';
  const sharedShell = isBooking || isDetails;
  return <><PublicHeader active={isDetails ? 'ambulance-details' : isBooking ? 'booking' : 'home'} /><Outlet />{sharedShell && <PublicFooter />}</>;
};

export default PublicLayout;
