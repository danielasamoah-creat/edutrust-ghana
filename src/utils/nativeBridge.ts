import {Capacitor, type PluginListenerHandle} from '@capacitor/core';
import {App} from '@capacitor/app';
import {Browser} from '@capacitor/browser';
import {Directory, Filesystem} from '@capacitor/filesystem';
import {Keyboard} from '@capacitor/keyboard';
import {Network} from '@capacitor/network';
import {Share} from '@capacitor/share';
import {SplashScreen} from '@capacitor/splash-screen';
import {StatusBar, Style} from '@capacitor/status-bar';
import {SecureStoragePlugin} from 'capacitor-secure-storage-plugin';
import {apiUrl} from './apiConfig';
import {sanitizeExternalUrl} from './url';

export type NativePlatform = 'web' | 'ios' | 'android';

export function getPlatform(): NativePlatform {
  if (typeof window === 'undefined') return 'web';
  try {
    const rawPlatform = Capacitor.getPlatform().toLowerCase();
    if (rawPlatform === 'ios') return 'ios';
    if (rawPlatform === 'android') return 'android';
  } catch {
    // ignore runtime inspection error
  }

  // Safe fallback if running inside capacitor:// or ionic:// scheme before plugin metadata loads
  const protocol = window.location?.protocol?.toLowerCase() || '';
  if (protocol === 'capacitor:' || protocol === 'ionic:') {
    const ua = window.navigator?.userAgent?.toLowerCase() || '';
    if (/iphone|ipad|ipod/.test(ua)) return 'ios';
    if (/android/.test(ua)) return 'android';
  }
  return 'web';
}

export function isNativePlatform(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (Capacitor.isNativePlatform()) return true;
  } catch {
    // ignore runtime inspection error
  }
  const platform = getPlatform();
  return platform === 'ios' || platform === 'android';
}

export function isPluginAvailable(pluginName: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Capacitor.isPluginAvailable(pluginName);
  } catch {
    return false;
  }
}

function sanitizeFilename(raw: string, fallback = 'document'): string {
  const cleaned = raw
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  return cleaned || fallback;
}

export async function openExternalUrl(rawUrl: string): Promise<boolean> {
  const safeUrl = sanitizeExternalUrl(rawUrl, false, false);
  if (!safeUrl || typeof window === 'undefined') return false;

  if (isNativePlatform() && isPluginAvailable('Browser')) {
    try {
      await Browser.open({
        url: safeUrl,
        toolbarColor: '#0B0B60',
        presentationStyle: 'popover',
      });
      return true;
    } catch {
      // Fall through to WebView-safe opener
    }
  }

  try {
    const opened = window.open(safeUrl, '_blank', 'noopener,noreferrer');
    if (opened) {
      try {
        opened.opener = null;
      } catch {
        // ignore cross-origin opener restriction
      }
      return true;
    }
    if (isNativePlatform()) {
      window.location.assign(safeUrl);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function setupNativeExternalLinkHandler(): () => void {
  if (typeof document === 'undefined' || !isNativePlatform()) {
    return () => {};
  }

  const handleClick = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

    const target = event.target as HTMLElement | null;
    const anchor = target?.closest?.('a[href]') as HTMLAnchorElement | null;
    if (!anchor) return;

    const rawHref = (anchor.getAttribute('href') || '').trim();
    if (!rawHref || rawHref.startsWith('#')) return;
    if (/^(?:tel|mailto|sms):/i.test(rawHref)) return;
    if (anchor.hasAttribute('download')) return;

    const safeHref = sanitizeExternalUrl(anchor.href || rawHref, false, false);
    if (!safeHref) return;

    let isCrossOrigin = false;
    try {
      isCrossOrigin = new URL(safeHref).origin !== window.location.origin;
    } catch {
      isCrossOrigin = false;
    }

    if (anchor.target === '_blank' || isCrossOrigin) {
      event.preventDefault();
      void openExternalUrl(safeHref);
    }
  };

  document.addEventListener('click', handleClick);
  return () => {
    document.removeEventListener('click', handleClick);
  };
}

export function setupNativeDeepLinkHandler(onOpenUrl: (url: string) => void): () => void {
  if (!isNativePlatform() || !isPluginAvailable('App')) {
    return () => {};
  }

  let disposed = false;
  let handle: PluginListenerHandle | null = null;

  void App.addListener('appUrlOpen', (event) => {
    if (disposed || !event?.url) return;
    onOpenUrl(event.url);
  })
    .then((h) => {
      if (disposed) {
        void h.remove();
      } else {
        handle = h;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (handle) {
      void handle.remove().catch(() => {});
    }
  };
}

export async function shareContent(payload: {
  title?: string;
  text?: string;
  url?: string;
}): Promise<'native' | 'web-share' | 'clipboard' | 'cancelled' | 'unavailable'> {
  if (isNativePlatform() && isPluginAvailable('Share')) {
    try {
      await Share.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
        dialogTitle: payload.title || 'Share via EduTrust Ghana',
      });
      return 'native';
    } catch (err) {
      if (err instanceof Error && /cancel|abort/i.test(err.message)) {
        return 'cancelled';
      }
    }
  }

  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: payload.title,
        text: payload.text,
        url: payload.url,
      });
      return 'web-share';
    } catch (err) {
      if (err instanceof Error && (err.name === 'AbortError' || /cancel/i.test(err.message))) {
        return 'cancelled';
      }
    }
  }

  const fallbackText = [payload.text, payload.url].filter(Boolean).join(' — ');
  if (fallbackText && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(fallbackText);
      return 'clipboard';
    } catch {
      return 'unavailable';
    }
  }

  return 'unavailable';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file bytes.'));
    reader.readAsDataURL(blob);
  });
}

