export function sanitizeExternalUrl(
  raw: string | null | undefined,
  allowHashFragment = false,
  allowUploadPath = false
): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (allowHashFragment && /^#[a-zA-Z0-9_-]+$/.test(trimmed)) {
    return trimmed;
  }

  if (allowUploadPath && /^\/(?:uploads|learning-materials)\/[a-zA-Z0-9._-]+$/.test(trimmed)) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}
