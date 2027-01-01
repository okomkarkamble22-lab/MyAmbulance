// Makes the shared authenticated Socket.IO client available across the app.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import socket, { connectSocket, disconnectSocket, setSocketAuthToken } from '../services/socket.js';
import { useAuth } from './AuthContext.jsx';

const SocketContext = createContext({
  socket,
  status: 'disconnected',
  error: '',
  isConnected: false,
  connect: connectSocket,
  disconnect: disconnectSocket
});

export const SocketProvider = ({ children }) => {
  const { user } = useAuth();
  const [status, setStatus] = useState('disconnected');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) {
      setSocketAuthToken(null);
      disconnectSocket();
      setStatus('disconnected');
      setError('');
      return undefined;
    }

    setSocketAuthToken(window.sessionStorage.getItem('myambulance_session_token'));

    const onConnect = () => {
      setStatus('connected');
      setError('');
    };

    const onDisconnect = (reason) => {
      setStatus('disconnected');
      if (reason === 'io server disconnect') {
        setError('Live connection was closed by the server.');
      }
    };

    const onConnectError = (connectError) => {
      const code = connectError?.data?.code;
      setStatus('error');
      if (code === 'AUTHENTICATION_FAILED') {
        setError('Session expired or unauthorized. Please sign in again.');
        disconnectSocket();
      } else {
        setError('Live tracking connection is unavailable. Using fallback polling.');
      }
    };

    const onReconnectAttempt = () => {
      setStatus('reconnecting');
    };

    const onReconnect = () => {
      setStatus('connected');
      setError('');
    };

    const onReconnectFailed = () => {
      setStatus('error');
      setError('Unable to restore live tracking connection.');
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('connect_error', onConnectError);
    socket.io.on('reconnect_attempt', onReconnectAttempt);
    socket.io.on('reconnect', onReconnect);
    socket.io.on('reconnect_failed', onReconnectFailed);

    if (socket.connected) {
      setStatus('connected');
      setError('');
    } else {
      setStatus('connecting');
      connectSocket();
    }

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('connect_error', onConnectError);
      socket.io.off('reconnect_attempt', onReconnectAttempt);
      socket.io.off('reconnect', onReconnect);
      socket.io.off('reconnect_failed', onReconnectFailed);
    };
  }, [user?.id, user?.role]);

  const value = useMemo(() => ({
    socket,
    status,
    error,
    isConnected: status === 'connected',
    connect: connectSocket,
    disconnect: disconnectSocket
  }), [status, error]);

  return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
};

export const useSocket = () => useContext(SocketContext);
