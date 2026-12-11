const API = {
  token: localStorage.getItem('dsms_token'),
  user: localStorage.getItem('dsms_user'),
  async req(method, url, body) {
    const headers = { 'Content-Type': 'application/json' };
    if (API.token) headers.Authorization = 'Bearer ' + API.token;
    const r = await fetch('/api' + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
    let d = null; try { d = await r.json(); } catch (e) {}
    if (r.status === 401 && !url.startsWith('/auth/login')) { API.clear(); location.reload(); throw new Error('Session expired'); }
    if (!r.ok) throw new Error((d && d.error) || 'Request failed (' + r.status + ')');
    return d;
  },
  get: u => API.req('GET', u),
  post: (u, b) => API.req('POST', u, b || {}),
  del: u => API.req('DELETE', u),
  setAuth(d) { API.token = d.token; API.user = d.username; localStorage.setItem('dsms_token', d.token); localStorage.setItem('dsms_user', d.username); },
  clear() { API.token = API.user = null; localStorage.removeItem('dsms_token'); localStorage.removeItem('dsms_user'); }
};
