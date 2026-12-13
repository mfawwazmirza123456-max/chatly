import { useState } from 'react';
import { Download, MonitorDown, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'icon' | 'button';
}

export function PWAInstallButton({ variant = 'button' }: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      {variant === 'icon' ? (
        <button
          type="button"
          onClick={handleClick}
          aria-label="Download Chatly App"
          title="Download Chatly App"
          className="w-10 h-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer shrink-0"
        >
          <Download className="w-5 h-5" />
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="min-h-[42px] px-4 py-2 rounded-xl bg-[#F0F2F5] dark:bg-[#111B21] hover:bg-black/8 dark:hover:bg-white/10 border border-black/10 dark:border-white/10 text-[#111B21] dark:text-[#E9EDEF] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4 text-[#00A884]" />
          Download Chatly App
        </button>
      )}

      {showGuide && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Install Chatly"
            className="w-full max-w-md bg-white dark:bg-[#202C33] rounded-2xl shadow-xl border border-black/10 dark:border-white/10 overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 border-b border-black/8 dark:border-white/10">
              <div className="flex items-center gap-2.5">
                <Download className="w-5 h-5 text-[#00A884]" />
                <h2 className="text-base font-semibold text-[#111B21] dark:text-[#E9EDEF]">
                  Install Chatly App
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close"
                className="w-9 h-9 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 space-y-4 text-sm text-[#54656F] dark:text-[#AEBAC1]">
              {isIOS ? (
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5 text-[#111B21] dark:text-[#E9EDEF] font-semibold">
                    <Smartphone className="w-4 h-4 text-[#00A884]" />
                    Install on iPhone or iPad
                  </div>
                  <ol className="list-decimal list-inside space-y-2 text-xs leading-relaxed">
                    <li>
                      Tap the <Share className="w-3.5 h-3.5 inline mx-0.5 text-[#00A884]" />{' '}
                      <strong className="text-[#111B21] dark:text-[#E9EDEF]">Share</strong> button in Safari&apos;s toolbar.
                    </li>
                    <li>
                      Scroll down and tap{' '}
                      <strong className="text-[#111B21] dark:text-[#E9EDEF]">Add to Home Screen</strong>.
                    </li>
                    <li>
                      Tap <strong className="text-[#111B21] dark:text-[#E9EDEF]">Add</strong> to launch Chatly like a native app.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="flex items-center gap-2.5 text-[#111B21] dark:text-[#E9EDEF] font-semibold">
                    <MonitorDown className="w-4 h-4 text-[#00A884]" />
                    Install on Desktop or Android
                  </div>
                  <ol className="list-decimal list-inside space-y-2 text-xs leading-relaxed">
                    <li>
                      Open Chatly directly in a top-level Chrome, Edge, or Android browser tab (not inside a preview frame).
                    </li>
                    <li>
                      Click the <strong className="text-[#111B21] dark:text-[#E9EDEF]">Install</strong> icon in the address bar or open browser menu → <strong className="text-[#111B21] dark:text-[#E9EDEF]">Install Chatly</strong>.
                    </li>
                  </ol>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#00A884] hover:bg-[#008F72] text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 md:bottom-4 left-4 z-50 flex items-center gap-2 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Cached app ready</span>
    </div>
  );
}
