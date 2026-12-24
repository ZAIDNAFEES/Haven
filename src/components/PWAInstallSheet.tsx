import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
import { useDialogLifecycle } from '../hooks/useDialogLifecycle';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useDialogLifecycle(showGuide, () => setShowGuide(false));

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="btn-compact bg-[var(--text-primary)] text-[var(--bg-main)]"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="btn-compact bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
      >
        <Smartphone className="w-3.5 h-3.5 text-[var(--accent-medical)]" />
        <span>{isIOS ? 'Install iOS' : 'Install App'}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Install PulseID on your phone"
        >
          <div className="animate-screen-in w-full max-w-md rounded-2xl surface-modal p-6 space-y-4 my-auto">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-display font-bold text-[var(--text-primary)]">
                {isIOS ? 'Install on iPhone / iPad' : 'Install PulseID Offline App'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Close install guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-xs sm:text-sm text-[var(--text-secondary)] space-y-2 list-decimal pl-5 leading-relaxed">
                <li>Tap the <strong>Share</strong> button in Safari&apos;s toolbar.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Launch PulseID from your home screen — all tools work offline.</li>
              </ol>
            ) : (
              <div className="text-xs sm:text-sm text-[var(--text-secondary)] space-y-2.5 leading-relaxed">
                <p>
                  PulseID runs 100% offline with zero accounts. Install it straight to your Android home screen or run it inside an Android APK WebView:
                </p>
                <ul className="list-disc pl-5 space-y-1.5 text-xs text-[var(--text-muted)]">
                  <li>In Chrome on Android, open the menu and tap <strong>Install app</strong> / <strong>Add to Home screen</strong>.</li>
                  <li>All medical cards, QR wallpapers, siren tones, and CPR metronome stay cached locally.</li>
                </ul>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="btn-primary w-full"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  );
};
