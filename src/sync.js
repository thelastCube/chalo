// Sync between devices through Supabase: your whole plan as one row, saved
// a couple of seconds after each change and fetched when the app opens or
// comes back into view. The browser copy stays the working copy, so the app
// works offline and catches up later. The newest save wins (see syncLogic).
// Setup: supabase/schema.sql and src/lib/syncConfig.js, as the README says.
import { signal, effect, batch } from '@preact/signals';
import { things, days, extraDays, settings, demoMeta, say, migrateDays } from './state.js';
import { SUPABASE_URL, SUPABASE_ANON_KEY, syncConfigured } from './lib/syncConfig.js';
import { decide } from './lib/syncLogic.js';

const META = 'chalo:sync:v1';
const blank = { localAt: 0, pushedAt: 0, lastSyncAt: 0 };
let meta = (() => {
  try {
    return { ...blank, ...JSON.parse(localStorage.getItem(META)) };
  } catch {
    return { ...blank };
  }
})();
const saveMeta = (patch) => {
  meta = { ...meta, ...patch };
  try {
    localStorage.setItem(META, JSON.stringify(meta));
  } catch {
    /* private mode */
  }
};

/** status: off | starting | signed-out | busy | synced | offline | error */
export const sync = signal({ status: syncConfigured() ? 'starting' : 'off', at: meta.lastSyncAt, email: null, msg: null });
const set = (status, msg = null) => (sync.value = { status, msg, at: meta.lastSyncAt, email: user?.email || null });

let client = null;
let user = null;
let applying = false;
let timer = null;

async function getClient() {
  if (!client) {
    const { createClient } = await import('@supabase/supabase-js');
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'chalo:auth' } });
  }
  return client;
}

const snapshot = () => ({ things: things.peek(), days: days.peek(), extraDays: extraDays.peek(), settings: settings.peek(), demoMeta: demoMeta.peek() });

/** Put a saved copy in place. Theme and font stay as this device has them. */
function apply(data, { quiet = true } = {}) {
  applying = quiet;
  try {
    batch(() => {
      things.value = data.things || {};
      days.value = migrateDays(data.days);
      extraDays.value = data.extraDays || [];
      demoMeta.value = data.demoMeta || null;
      const { theme: _t, font: _f, ...rest } = data.settings || {};
      settings.value = { ...settings.peek(), ...rest };
    });
  } finally {
    applying = false;
  }
}

let running = null;
/** Fetch, compare, and pull or push. One at a time. */
export function syncNow() {
  if (!user) return Promise.resolve();
  running ||= run().finally(() => (running = null));
  return running;
}

async function run() {
  set('busy');
  try {
    const c = await getClient();
    const { data: row, error } = await c.from('plans').select('data, saved_at').eq('user_id', user.id).maybeSingle();
    if (error) throw error;
    const remoteAt = row ? Date.parse(row.saved_at) : null;
    const way = decide({ remoteAt, ...meta });
    if (way === 'pull') {
      const first = !meta.lastSyncAt;
      const changedHere = meta.localAt > meta.pushedAt;
      const mine = snapshot();
      apply(row.data);
      saveMeta({ localAt: remoteAt, pushedAt: remoteAt, lastSyncAt: Date.now() });
      // undo puts this device's copy back as a change, so it saves up over the other
      if (first || changedHere) say(first ? 'Loaded your synced plans' : 'Newer plans came from another device', { label: 'Keep this device’s', run: () => apply(mine, { quiet: false }) });
    } else if (way === 'push') {
      const at = meta.localAt || Date.now();
      const { error: e2 } = await c.from('plans').upsert({ user_id: user.id, data: snapshot(), saved_at: new Date(at).toISOString() });
      if (e2) throw e2;
      saveMeta({ localAt: at, pushedAt: at, lastSyncAt: Date.now() });
    } else saveMeta({ lastSyncAt: Date.now() });
    set('synced');
  } catch (e) {
    set(typeof navigator !== 'undefined' && navigator.onLine === false ? 'offline' : 'error', e.message || String(e));
  }
}

export async function signIn(email, password) {
  set('busy');
  const c = await getClient();
  const { data, error } = await c.auth.signInWithPassword({ email, password });
  if (error) {
    set('signed-out', /invalid/i.test(error.message) ? 'That email and password don’t match.' : error.message);
    return false;
  }
  user = data.user;
  await syncNow();
  return true;
}

export async function signOut() {
  const c = await getClient();
  await c.auth.signOut();
  user = null;
  set('signed-out');
}

/** Start: pick up a saved session, then keep in step. Plans stay in this browser either way. */
export async function startSync() {
  if (!syncConfigured()) return;
  // every change made here marks the time and, signed in, saves up shortly after
  let first = true;
  effect(() => {
    things.value;
    days.value;
    extraDays.value;
    settings.value;
    demoMeta.value;
    if (first || applying) return void (first = false);
    saveMeta({ localAt: Date.now() });
    if (!user) return;
    clearTimeout(timer);
    timer = setTimeout(syncNow, 2000);
  });
  window.addEventListener('online', () => syncNow());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && syncNow());
  try {
    const c = await getClient();
    const { data } = await c.auth.getSession();
    user = data.session?.user || null;
    if (user) await syncNow();
    else set('signed-out');
  } catch (e) {
    set('error', e.message || String(e));
  }
}
