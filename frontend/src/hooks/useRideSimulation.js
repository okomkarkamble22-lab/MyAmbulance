import { useCallback, useEffect, useRef, useState } from 'react';
import { calculateStraightLineDistanceKm, fetchRoadRoute } from '../utils/geo.js';

const LEG_SECONDS = 20;
const ARRIVAL_SECONDS = 2;
const TOTAL_SECONDS = LEG_SECONDS + ARRIVAL_SECONDS + LEG_SECONDS;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const routeMetrics = (positions = []) => {
  const cumulative = [0];
  for (let index = 1; index < positions.length; index += 1) {
    cumulative.push(cumulative[index - 1] + calculateStraightLineDistanceKm(
      positions[index - 1],
      positions[index]
    ));
  }
  return { cumulative, total: cumulative[cumulative.length - 1] || 0 };
};

const pointAtFraction = (positions, metrics, fraction) => {
  if (!positions?.length) return { position: null, heading: null, distanceTravelled: 0 };
  if (positions.length === 1 || metrics.total <= 0) return { position: positions[0], heading: null, distanceTravelled: 0 };

  const targetDistance = metrics.total * clamp(fraction, 0, 1);
  let index = 1;
  while (index < metrics.cumulative.length && metrics.cumulative[index] < targetDistance) index += 1;
  const endIndex = Math.min(index, positions.length - 1);
  const startIndex = Math.max(0, endIndex - 1);
  const segmentDistance = metrics.cumulative[endIndex] - metrics.cumulative[startIndex];
  const segmentFraction = segmentDistance > 0
    ? (targetDistance - metrics.cumulative[startIndex]) / segmentDistance
    : 0;
  const from = positions[startIndex];
  const to = positions[endIndex];
  const position = [
    from[0] + (to[0] - from[0]) * segmentFraction,
    from[1] + (to[1] - from[1]) * segmentFraction
  ];
  const latitudeDelta = to[0] - from[0];
  const longitudeDelta = to[1] - from[1];
  const heading = (Math.atan2(longitudeDelta, latitudeDelta) * 180) / Math.PI;
  return { position, heading, distanceTravelled: targetDistance };
};

const demoStartFor = (pickup) => ({
  latitude: pickup[0],
  // A nearby demo origin. The displayed movement still follows the returned
  // road geometry; this coordinate is never sent to or saved by the backend.
  longitude: pickup[1] - 0.018
});

