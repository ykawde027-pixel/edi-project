/* ===== Data structure engines (pure logic) and views (rendering) ===== */
const clone = o => JSON.parse(JSON.stringify(o));
const R = o => Object.assign({ status: 'SUCCESS', mutates: false, steps: [], flash: null, pos: null, value: null, msg: '' }, o);
const FAIL = (s, op, detail, msg, status = 'FAILED') => R({ state: s, op, detail, msg, status });
const need = (v, n = 'Value') => { if (v === '' || v == null) throw new Error(n + ' is required'); };
const num = (v, n = 'Value') => { const x = Number(v); if (v === '' || v == null || isNaN(x)) throw new Error(n + ' must be a number'); return x; };
const idx = (x, len, allowEnd = false) => {
  const n = parseInt(x, 10), max = allowEnd ? len : len - 1;
  if (x === '' || isNaN(n) || n < 0 || n > max) throw new Error('Aux must be a position between 0 and ' + Math.max(max, 0));
  return n;
};
const ekey = (a, b) => [a, b].sort().join('|');

const EMPTY = { STACK: () => ({ items: [] }), QUEUE: () => ({ items: [] }), LINKED_LIST: () => ({ items: [] }),
  SORT: () => ({ items: [] }), BST: () => ({ root: null }), GRAPH: () => ({ nodes: [], edges: [] }) };

function countNodes(n) { return n ? 1 + countNodes(n.l) + countNodes(n.r) : 0; }
const SIZE = (t, s) => t === 'BST' ? countNodes(s.root) : t === 'GRAPH' ? s.nodes.length : s.items.length;

/* ---------- Stack / Queue / Linked list / Sort array ---------- */
function arrayEngine(T, s, a, v, x) {
  s = clone(s); const it = s.items, n = it.length;
  const label = { STACK: 'Stack', QUEUE: 'Queue', LINKED_LIST: 'List', SORT: 'Array' }[T];
  const lin = (val, rev) => {
    const steps = []; let f = -1;
    for (let k = 0; k < n; k++) { const i = rev ? n - 1 - k : k; steps.push({ [i]: 'cur' }); if (it[i] === val) { f = i; steps.push({ [i]: 'found' }); break; } }
    return { steps, f };
  };
  switch (a) {
    case 'push': case 'enqueue': case 'tail': {
      need(v); it.push(v);
      return R({ state: s, op: 'INSERT', detail: `${a.toUpperCase()} ${v}`, value: v, pos: n, mutates: true, flash: { [n]: 'new' }, msg: `Inserted ${v} at position ${n}` });
    }
    case 'head': {
      need(v); it.unshift(v);
      return R({ state: s, op: 'INSERT', detail: `INSERT HEAD ${v}`, value: v, pos: 0, mutates: true, flash: { 0: 'new' }, msg: `Inserted ${v} at the head` });
    }
    case 'insat': {
      need(v); const p = idx(x, n, true); it.splice(p, 0, v);
      return R({ state: s, op: 'INSERT', detail: `INSERT ${v} AT ${p}`, value: v, pos: p, mutates: true, flash: { [p]: 'new' }, msg: `Inserted ${v} at position ${p}` });
    }
    case 'pop': case 'dequeue': {
      if (!n) return FAIL(s, 'DELETE', a.toUpperCase(), T === 'STACK' ? 'Stack underflow: the stack is empty' : 'Queue underflow: the queue is empty');
      const i = a === 'pop' ? n - 1 : 0, val = it.splice(i, 1)[0];
      return R({ state: s, op: 'DELETE', detail: `${a.toUpperCase()} ${val}`, value: val, pos: i, mutates: true, steps: [{ [i]: 'del' }], msg: `Removed ${val}` });
    }
    case 'delval': {
      need(v); const { steps, f } = lin(v);
      if (f < 0) return R({ state: s, op: 'DELETE', detail: `DELETE ${v}`, value: v, status: 'NOT_FOUND', steps, msg: `${v} not found` });
      steps[steps.length - 1] = { [f]: 'del' }; it.splice(f, 1);
      return R({ state: s, op: 'DELETE', detail: `DELETE ${v}`, value: v, pos: f, mutates: true, steps, msg: `Deleted ${v} from position ${f}` });
    }
    case 'delat': {
      if (!n) return FAIL(s, 'DELETE', 'DELETE AT', label + ' is empty');
      const p = idx(x, n), val = it.splice(p, 1)[0];
      return R({ state: s, op: 'DELETE', detail: `DELETE AT ${p} (${val})`, value: val, pos: p, mutates: true, steps: [{ [p]: 'del' }], msg: `Deleted ${val} at position ${p}` });
    }
    case 'peek': {
      if (!n) return FAIL(s, 'SEARCH', 'PEEK', label + ' is empty');
      const i = T === 'STACK' ? n - 1 : 0;
      return R({ state: s, op: 'SEARCH', detail: `PEEK ${it[i]}`, value: it[i], pos: i, steps: [{ [i]: 'found' }], msg: `${T === 'STACK' ? 'Top' : 'Front'} is ${it[i]}` });
    }
    case 'search': {
      need(v); const { steps, f } = lin(v, T === 'STACK');
      return R({ state: s, op: 'SEARCH', detail: `SEARCH ${v}`, value: v, pos: f < 0 ? null : f, steps, status: f < 0 ? 'NOT_FOUND' : 'SUCCESS',
        msg: f < 0 ? `${v} not found after ${steps.length} comparisons` : `Found ${v} at position ${f} after ${steps.length - 1} comparisons` });
    }
    case 'modify': {
      need(v); if (!n) return FAIL(s, 'MODIFY', 'MODIFY', label + ' is empty');
      const p = idx(x, n), old = it[p]; it[p] = v;
      return R({ state: s, op: 'MODIFY', detail: `MODIFY [${p}] ${old} -> ${v}`, value: v, pos: p, mutates: true, steps: [{ [p]: 'cur' }], flash: { [p]: 'new' }, msg: `Changed position ${p} from ${old} to ${v}` });
    }
  }
  throw new Error('Unknown action');
}

