import environment from '../config/environment.js';
import { processExpiredOffers } from '../services/dispatchService.js';

let sweepTimer = null;

export const bookingCleanup = async () => processExpiredOffers();

export const startDispatchSweeper = () => {
  if (sweepTimer) return sweepTimer;
  const intervalMs = Math.max(1000, environment.dispatchSweepIntervalMs);
  sweepTimer = setInterval(() => {
    void processExpiredOffers().catch((error) => {
      if (process.env.NODE_ENV !== 'test') {
        console.error('Dispatch sweeper error:', error.message);
      }
    });
  }, intervalMs);
  if (typeof sweepTimer.unref === 'function') sweepTimer.unref();
  return sweepTimer;
};

export const stopDispatchSweeper = () => {
  if (sweepTimer) {
    clearInterval(sweepTimer);
    sweepTimer = null;
  }
};

export default bookingCleanup;