export default function useRideSimulation({ enabled, bookingId, pickup, destination }) {
  const [state, setState] = useState('idle');
  const [error, setError] = useState('');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [position, setPosition] = useState(null);
  const [heading, setHeading] = useState(null);
  const [routes, setRoutes] = useState([]);
  const [metrics, setMetrics] = useState([]);
  const frameRef = useRef(null);
  const startedAtRef = useRef(0);
  const pausedElapsedRef = useRef(0);
  const routeAbortRef = useRef(null);
  const retryRef = useRef(0);

  const cancelFrame = useCallback(() => {
    if (frameRef.current != null) cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
  }, []);

  const cancelRouteRequest = useCallback(() => {
    routeAbortRef.current?.abort();
    routeAbortRef.current = null;
  }, []);

  const resetLocalState = useCallback(() => {
    cancelFrame();
    cancelRouteRequest();
    startedAtRef.current = 0;
    pausedElapsedRef.current = 0;
    setState('idle');
    setError('');
    setElapsedSeconds(0);
    setPaused(false);
    setPosition(null);
    setHeading(null);
    setRoutes([]);
    setMetrics([]);
  }, [cancelFrame, cancelRouteRequest]);

  const loadRoutes = useCallback(async () => {
    if (!pickup || !destination) return;
    cancelFrame();
    cancelRouteRequest();
    const controller = new AbortController();
    routeAbortRef.current = controller;
    setState('loading');
    setError('');
    setElapsedSeconds(0);
    setPaused(false);
    setPosition(null);
    setHeading(null);
    try {
      const demoStart = demoStartFor(pickup);
      const toPickup = await fetchRoadRoute(
        demoStart,
        { latitude: pickup[0], longitude: pickup[1] },
        { signal: controller.signal }
      );
      if (!toPickup.available || toPickup.positions?.length < 2) {
        throw new Error('A road route to pickup could not be loaded for the demo simulation.');
      }
      const legOneEnd = toPickup.positions[toPickup.positions.length - 1];
      const toHospital = await fetchRoadRoute(
        { latitude: legOneEnd[0], longitude: legOneEnd[1] },
        { latitude: destination[0], longitude: destination[1] },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      if (!toPickup.available || !toHospital.available || toPickup.positions?.length < 2 || toHospital.positions?.length < 2) {
        throw new Error('A road route could not be loaded for the demo simulation.');
      }
      const nextRoutes = [toPickup, toHospital];
      setRoutes(nextRoutes);
      setMetrics(nextRoutes.map((route) => routeMetrics(route.positions)));
      setState('running');
      startedAtRef.current = performance.now();
      pausedElapsedRef.current = 0;
      retryRef.current = 0;
    } catch (requestError) {
      if (requestError?.name === 'AbortError') return;
      setState('error');
      setError(requestError?.message || 'A road route could not be loaded for the demo simulation.');
    } finally {
      if (routeAbortRef.current === controller) routeAbortRef.current = null;
    }
  }, [cancelFrame, cancelRouteRequest, destination, pickup]);

  useEffect(() => {
    resetLocalState();
    if (enabled && pickup && destination && bookingId) void loadRoutes();
    return () => {
      cancelFrame();
      cancelRouteRequest();
    };
  }, [bookingId, cancelFrame, cancelRouteRequest, destination, enabled, loadRoutes, pickup, resetLocalState]);

  const renderAt = useCallback((seconds) => {
    const elapsed = clamp(seconds, 0, TOTAL_SECONDS);
    if (!routes.length || metrics.length !== 2) return;
    if (elapsed < LEG_SECONDS) {
      const next = pointAtFraction(routes[0].positions, metrics[0], elapsed / LEG_SECONDS);
      setPosition(next.position);
      setHeading(next.heading);
    } else if (elapsed < LEG_SECONDS + ARRIVAL_SECONDS) {
      setPosition(pickup);
      setHeading(null);
    } else {
      const legElapsed = clamp(elapsed - LEG_SECONDS - ARRIVAL_SECONDS, 0, LEG_SECONDS);
      const next = pointAtFraction(routes[1].positions, metrics[1], legElapsed / LEG_SECONDS);
      setPosition(next.position);
      setHeading(next.heading);
    }
  }, [metrics, pickup, routes]);

  useEffect(() => {
    if (!enabled || state !== 'running' || paused || !routes.length) return undefined;
    const tick = (now) => {
      const nextElapsed = clamp((now - startedAtRef.current) / 1000, 0, TOTAL_SECONDS);
      setElapsedSeconds(nextElapsed);
      renderAt(nextElapsed);
      if (nextElapsed >= TOTAL_SECONDS) {
        setState('completed');
        setPaused(false);
        frameRef.current = null;
        return;
      }
      frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
    return cancelFrame;
  }, [cancelFrame, enabled, paused, renderAt, routes.length, state]);

  const pause = useCallback(() => {
    if (state !== 'running' || paused) return;
    pausedElapsedRef.current = elapsedSeconds;
    setPaused(true);
    cancelFrame();
  }, [cancelFrame, elapsedSeconds, paused, state]);

  const resume = useCallback(() => {
    if (state !== 'running' || !paused) return;
    startedAtRef.current = performance.now() - pausedElapsedRef.current * 1000;
    setPaused(false);
  }, [paused, state]);

  const restart = useCallback(() => {
    if (!routes.length) return;
    cancelFrame();
    pausedElapsedRef.current = 0;
    startedAtRef.current = performance.now();
    setElapsedSeconds(0);
    setPaused(false);
    setState('running');
    renderAt(0);
  }, [cancelFrame, renderAt, routes.length]);

  const retry = useCallback(() => {
    retryRef.current += 1;
    void loadRoutes();
  }, [loadRoutes]);

  const stage = state === 'error'
    ? 'error'
    : elapsedSeconds < LEG_SECONDS
      ? 'toPickup'
      : elapsedSeconds < LEG_SECONDS + ARRIVAL_SECONDS
        ? 'arrived'
        : elapsedSeconds < TOTAL_SECONDS
          ? 'toHospital'
          : 'completed';
  const activeRouteIndex = stage === 'toHospital' || stage === 'completed' ? 1 : 0;
  const stageElapsed = stage === 'toHospital' || stage === 'completed'
    ? clamp(elapsedSeconds - LEG_SECONDS - ARRIVAL_SECONDS, 0, LEG_SECONDS)
    : clamp(elapsedSeconds, 0, LEG_SECONDS);
  const progress = clamp((elapsedSeconds / TOTAL_SECONDS) * 100, 0, 100);
  const routeDistance = routes[activeRouteIndex]?.distanceKm ?? null;
  const routeMetricsForActive = metrics[activeRouteIndex];
  const routeProgress = clamp(stageElapsed / LEG_SECONDS, 0, 1);
  const travelledOnActiveRoute = routeMetricsForActive ? routeMetricsForActive.total * routeProgress : 0;
  const remainingDistance = routeMetricsForActive ? Math.max(0, routeMetricsForActive.total - travelledOnActiveRoute) : null;
  const etaSeconds = stage === 'arrived' ? 0 : Math.max(0, Math.ceil((LEG_SECONDS - stageElapsed)));

  return {
    state,
    error,
    paused,
    stage,
    position,
    heading,
    routes,
    progress,
    elapsedSeconds,
    remainingDistance,
    etaSeconds,
    routeDistance,
    routeProgress,
    pause,
    resume,
    restart,
    retry,
    reset: resetLocalState
  };
}
