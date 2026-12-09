import { useEffect, useRef, useState } from 'react';
import { createBoardSocket, createStaffSocket } from '../lib/socket.js';

export function useSocketSync({
  mode,
  token = null,
  events = [],
  onSync,
  enabled = true,
}) {
  const [liveStatus, setLiveStatus] = useState(
    enabled ? 'connecting' : 'disconnected'
  );
  const hasConnectedRef = useRef(false);
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;
  const eventsKey = events.join('|');

  useEffect(() => {
    if (!enabled) {
      setLiveStatus('disconnected');
      return undefined;
    }

    if (mode === 'staff' && !token) {
      setLiveStatus('disconnected');
      return undefined;
    }

    hasConnectedRef.current = false;
    setLiveStatus('connecting');

    const socket =
      mode === 'staff' ? createStaffSocket(token) : createBoardSocket();

    const handleConnect = () => {
      setLiveStatus('connected');
      if (hasConnectedRef.current) {
        onSyncRef.current?.();
      }
      hasConnectedRef.current = true;
    };

    const handleDisconnect = () => {
      setLiveStatus('reconnecting');
    };

    const handleConnectError = () => {
      setLiveStatus('disconnected');
    };

    const handleEvent = () => {
      onSyncRef.current?.();
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);

    const eventList = eventsKey ? eventsKey.split('|') : [];
    for (const evt of eventList) {
      socket.on(evt, handleEvent);
    }

    return () => {
      socket.disconnect();
    };
  }, [mode, token, enabled, eventsKey]);

  return liveStatus;
}