/* ---------- Sorting algorithms (instrumented) ---------- */
const SORTS = {
  'Bubble Sort'(a, c) {
    const n = a.length;
    for (let i = 0; i < n - 1; i++) { let sw = false;
      for (let j = 0; j < n - i - 1; j++) {
        c.cmp++; c.rec && c.rec(a, { [j]: 'cmp', [j + 1]: 'cmp' });
        if (a[j] > a[j + 1]) { [a[j], a[j + 1]] = [a[j + 1], a[j]]; c.sw++; sw = true; c.rec && c.rec(a, { [j]: 'swap', [j + 1]: 'swap' }); }
      }
      if (!sw) break; }
  },
  'Selection Sort'(a, c) {
    const n = a.length;
    for (let i = 0; i < n - 1; i++) { let m = i;
      for (let j = i + 1; j < n; j++) { c.cmp++; c.rec && c.rec(a, { [m]: 'found', [j]: 'cmp' }); if (a[j] < a[m]) m = j; }
      if (m !== i) { [a[i], a[m]] = [a[m], a[i]]; c.sw++; c.rec && c.rec(a, { [i]: 'swap', [m]: 'swap' }); } }
  },
  'Insertion Sort'(a, c) {
    for (let i = 1; i < a.length; i++) { const k = a[i]; let j = i - 1;
      while (j >= 0) { c.cmp++; c.rec && c.rec(a, { [j]: 'cmp', [j + 1]: 'cmp' });
        if (a[j] > k) { a[j + 1] = a[j]; c.sw++; j--; } else break; }
      a[j + 1] = k; c.rec && c.rec(a, { [j + 1]: 'swap' }); }
  },
  'Merge Sort'(a, c) {
    const m = (l, r) => {
      if (l >= r) return; const mid = (l + r) >> 1; m(l, mid); m(mid + 1, r);
      const L = a.slice(l, mid + 1), Rr = a.slice(mid + 1, r + 1); let i = 0, j = 0, k = l;
      while (i < L.length && j < Rr.length) { c.cmp++; a[k++] = L[i] <= Rr[j] ? L[i++] : Rr[j++]; c.sw++; c.rec && c.rec(a, { [k - 1]: 'swap' }); }
      while (i < L.length) { a[k++] = L[i++]; c.sw++; c.rec && c.rec(a, { [k - 1]: 'swap' }); }
      while (j < Rr.length) { a[k++] = Rr[j++]; c.sw++; c.rec && c.rec(a, { [k - 1]: 'swap' }); }
    };
    m(0, a.length - 1);
  },
  'Quick Sort'(a, c) {
    const q = (l, r) => {
      if (l >= r) return; const p = a[r]; let i = l;
      for (let j = l; j < r; j++) { c.cmp++; c.rec && c.rec(a, { [j]: 'cmp', [r]: 'found' });
        if (a[j] < p) { [a[i], a[j]] = [a[j], a[i]]; c.sw++; c.rec && c.rec(a, { [i]: 'swap', [j]: 'swap' }); i++; } }
      [a[i], a[r]] = [a[r], a[i]]; c.sw++; c.rec && c.rec(a, { [i]: 'swap', [r]: 'swap' });
      q(l, i - 1); q(i + 1, r);
    };
    q(0, a.length - 1);
  },
  'Heap Sort'(a, c) {
    const n = a.length;
    const sift = (i, e) => { for (;;) { const l = 2 * i + 1, r = l + 1; let m = i;
      if (l < e) { c.cmp++; if (a[l] > a[m]) m = l; } if (r < e) { c.cmp++; if (a[r] > a[m]) m = r; }
      if (m === i) return; [a[i], a[m]] = [a[m], a[i]]; c.sw++; c.rec && c.rec(a, { [i]: 'swap', [m]: 'swap' }); i = m; } };
    for (let i = (n >> 1) - 1; i >= 0; i--) sift(i, n);
    for (let e = n - 1; e > 0; e--) { [a[0], a[e]] = [a[e], a[0]]; c.sw++; c.rec && c.rec(a, { 0: 'swap', [e]: 'swap' }); sift(0, e); }
  }
};

