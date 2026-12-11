const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const P = x => typeof x === 'string' ? JSON.parse(x) : x;
const TYPE_LABEL = { STACK: 'Stack', QUEUE: 'Queue', LINKED_LIST: 'Linked list', BST: 'BST', GRAPH: 'Graph', SORT: 'Sorting' };
let cur = null, busy = false, lastId = {};

function toast(msg, kind) {
  const d = document.createElement('div'); if (kind === 'err') d.className = 'err'; d.textContent = msg;
  $('#toast').appendChild(d); setTimeout(() => d.remove(), 3800);
}

/* ---------------- Auth ---------------- */
let mode = 'login';
$$('.tabs button').forEach(b => b.onclick = () => {
  mode = b.dataset.t; $$('.tabs button').forEach(x => x.classList.toggle('on', x === b));
  $('#emailRow').hidden = mode === 'login'; $('#aEmail').required = mode === 'register';
  $('#aBtn').textContent = mode === 'login' ? 'Sign in' : 'Create account'; $('#aErr').textContent = '';
  $('#aPass').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
});
$('#authForm').onsubmit = async e => {
  e.preventDefault(); $('#aErr').textContent = '';
  try {
    const body = { username: $('#aUser').value, password: $('#aPass').value };
    if (mode === 'register') body.email = $('#aEmail').value;
    API.setAuth(await API.post(mode === 'login' ? '/auth/login' : '/auth/register', body)); boot();
  } catch (err) { $('#aErr').textContent = err.message; }
};
$('#logout').onclick = async () => { try { await API.post('/auth/logout'); } catch (e) {} API.clear(); location.reload(); };

function boot() {
  $('#auth').hidden = true; $('#app').hidden = false; $('#meName').textContent = API.user; go('dashboard');
}
if (API.token) boot();

