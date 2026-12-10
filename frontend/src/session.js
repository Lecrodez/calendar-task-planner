import { request } from './api.js';

const AUTH_KEY = '4box.auth';
const RETRY_DELAY = 30000;
const EXPIRED = 'Сессия истекла. Войди снова, чтобы продолжить.';

function sessionFrom(response) {
  const { user, access_token: token, expires_in: seconds } = response ?? {};
  if (typeof user?.id !== 'number' || user.id <= 0 || typeof user.username !== 'string' ||
      typeof token !== 'string' || !token || !Number.isFinite(seconds) || seconds <= 0) {
    throw new Error('Сервер вернул неполные данные сессии.');
  }
  const lifetime = seconds * 1000;
  const until = Date.now() + lifetime;
  return { user, token, until, refreshAt: until - Math.min(30000, lifetime / 10) };
}

function withAuthLock(action) {
  return navigator.locks ? navigator.locks.request(AUTH_KEY, action) : action();
}

function authStorage() {
  for (const name of ['localStorage', 'sessionStorage']) {
    try {
      const storage = window[name];
      storage.getItem(AUTH_KEY);
      return storage;
    } catch {
      // The session still works in memory when browser storage is disabled.
    }
  }
  return null;
}

export function createSession() {
  let storage = authStorage();
  let marker = storage?.getItem(AUTH_KEY);
  let generation = 0;
  let flight = null;
  let timer;
  const listeners = new Set();
  const signedOut = () => marker?.startsWith('out:');
  let state = { session: null, restoring: !signedOut(), message: '', canRetry: false };

  function update(next) {
    state = next;
    for (const listener of listeners) listener();
  }

  function clear(message = '') {
    generation++;
    clearTimeout(timer);
    update({ session: null, restoring: false, message, canRetry: false });
  }

  function writeMarker(mode) {
    marker = mode + ':' + Date.now() + ':' + Math.random();
    try {
      storage?.setItem(AUTH_KEY, marker);
    } catch {
      storage = null;
    }
  }

  function syncMarker() {
    if (!storage) return;
    let latest;
    try {
      latest = storage.getItem(AUTH_KEY);
    } catch {
      storage = null;
      return;
    }
    if (latest === marker) return;
    marker = latest;
    clear();
    queueMicrotask(restore);
  }

  function checkGeneration(expected) {
    syncMarker();
    if (generation !== expected) throw new DOMException('Session changed', 'AbortError');
  }

  function schedule(delay) {
    clearTimeout(timer);
    timer = setTimeout(restore, Math.max(0, delay));
  }

  function accept(session) {
    update({ session, restoring: false, message: '', canRetry: false });
    schedule(session.refreshAt - Date.now());
  }

  function refresh() {
    syncMarker();
    if (signedOut()) return Promise.reject(Object.assign(new Error(EXPIRED), { status: 401 }));
    if (flight?.generation === generation) return flight.promise;

    const expected = generation;
    if (!state.session) update({ ...state, restoring: true, message: '', canRetry: false });
    const promise = withAuthLock(async () => {
      checkGeneration(expected);
      const refreshed = sessionFrom(await request('/auth/refresh', { method: 'POST' }));
      checkGeneration(expected);
      if (state.session && state.session.user.id !== refreshed.user.id) generation++;
      accept(refreshed);
      return refreshed;
    }).catch((failure) => {
      if (expected !== generation || failure.name === 'AbortError') throw failure;
      if (failure.status === 401) {
        clear(state.session || marker?.startsWith('in:') ? EXPIRED : '');
      } else if (state.session) {
        schedule(RETRY_DELAY);
      } else {
        update({ session: null, restoring: false, message: failure.message, canRetry: true });
      }
      throw failure;
    }).finally(() => {
      if (flight?.promise === promise) flight = null;
    });
    flight = { generation: expected, promise };
    return promise;
  }

  function restore() {
    if (!signedOut()) void refresh().catch(() => {});
  }

  async function signIn(credentials, username, reveal) {
    syncMarker();
    const expected = generation;
    return withAuthLock(async () => {
      checkGeneration(expected);
      const registering = username !== undefined;
      if (registering) {
        await request('/users', { method: 'POST', body: { ...credentials, username } });
        checkGeneration(expected);
      }

      let session;
      try {
        session = sessionFrom(await request('/auth/login', { method: 'POST', body: credentials }));
      } catch (failure) {
        if (registering && failure.name !== 'AbortError') {
          throw Object.assign(new Error('Аккаунт создан. Войди, чтобы продолжить.', { cause: failure }), { accountCreated: true });
        }
        throw failure;
      }
      await reveal(() => {
        checkGeneration(expected);
        writeMarker('in');
        generation++;
        accept(session);
      });
    });
  }

  async function authorizedRequest(path, options = {}) {
    syncMarker();
    const expected = generation;
    const check = () => {
      checkGeneration(expected);
      options.signal?.throwIfAborted();
    };
    const send = async (session) => {
      check();
      const response = await request(path, { ...options, token: session.token });
      check();
      return response;
    };

    let current = state.session;
    if (!current) throw Object.assign(new Error(EXPIRED), { status: 401 });
    check();
    if (current.until <= Date.now()) current = await refresh();
    try {
      return await send(current);
    } catch (failure) {
      if (failure.status !== 401) throw failure;
      check();
      const latest = state.session;
      return send(latest && latest !== current ? latest : await refresh());
    }
  }

  function start() {
    try {
      window.sessionStorage.removeItem('kontur.session');
    } catch {
      // Older versions could not save an access token in this browser.
    }
    const onStorage = ({ key, storageArea }) => {
      if (storageArea === storage && (key === AUTH_KEY || key === null)) syncMarker();
    };
    const onResume = () => {
      if (state.canRetry || (state.session && state.session.refreshAt <= Date.now())) restore();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') onResume();
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('online', onResume);
    document.addEventListener('visibilitychange', onVisibility);
    restore();
    return () => {
      clearTimeout(timer);
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('online', onResume);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }

  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => state,
    start,
    signIn,
    signOut() {
      writeMarker('out');
      clear();
    },
    restore,
    request: authorizedRequest,
  };
}