function sortEngine(s, a, v, x, o) {
  if (a === 'gen') {
    const n = v ? parseInt(v, 10) : 15; if (!(n >= 1 && n <= 100)) throw new Error('Value = how many numbers (1-100)');
    s = clone(s); s.items = Array.from({ length: n }, () => 1 + Math.floor(Math.random() * 99));
    return R({ state: s, op: 'INSERT', detail: `GENERATE ${n} random values`, value: n, mutates: true, msg: `Generated ${n} random values` });
  }
  if (a === 'bench') {
    const N = v ? parseInt(v, 10) : 2000; if (!(N >= 8 && N <= 10000)) throw new Error('Value = largest array size (8-10000)');
    const algos = [];
    for (const n of [N >> 2, N >> 1, N]) {
      const base = Array.from({ length: n }, () => Math.floor(Math.random() * 1e6));
      for (const name of Object.keys(SORTS)) {
        const arr = base.slice(), c = { cmp: 0, sw: 0 }, t0 = performance.now();
        SORTS[name](arr, c); algos.push({ name, n, cmp: c.cmp, sw: c.sw, ms: performance.now() - t0, type: 'random' });
      }
    }
    const last = algos.filter(r => r.n === N).sort((p, q) => p.ms - q.ms);
    return R({ state: s, op: 'BENCHMARK', detail: `BENCHMARK ${algos.length} runs up to n=${N}`, value: N, algos,
      msg: `n=${N}: ` + last.map(r => `${r.name.replace(' Sort', '')} ${r.ms.toFixed(2)}ms`).join(' | ') });
  }
  if (a === 'sort') {
    const name = o.algo, base = s.items.slice();
    if (base.length < 2) return FAIL(s, 'SORT', name, 'Add at least 2 numbers first');
    const a1 = base.slice(), c1 = { cmp: 0, sw: 0 }, t0 = performance.now();
    SORTS[name](a1, c1); const ms = performance.now() - t0;
    let steps = [];
    if (base.length <= 80) {
      const frames = []; SORTS[name](base.slice(), { cmp: 0, sw: 0, rec: (arr, hl) => frames.push({ s: { items: arr.slice() }, hl }) });
      const k = Math.ceil(frames.length / 250); steps = frames.filter((_, i) => i % k === 0);
    }
    return R({ state: { items: a1 }, op: 'SORT', detail: `${name}: ${c1.cmp} comparisons, ${c1.sw} swaps`, value: name, mutates: true, steps,
      algo: { name, n: base.length, cmp: c1.cmp, sw: c1.sw, ms, type: 'user' }, msg: `${name} finished: ${c1.cmp} comparisons, ${c1.sw} swaps, ${ms.toFixed(3)} ms` });
  }
  if (['tail', 'delval', 'search', 'modify'].includes(a)) { need(v); v = num(v); }
  return arrayEngine('SORT', s, a, v, x);
}