export async function saveOrShareBlob(
  blob: Blob,
  filename: string,
  mimeType?: string
): Promise<{ok: boolean; method: 'native-share' | 'web-share' | 'download' | 'opened'; error?: string}> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {ok: false, method: 'download', error: 'Browser environment unavailable.'};
  }

  const safeName = sanitizeFilename(filename, 'edutrust-file');
  const resolvedType = mimeType || blob.type || 'application/octet-stream';

  if (isNativePlatform() && isPluginAvailable('Filesystem') && isPluginAvailable('Share')) {
    try {
      const base64Data = await blobToBase64(blob);
      const writeResult = await Filesystem.writeFile({
        path: safeName,
        data: base64Data,
        directory: Directory.Cache,
        recursive: true,
      });
      let fileUri = writeResult?.uri;
      if (!fileUri) {
        const uriResult = await Filesystem.getUri({
          path: safeName,
          directory: Directory.Cache,
        });
        fileUri = uriResult?.uri;
      }
      if (fileUri) {
        await Share.share({
          title: safeName,
          url: fileUri,
          files: [fileUri],
          dialogTitle: `Save or open ${safeName}`,
        });
        return {ok: true, method: 'native-share'};
      }
    } catch (err) {
      if (err instanceof Error && /cancel|abort/i.test(err.message)) {
        return {ok: true, method: 'native-share'};
      }
    }
  }

  if (isNativePlatform() && typeof File !== 'undefined' && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const file = new File([blob], safeName, {type: resolvedType});
      const canShareFiles =
        typeof navigator.canShare === 'function' ? navigator.canShare({files: [file]}) : true;
      if (canShareFiles) {
        await navigator.share({
          title: safeName,
          files: [file],
        });
        return {ok: true, method: 'web-share'};
      }
    } catch (err) {
      if (err instanceof Error && (err.name === 'AbortError' || /cancel/i.test(err.message))) {
        return {ok: true, method: 'web-share'};
      }
    }
  }

  try {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = safeName;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    return {ok: true, method: 'download'};
  } catch {
    return {ok: false, method: 'download', error: 'Unable to save file on this device.'};
  }
}

export async function saveJsPdfDocument(
  doc: {save: (filename: string) => void; output: (type: 'blob') => Blob},
  filename: string
): Promise<void> {
  const safeName = sanitizeFilename(filename, 'edutrust-document.pdf');
  if (!isNativePlatform()) {
    doc.save(safeName);
    return;
  }
  const blob = doc.output('blob');
  await saveOrShareBlob(blob, safeName, 'application/pdf');
}

export async function downloadPublicFile(
  url: string,
  fallbackFilename: string
): Promise<{ok: boolean; error?: string}> {
  try {
    const res = await fetch(apiUrl(url), {method: 'GET', credentials: 'include'});
    if (!res.ok) {
      return {ok: false, error: `Download failed (HTTP ${res.status}).`};
    }
    const disposition = res.headers.get('content-disposition') || '';
    const match = /filename="?([^";]+)"?/i.exec(disposition);
    const filename = match?.[1] || fallbackFilename;
    const blob = await res.blob();
    const result = await saveOrShareBlob(blob, filename, blob.type || 'application/pdf');
    return result.ok ? {ok: true} : {ok: false, error: result.error};
  } catch {
    return {ok: false, error: 'Network error while downloading file.'};
  }
}

