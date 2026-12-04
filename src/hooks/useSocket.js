import { useCallback, useEffect, useRef, useState } from 'react';

const RECONNECT_DELAY_MS = 1500;

/** Mantém o WebSocket conectado (com reconexão automática). */
export function useSocket({ onMessage, onOpen }) {
  const [online, setOnline] = useState(false);
  const socketRef = useRef(null);

  // Sempre chama a versão mais recente dos callbacks, sem reconectar
  const handlers = useRef({});
  handlers.current = { onMessage, onOpen };

  useEffect(() => {
    let closedByUs = false;
    let retryTimer;

    const connect = () => {
      const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${protocol}://${location.host}/ws`);
      socketRef.current = ws;

      ws.onopen = () => {
        setOnline(true);
        handlers.current.onOpen();
      };
      ws.onmessage = e => handlers.current.onMessage(JSON.parse(e.data));
      ws.onclose = () => {
        setOnline(false);
        if (!closedByUs) retryTimer = setTimeout(connect, RECONNECT_DELAY_MS);
      };
    };

    connect();
    return () => {
      closedByUs = true;
      clearTimeout(retryTimer);
      socketRef.current?.close();
    };
  }, []);

  const send = useCallback(message => {
    const ws = socketRef.current;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
  }, []);

  return { online, send };
}