/* ---------- Binary search tree ---------- */
function bstEngine(s, a, v, x) {
  s = clone(s);
  const path = val => { const p = []; let n = s.root; while (n) { p.push(n.v); if (val === n.v) return { p, f: true }; n = val < n.v ? n.l : n.r; } return { p, f: false }; };
  const pSteps = (p, last) => p.map((z, i) => ({ [z]: i === p.length - 1 ? last : 'cur' }));
  const ins = val => { const nn = { v: val, l: null, r: null }; if (!s.root) { s.root = nn; return; } let n = s.root;
    for (;;) { if (val < n.v) { if (!n.l) { n.l = nn; return; } n = n.l; } else { if (!n.r) { n.r = nn; return; } n = n.r; } } };
  const del = (n, val) => { if (!n) return null; if (val < n.v) n.l = del(n.l, val); else if (val > n.v) n.r = del(n.r, val);
    else { if (!n.l) return n.r; if (!n.r) return n.l; let m = n.r; while (m.l) m = m.l; n.v = m.v; n.r = del(n.r, m.v); } return n; };
  switch (a) {
    case 'insert': { const val = num(v); const { p, f } = path(val);
      if (f) return FAIL(s, 'INSERT', `INSERT ${val}`, `${val} already exists in the tree`);
      ins(val); return R({ state: s, op: 'INSERT', detail: `INSERT ${val}`, value: val, mutates: true, steps: pSteps(p, 'cur'), flash: { [val]: 'new' }, msg: `Inserted ${val} after ${p.length} comparisons` }); }
    case 'search': { const val = num(v); const { p, f } = path(val);
      return R({ state: s, op: 'SEARCH', detail: `SEARCH ${val}`, value: val, status: f ? 'SUCCESS' : 'NOT_FOUND', steps: pSteps(p, f ? 'found' : 'cur'), msg: f ? `Found ${val} after ${p.length} comparisons` : `${val} not found` }); }
    case 'delete': { const val = num(v); const { p, f } = path(val);
      if (!f) return R({ state: s, op: 'DELETE', detail: `DELETE ${val}`, value: val, status: 'NOT_FOUND', steps: pSteps(p, 'cur'), msg: `${val} not found` });
      s.root = del(s.root, val); return R({ state: s, op: 'DELETE', detail: `DELETE ${val}`, value: val, mutates: true, steps: pSteps(p, 'del'), msg: `Deleted ${val}` }); }
    case 'modify': { const o = num(v, 'Value'), nw = num(x, 'Aux (new value)'); const { p, f } = path(o);
      if (!f) return R({ state: s, op: 'MODIFY', detail: `MODIFY ${o} -> ${nw}`, value: nw, status: 'NOT_FOUND', steps: pSteps(p, 'cur'), msg: `${o} not found` });
      if (path(nw).f) return FAIL(s, 'MODIFY', `MODIFY ${o} -> ${nw}`, `${nw} already exists`);
      s.root = del(s.root, o); ins(nw); return R({ state: s, op: 'MODIFY', detail: `MODIFY ${o} -> ${nw}`, value: nw, mutates: true, steps: pSteps(p, 'del'), flash: { [nw]: 'new' }, msg: `Replaced ${o} with ${nw}` }); }
    case 'inorder': case 'preorder': case 'postorder': case 'level': {
      const order = [];
      const w = { inorder: n => { if (n) { w.inorder(n.l); order.push(n.v); w.inorder(n.r); } },
        preorder: n => { if (n) { order.push(n.v); w.preorder(n.l); w.preorder(n.r); } },
        postorder: n => { if (n) { w.postorder(n.l); w.postorder(n.r); order.push(n.v); } },
        level: r => { const q = r ? [r] : []; while (q.length) { const n = q.shift(); order.push(n.v); if (n.l) q.push(n.l); if (n.r) q.push(n.r); } } };
      w[a](s.root);
      if (!order.length) return FAIL(s, 'TRAVERSE', a.toUpperCase(), 'The tree is empty');
      const steps = order.map((_, i) => Object.fromEntries(order.slice(0, i + 1).map((z, j) => [z, j === i ? 'cur' : 'vis'])));
      return R({ state: s, op: 'TRAVERSE', detail: `${a.toUpperCase()}: ${order.join(', ')}`, value: order.join(','), steps, msg: `${a} order: ${order.join(', ')}` });
    }
  }
  throw new Error('Unknown action');
}

