// Makes the shared Socket.IO client available to future features.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import socket, { connectSocket, disconnectSocket } from '../services/socket.js';
import { useAuth } from './AuthContext.jsx';

const SocketContext = createContext({ socket, status: 'disconnected' });

export const SocketProvider = ({ children }) => {
  const { user } = useAuth();
  const [status, setStatus] = useState('disconnected');
  useEffect(() => {
    if (!user) { disconnectSocket(); setStatus('disconnected'); return undefined; }
    const connected = () => setStatus('connected');
    const connecting = () => setStatus('connecting');
    const disconnected = () => setStatus('disconnected');
    const failed = (error) => { setStatus('error'); if (error?.data?.code === 'AUTHENTICATION_FAILED') disconnectSocket(); };
    socket.on('connect', connected).on('connecting', connecting).on('disconnect', disconnected).on('connect_error', failed).on('reconnect_attempt', connecting);
    setStatus('connecting');
    connectSocket();
    return () => { socket.off('connect', connected).off('connecting', connecting).off('disconnect', disconnected).off('connect_error', failed).off('reconnect_attempt', connecting); };
  }, [user]);
  const value = useMemo(() => ({ socket, status, connect: connectSocket, disconnect: disconnectSocket }), [status]);
  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
};

export const useSocket = () => useContext(SocketContext);
