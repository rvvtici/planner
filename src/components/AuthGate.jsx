import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import Login from './Login.jsx';

/** Mostra o login até a pessoa estar autenticada; volta ao login se a sessão expirar. */
export default function AuthGate({ children }) {
  const [status, setStatus] = useState('checking'); // checking | in | out

  useEffect(() => {
    api.session().then(ok => setStatus(ok ? 'in' : 'out'));

    const onUnauthorized = () => setStatus('out');
    window.addEventListener('unauthorized', onUnauthorized);
    return () => window.removeEventListener('unauthorized', onUnauthorized);
  }, []);

  if (status === 'checking') return null;
  if (status === 'out') return <Login onSuccess={() => setStatus('in')} />;
  return children;
}