/* ---------- Graph ---------- */
function graphEngine(s, a, v, x) {
  s = clone(s); const N = s.nodes, E = s.edges, has = id => N.includes(id);
  const findE = (p, q) => E.findIndex(e => (e.a === p && e.b === q) || (e.a === q && e.b === p));
  const adj = id => E.filter(e => e.a === id || e.b === id).map(e => ({ to: e.a === id ? e.b : e.a, w: e.w })).sort((p, q) => p.to.localeCompare(q.to));
  const parse = str => { const [t, w] = str.split(',').map(z => z.trim()); return { t, w: w === undefined || w === '' ? 1 : num(w, 'Weight') }; };
  const upto = order => order.map((_, i) => ({ n: Object.fromEntries(order.slice(0, i + 1).map((z, j) => [z, j === i ? 'cur' : 'vis'])) }));
  switch (a) {
    case 'addnode': need(v, 'Node'); if (v.length > 6) throw new Error('Node names are at most 6 characters');
      if (has(v)) return FAIL(s, 'INSERT', `ADD NODE ${v}`, `Node ${v} already exists`);
      N.push(v); return R({ state: s, op: 'INSERT', detail: `ADD NODE ${v}`, value: v, mutates: true, flash: { n: { [v]: 'new' } }, msg: `Added node ${v}` });
    case 'addedge': { need(v, 'Node'); need(x, 'Aux (target[,weight])'); const { t, w } = parse(x); if (w <= 0) throw new Error('Weight must be positive');
      const d = `ADD EDGE ${v}-${t} (w=${w})`;
      if (!has(v) || !has(t)) return FAIL(s, 'INSERT', d, 'Both nodes must exist first'); if (v === t) return FAIL(s, 'INSERT', d, 'Self-loops are not allowed');
      if (findE(v, t) >= 0) return FAIL(s, 'INSERT', d, 'That edge already exists');
      E.push({ a: v, b: t, w }); return R({ state: s, op: 'INSERT', detail: d, value: `${v}-${t}`, mutates: true, flash: { n: { [v]: 'new', [t]: 'new' }, e: { [ekey(v, t)]: 'found' } }, msg: `Connected ${v} and ${t} with weight ${w}` }); }
    case 'delnode': { need(v, 'Node'); if (!has(v)) return R({ state: s, op: 'DELETE', detail: `DELETE NODE ${v}`, value: v, status: 'NOT_FOUND', msg: `Node ${v} not found` });
      s.nodes = N.filter(z => z !== v); s.edges = E.filter(e => e.a !== v && e.b !== v);
      return R({ state: s, op: 'DELETE', detail: `DELETE NODE ${v}`, value: v, mutates: true, steps: [{ n: { [v]: 'del' } }], msg: `Deleted node ${v} and its edges` }); }
    case 'deledge': { need(v, 'Node'); need(x, 'Aux (target)'); const i = findE(v, x.split(',')[0].trim()); const t = x.split(',')[0].trim();
      if (i < 0) return R({ state: s, op: 'DELETE', detail: `DELETE EDGE ${v}-${t}`, value: `${v}-${t}`, status: 'NOT_FOUND', msg: 'Edge not found' });
      E.splice(i, 1); return R({ state: s, op: 'DELETE', detail: `DELETE EDGE ${v}-${t}`, value: `${v}-${t}`, mutates: true, steps: [{ n: { [v]: 'del', [t]: 'del' } }], msg: `Removed edge ${v}-${t}` }); }
    case 'modedge': { need(v, 'Node'); need(x, 'Aux (target,weight)'); const { t, w } = parse(x); const i = findE(v, t); if (w <= 0) throw new Error('Weight must be positive');
      if (i < 0) return R({ state: s, op: 'MODIFY', detail: `SET WEIGHT ${v}-${t}`, value: `${v}-${t}`, status: 'NOT_FOUND', msg: 'Edge not found' });
      const old = E[i].w; E[i].w = w; return R({ state: s, op: 'MODIFY', detail: `SET WEIGHT ${v}-${t}: ${old} -> ${w}`, value: w, mutates: true, flash: { e: { [ekey(v, t)]: 'found' } }, msg: `Weight of ${v}-${t} changed from ${old} to ${w}` }); }
    case 'search': { need(v, 'Node'); const f = has(v);
      return R({ state: s, op: 'SEARCH', detail: `FIND NODE ${v}`, value: v, status: f ? 'SUCCESS' : 'NOT_FOUND', steps: f ? [{ n: { [v]: 'found' } }] : [], msg: f ? `Node ${v} exists with ${adj(v).length} neighbour(s)` : `Node ${v} not found` }); }
    case 'bfs': case 'dfs': { need(v, 'Start node'); if (!has(v)) return R({ state: s, op: 'TRAVERSE', detail: `${a.toUpperCase()} from ${v}`, value: v, status: 'NOT_FOUND', msg: `Node ${v} not found` });
      const t0 = performance.now(); let cmp = 0; const order = [];
      if (a === 'bfs') { const seen = new Set([v]), q = [v]; while (q.length) { const u = q.shift(); order.push(u); for (const { to } of adj(u)) { cmp++; if (!seen.has(to)) { seen.add(to); q.push(to); } } } }
      else { const vis = new Set(), st = [v]; while (st.length) { const u = st.pop(); if (vis.has(u)) continue; vis.add(u); order.push(u); for (const { to } of adj(u).reverse()) { cmp++; if (!vis.has(to)) st.push(to); } } }
      const ms = performance.now() - t0, name = a.toUpperCase();
      return R({ state: s, op: 'TRAVERSE', detail: `${name} from ${v}: ${order.join(' > ')}`, value: v, steps: upto(order),
        algo: { name, n: N.length, cmp, sw: 0, ms, type: 'graph' }, msg: `${name} order: ${order.join(' → ')}` }); }
    case 'dijkstra': { need(v, 'Start node'); if (!has(v)) return R({ state: s, op: 'TRAVERSE', detail: `DIJKSTRA from ${v}`, value: v, status: 'NOT_FOUND', msg: `Node ${v} not found` });
      const end = x ? x.trim() : null; if (end && !has(end)) return R({ state: s, op: 'TRAVERSE', detail: `DIJKSTRA ${v} to ${end}`, value: v, status: 'NOT_FOUND', msg: `Node ${end} not found` });
      const t0 = performance.now(), dist = {}, prev = {}, done = new Set(), order = []; let cmp = 0, sw = 0; N.forEach(n => dist[n] = Infinity); dist[v] = 0;
      for (;;) { let u = null; for (const n of N) if (!done.has(n) && dist[n] < Infinity && (u === null || dist[n] < dist[u])) u = n; if (u === null) break;
        done.add(u); order.push(u); for (const { to, w } of adj(u)) { cmp++; if (dist[u] + w < dist[to]) { dist[to] = dist[u] + w; prev[to] = u; sw++; } } }
      const ms = performance.now() - t0, steps = upto(order); let msg = 'Distances: ' + N.map(n => `${n}=${dist[n] === Infinity ? '∞' : dist[n]}`).join(', '), status = 'SUCCESS';
      if (end) { if (dist[end] === Infinity) { status = 'NOT_FOUND'; msg = `No path from ${v} to ${end}`; }
        else { const path = [end]; while (path[0] !== v) path.unshift(prev[path[0]]);
          const e = {}; for (let i = 0; i < path.length - 1; i++) e[ekey(path[i], path[i + 1])] = 'found';
          steps.push({ n: Object.fromEntries(path.map(z => [z, 'found'])), e }); msg = `Shortest ${v} → ${end}: ${path.join(' → ')} (cost ${dist[end]})`; } }
      return R({ state: s, op: 'TRAVERSE', detail: `DIJKSTRA ${v}${end ? ' to ' + end : ''}: ${msg}`.slice(0, 250), value: v, status, steps,
        algo: { name: 'Dijkstra', n: N.length, cmp, sw, ms, type: 'graph' }, msg }); }
  }
  throw new Error('Unknown action');
}

