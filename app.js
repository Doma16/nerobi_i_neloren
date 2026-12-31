import { Remote, merge } from './store.js';

const REPO = 'Doma16/nerobi_i_neloren_data';
const TAGS = ['Date', 'Trip', 'Food', 'Challenge', 'Chill'];
const $ = id => document.getElementById(id);
const read = (k, d) => { try { return JSON.parse(localStorage.getItem('villa.' + k)) ?? d; } catch { return d; } };
const save = (k, v) => localStorage.setItem('villa.' + k, JSON.stringify(v));

let items = merge(read('items', {}), {}), me = read('me', ''), key = read('key', '');
let view = 'todo', tag = 'All', editing = null, remote = null, busy = false, again = false, firstSync = true, toastTimer;

// An invite link carries the key after #, which browsers never send to the web server.
function takeInvite() {
  const m = location.hash.match(/^#key=([\w-]+)$/);
  if (!m) return false;
  key = m[1]; save('key', key);
  history.replaceState(null, '', location.pathname);
  return true;
}
takeInvite();

const el = (name, props = {}, ...kids) => { const e = Object.assign(document.createElement(name), props); e.append(...kids); return e; };

function render() {
  const live = Object.entries(items).filter(([, i]) => !i.deleted);
  const count = d => live.filter(([, i]) => !!i.done === d).length;
  $('n-todo').textContent = count(false); $('n-done').textContent = count(true);
  $('v-todo').setAttribute('aria-pressed', view === 'todo'); $('v-done').setAttribute('aria-pressed', view === 'done');
  $('filters').replaceChildren(...['All', ...TAGS].map(t => {
    const b = el('button', { type: 'button', textContent: t, onclick: () => { tag = t; render(); } });
    b.setAttribute('aria-pressed', t === tag); return b;
  }));
  const shown = live.filter(([, i]) => !!i.done === (view === 'done') && (tag === 'All' || i.tag === tag))
    .sort(([, a], [, b]) => view === 'done' ? b.updated - a.updated : b.created - a.created);
  $('list').replaceChildren(...shown.map(([id, i]) => {
    const box = el('input', { type: 'checkbox', checked: !!i.done, id: 'c-' + id, onchange: () => {
      put(id, { done: !i.done }); toast(i.done ? 'Back on the list' : 'Done, nice one', () => put(id, { done: i.done })); } });
    const label = el('label', { htmlFor: 'c-' + id }, el('b', { textContent: i.text }));
    if (i.note) label.append(el('span', { className: 'note', textContent: i.note }));
    const mine = i.by === me;
    label.append(el('span', { className: 'meta' }, el('i', { className: mine ? 'who mine' : 'who', textContent: i.by || 'Islander' }), String(i.tag || '')));
    return el('li', {}, box, label, el('button', { type: 'button', className: 'edit', textContent: 'Edit', ariaLabel: 'Edit ' + i.text, onclick: () => openEdit(id) }));
  }));
  $('empty').hidden = shown.length > 0;
  $('empty').textContent = view === 'done' ? 'Nothing ticked off yet.' : tag === 'All' ? 'The villa is quiet. Add the first plan above.' : `No ${tag.toLowerCase()} plans yet.`;
  $('me').textContent = me || 'Set your name';
}

function put(id, change) {
  const old = items[id];
  items = { ...items, [id]: { ...old, ...change, updated: Math.max(Date.now(), (old?.updated || 0) + 1) } };
  save('items', items); render(); sync();
}

function toast(text, undo) {
  $('toast-text').textContent = text; $('undo').hidden = !undo; $('undo').onclick = () => { undo(); $('toast').hidden = true; };
  $('toast').hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('toast').hidden = true; }, 6000);
}

function status(text, bad = false) { $('sync').textContent = text; $('sync').classList.toggle('bad', bad); }

async function sync() {
  if (!key) return status('Only on this device: connect', true);
  if (busy) { again = true; return; }
  busy = true;
  if (!remote || remote.key !== key) { remote = new Remote(REPO, key); firstSync = true; }
  try {
    await remote.sync(() => items, next => {
      const fresh = Object.entries(next).filter(([id, i]) => !items[id] && !i.deleted && i.by !== me);
      items = next; save('items', items); render();
      if (!firstSync && fresh.length) toast(`I’ve got a text! ${fresh[0][1].by || 'Your partner'} added “${fresh[0][1].text}”`);
    });
    firstSync = false; status('Shared and up to date');
  } catch (e) {
    status([401, 403, 404].includes(e.status) ? 'Key not working: reconnect' : 'Offline, saved here for now', true);
  }
  busy = false;
  if (again) { again = false; sync(); }
}

function fillTags(sel) { sel.replaceChildren(...TAGS.map(t => el('option', { textContent: t }))); }
fillTags($('add-tag')); fillTags($('edit-tag'));

$('add').onsubmit = e => {
  e.preventDefault();
  const text = $('add-text').value.trim(); if (!text) return;
  if (!me) { $('name').showModal(); return; }
  view = 'todo'; tag = 'All';
  put(crypto.randomUUID(), { text, note: '', tag: $('add-tag').value, by: me, done: false, created: Date.now() });
  $('add-text').value = ''; $('add-text').focus();
};
$('v-todo').onclick = () => { view = 'todo'; render(); };
$('v-done').onclick = () => { view = 'done'; render(); };

function openEdit(id) {
  editing = id; const i = items[id];
  $('edit-text').value = i.text; $('edit-note').value = i.note || ''; $('edit-tag').value = TAGS.includes(i.tag) ? i.tag : TAGS[0];
  $('edit').showModal();
}
$('edit-form').onsubmit = e => {
  e.preventDefault();
  const text = $('edit-text').value.trim(); if (!text) return;
  put(editing, { text, note: $('edit-note').value.trim(), tag: $('edit-tag').value }); $('edit').close();
};
$('delete').onclick = () => {
  const id = editing; $('edit').close(); put(id, { deleted: true });
  toast('Dumped from the villa', () => put(id, { deleted: false }));
};

$('me').onclick = () => { $('name-text').value = me; $('name').showModal(); };
$('name-form').onsubmit = e => {
  e.preventDefault();
  const n = $('name-text').value.trim(); if (!n) return;
  me = n; save('me', me); $('name').close(); render();
  if ($('add-text').value.trim()) $('add').requestSubmit();
};

const inviteLink = () => location.origin + location.pathname + '#key=' + key;
function openShare() { $('connect').hidden = !!key; $('invite').hidden = !key; $('copied').textContent = ''; $('share').showModal(); }
$('sync').onclick = $('open-share').onclick = openShare;
$('connect').onsubmit = e => {
  e.preventDefault();
  key = $('key').value.trim(); if (!key) return;
  save('key', key); $('key').value = ''; $('connect').hidden = true; $('invite').hidden = false; status('Connecting…'); sync();
};
$('copy').onclick = async () => {
  try { await navigator.clipboard.writeText(inviteLink()); $('copied').textContent = 'Copied. Send it privately.'; }
  catch { prompt('Copy this link', inviteLink()); }
};
$('disconnect').onclick = () => { key = ''; localStorage.removeItem('villa.key'); $('share').close(); sync(); };
for (const b of document.querySelectorAll('[data-close]')) b.onclick = () => b.closest('dialog').close();

addEventListener('hashchange', () => { if (takeInvite()) sync(); });
addEventListener('online', sync);
addEventListener('storage', e => { if (e.key === 'villa.items') { items = merge(items, read('items', {})); render(); } });
document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
setInterval(() => { if (!document.hidden && key) sync(); }, 8000);

render(); sync();
