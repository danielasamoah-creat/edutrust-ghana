import {apiUrl} from './apiConfig';
import {
  hasNativeSecureStorage,
  saveOrShareBlob,
  secureStorageGet,
  secureStorageRemove,
  secureStorageSet,
} from './nativeBridge';

const NATIVE_SESSION_STORAGE_KEY = 'edutrust_session_token';

// Holds the active session token in JavaScript memory (never localStorage or sessionStorage)
// so authenticated requests work via HttpOnly cookies, inside cookie-restricted iframes,
// and in native WebViews (with optional encrypted Keychain/Keystore persistence when available).
let memorySessionToken: string | null = null;
let pendingNativeRestore: Promise<string | null> | null = null;

export function setSessionToken(token: string | null | undefined): void {
  void setSessionTokenAsync(token);
}

export async function setSessionTokenAsync(token: string | null | undefined): Promise<void> {
  if (typeof token === 'string' && token.trim().length > 0) {
    const clean = token.trim();
    memorySessionToken = clean;
    if (hasNativeSecureStorage()) {
      await secureStorageSet(NATIVE_SESSION_STORAGE_KEY, clean).catch(() => {});
    }
  } else {
    memorySessionToken = null;
    if (hasNativeSecureStorage()) {
      await secureStorageRemove(NATIVE_SESSION_STORAGE_KEY).catch(() => {});
    }
  }
}

export async function clearSessionToken(): Promise<void> {
  memorySessionToken = null;
  if (hasNativeSecureStorage()) {
    await secureStorageRemove(NATIVE_SESSION_STORAGE_KEY);
  }
}

export async function restoreNativeSessionToken(): Promise<string | null> {
  if (memorySessionToken) return memorySessionToken;
  if (!hasNativeSecureStorage()) return null;
  if (pendingNativeRestore) return pendingNativeRestore;

  pendingNativeRestore = secureStorageGet(NATIVE_SESSION_STORAGE_KEY)
    .then((stored) => {
      if (!memorySessionToken && typeof stored === 'string' && stored.trim().length > 0) {
        memorySessionToken = stored.trim();
      }
      return memorySessionToken;
    })
    .catch(() => null)
    .finally(() => {
      pendingNativeRestore = null;
    });

  return pendingNativeRestore;
}

export function getSessionToken(): string | null {
  return memorySessionToken;
}

export function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || undefined);
  if (memorySessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }
  const method = (init.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && !headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'EduTrustApp');
  }
  const target = typeof input === 'string' ? apiUrl(input) : input;
  return fetch(target, {
    ...init,
    credentials: 'include',
    headers,
  });
}

export async function authDownload(url: string, fallbackFilename: string): Promise<{ok: boolean; error?: string}> {
  try {
    const res = await authFetch(url, {method: 'GET'});
    if (!res.ok) {
      let msg = `Download failed (HTTP ${res.status}).`;
      try {
        const data = (await res.json()) as {error?: string};
        if (typeof data.error === 'string' && data.error) msg = data.error;
      } catch {
        // non-JSON response
      }
      return {ok: false, error: msg};
    }
    const disposition = res.headers.get('content-disposition') || '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    const filename = match?.[1] || fallbackFilename;
    const blob = await res.blob();
    const saveResult = await saveOrShareBlob(blob, filename, blob.type || undefined);
    return saveResult.ok ? {ok: true} : {ok: false, error: saveResult.error};
  } catch {
    return {ok: false, error: 'Network error while downloading file.'};
  }
}
