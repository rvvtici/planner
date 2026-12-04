import { useState } from 'react';
import { api } from '../lib/api.js';

const MESSAGES = {
  wrong: 'Senha incorreta.',
  rate: 'Muitas tentativas. Tente de novo em alguns minutos.',
  error: 'Não foi possível conectar ao servidor.',
};

export default function Login({ onSuccess }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const result = await api.login(password);
    setBusy(false);
    if (result === 'ok') onSuccess();
    else setError(MESSAGES[result]);
  }

  return (
    <div className="flex h-full items-center justify-center bg-zinc-200 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">
      <form
        onSubmit={submit}
        className="flex w-72 flex-col gap-3 rounded-lg border border-zinc-300 bg-zinc-50 p-5 dark:border-zinc-700 dark:bg-zinc-900"
      >
        <h1 className="text-base font-semibold">PDF Sync</h1>
        <input
          type="password"
          value={password}
          onChange={e => setPassword(e.target.value)}
          placeholder="Senha"
          autoFocus
          className="rounded-md border border-zinc-300 bg-transparent px-2.5 py-1.5 dark:border-zinc-700"
        />
        {error && <p className="text-xs text-red-600">{error}</p>}
        <button
          disabled={busy || !password}
          className="cursor-pointer rounded-md border border-blue-600 bg-blue-600 px-2.5 py-1.5 text-white disabled:opacity-50 dark:border-blue-400 dark:bg-blue-400 dark:text-zinc-900"
        >
          Entrar
        </button>
      </form>
    </div>
  );
}
