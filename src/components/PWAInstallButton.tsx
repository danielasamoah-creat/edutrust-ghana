import React, {useState} from 'react';
import {Download, WifiOff} from 'lucide-react';
import {useOnlineStatus, usePWAInstall} from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{variant?: 'light' | 'dark'}> = ({variant = 'light'}) => {
  const {isNative, isInstallable, isInstalled, isIOS, install} = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isNative || isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          variant === 'dark'
            ? 'bg-white text-[#0B0B60] hover:bg-[#F2F2F2]'
            : 'border border-[#2B40B6]/35 bg-[#F2F2F2] text-[#2B40B6] hover:bg-[#2B40B6] hover:text-white'
        }`}
      >
        <Download className="h-4 w-4 shrink-0" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-2 rounded-lg border border-[#E0E0E1] bg-white px-3 py-2 text-xs font-medium text-[#151515] hover:bg-[#F2F2F2] whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5 shrink-0 text-[#2B40B6]" />
          <span>Install on iOS</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B0B60]/60 p-4">
            <div className="w-full max-w-sm rounded-xl border border-[#E0E0E1] bg-white p-6 shadow-xl">
              <h3 className="font-display text-lg font-semibold text-[#151515]">Install EduTrust Ghana on iOS</h3>
              <p className="mt-2 text-sm leading-relaxed text-[#424248]">
                1. Tap the <strong>Share</strong> button in your Safari toolbar.
                <br />
                2. Scroll down and tap <strong>Add to Home Screen</strong>.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full rounded-lg bg-[#2B40B6] py-2.5 text-sm font-medium text-white hover:bg-[#0B0B60] cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="no-print fixed bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] left-[calc(1rem+env(safe-area-inset-left,0px))] z-50 flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 shadow-md lg:bottom-[calc(1rem+env(safe-area-inset-bottom,0px))]"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
      <span>Offline Mode — Viewing cached public guides.</span>
    </div>
  );
};
