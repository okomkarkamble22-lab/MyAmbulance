
import { useCallback, useEffect, useRef, useState } from 'react';
import { recordLocation } from '../services/driver.js';
import { useSocket } from '../context/SocketContext.jsx';

const MIN_SEND_INTERVAL_MS = 1200;
const INACCURATE_THRESHOLD_M = 100;

const geolocationErrorMessage = (error) => {
  switch (error?.code) {
    case 1:
      return 'Location permission denied. Enable GPS access to share your live position.';
    case 2:
      return 'GPS position is currently unavailable. Check device location services.';
    case 3:
      return 'Location request timed out. Retrying when GPS signal improves.';
    default:
      return 'Unable to read device GPS location.';
  }
};

const messageOf = (error, fallback) =>
  error?.userMessage || error?.response?.data?.message || fallback;

export const useDriverLocationSharing = ({
  activeBooking,
  ambulanceId,
  available = false,
  ambulanceAvailable = false
}) => {
  const { socket, status: socketStatus } = useSocket();

  const [currentPosition, setCurrentPosition] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const [sharingState, setSharingState] = useState('idle');
  const [lastReportedAt, setLastReportedAt] = useState(null);
  const [isTabHidden, setIsTabHidden] = useState(
    typeof document !== 'undefined' ? document.hidden : false
  );

  const watchRef = useRef(null);
  const lastSentRef = useRef(0);

  const activeBookingId = activeBooking?.id || null;

  // Before dispatch, share location only when both the driver
  // and the assigned ambulance are available.
  const isPreDispatch =
    !activeBookingId && available && ambulanceAvailable;

  // During an active booking, continue sharing regardless of
  // the pre-dispatch availability conditions.
  const shouldShare = Boolean(
    ambulanceId && (activeBookingId || isPreDispatch)
  );

  useEffect(() => {
    const onVisibility = () => setIsTabHidden(document.hidden);

    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  const transmitCoords = useCallback(
    async (coords, { force = false } = {}) => {
      if (!shouldShare) return;

      const now = Date.now();

      if (!force && now - lastSentRef.current < MIN_SEND_INTERVAL_MS) {
        return;
      }

      lastSentRef.current = now;

      const payload = {
        ...(activeBookingId ? { bookingId: activeBookingId } : {}),
        ambulanceId,
        latitude: coords.latitude,
        longitude: coords.longitude,
        ...(Number.isFinite(coords.accuracy)
          ? { accuracy: coords.accuracy }
          : {}),
        ...(Number.isFinite(coords.heading)
          && coords.heading >= 0
          && coords.heading <= 360
          ? { heading: coords.heading }
          : {}),
        ...(Number.isFinite(coords.speed)
          && coords.speed >= 0
          && coords.speed <= 1000
          ? { speed: coords.speed }
          : {})
      };

      setCurrentPosition({
        latitude: coords.latitude,
        longitude: coords.longitude,
        accuracy: coords.accuracy,
        heading: Number.isFinite(coords.heading)
          ? coords.heading
          : undefined,
        speed: Number.isFinite(coords.speed) && coords.speed >= 0
          ? coords.speed
          : undefined,
        recordedAt: new Date().toISOString()
      });

      if (socket.connected && activeBookingId) {
        socket.emit('driver:location:update', payload, (result) => {
          if (result && !result.ok) {
            setGpsError(
              result.error || 'Location update was rejected by the server.'
            );
            setSharingState('error');
            return;
          }

          setGpsError('');
          setLastReportedAt(
            result?.location?.recordedAt || new Date().toISOString()
          );
          setSharingState('active');
        });

        return;
      }

      // Pre-dispatch location sharing requires an authenticated live socket.
      if (isPreDispatch) {
        setSharingState('paused');
        return;
      }

      // Active-trip fallback to the authorized HTTP location endpoint.
      try {
        const response = await recordLocation(payload);

        setGpsError('');
        setLastReportedAt(
          response?.data?.data?.location?.recordedAt
          || new Date().toISOString()
        );
        setSharingState('fallback');
      } catch (requestError) {
        setGpsError(
          messageOf(requestError, 'Location could not be recorded.')
        );
        setSharingState('error');
      }
    },
    [activeBookingId, ambulanceId, isPreDispatch, shouldShare, socket]
  );

  useEffect(() => {
    if (!shouldShare) {
      if (watchRef.current != null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }

      setSharingState('idle');
      setGpsError('');
      setCurrentPosition(null);
      setLastReportedAt(null);

      return undefined;
    }

    if (!navigator.geolocation) {
      setGpsError('This browser does not support GPS geolocation.');
      setSharingState('error');
      return undefined;
    }

    setSharingState(
      socketStatus === 'connected'
        ? 'active'
        : isPreDispatch
          ? 'paused'
          : 'fallback'
    );

    watchRef.current = navigator.geolocation.watchPosition(
      ({ coords }) => {
        void transmitCoords(coords);
      },
      (geoError) => {
        setGpsError(geolocationErrorMessage(geoError));
        setSharingState('error');
      },
      {
        enableHighAccuracy: true,
        maximumAge: 1000,
        timeout: 10000
      }
    );

    return () => {
      if (watchRef.current != null) {
        navigator.geolocation.clearWatch(watchRef.current);
        watchRef.current = null;
      }
    };
  }, [shouldShare, socketStatus, isPreDispatch, transmitCoords]);

  const reportOnce = useCallback(() => {
    if (!shouldShare) return;

    if (!navigator.geolocation) {
      setGpsError('This browser does not support GPS geolocation.');
      setSharingState('error');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        void transmitCoords(coords, { force: true });
      },
      (geoError) => {
        setGpsError(geolocationErrorMessage(geoError));
        setSharingState('error');
      },
      {
        enableHighAccuracy: true,
        timeout: 10000
      }
    );
  }, [shouldShare, transmitCoords]);

  const accuracyWarning =
    currentPosition?.accuracy > INACCURATE_THRESHOLD_M
      ? `Low GPS accuracy (±${Math.round(currentPosition.accuracy)} m). Move to an open area for a clearer signal.`
      : '';

  return {
    currentPosition,
    gpsError,
    sharingState,
    lastReportedAt,
    accuracyWarning,
    isTabHidden,
    reportOnce
  };
};

export default useDriverLocationSharing;
