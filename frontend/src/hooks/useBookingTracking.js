import { useEffect, useState } from 'react';
import { getBooking } from '../services/booking.js';
import { getBookingLocation } from '../services/tracking.js';
import { useSocket } from '../context/SocketContext.jsx';
import { isLocationTimestampStale } from '../utils/geo.js';

const POLL_INTERVAL_MS = 10000;
const STALE_CHECK_INTERVAL_MS = 10000;

const messageOf = (error, fallback) => error?.userMessage || error?.response?.data?.message || fallback;

export const useBookingTracking = ({ bookingId, isActive, onStatusChange, onDispatchEvent }) => {
  const { socket, status: socketStatus } = useSocket();
  const [location, setLocation] = useState(null);
  const [trackingError, setTrackingError] = useState('');
  const [joinStatus, setJoinStatus] = useState('idle');

  // Manage authorized Socket.IO booking room membership, including re-join on reconnect.
  useEffect(() => {
    if (!bookingId || !isActive) {
      setJoinStatus('idle');
      return undefined;
    }

    const joinRoom = () => {
      setJoinStatus('joining');
      socket.emit('booking:join', bookingId, (result) => {
        if (result && !result.ok) {
          setJoinStatus('denied');
          setTrackingError(result.error || 'Live tracking access was denied.');
          return;
        }
        setJoinStatus('joined');
        if (result?.location) {
          setLocation({
            latitude: result.location.latitude,
            longitude: result.location.longitude,
            accuracy: result.location.accuracy,
            heading: result.location.heading,
            speed: result.location.speed,
            recordedAt: result.location.timestamp,
            isStale: Boolean(result.location.isStale)
          });
          setTrackingError('');
        }
      });
    };

    const handleStatus = (event) => {
      if (event?.bookingId !== bookingId) return;
      onStatusChange?.(event);
    };

    const handleRedispatched = (event) => {
      if (event?.bookingId !== bookingId) return;
      onDispatchEvent?.({ type: 'redispatched', ...event });
      onStatusChange?.(event);
    };

    const handleNoDriver = (event) => {
      if (event?.bookingId !== bookingId) return;
      onDispatchEvent?.({ type: 'no_driver', ...event });
      onStatusChange?.({ ...event, status: 'REJECTED' });
    };

    const handleLocation = (event) => {
      if (event?.bookingId !== bookingId) return;
      setLocation({
        latitude: event.latitude,
        longitude: event.longitude,
        accuracy: event.accuracy,
        heading: event.heading,
        speed: event.speed,
        recordedAt: event.timestamp,
        isStale: Boolean(event.isStale)
      });
      setTrackingError('');
    };

    const handleStale = (event) => {
      if (event?.bookingId !== bookingId) return;
      setLocation((current) => (current ? { ...current, isStale: true } : current));
    };

    socket.on('booking:status', handleStatus);
    socket.on('dispatch:redispatched', handleRedispatched);
    socket.on('dispatch:no_driver', handleNoDriver);
    socket.on('tracking:location', handleLocation);
    socket.on('tracking:stale', handleStale);
    socket.on('connect', joinRoom);

    if (socket.connected) {
      joinRoom();
    }

    return () => {
      if (socket.connected) {
        socket.emit('booking:leave', bookingId);
      }
      socket.off('booking:status', handleStatus);
      socket.off('dispatch:redispatched', handleRedispatched);
      socket.off('dispatch:no_driver', handleNoDriver);
      socket.off('tracking:location', handleLocation);
      socket.off('tracking:stale', handleStale);
      socket.off('connect', joinRoom);
    };
  }, [bookingId, isActive, onDispatchEvent, onStatusChange, socket]);

  // Keep stale state honest even when no new Socket.IO packet arrives.
  useEffect(() => {
    if (!location?.recordedAt || location.isStale) return undefined;
    const timer = setInterval(() => {
      if (isLocationTimestampStale(location.recordedAt)) {
        setLocation((current) => (current && !current.isStale ? { ...current, isStale: true } : current));
      }
    }, STALE_CHECK_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [location?.recordedAt, location?.isStale]);

  // Retain authorized HTTP polling as a reliable fallback whenever Socket.IO is not connected.
  const shouldPoll = Boolean(bookingId && isActive && socketStatus !== 'connected');
  useEffect(() => {
    if (!shouldPoll) return undefined;
    let mounted = true;

    const poll = () => {
      getBookingLocation(bookingId)
        .then(({ data }) => {
          if (!mounted) return;
          setLocation(data.data.location);
          setTrackingError('');
        })
        .catch((requestError) => {
          if (!mounted) return;
          setTrackingError(messageOf(requestError, 'Tracking is temporarily unavailable.'));
        });

      getBooking(bookingId)
        .then(({ data }) => {
          if (!mounted) return;
          const latest = data.data.booking;
          if (latest) onStatusChange?.({ bookingId: latest.id, ...latest });
        })
        .catch(() => {});
    };

    poll();
    const timer = setInterval(poll, POLL_INTERVAL_MS);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, [bookingId, onStatusChange, shouldPoll]);

  return {
    location,
    trackingError,
    isStale: Boolean(location?.isStale),
    isPolling: shouldPoll,
    joinStatus
  };
};

export default useBookingTracking;
