const enc = encodeURIComponent;

/** fetch que avisa o app quando a sessão expirou (401). */
async function request(url, options) {
  const res = await fetch(url, options);
  if (res.status === 401) window.dispatchEvent(new Event('unauthorized'));
  return res;
}

export const api = {
  // --- login (usa fetch direto: 401 aqui é "senha errada", não "sessão expirada")
  async session() {
    return (await fetch('/api/session')).ok;
  },

  /** Devolve 'ok', 'wrong' (senha errada), 'rate' (muitas tentativas) ou 'error'. */
  async login(password) {
    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (res.ok) return 'ok';
      return res.status === 429 ? 'rate' : res.status === 401 ? 'wrong' : 'error';
    } catch {
      return 'error';
    }
  },

  logout: () => fetch('/api/logout', { method: 'POST' }),

  // --- arquivos
  async files() {
    const res = await request('/api/files');
    return res.ok ? res.json() : [];
  },

  async annotations(name) {
    const res = await request('/api/ann/' + enc(name));
    return res.ok ? res.json() : {};
  },

  pdfUrl: name => '/pdf/' + enc(name),

  /** Envia o PDF e devolve o nome final salvo (ou null se falhar). */
  async upload(file) {
    const res = await request('/api/upload?name=' + enc(file.name), { method: 'POST', body: file });
    return res.ok ? (await res.json()).name : null;
  },

  async rename(from, to) {
    const res = await request('/api/rename', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ from, to }),
    });
    return res.ok;
  },

  remove: name => request('/api/files/' + enc(name), { method: 'DELETE' }),
};
