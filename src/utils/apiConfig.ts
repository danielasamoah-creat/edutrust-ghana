const RAW_API_BASE =
  typeof import.meta !== 'undefined' && import.meta.env && typeof import.meta.env.VITE_API_BASE_URL === 'string'
    ? import.meta.env.VITE_API_BASE_URL.trim()
    : '';

function resolveValidatedApiBase(raw: string): string {
  if (!raw) return '';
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
    return fetch(apiUrl(input), init);
  }
  return fetch(input, init);
}