export function hasNativeSecureStorage(): boolean {
  if (!isNativePlatform()) return false;
  return isPluginAvailable('SecureStoragePlugin');
}

export async function secureStorageGet(key: string): Promise<string | null> {
  if (!hasNativeSecureStorage()) return null;
  try {
    const res = await SecureStoragePlugin.get({key});
    return typeof res?.value === 'string' && res.value.trim() ? res.value : null;
  } catch {
    // Missing key throws in capacitor-secure-storage-plugin; treat as absent
    return null;
  }
}

export async function secureStorageSet(key: string, value: string): Promise<boolean> {
  if (!hasNativeSecureStorage()) return false;
  try {
    await SecureStoragePlugin.set({key, value});
    return true;
  } catch {
    return false;
  }
}

export async function secureStorageRemove(key: string): Promise<boolean> {
  if (!hasNativeSecureStorage()) return false;
  try {
    await SecureStoragePlugin.remove({key});
    return true;
  } catch {
    return false;
  }
}

export async function getNetworkStatus(): Promise<boolean> {
  if (isNativePlatform() && isPluginAvailable('Network')) {
    try {
      const status = await Network.getStatus();
      return Boolean(status.connected);
    } catch {
      // fall through to navigator.onLine
    }
  }
  return typeof navigator !== 'undefined' ? navigator.onLine : true;
}

export function subscribeNetworkStatus(onChange: (online: boolean) => void): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let disposed = false;
  let pluginHandle: PluginListenerHandle | null = null;

  const onOnline = () => onChange(true);
  const onOffline = () => onChange(false);
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);

  if (isNativePlatform() && isPluginAvailable('Network')) {
    void Network.getStatus()
      .then((status) => {
        if (!disposed) onChange(Boolean(status.connected));
      })
      .catch(() => {});

    void Network.addListener('networkStatusChange', (status) => {
      if (!disposed) onChange(Boolean(status.connected));
    })
      .then((handle) => {
        if (disposed) {
          void handle.remove();
        } else {
          pluginHandle = handle;
        }
      })
      .catch(() => {});
  }

  return () => {
    disposed = true;
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    if (pluginHandle) {
      void pluginHandle.remove().catch(() => {});
    }
  };
}

// Back-button interceptor stack for open modals, drawers, and popovers on Android native
type BackInterceptor = () => boolean;
const backInterceptors: Array<{id: number; handler: BackInterceptor}> = [];
let nextInterceptorId = 1;

export function pushBackInterceptor(handler: BackInterceptor): () => void {
  const id = nextInterceptorId++;
  backInterceptors.push({id, handler});
  return () => {
    const idx = backInterceptors.findIndex((entry) => entry.id === id);
    if (idx >= 0) {
      backInterceptors.splice(idx, 1);
    }
  };
}

export function runBackInterceptors(): boolean {
  for (let i = backInterceptors.length - 1; i >= 0; i--) {
    try {
      if (backInterceptors[i].handler()) {
        return true;
      }
    } catch {
      // continue checking remaining interceptors
    }
  }
  return false;
}

export function registerAndroidBackButton(onNavigateBack: () => boolean | Promise<boolean>): () => void {
  if (!isNativePlatform() || getPlatform() !== 'android' || !isPluginAvailable('App')) {
    return () => {};
  }

  let disposed = false;
  let listenerHandle: PluginListenerHandle | null = null;

  void App.addListener('backButton', async () => {
    if (disposed) return;
    if (runBackInterceptors()) {
      return;
    }
    let handled = false;
    try {
      handled = await onNavigateBack();
    } catch {
      handled = false;
    }
    if (!handled) {
      try {
        await App.exitApp();
      } catch {
        // ignore exit errors
      }
    }
  })
    .then((handle) => {
      if (disposed) {
        void handle.remove();
      } else {
        listenerHandle = handle;
      }
    })
    .catch(() => {});

  return () => {
    disposed = true;
    if (listenerHandle) {
      void listenerHandle.remove().catch(() => {});
    }
  };
}

function isEditableElement(el: Element | null): el is HTMLElement {
  if (!el || !(el instanceof HTMLElement)) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return !(el as HTMLInputElement).readOnly && !(el as HTMLInputElement).disabled;
  }
  return el.isContentEditable;
}

