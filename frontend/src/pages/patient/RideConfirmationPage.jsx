// Dedicated route for the post-dispatch experience. BookingDetailsPage already
// owns the authenticated socket, polling, Leaflet tracking, cancellation and
// feedback logic, so this route intentionally reuses that source of truth.
import BookingDetailsPage from './BookingDetailsPage.jsx';

export default function RideConfirmationPage() {
  return <BookingDetailsPage />;
}
