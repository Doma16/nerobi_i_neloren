import assert from 'node:assert/strict';
import { merge, same, Remote } from './store.js';
let file = { items: {} }, sha = 0, race = null, puts = 0;
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64');
const api = async (u, o) => {
  if (o.method === 'PUT') {
    if (race) { const r = race; race = null; r(); }
    const b = JSON.parse(o.body);
    if (b.sha !== String(sha)) return new Response('{}', { status: 409 });
    file = JSON.parse(Buffer.from(b.content, 'base64')); sha++; puts++;
    return Response.json({ content: { sha: String(sha) } });
  }
  if (o.headers['If-None-Match'] === `"${sha}"`) return new Response(null, { status: 304 });
  return Response.json({ sha: String(sha), content: b64(file) }, { headers: { etag: `"${sha}"` } });
};
const client = () => { const c = { items: {}, r: new Remote('x/y', 'k', api) }; c.sync = () => c.r.sync(() => c.items, n => { c.items = n; }); return c; };
const it = (text, updated, x = {}) => ({ text, updated, ...x });
const a = client(), b = client();
a.items = { 1: it('Kupanje u Splitu čćžšđ 🌊', 1) }; await a.sync(); await b.sync();
assert.equal(b.items[1].text, 'Kupanje u Splitu čćžšđ 🌊');
// both write at once: conflict is retried, nothing lost
a.items = { ...a.items, 2: it('A', 2) };
race = () => { file.items[3] = it('B', 2); sha++; };
await a.sync(); await b.sync();
assert.deepEqual(Object.keys(b.items), ['1', '2', '3']); assert(same(a.items, b.items));
// edit made while a write is in flight
race = () => { a.items = { ...a.items, 5: it('mid', 3) }; };
a.items = { ...a.items, 4: it('x', 3) }; await a.sync(); assert(file.items[5]);
// deletion beats a stale copy; idle sync does not write
await b.sync(); b.items = { ...b.items, 1: it('gone', 9, { deleted: true }) }; await b.sync(); await a.sync();
assert(a.items[1].deleted); const p = puts; await a.sync(); await b.sync(); assert.equal(puts, p);
assert(same(merge(a.items, b.items), merge(b.items, a.items)));
console.log('ok');