/* ---------------- Navigation ---------------- */
$('#nav').onclick = e => { const b = e.target.closest('button'); if (b) go(b.dataset.v); };
async function go(v, id) {
  if (busy) return;
  $$('#nav button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  const key = CFG[v] ? 'ws' : v;
  $$('.view').forEach(s => s.hidden = s.id !== 'view-' + key);
  try {
    if (v === 'dashboard') await loadDashboard();
    else if (v === 'history') await loadHistory();
    else if (v === 'analytics') await loadAnalytics();
    else await openWorkspace(v, id);
  } catch (e) { toast(e.message, 'err'); }
}

/* ---------------- Workspace ---------------- */
async function openWorkspace(type, id) {
  let list = await API.get('/structures?type=' + type);
  if (!list.length) { await API.post('/structures', { type, name: 'My ' + CFG[type].title.toLowerCase(), state: EMPTY[type]() }); list = await API.get('/structures?type=' + type); }
  const pick = id || (list.find(s => s.structure_id === lastId[type]) || list[0]).structure_id;
  await loadStructure(pick); renderWorkspace(list);
}
async function loadStructure(id) {
  const d = await API.get('/structures/' + id);
  cur = { id: d.structure_id, type: d.type_name, name: d.name, state: P(d.state), seq: d.current_seq, max: d.max_seq };
  lastId[cur.type] = cur.id;
}
function renderWorkspace(list) {
  const c = CFG[cur.type];
  $('#view-ws').innerHTML = `
  <div class="ws-head"><div><h2>${c.title}</h2><p>${c.sub}</p></div>
    <div class="row wrap"><select id="sel" aria-label="Structure">${list.map(s => `<option value="${s.structure_id}" ${s.structure_id === cur.id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select>
    <button class="btn" id="bNew">New</button><button class="btn danger" id="bDrop">Delete</button></div></div>
  <div class="stage" id="stage"></div><div class="msg" id="msg"></div>
  <div class="panel controls"><div class="row wrap" style="margin-bottom:12px">
    <input id="val" placeholder="Value"><input id="aux" placeholder="${c.aux}" style="width:230px">
    ${cur.type === 'SORT' ? `<select id="algo">${Object.keys(SORTS).map(n => `<option>${n}</option>`).join('')}</select>` : ''}
    <label class="row sub">Speed <input type="range" id="speed" min="1" max="10" value="6" style="width:110px;padding:0"></label></div>
    <div class="row wrap" id="btns">${c.btns.map(b => `<button class="btn ${['sort', 'bench'].includes(b[0]) ? 'primary' : ''}" data-a="${b[0]}">${b[1]}</button>`).join('')}</div></div>
  <div class="grid2">
    <div class="panel"><div class="row between"><h3>Undo and redo</h3><span class="sub" id="seqInfo"></span></div>
      <div class="row"><button class="btn" id="bUndo">Undo</button><button class="btn" id="bRedo">Redo</button></div>
      <h3 style="margin-top:20px">Save and restore</h3>
      <div class="row"><input id="snapLbl" placeholder="Snapshot name" style="flex:1"><button class="btn primary" id="bSave">Save</button></div><div id="snaps"></div></div>
    <div class="panel"><h3>Recent operations on this structure</h3><div id="recent"></div></div></div>`;
  draw();
  $('#sel').onchange = async e => { await loadStructure(+e.target.value); renderWorkspace(await API.get('/structures?type=' + cur.type)); };
  $('#bNew').onclick = async () => {
    const name = prompt('Name for the new ' + c.title.toLowerCase() + ':'); if (!name || !name.trim()) return;
    try { const r = await API.post('/structures', { type: cur.type, name: name.trim(), state: EMPTY[cur.type]() }); go(cur.type, r.structure_id); } catch (e) { toast(e.message, 'err'); }
  };
  $('#bDrop').onclick = async () => {
    if (!confirm(`Delete "${cur.name}" with its history and snapshots?`)) return;
    try { await API.del('/structures/' + cur.id); delete lastId[cur.type]; toast('Structure deleted'); go(cur.type); } catch (e) { toast(e.message, 'err'); }
  };
  $('#btns').onclick = e => { const b = e.target.closest('button'); if (b) run(b.dataset.a); };
  $('#bUndo').onclick = () => undoRedo('undo'); $('#bRedo').onclick = () => undoRedo('redo');
  $('#bSave').onclick = saveSnapshot;
  $('#val').onkeydown = e => { if (e.key === 'Enter') { const f = CFG[cur.type].btns[0][0]; run(f); } };
  refreshSide();
}
function draw(hl, state) { const st = $('#stage'); if (st) st.innerHTML = VIEW[cur.type](state || cur.state, hl || {}); }
function setMsg(t, status) { const m = $('#msg'); if (m) { m.textContent = t; m.className = 'msg ' + (status || ''); } }
function setBusy(b) { busy = b; $$('#view-ws button, #view-ws select').forEach(x => x.disabled = b); if (!b) updUndo(); }
function updUndo() { const u = $('#bUndo'), r = $('#bRedo'); if (!u) return; u.disabled = cur.seq <= 0; r.disabled = cur.seq >= cur.max; $('#seqInfo').textContent = `version ${cur.seq} of ${cur.max}`; }

async function play(steps, pre) {
  const speed = +($('#speed') ? $('#speed').value : 6);
  for (const st of steps) {
    const frame = st.s !== undefined, d = frame ? Math.max(6, (900 - speed * 85) / 10) : 950 - speed * 85;
    draw(frame ? st.hl : st, frame ? st.s : pre); await sleep(d);
  }
}

async function run(action) {
  if (busy || !cur) return;
  const v = $('#val').value.trim(), x = $('#aux').value.trim(), algo = $('#algo') ? $('#algo').value : null;
  const t0 = performance.now(); let res;
  try { res = ENGINE[cur.type](cur.state, action, v, x, { algo }); } catch (e) { toast(e.message, 'err'); return; }
  const us = Math.round((performance.now() - t0) * 1000), pre = cur.state;
  setBusy(true);
  try {
    if (res.steps.length) await play(res.steps, pre);
    if (res.mutates) cur.state = res.state;
    draw(res.flash || {}); setMsg(res.msg, res.status);
    const r = await API.post(`/structures/${cur.id}/operations`, { op: res.op, detail: res.detail, value: res.value, position: res.pos, mutates: res.mutates,
      state: res.mutates ? res.state : null, size: SIZE(cur.type, res.mutates ? res.state : cur.state), execUs: us, status: res.status });
    cur.seq = r.current_seq; cur.max = r.max_seq;
    for (const a of (res.algos || (res.algo ? [res.algo] : [])))
      await API.post('/algorithm-runs', { algorithm: a.name, inputSize: a.n, comparisons: a.cmp, swaps: a.sw, execMs: a.ms, inputType: a.type || 'random', structureId: cur.id });
    if (res.flash) { await sleep(650); draw(); }
    if ($('#val') && res.status === 'SUCCESS' && res.mutates) $('#val').value = '';
  } catch (e) { toast(e.message, 'err'); await loadStructure(cur.id); draw(); }
  finally { setBusy(false); refreshSide(); }
}

async function undoRedo(dir) {
  if (busy) return;
  try {
    const r = await API.post(`/structures/${cur.id}/${dir}`);
    cur.state = P(r.state); cur.seq = r.current_seq; cur.max = r.max_seq; draw(); setMsg(dir === 'undo' ? 'Undid the last change' : 'Redid the change', 'SUCCESS');
  } catch (e) { toast(e.message, 'err'); }
  refreshSide();
}
async function saveSnapshot() {
  try { await API.post(`/structures/${cur.id}/snapshots`, { label: $('#snapLbl').value }); $('#snapLbl').value = ''; toast('Snapshot saved'); } catch (e) { toast(e.message, 'err'); }
  refreshSide();
}
async function restoreSnapshot(id) {
  if (busy) return;
  try { const r = await API.post(`/snapshots/${id}/restore`); cur.state = P(r.state); cur.seq = r.current_seq; cur.max = r.max_seq; draw(); setMsg('Snapshot restored', 'SUCCESS'); } catch (e) { toast(e.message, 'err'); }
  refreshSide();
}
async function refreshSide() {
  if (!cur || !$('#snaps')) return; updUndo();
  try {
    const [sn, rec] = await Promise.all([API.get(`/structures/${cur.id}/snapshots`), API.get(`/history?structureId=${cur.id}&limit=8`)]);
    $('#snaps').innerHTML = sn.length ? sn.map(s => `<div class="snap"><div>${esc(s.label)}<br><small>${s.saved_at} · ${s.size} items</small></div><button class="btn sm" data-r="${s.snapshot_id}">Restore</button></div>`).join('') : '<p class="empty" style="margin-top:10px">No snapshots yet.</p>';
    $$('#snaps [data-r]').forEach(b => b.onclick = () => restoreSnapshot(b.dataset.r));
    $('#recent').innerHTML = rec.map(r => `<div class="rec"><div>${esc(r.detail || r.op_name)}<br><small>${r.created_at}</small></div><span class="pill ${r.status}">${r.op_name}</span></div>`).join('');
  } catch (e) { /* non-critical */ }
}

/* ---------------- Charts helpers ---------------- */
function hbars(data, empty) {
  if (!data.length) return `<p class="empty">${empty || 'No data yet.'}</p>`; const mx = Math.max(...data.map(d => +d.value), 1e-9);
  return data.map(d => `<div class="hb"><span>${esc(d.label)}</span><i style="width:${Math.max(1, d.value / mx * 100)}%"></i><span>${d.fmt || d.value}</span></div>`).join('');
}
const COLORS = ['#2a4bff', '#f5a524', '#18a36b', '#e0453a', '#8b5cf6', '#18a0c9', '#c2410c', '#475569', '#db2777'];

/* ---------------- Dashboard ---------------- */
async function loadDashboard() {
  const [sum, list] = await Promise.all([API.get('/analytics/summary'), API.get('/structures')]), t = sum.totals, mx = Math.max(...sum.daily.map(d => +d.value), 1);
  $('#view-dashboard').innerHTML = `<h2>Welcome back, ${esc(API.user)}</h2><p class="sub">Last activity: ${t.last_active || 'none yet'}</p>
  <div class="cards"><div class="panel stat"><b>${t.structures}</b><span>structures</span></div><div class="panel stat"><b>${t.total_operations}</b><span>operations logged</span></div>
    <div class="panel stat"><b>${t.snapshots}</b><span>snapshots saved</span></div><div class="panel stat"><b>${t.algorithm_runs}</b><span>algorithm runs</span></div></div>
  <div class="grid2" style="margin-bottom:16px"><div class="panel"><h3>Operations, last 14 days</h3><div class="cols">${sum.daily.map(d => `<div title="${d.value}"><i style="height:${d.value / mx * 100}%"></i>${d.label.slice(3)}</div>`).join('')}</div></div>
    <div class="panel"><h3>By operation</h3>${hbars(sum.byOp)}<h3 style="margin-top:14px">By structure type</h3>${hbars(sum.byType)}</div></div>
  <div class="panel"><h3>My structures</h3>${list.length ? `<div class="tw"><table><tr><th>Name</th><th>Type</th><th>Items</th><th>Version</th><th>Updated</th><th></th></tr>
    ${list.map(s => `<tr><td>${esc(s.name)}</td><td>${TYPE_LABEL[s.type_name]}</td><td>${s.size}</td><td>${s.current_seq}/${s.max_seq}</td><td>${s.updated_at}</td><td><button class="btn sm" data-o="${s.structure_id}" data-t="${s.type_name}">Open</button></td></tr>`).join('')}</table></div>` : '<p class="empty">Nothing here yet. Pick a structure from the sidebar to start.</p>'}</div>`;
  $$('#view-dashboard [data-o]').forEach(b => b.onclick = () => go(b.dataset.t, +b.dataset.o));
}

/* ---------------- History ---------------- */
let hf = { type: '', op: '' };
async function loadHistory() {
  const ops = ['CREATE', 'INSERT', 'DELETE', 'MODIFY', 'SEARCH', 'TRAVERSE', 'SORT', 'BENCHMARK', 'UNDO', 'REDO', 'SAVE', 'RESTORE', 'DROP'];
  const rows = await API.get(`/history?limit=300&type=${hf.type}&op=${hf.op}`);
  $('#view-history').innerHTML = `<h2>Operation history</h2><p class="sub">Every action is stored in MySQL table <b>operations_log</b>, newest first.</p>
  <div class="filters"><select id="fT"><option value="">All structures</option>${Object.entries(TYPE_LABEL).map(([k, v]) => `<option value="${k}" ${hf.type === k ? 'selected' : ''}>${v}</option>`).join('')}</select>
  <select id="fO"><option value="">All operations</option>${ops.map(o => `<option ${hf.op === o ? 'selected' : ''}>${o}</option>`).join('')}</select></div>
  <div class="panel"><div class="tw"><table><tr><th>Time</th><th>Structure</th><th>Type</th><th>Operation</th><th>Detail</th><th>Result</th><th>Time (µs)</th></tr>
  ${rows.map(r => `<tr><td>${r.created_at}</td><td>${esc(r.structure_name || '')}</td><td>${TYPE_LABEL[r.type_name] || '—'}</td><td>${r.op_name}</td><td>${esc(r.detail || '')}</td><td><span class="pill ${r.status}">${r.status}</span></td><td>${r.exec_time_us}</td></tr>`).join('') || '<tr><td colspan="7" class="empty">No operations match.</td></tr>'}</table></div></div>`;
  $('#fT').onchange = e => { hf.type = e.target.value; loadHistory(); }; $('#fO').onchange = e => { hf.op = e.target.value; loadHistory(); };
}

/* ---------------- Analytics ---------------- */
async function loadAnalytics() {
  const [al, runs] = await Promise.all([API.get('/analytics/algorithms'), API.get('/analytics/runs')]);
  const sorting = al.filter(a => a.category === 'SORTING'), names = [...new Set(runs.map(r => r.algorithm))];
  let scatter = '<p class="empty">Run a benchmark on the Sorting page to see time against input size.</p>';
  const pts = runs.filter(r => r.category === 'SORTING');
  if (pts.length) {
    const W = 640, H = 300, mx = Math.max(...pts.map(r => r.input_size)), my = Math.max(...pts.map(r => +r.exec_time_ms), 1e-6), col = n => COLORS[names.indexOf(n) % COLORS.length];
    scatter = `<div class="svgwrap"><svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px"><line x1="50" y1="260" x2="620" y2="260" stroke="#8a93ab"/><line x1="50" y1="20" x2="50" y2="260" stroke="#8a93ab"/>
    <text x="335" y="290" style="font-size:12px">input size (max ${mx})</text><text x="22" y="30" style="font-size:11px">${my.toFixed(2)} ms</text>
    ${pts.map(r => `<circle cx="${50 + r.input_size / mx * 560}" cy="${260 - r.exec_time_ms / my * 235}" r="4" fill="${col(r.algorithm)}" opacity=".75"><title>${r.algorithm}: n=${r.input_size}, ${r.exec_time_ms} ms</title></circle>`).join('')}</svg></div>
    <div class="legend">${[...new Set(pts.map(r => r.algorithm))].map(n => `<span><b style="background:${col(n)}"></b>${n}</span>`).join('')}</div>`;
  }
  $('#view-analytics').innerHTML = `<h2>Algorithm analytics</h2><p class="sub">Aggregated from <b>algorithm_runs</b> through the view <b>v_algorithm_performance</b>. Run the Benchmark button on the Sorting page to add data.</p>
  <div class="grid2" style="margin:18px 0"><div class="panel"><h3>Average time per run (ms)</h3>${hbars(al.map(a => ({ label: a.algorithm, value: +a.avg_ms, fmt: (+a.avg_ms).toFixed(3) })), 'No runs recorded yet.')}</div>
    <div class="panel"><h3>Average comparisons</h3>${hbars(al.map(a => ({ label: a.algorithm, value: +a.avg_comparisons, fmt: a.avg_comparisons })), 'No runs recorded yet.')}</div></div>
  <div class="panel" style="margin-bottom:16px"><h3>Execution time against input size (sorting)</h3>${scatter}</div>
  <div class="panel"><h3>Performance table</h3><div class="tw"><table><tr><th>Algorithm</th><th>Rank</th><th>Runs</th><th>Avg ms</th><th>Min ms</th><th>Max ms</th><th>Avg comparisons</th><th>Avg swaps</th><th>Avg n</th><th>Best</th><th>Average</th><th>Worst</th><th>Space</th></tr>
  ${al.map(a => `<tr><td>${a.algorithm}</td><td>${a.speed_rank}</td><td>${a.runs}</td><td>${a.avg_ms}</td><td>${a.min_ms}</td><td>${a.max_ms}</td><td>${a.avg_comparisons}</td><td>${a.avg_swaps}</td><td>${a.avg_input_size}</td><td>${a.best_case}</td><td>${a.avg_case}</td><td>${a.worst_case}</td><td>${a.space_complexity}</td></tr>`).join('') || '<tr><td colspan="13" class="empty">No algorithm runs yet.</td></tr>'}</table></div></div>`;
}
