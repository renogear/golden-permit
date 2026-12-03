// In-memory stand-in for the artifact platform, for local testing only.
(() => {
  const docs = new Map();           // path -> data
  const blobs = new Map();          // id -> Blob
  const listeners = new Set();      // {kind:'doc'|'col', path, cb}
  const parent = (p) => p.split('/').slice(0, -1).join('/');
  const snapDoc = (path) => { const d = docs.get(path); return { id: path.split('/').pop(), exists: !!d, data: () => d && JSON.parse(JSON.stringify(d)), metadata: { fromCache: false, hasPendingWrites: false } }; };
  const notify = (path) => setTimeout(() => {
    for (const l of listeners) {
      if (l.kind === 'doc' && l.path === path) l.cb(snapDoc(path));
      if (l.kind === 'col' && l.path === parent(path)) l.cb(colSnap(l));
    }
  }, 30);
  const colSnap = (l) => {
    let list = [...docs.keys()].filter((k) => parent(k) === l.path).map(snapDoc);
    if (l.order) list.sort((a, b) => ((a.data()[l.order[0]] ?? 0) - (b.data()[l.order[0]] ?? 0)) * (l.order[1] === 'desc' ? -1 : 1));
    if (l.lim) list = list.slice(0, l.lim);
    return { docs: list, size: list.length, empty: !list.length, metadata: { fromCache: false, hasPendingWrites: false }, docChanges: () => [] };
  };
  window.__mock = { docs, blobs, writes: 0 };
  try { localStorage.setItem('gp:setup-hidden', '1'); localStorage.setItem('gp:demo-seen', '1'); } catch (e) {}
  const docRef = (path) => ({
    id: path.split('/').pop(), path,
    get: async () => snapDoc(path),
    set: async (d) => { window.__mock.writes++; docs.set(path, JSON.parse(JSON.stringify(d))); notify(path); },
    update: async (d) => { if (!docs.has(path)) throw { code: 'invalid_argument' }; docs.set(path, { ...docs.get(path), ...d }); notify(path); },
    delete: async () => { docs.delete(path); notify(path); },
    onSnapshot: (cb) => { const l = { kind: 'doc', path, cb }; listeners.add(l); setTimeout(() => cb(snapDoc(path)), 20); return () => listeners.delete(l); },
  });
  const query = (path, order, lim) => ({
    orderBy: (f, dir) => query(path, [f, dir], lim),
    limit: (n) => query(path, order, n),
    onSnapshot: (cb) => { const l = { kind: 'col', path, cb, order, lim }; listeners.add(l); setTimeout(() => cb(colSnap(l)), 20); return () => listeners.delete(l); },
    doc: (id) => docRef(path + '/' + (id || Math.random().toString(36).slice(2))),
  });
  const ns = {
    db: { doc: docRef, collection: (p) => query(p) },
    user: { id: async () => 'u_reno', me: async () => ({ id: 'u_reno', name: '' }), search: async () => [{ id: 'u_reno', name: 'Reno' }, { id: 'u_maya', name: 'Maya Chen' }], profiles: async (ids) => Object.fromEntries(ids.map((i) => [i, { name: i === 'u_reno' ? 'Reno' : 'Maya Chen' }])), can: async () => true, canEdit: async () => true, isOwner: async () => true },
    assets: { upload: async (b) => { const id = 'a' + Math.random().toString(36).slice(2, 9); blobs.set(id, b); return { id, url: '/_blob/' + id }; } },
    downloads: { save: async (r) => { window.__mock.lastDownload = r; } },
  };
  const sample = async () => ({ text: '' });
  sample.limits = async () => ({ images: true });
  sample.json = async (prompt, opts) => {
    window.__mock.lastSample = { prompt, images: (opts.images || []).map((b) => b.size + ':' + b.type) };
    await new Promise((r) => setTimeout(r, 400));
    return { findings: [{ title: 'Bath door swings into the water closet clearance', severity: 'minor', code: 'CRC R307.1', codeTitle: 'Plumbing fixture clearances', seen: 'Door from hall to bath swings over the W.C.', why: 'Fixture clearances must stay clear of the door swing.', fix: 'Reverse the swing or use a pocket door.', box: [0.47, 0.33, 0.57, 0.5] }] };
  };
  ns.sample = sample;
  const realFetch = window.fetch.bind(window);
  window.fetch = (u, o) => { const s = String(u); const m = s.match(/\/_blob\/(\w+)/); if (m) { const b = blobs.get(m[1]); return Promise.resolve(b ? new Response(b) : new Response('', { status: 404 })); } return realFetch(u, o); };
  window.claude = { use: async (n) => ns[n] ?? null };
})();
