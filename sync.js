import { getState, setState } from './storage.js';

let pushTimeoutId = null;
let pendingPushState = null;
let isInitialLoadComplete = false;
let lastPullSawLocalNewer = false;

export function shouldPushAfterPull() {
  return lastPullSawLocalNewer;
}

export function isConfigured() {
  const url = localStorage.getItem('syncUrl');
  const secret = localStorage.getItem('syncSecret');
  return Boolean(url && url.trim() && secret && secret.trim());
}

export function isInitialLoadDone() {
  return isInitialLoadComplete;
}

export function setInitialLoadComplete(value = true) {
  isInitialLoadComplete = Boolean(value);
}

export function getSyncEndpoint() {
  const rawUrl = localStorage.getItem('syncUrl');
  if (!rawUrl || !rawUrl.trim()) return null;
  let url = rawUrl.trim().replace(/\/+$/, '');
  return url.endsWith('/state') ? url : `${url}/state`;
}

export function getSyncSecret() {
  const secret = localStorage.getItem('syncSecret');
  return secret ? secret.trim() : '';
}

function fetchWithTimeout(url, options = {}, timeoutMs = 4000) {
  if (typeof AbortController === 'undefined') {
    return fetch(url, options);
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  return fetch(url, { ...options, signal: controller.signal })
    .finally(() => clearTimeout(timer));
}

export async function pull() {
  if (!isConfigured()) return null;
  const endpoint = getSyncEndpoint();
  const secret = getSyncSecret();

  try {
    const res = await fetchWithTimeout(endpoint, {
      method: 'GET',
      headers: {
        'X-Sync-Secret': secret
      }
    });

    if (res.status === 200) {
      const data = await res.json();
      return data && typeof data === 'object' ? data : null;
    } else {
      console.warn(`Sync pull HTTP ${res.status}`);
      return null;
    }
  } catch (err) {
    console.warn('Sync pull error:', err);
    return null;
  }
}

/**
 * pullAndMerge:
 * Выполняет GET запрос к Cloudflare Worker.
 * Если ответ 200 и пришел валидный JSON (не пустой объект),
 * полностью заменяет локальный state данными с сервера,
 * сохраняет их в localStorage и вызывает глобальное обновление UI.
 */
export async function pullAndMerge(options = {}) {
  lastPullSawLocalNewer = false;
  if (!isConfigured()) return false;
  const endpoint = getSyncEndpoint();
  const secret = getSyncSecret();

  try {
    const res = await fetchWithTimeout(endpoint, {
      method: 'GET',
      headers: {
        'X-Sync-Secret': secret
      }
    });

    if (res.status === 200) {
      const remote = await res.json();

      // Валидация структуры
      const isValid = remote && typeof remote === 'object' && !Array.isArray(remote) && remote.version === 2;
      const hasDangerous = (obj, depth = 0) => {
        if (depth > 5 || typeof obj !== 'object' || obj === null) return false;
        const dangerousKeys = ['__proto__', 'constructor', 'prototype'];
        return Object.keys(obj).some((k) => dangerousKeys.includes(k) || hasDangerous(obj[k], depth + 1));
      };

      if (isValid && !hasDangerous(remote)) {
        const isDirty = localStorage.getItem('syncDirty') === '1';
        const hasSyncedBefore = Boolean(localStorage.getItem('syncLastSync'));
        if (!options.forceRemote && isDirty && hasSyncedBefore) {
          const localState = getState();
          const localTime = Date.parse(localState?.updatedAt || 0) || 0;
          const remoteTime = Date.parse(remote?.updatedAt || 0) || 0;
          if (localTime > remoteTime) {
            lastPullSawLocalNewer = true;
            return false;
          }
        }

        // Заменяем локальный state нормализованными данными с сервера (без дифф-удаления против старого стейта)
        setState(() => remote, { replace: true, preserveUpdatedAt: true, fromRemote: true });
        localStorage.setItem('syncLastSync', new Date().toISOString());

        return true;
      } else {
        console.warn('Sync pullAndMerge: пустой объект или невалидные данные на сервере');
        return false;
      }
    } else {
      console.warn(`Sync pullAndMerge HTTP ${res.status}`);
      return false;
    }
  } catch (err) {
    console.warn('Sync pullAndMerge error:', err);
    return false;
  }
}

async function executePush(state) {
  if (!isInitialLoadComplete) {
    console.warn('Sync push blocked: initial load is not complete');
    return false;
  }
  if (!isConfigured() || !state) return false;
  const endpoint = getSyncEndpoint();
  const secret = getSyncSecret();

  try {
    const res = await fetchWithTimeout(endpoint, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        'X-Sync-Secret': secret
      },
      body: JSON.stringify(state)
    });

    if (res.ok) {
      localStorage.removeItem('syncDirty');
      localStorage.setItem('syncLastSync', new Date().toISOString());
      return true;
    } else {
      console.warn(`Sync push HTTP ${res.status}`);
      return false;
    }
  } catch (err) {
    console.warn('Sync push error:', err);
    return false;
  }
}

export function push(state, immediate = false) {
  if (!isInitialLoadComplete) {
    console.warn('Sync push blocked: initial load is not complete');
    return Promise.resolve(false);
  }

  pendingPushState = state;

  if (immediate) {
    if (pushTimeoutId) {
      clearTimeout(pushTimeoutId);
      pushTimeoutId = null;
    }
    return executePush(pendingPushState);
  }

  if (pushTimeoutId) {
    clearTimeout(pushTimeoutId);
  }

  return new Promise((resolve) => {
    pushTimeoutId = setTimeout(async () => {
      pushTimeoutId = null;
      const success = await executePush(pendingPushState);
      resolve(success);
    }, 1500);
  });
}

export async function pushImmediate(state) {
  if (!isInitialLoadComplete) {
    console.warn('Sync pushImmediate blocked: initial load is not complete');
    return false;
  }
  return push(state, true);
}
