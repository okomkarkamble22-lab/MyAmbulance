import { ArrowRight, Phone } from 'lucide-react';
import { Link } from 'react-router-dom';
import brandLogo from '../../images/myambulance-logo.png';
import './public-ui.css';

const services = ['Basic Life Support', 'Advanced Life Support', 'ICU Ambulance', 'Neonatal Ambulance'];
const links = [['Home', '/'], ['Find Ambulance', '/find-ambulance'], ['Hospitals', '/#hospitals'], ['About Us', '/#about'], ['Contact', '/#contact']];

export default function PublicFooter() {
  return <footer className="public-footer">
    <div className="public-footer-grid">
      <div className="public-footer-brand"><img src={brandLogo} alt="MyAmbulance" /><p>Find and book verified ambulances near you, quickly and securely.</p></div>
      <div><h3>Quick Links</h3>{links.map(([label, href]) => <Link key={label} to={href}>{label}<ArrowRight size={14} /></Link>)}</div>
      <div><h3>Our Services</h3>{services.map(label => <Link key={label} to="/find-ambulance">{label}<ArrowRight size={14} /></Link>)}</div>
      <div><h3>Service Status</h3><p className="footer-status"><i />Hospital directory connected</p><p className="footer-status"><i />Ambulance search connected</p><p className="footer-status"><i />Booking available after sign in</p></div>
    </div>
    <div className="public-footer-bottom"><span>© 2026 MyAmbulance. All rights reserved.</span><a href="tel:108"><Phone size={14} />Call 108</a></div>
  </footer>;
}
