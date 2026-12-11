const RAW_API_BASE =
  typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.VITE_API_BASE_URL === 'string'
    ? import.meta.env.VITE_API_BASE_URL.trim()
    : '';

function isLocalHostname(hostname: string): boolean {
  const host = hostname.toLowerCase();
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
}

function isRunningInNativeWebView(): boolean {
  if (typeof window === 'undefined') return false;
  const cap = (window as unknown as {Capacitor?: {isNativePlatform?: () => boolean; getPlatform?: () => string}})
    .Capacitor;
  if (cap?.isNativePlatform) {
    try {
      return Boolean(cap.isNativePlatform());
    } catch {
      return false;
    }
  }
  const platform = cap?.getPlatform?.();
  if (platform === 'android' || platform === 'ios') return true;
  const protocol = window.location?.protocol || '';
  return protocol === 'capacitor:' || protocol === 'ionic:';
}

function resolveValidatedApiBase(raw: string): string {
  if (!raw || raw === 'MY_APP_URL') return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    if (parsed.username || parsed.password || parsed.search || parsed.hash) {
      return '';
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

const API_BASE_URL = resolveValidatedApiBase(RAW_API_BASE);

export function getApiBaseUrl(): string {
  return API_BASE_URL;
}

/**
 * Returns a human-readable diagnostic message when a native Capacitor mobile build
 * is missing a valid live backend URL (for example, built without VITE_API_BASE_URL
 * or pointed at localhost/cleartext HTTP which Android release builds cannot reach).
 * Returns null on standard web browsers or properly configured native builds.
 */
export function getNativeApiConfigIssue(): string | null {
  if (!isRunningInNativeWebView()) return null;

  if (!API_BASE_URL) {
    if (RAW_API_BASE) {
      return 'This mobile app build has an invalid backend API URL configured. Rebuild and sync with a valid HTTPS VITE_API_BASE_URL.';
    }
    return 'This mobile app build is not connected to a live EduTrust Ghana backend server yet. Rebuild with VITE_API_BASE_URL set to your live HTTPS server URL and re-sync Android.';
  }

  try {
    const parsed = new URL(API_BASE_URL);
    if (isLocalHostname(parsed.hostname)) {
      return 'This mobile app is pointed at localhost, which cannot reach the backend server from a phone. Rebuild with your live HTTPS VITE_API_BASE_URL.';
    }
    if (parsed.protocol === 'http:') {
      return 'This mobile app is configured with an insecure http:// backend URL, which Android blocks by default. Use an https:// VITE_API_BASE_URL.';
    }
  } catch {
    return 'This mobile app build has an invalid backend API URL configured.';
  }

  return null;
}

export function apiUrl(pathOrUrl: string): string {
  if (!pathOrUrl || !API_BASE_URL) {
    return pathOrUrl;
  }
  if (
    pathOrUrl.startsWith('/api/') ||
    pathOrUrl.startsWith('/uploads/') ||
    pathOrUrl.startsWith('/learning-materials/')
  ) {
    return `${API_BASE_URL}${pathOrUrl}`;
  }
  return pathOrUrl;
}

export function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (typeof input === 'string') {
    const method = (init?.method || 'GET').toUpperCase();
    if (input.startsWith('/api/') && method !== 'GET' && method !== 'HEAD') {
      const headers = new Headers(init?.headers || undefined);
      if (!headers.has('X-Requested-With')) {
        headers.set('X-Requested-With', 'EduTrustApp');
      }
      return fetch(apiUrl(input), {...init, headers});
    }
    return fetch(apiUrl(input), init);
  }
  return fetch(input, init);
}

/**
 * Safely parses an API JSON response without throwing opaque SyntaxErrors when
 * an unconfigured mobile WebView, proxy, or error page returns HTML instead of JSON.
 */
export async function parseApiJson<T extends Record<string, unknown> = Record<string, unknown>>(
  res: Response
): Promise<{ok: boolean; data: T | null; nonJsonError?: string}> {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text().catch(() => '');
  if (!rawText) {
    return {ok: false, data: null, nonJsonError: `Empty response from server (HTTP ${res.status}).`};
  }
  if (contentType.includes('application/json') || rawText.trim().startsWith('{') || rawText.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(rawText) as T;
      return {ok: true, data: parsed};
    } catch {
      // fall through to non-JSON diagnostic
    }
  }
  const nativeIssue = getNativeApiConfigIssue();
  if (nativeIssue) {
    return {ok: false, data: null, nonJsonError: nativeIssue};
  }
  if (res.status === 404) {
    return {
      ok: false,
      data: null,
      nonJsonError: 'Authentication endpoint was not found on the configured server (HTTP 404).',
    };
  }
  if (res.status === 403) {
    return {
      ok: false,
      data: null,
      nonJsonError: 'Request was blocked by the server security policy (HTTP 403). Check allowed origins.',
    };
  }
  if (res.status >= 500) {
    return {
      ok: false,
      data: null,
      nonJsonError: `Server returned an unexpected error (HTTP ${res.status}). Please try again later.`,
    };
  }
  return {
    ok: false,
    data: null,
    nonJsonError:
      'Received a non-JSON response from the server (for example, an HTML page or sign-in proxy). Verify the backend URL is publicly reachable.',
  };
}
