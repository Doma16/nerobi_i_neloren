// Shared list storage: one JSON file in a private GitHub repo, merged per item.
const valid = i => i && typeof i === 'object' && typeof i.text === 'string' && Number.isFinite(i.updated);
const canon = i => JSON.stringify(Object.keys(i).sort().map(k => [k, i[k]]));

// Newest edit of each item wins; deleted items stay as markers so they don't come back.
export function merge(a, b) {
  const out = new Map();
  for (const src of [a, b])
    for (const [id, i] of Object.entries(src || {})) {
      if (!valid(i)) continue;
      const o = out.get(id);
      if (!o || i.updated > o.updated || (i.updated === o.updated && canon(i) > canon(o))) out.set(id, i);
    }
  return Object.fromEntries([...out].sort(([x], [y]) => (x < y ? -1 : 1)));
}
export const same = (a, b) => {
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every(id => b[id] && canon(a[id]) === canon(b[id]));
};

const encode = s => { let r = ''; for (const c of new TextEncoder().encode(s)) r += String.fromCharCode(c); return btoa(r); };
const decode = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0)));

export class Remote {
  constructor(repo, key, fetcher = (...a) => fetch(...a)) {
    this.url = `https://api.github.com/repos/${repo}/contents/list.json`;
    this.key = key; this.fetch = fetcher; this.etag = null; this.items = {}; this.sha = null;
  }
  async call(opts = {}) {
    const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${this.key}`, ...opts.headers };
    return this.fetch(this.url, { cache: 'no-store', ...opts, headers });
  }
  // getLocal/setLocal are read around every wait, so edits made mid-sync are never lost.
  async sync(getLocal, setLocal) {
    for (let n = 0; n < 5; n++) {
      const r = await this.call(this.etag ? { headers: { 'If-None-Match': this.etag } } : {});
      if (r.status !== 304) {
        if (!r.ok) throw Object.assign(new Error('read failed'), { status: r.status });
        const j = await r.json();
        this.items = merge(JSON.parse(decode(j.content)).items, {});
        this.sha = j.sha; this.etag = r.headers.get('etag');
      }
      const all = merge(getLocal(), this.items);
      if (!same(all, getLocal())) setLocal(all);
      if (same(all, this.items)) return;
      const w = await this.call({ method: 'PUT', body: JSON.stringify({
        message: 'Update list', sha: this.sha, content: encode(JSON.stringify({ items: all }, null, 1)) }) });
      this.etag = null;
      if (w.status === 409) { await new Promise(f => setTimeout(f, 200 + Math.random() * 600)); continue; }
      if (!w.ok) throw Object.assign(new Error('write failed'), { status: w.status });
      this.sha = (await w.json()).content.sha; this.items = all;
      if (same(getLocal(), all)) return;
    }
    throw new Error('busy');
  }
}
