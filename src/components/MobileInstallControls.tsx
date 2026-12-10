import { useState } from 'react';
import { CheckCircle2, Download, PlusSquare, Share, Share2, ShieldCheck, Smartphone, WifiOff, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { usePlatform } from '../context/PlatformContext.tsx';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function OfflineIndicator() {
  const { isOffline } = usePWAInstall();
  if (!isOffline) return null;

  return (
    <div className="border-b border-amber-500/40 bg-amber-500/15 px-4 py-2 text-center text-xs font-medium text-amber-200">
      <span className="inline-flex items-center gap-2">
        <WifiOff className="h-3.5 w-3.5 text-amber-400" />
        Offline mode active — cached lobby assets available; live multiplayer sync resumes when online.
      </span>
    </div>
  );
}

export function MobileInstallActions({ compact = false }: { compact?: boolean }) {
  const { isInstallable, isInstalled, isIOS, promptInstall } = usePWAInstall();
  const { apkStatus, showToast } = usePlatform();
  const [showIOSModal, setShowIOSModal] = useState(false);
  const [showApkGuideModal, setShowApkGuideModal] = useState(false);

  const handleInstallClick = async () => {
    if (isIOS) {
      setShowIOSModal(true);
      return;
    }
    if (isInstallable) {
      const outcome = await promptInstall();
      if (outcome === 'accepted') {
        showToast('DHOOM installed to your home screen!', 'success');
      }
      return;
    }
    showToast('Open browser menu (⋮) and tap "Install App" or "Add to Home Screen" on Android.', 'info');
  };

  const handleShareApp = async () => {
    const shareUrl = window.location.origin;
    const shareData = {
      title: 'DHOOM — Gaming Arena',
      text: 'Play Colour Prediction, Andar Bahar, Candy Crush 2P & Cricket on DHOOM!',
      url: shareUrl,
    };
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share(shareData);
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('App link copied! Paste in WhatsApp or Telegram to share.', 'success');
    } catch {
      showToast(`Share this link: ${shareUrl}`, 'info');
    }
  };

  return (
    <>
      <div className={`flex flex-wrap items-center ${compact ? 'gap-2' : 'gap-3'}`}>
        {apkStatus?.available ? (
          <button
            type="button"
            onClick={() => setShowApkGuideModal(true)}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
          >
            <Download className="h-3.5 w-3.5 text-emerald-400" />
            Download Android APK · v{apkStatus.version} ({formatBytes(apkStatus.sizeBytes)})
          </button>
        ) : (
          <a
            href="/api/download/android-apk-kit"
            download="dhoom-android-apk-kit.zip"
            className="inline-flex items-center gap-2 rounded-lg border border-amber-400/45 bg-amber-400/10 px-3.5 py-2 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-400/20"
          >
            <Download className="h-3.5 w-3.5 text-amber-400" />
            Download Android APK Kit (.zip)
          </a>
        )}

        {!isInstalled && (
          <button
            type="button"
            onClick={handleInstallClick}
            className="inline-flex items-center gap-2 rounded-lg border border-emerald-400/50 bg-emerald-500/15 px-3.5 py-2 text-xs font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/25"
          >
            <Smartphone className="h-3.5 w-3.5 text-emerald-400" />
            {isIOS ? 'Install on iPhone / iPad' : 'Install Instant App (PWA)'}
          </button>
        )}

        <button
          type="button"
          onClick={() => void handleShareApp()}
          className="inline-flex items-center gap-2 rounded-lg border border-green-400/45 bg-green-500/15 px-3.5 py-2 text-xs font-semibold text-green-200 transition-colors hover:bg-green-500/25"
        >
          <Share2 className="h-3.5 w-3.5 text-green-300" />
          Share App Link
        </button>
      </div>

      {showApkGuideModal && apkStatus?.available && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020a06]/85 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-emerald-800/60 bg-[#091c13] p-6 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3">
              <div>
                <h3 className="font-display text-lg font-bold text-white">Install DHOOM Android APK</h3>
                <p className="font-mono text-[11px] text-emerald-400">
                  {apkStatus.fileName} · v{apkStatus.version} · {formatBytes(apkStatus.sizeBytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowApkGuideModal(false)}
                aria-label="Close APK download modal"
                className="rounded-lg p-1 text-slate-400 hover:bg-emerald-900/50 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {apkStatus.releaseNotes && (
              <p className="mt-3 rounded-lg border border-emerald-900/60 bg-[#06150e] px-3 py-2 text-xs text-slate-300">
                {apkStatus.releaseNotes}
              </p>
            )}

            <ol className="mt-4 space-y-2.5 text-xs leading-relaxed text-slate-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Tap <strong className="text-white">Download .APK File</strong> below on your Android phone.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Open the downloaded file and allow <strong className="text-white">Install unknown apps</strong> for your browser if prompted.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>Tap <strong className="text-white">Install</strong> to launch DHOOM directly from your Android home screen.</span>
              </li>
            </ol>

            <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-900/60 bg-[#06150e] px-3 py-2 font-mono text-[10px] text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <span className="truncate">SHA-256: {apkStatus.sha256}</span>
            </div>

            <div className="mt-5 flex gap-3">
              <a
                href="/api/download/android-apk"
                download={apkStatus.fileName}
                onClick={() => setShowApkGuideModal(false)}
                className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-emerald-400 px-4 py-2.5 text-xs font-bold text-slate-950 hover:bg-emerald-300"
              >
                <Download className="h-4 w-4" />
                Download .APK File
              </a>
              <button
                type="button"
                onClick={() => setShowApkGuideModal(false)}
                className="rounded-lg border border-emerald-800/60 bg-[#06150e] px-4 py-2.5 text-xs font-semibold text-slate-200 hover:bg-emerald-950"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {showIOSModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020a06]/85 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl border border-emerald-800/60 bg-[#091c13] p-6 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between border-b border-emerald-900/60 pb-3">
              <h3 className="font-display text-lg font-bold text-white">Install DHOOM on iOS</h3>
              <button
                type="button"
                onClick={() => setShowIOSModal(false)}
                aria-label="Close install instructions"
                className="rounded-lg p-1 text-slate-400 hover:bg-emerald-900/50 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ol className="mt-4 space-y-3 text-xs leading-relaxed text-slate-300">
              <li className="flex items-start gap-2.5">
                <Share className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>
                  Tap the <strong className="text-white">Share</strong> button in the Safari toolbar.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <PlusSquare className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  Scroll down and tap <strong className="text-white">Add to Home Screen</strong>, then confirm.
                </span>
              </li>
            </ol>
            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="mt-5 w-full rounded-lg bg-emerald-500 py-2.5 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
}