const ENGINE = {
  STACK: (s, a, v, x) => arrayEngine('STACK', s, a, v, x), QUEUE: (s, a, v, x) => arrayEngine('QUEUE', s, a, v, x),
  LINKED_LIST: (s, a, v, x) => arrayEngine('LINKED_LIST', s, a, v, x), SORT: sortEngine, BST: bstEngine, GRAPH: graphEngine
};

/* ---------- Views ---------- */
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cell = (val, i, h, tag) => `<div class="cell ${h[i] || ''}"><small>${i}</small>${esc(val)}${tag ? `<span class="tag">${tag}</span>` : ''}</div>`;
const VIEW = {
  STACK: (s, h) => !s.items.length ? '<p class="empty">The stack is empty. Push a value to begin.</p>'
    : `<div class="stack">${s.items.map((v, i) => cell(v, i, h, i === s.items.length - 1 ? '← top' : '')).reverse().join('')}</div>`,
  QUEUE: (s, h) => !s.items.length ? '<p class="empty">The queue is empty. Enqueue a value to begin.</p>'
    : `<div class="queue">${s.items.map((v, i) => cell(v, i, h, i === 0 ? 'front' : i === s.items.length - 1 ? 'rear' : '')).join('')}</div>`,
  LINKED_LIST: (s, h) => !s.items.length ? '<p class="empty">The list is empty. Insert a value to begin.</p>'
    : `<div class="ll">${s.items.map((v, i) => `<div class="node ${h[i] || ''}">${i === 0 ? '<span class="tag">head</span>' : ''}<div class="v">${esc(v)}</div><div class="p">•</div></div><div class="arrow"></div>`).join('')}<span class="nullbox">NULL</span></div>`,
  SORT: (s, h) => { if (!s.items.length) return '<p class="empty">No numbers yet. Insert some or press Random.</p>';
    const mx = Math.max(...s.items, 1);
    return `<div class="bars">${s.items.map((v, i) => `<div class="bar ${h[i] || ''}" style="height:${Math.max(3, v / mx * 100)}%">${s.items.length <= 30 ? `<em>${v}</em>` : ''}</div>`).join('')}</div>`; },
  BST: (s, h) => {
    if (!s.root) return '<p class="empty">The tree is empty. Insert a number to create the root.</p>';
    const pos = new Map(); let i = 0, md = 0;
    (function w(n, d) { if (!n) return; w(n.l, d + 1); pos.set(n.v, { x: i++, d }); md = Math.max(md, d); w(n.r, d + 1); })(s.root, 0);
    const W = Math.max(640, i * 52 + 40), H = (md + 1) * 70 + 30, off = (W - i * 52) / 2 + 26;
    const X = v => off + pos.get(v).x * 52, Y = v => 38 + pos.get(v).d * 70; let lines = '', nodes = '';
    (function e(n) { if (!n) return; for (const c of [n.l, n.r]) if (c) { lines += `<line class="be" x1="${X(n.v)}" y1="${Y(n.v)}" x2="${X(c.v)}" y2="${Y(c.v)}"/>`; e(c); }
      nodes += `<g class="gn ${h[n.v] || ''}" transform="translate(${X(n.v)},${Y(n.v)})"><circle r="20"/><text dy="5">${n.v}</text></g>`; })(s.root);
    return `<div class="svgwrap"><svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">${lines}${nodes}</svg></div>`; },
  GRAPH: (s, h) => {
    const N = s.nodes; if (!N.length) return '<p class="empty">The graph is empty. Add a node, then connect nodes with Add Edge (Value = node, Aux = target,weight).</p>';
    const P = {}, hn = h.n || {}, he = h.e || {};
    N.forEach((id, i) => { const a = 2 * Math.PI * i / N.length - Math.PI / 2, r = N.length === 1 ? 0 : 150; P[id] = [320 + Math.cos(a) * r, 190 + Math.sin(a) * r]; });
    const edges = s.edges.map(e => { const [x1, y1] = P[e.a], [x2, y2] = P[e.b];
      return `<line class="ge ${he[ekey(e.a, e.b)] || ''}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><text class="gw" x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 + 4}">${e.w}</text>`; }).join('');
    const nodes = N.map(id => `<g class="gn ${hn[id] || ''}" transform="translate(${P[id][0]},${P[id][1]})"><circle r="22"/><text dy="5">${esc(id)}</text></g>`).join('');
    return `<div class="svgwrap"><svg viewBox="0 0 640 380" width="640" height="380">${edges}${nodes}</svg></div>`; }
};

