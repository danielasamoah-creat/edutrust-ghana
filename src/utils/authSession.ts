// Holds the active session token strictly in JavaScript memory (never localStorage or sessionStorage)
// so authenticated requests work both via HttpOnly cookies and inside third-party cookie-restricted iframes.
let memorySessionToken: string | null = null;

export function setSessionToken(token: string | null | undefined): void {
  if (typeof token === 'string' && token.trim().length > 0) {
    memorySessionToken = token.trim();
  } else {
    memorySessionToken = null;
  }
}

export function getSessionToken(): string | null {
  return memorySessionToken;
}

export function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || undefined);
  if (memorySessionToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memorySessionToken}`);
  }
  return fetch(input, {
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
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
    return {ok: true};
  } catch {
    return {ok: false, error: 'Network error while downloading file.'};
  }
}
