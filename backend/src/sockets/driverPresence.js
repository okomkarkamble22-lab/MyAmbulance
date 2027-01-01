const onlineDrivers = new Map();

export const registerDriverSocket = (driverId, socketId) => {
  if (!driverId || !socketId) return;

  const sockets = onlineDrivers.get(driverId) || new Set();
  sockets.add(socketId);
  onlineDrivers.set(driverId, sockets);
};

export const unregisterDriverSocket = (driverId, socketId) => {
  if (!driverId || !socketId) return;

  const sockets = onlineDrivers.get(driverId);
  if (!sockets) return;

  sockets.delete(socketId);

  if (sockets.size === 0) {
    onlineDrivers.delete(driverId);
  }
};

export const isDriverOnline = (driverId) => (
  Boolean(driverId && onlineDrivers.has(driverId))
);

export const getOnlineDriverCount = () => onlineDrivers.size;