export function setupNativeLifecycle(): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => {};
  }

  const root = document.documentElement;
  const platform = getPlatform();
  const native = isNativePlatform();
  root.dataset.platform = platform;
  root.dataset.native = native ? 'true' : 'false';

  const cleanups: Array<() => void> = [];

  const setKeyboardState = (visible: boolean, heightPx = 0) => {
    if (visible) {
      root.classList.add('keyboard-open');
      root.style.setProperty('--keyboard-height', `${Math.max(0, Math.round(heightPx))}px`);
    } else {
      root.classList.remove('keyboard-open');
      root.style.setProperty('--keyboard-height', '0px');
    }
  };

  if (native) {
    // Configure native status bar per platform without obscuring top header
    if (isPluginAvailable('StatusBar')) {
      if (platform === 'android') {
        void StatusBar.setOverlaysWebView({overlay: false}).catch(() => {});
        void StatusBar.setBackgroundColor({color: '#0B0B60'}).catch(() => {});
        void StatusBar.setStyle({style: Style.Dark}).catch(() => {});
      } else if (platform === 'ios') {
        void StatusBar.setOverlaysWebView({overlay: false}).catch(() => {});
        void StatusBar.setStyle({style: Style.Light}).catch(() => {});
      }
    }

    // Hide native splash screen once React has mounted
    if (isPluginAvailable('SplashScreen')) {
      void SplashScreen.hide({fadeOutDuration: 250}).catch(() => {});
    }

    // Subscribe to Capacitor Keyboard events when plugin is available
    if (isPluginAvailable('Keyboard')) {
      const trackListener = (listenerPromise: Promise<PluginListenerHandle>) => {
        let removed = false;
        let handle: PluginListenerHandle | null = null;
        void listenerPromise
          .then((h) => {
            if (removed) {
              void h.remove();
            } else {
              handle = h;
            }
          })
          .catch(() => {});

        cleanups.push(() => {
          removed = true;
          if (handle) {
            void handle.remove().catch(() => {});
          }
        });
      };

      trackListener(
        Keyboard.addListener('keyboardWillShow', (info) =>
          setKeyboardState(true, info?.keyboardHeight || 0)
        )
      );
      trackListener(
        Keyboard.addListener('keyboardDidShow', (info) => {
          setKeyboardState(true, info?.keyboardHeight || 0);
          const active = document.activeElement;
          if (isEditableElement(active)) {
            setTimeout(() => {
              try {
                active.scrollIntoView({block: 'center', behavior: 'smooth'});
              } catch {
                // ignore
              }
            }, 80);
          }
        })
      );
      trackListener(Keyboard.addListener('keyboardWillHide', () => setKeyboardState(false, 0)));
      trackListener(Keyboard.addListener('keyboardDidHide', () => setKeyboardState(false, 0)));
    }
  }

  // Cross-platform mobile keyboard / visualViewport fallback (also helps mobile web browsers)
  let baseHeight = window.innerHeight;
  const handleViewportChange = () => {
    const vv = window.visualViewport;
    if (!vv) return;
    if (!isEditableElement(document.activeElement) && vv.height >= baseHeight - 40) {
      baseHeight = Math.max(baseHeight, window.innerHeight, vv.height);
    }
    const diff = Math.max(0, window.innerHeight - vv.height);
    const likelyKeyboard = diff > 130 && isEditableElement(document.activeElement);
    if (likelyKeyboard) {
      setKeyboardState(true, diff);
    } else if (!isEditableElement(document.activeElement) || diff < 80) {
      setKeyboardState(false, 0);
    }
  };

  const handleFocusIn = (e: FocusEvent) => {
    const target = e.target as Element | null;
    if (!isEditableElement(target)) return;
    if (window.innerWidth < 1024) {
      root.classList.add('keyboard-open');
      setTimeout(() => {
        try {
          target.scrollIntoView({block: 'center', behavior: 'smooth'});
        } catch {
          // ignore
        }
      }, 150);
    }
  };

  const handleFocusOut = () => {
    setTimeout(() => {
      if (!isEditableElement(document.activeElement)) {
        setKeyboardState(false, 0);
      }
    }, 120);
  };

  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', handleViewportChange);
    cleanups.push(() => window.visualViewport?.removeEventListener('resize', handleViewportChange));
  }
  document.addEventListener('focusin', handleFocusIn);
  document.addEventListener('focusout', handleFocusOut);
  cleanups.push(() => {
    document.removeEventListener('focusin', handleFocusIn);
    document.removeEventListener('focusout', handleFocusOut);
    setKeyboardState(false, 0);
  });

  return () => {
    for (const fn of cleanups) {
      fn();
    }
  };
}