const CFG = {
  STACK: { title: 'Stack', sub: 'Last in, first out. Position 0 is the bottom.', aux: 'Aux: position (Modify)', btns: [['push', 'Push'], ['pop', 'Pop'], ['peek', 'Peek'], ['search', 'Search'], ['modify', 'Modify']] },
  QUEUE: { title: 'Queue', sub: 'First in, first out. Position 0 is the front.', aux: 'Aux: position (Modify)', btns: [['enqueue', 'Enqueue'], ['dequeue', 'Dequeue'], ['peek', 'Peek'], ['search', 'Search'], ['modify', 'Modify']] },
  LINKED_LIST: { title: 'Linked list', sub: 'Singly linked. Position 0 is the head.', aux: 'Aux: position', btns: [['head', 'Insert head'], ['tail', 'Insert tail'], ['insat', 'Insert at'], ['delval', 'Delete value'], ['delat', 'Delete at'], ['search', 'Search'], ['modify', 'Modify']] },
  BST: { title: 'Binary search tree', sub: 'Numbers only. Duplicates are rejected.', aux: 'Aux: new value (Modify)', btns: [['insert', 'Insert'], ['delete', 'Delete'], ['search', 'Search'], ['modify', 'Modify'], ['inorder', 'In-order'], ['preorder', 'Pre-order'], ['postorder', 'Post-order'], ['level', 'Level-order']] },
  GRAPH: { title: 'Graph', sub: 'Weighted, undirected. Name nodes up to 6 characters.', aux: 'Aux: target node[,weight]', btns: [['addnode', 'Add node'], ['addedge', 'Add edge'], ['delnode', 'Delete node'], ['deledge', 'Delete edge'], ['modedge', 'Set weight'], ['search', 'Find node'], ['bfs', 'BFS'], ['dfs', 'DFS'], ['dijkstra', 'Dijkstra']] },
  SORT: { title: 'Sorting', sub: 'Value: number (or count for Random, max size for Benchmark).', aux: 'Aux: position (Modify)', btns: [['tail', 'Insert'], ['delval', 'Delete'], ['search', 'Search'], ['modify', 'Modify'], ['gen', 'Random'], ['sort', 'Sort'], ['bench', 'Benchmark']] }
};
