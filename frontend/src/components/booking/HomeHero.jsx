import { LocateFixed, Search } from 'lucide-react';
import ambulance from '../../assets/ambulance-cutout.png';
import './HomeHero.css';

export default function HomeHero({ form, setForm, hospitals, hospitalState, onSearch, onLocate, locationBusy, message }) {
  return (
    <section className="pune-hero" id="home">
      <div className="pune-hero-inner">
        <div className="pune-hero-copy">
          <h1>Book an ambulance in Pune</h1>
          <p>Tell us where you are and we’ll help you reach the right care.</p>
          <form className="pune-booking-bar" onSubmit={onSearch} id="booking">
            <label className="pune-pickup"><span>Pickup location</span><div><input value={form.pickup} onChange={(event) => setForm((current) => ({ ...current, pickup: event.target.value }))} placeholder="Enter area or landmark" /><button type="button" onClick={onLocate} disabled={locationBusy} aria-label="Use my location" title="Use my location"><LocateFixed size={18} /></button></div></label>
            <label><span>Destination hospital <small>Optional</small></span><select value={form.hospital} onChange={(event) => setForm((current) => ({ ...current, hospital: event.target.value }))}><option value="">{hospitalState === 'loading' ? 'Loading hospitals...' : hospitalState === 'error' ? 'Choose on next screen' : 'Select hospital'}</option>{hospitals.map((hospital) => <option value={hospital.id} key={hospital.id}>{hospital.name}</option>)}</select></label>
            <label><span>Ambulance type</span><select value={form.type} onChange={(event) => setForm((current) => ({ ...current, type: event.target.value }))}><option value="BLS">Basic life support</option><option value="ALS">Advanced life support</option><option value="ICU">ICU ambulance</option><option value="NEONATAL">Newborn care</option></select></label>
            <button className="pune-search" type="submit"><Search size={18} />Search</button>
            {(locationBusy || message) && <p className="pune-hero-message" role="status">{locationBusy ? 'Getting your location...' : message}</p>}
          </form>
        </div>
        <div className="pune-hero-art"><img src={ambulance} alt="White ambulance with emergency lights" /></div>
      </div>
    </section>
  );
}
