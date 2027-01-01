import {
  registerDriverSocket,
  unregisterDriverSocket,
  isDriverOnline,
  getOnlineDriverCount
} from '../sockets/driverPresence.js';

describe('driver presence', () => {
  const driverId = 'driver-123';

  afterEach(() => {
    unregisterDriverSocket(driverId, 'socket-1');
    unregisterDriverSocket(driverId, 'socket-2');
  });

  test('marks a driver online after socket connection', () => {
    registerDriverSocket(driverId, 'socket-1');

    expect(isDriverOnline(driverId)).toBe(true);
  });

  test('keeps driver online while another socket remains connected', () => {
    registerDriverSocket(driverId, 'socket-1');
    registerDriverSocket(driverId, 'socket-2');

    unregisterDriverSocket(driverId, 'socket-1');

    expect(isDriverOnline(driverId)).toBe(true);
  });

  test('marks driver offline after the final socket disconnects', () => {
    registerDriverSocket(driverId, 'socket-1');

    unregisterDriverSocket(driverId, 'socket-1');

    expect(isDriverOnline(driverId)).toBe(false);
  });

  test('counts unique online drivers rather than sockets', () => {
    registerDriverSocket(driverId, 'socket-1');
    registerDriverSocket(driverId, 'socket-2');

    expect(getOnlineDriverCount()).toBe(1);
  });
});