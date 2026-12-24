import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  ChevronRight,
  Database,
  Download,
  HardDrive,
  Info,
  Lock,
  LocateFixed,
  Moon,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Upload,
  UserCheck,
  Volume2,
  Vibrate,
} from 'lucide-react';
import { useDialogLifecycle } from '../hooks/useDialogLifecycle';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type {
  AppPreferences,
  AppTab,
  EmergencyProfile,
  GeoLocationState,
  SafetyEvent,
} from '../types/pulse';
import { audioEngine } from '../utils/audioEngine';
import { isHapticsSupported, triggerHaptic } from '../utils/haptics';
import {
  exportTextFile,
  getNotificationPermissionStatus,
  isNativeAndroid,
  requestNotificationPermission,
} from '../utils/nativeBridge';
import {
  buildExportBundle,
  estimateTotalStorageKB,
  importExportBundle,
} from '../utils/storage';

interface SettingsViewProps {
  preferences: AppPreferences;
  onUpdatePreferences: (patch: Partial<AppPreferences>) => void;
  profiles: EmergencyProfile[];
  activeProfile: EmergencyProfile | null;
  geo: GeoLocationState;
  isOnline: boolean;
  events: SafetyEvent[];
  onRefreshGeo: () => void;
  onClearLogs: () => Promise<void>;
  onImportComplete: (data: {
    profiles: EmergencyProfile[];
    events: SafetyEvent[];
    preferences: AppPreferences;
  }) => void;
  onDeleteAllData: () => Promise<void>;
  onNavigateTab: (tab: AppTab) => void;
  onNotify: (text: string, tone?: 'neutral' | 'success' | 'warning' | 'danger') => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  preferences,
  onUpdatePreferences,
  profiles,
  activeProfile,
  geo,
  isOnline,
  events,
  onRefreshGeo,
  onClearLogs,
  onImportComplete,
  onDeleteAllData,
  onNavigateTab,
  onNotify,
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [storageKB, setStorageKB] = useState<number>(1);
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'unavailable'
  );
  const [showIOSModal, setShowIOSModal] = useState(false);
  const [showDeleteAllModal, setShowDeleteAllModal] = useState(false);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const importInputRef = useRef<HTMLInputElement | null>(null);

  useDialogLifecycle(showIOSModal, () => setShowIOSModal(false));
  useDialogLifecycle(showDeleteAllModal, () => setShowDeleteAllModal(false));
  useDialogLifecycle(showPrivacyModal, () => setShowPrivacyModal(false));

  useEffect(() => {
    void estimateTotalStorageKB().then(setStorageKB);
    void getNotificationPermissionStatus().then(setNotifPermission);
  }, [profiles, events, preferences]);

  const handleToggleNotifications = async () => {
    if (!preferences.notificationsEnabled) {
      const perm = await requestNotificationPermission();
      setNotifPermission(perm);
      if (perm === 'granted') {
        onUpdatePreferences({ notificationsEnabled: true });
        onNotify('Notifications enabled', 'success');
      } else if (perm === 'unavailable') {
        onNotify('Notifications are not supported in this browser', 'warning');
      } else {
        onUpdatePreferences({ notificationsEnabled: false });
        onNotify('Notification permission denied', 'warning');
      }
    } else {
      onUpdatePreferences({ notificationsEnabled: false });
      onNotify('Notifications muted in PulseID', 'neutral');
    }
  };

  const handleExportAll = async () => {
    const bundle = buildExportBundle(profiles, events, preferences);
    const json = JSON.stringify(bundle, null, 2);
    const ok = await exportTextFile({
      filename: `PulseID-Backup-${new Date().toISOString().slice(0, 10)}.json`,
      content: json,
      mimeType: 'application/json',
      title: 'PulseID Local Backup',
    });
    if (ok) {
      onNotify('Local JSON backup exported', 'success');
    } else {
      onNotify('Could not export backup file', 'warning');
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const restored = await importExportBundle(String(reader.result));
        onImportComplete(restored);
        onNotify(`Restored ${restored.profiles.length} profile(s)`, 'success');
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : 'Invalid backup file',
          'danger'
        );
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-5 animate-screen-in">
      <div>
        <h1 className="text-2xl font-display font-bold tracking-tight text-[var(--text-primary)]">
          Settings
        </h1>
        <p className="text-xs text-[var(--text-secondary)] mt-0.5">
          Appearance, device capabilities, local IndexedDB storage, and privacy
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 space-y-5">
          {/* Appearance */}
          <section className="rounded-2xl surface-card p-5">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-sm font-display font-bold text-[var(--text-primary)]">
                  Appearance
                </h2>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Persisted locally across sessions
                </p>
              </div>
              <div className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)]">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onUpdatePreferences({ theme: 'dark' });
                    onNotify('Dark theme active', 'neutral');
                  }}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                    preferences.theme === 'dark'
                      ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Dark</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onUpdatePreferences({ theme: 'light' });
                    onNotify('Light theme active', 'neutral');
                  }}
                  className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
                    preferences.theme === 'light'
                      ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Light</span>
                </button>
              </div>
            </div>
          </section>

          {/* Profile & Contacts Links */}
          <section className="rounded-2xl surface-card divide-y divide-[var(--border-subtle)]">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onNavigateTab('medical');
              }}
              className="w-full p-5 flex items-center justify-between gap-4 text-left hover:bg-[var(--bg-elevated)]/40 transition cursor-pointer rounded-t-2xl"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--bg-elevated)] text-[var(--accent-medical)] flex items-center justify-center shrink-0">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    Medical Profile Management
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] truncate">
                    {activeProfile
                      ? `Active: ${activeProfile.fullName} · ${profiles.length} saved`
                      : 'No profile created yet'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onNavigateTab('medical');
              }}
              className="w-full p-5 flex items-center justify-between gap-4 text-left hover:bg-[var(--bg-elevated)]/40 transition cursor-pointer rounded-b-2xl"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-[var(--bg-elevated)] text-[var(--accent-safety)] flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    Emergency Contacts
                  </div>
                  <div className="text-xs text-[var(--text-secondary)] truncate">
                    {activeProfile && activeProfile.contacts.length > 0
                      ? `${activeProfile.contacts.length} contact(s) saved`
                      : 'No emergency contacts added'}
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
            </button>
          </section>

          {/* Real Device Permissions & Preferences */}
          <section className="rounded-2xl surface-card p-5 space-y-4">
            <h2 className="text-sm font-display font-bold text-[var(--text-primary)]">
              Permissions, Audio &amp; Haptics
            </h2>
            <div className="divide-y divide-[var(--border-subtle)] text-xs">
              <div className="py-3 first:pt-0 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <LocateFixed className="w-4 h-4 text-[var(--accent-medical)] shrink-0" />
                  <div>
                    <div className="font-semibold text-[var(--text-primary)]">Location (GPS)</div>
                    <div className="text-[var(--text-secondary)] capitalize">
                      Permission: {geo.permission}
                      {geo.lat !== null && geo.lng !== null
                        ? ` · ${geo.lat.toFixed(3)}, ${geo.lng.toFixed(3)}`
                        : ''}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onRefreshGeo();
                  }}
                  className="btn-compact bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] shrink-0"
                >
                  Request / Refresh
                </button>
              </div>

              <div className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Bell className="w-4 h-4 text-[var(--accent-warning)] shrink-0" />
                  <div>
                    <div className="font-semibold text-[var(--text-primary)]">Notifications</div>
                    <div className="text-[var(--text-secondary)] capitalize">
                      Browser status: {notifPermission}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleNotifications()}
                  className={`btn-compact shrink-0 ${
                    preferences.notificationsEnabled
                      ? 'bg-[var(--accent-safety)] text-white'
                      : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)]'
                  }`}
                >
                  {preferences.notificationsEnabled ? 'Enabled' : 'Off'}
                </button>
              </div>

              <div className="py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Volume2 className="w-4 h-4 text-[var(--accent-safety)] shrink-0" />
                  <div>
                    <div className="font-semibold text-[var(--text-primary)]">Synthesized Audio</div>
                    <div className="text-[var(--text-secondary)]">
                      CPR ticks &amp; simulated ringtone (Panic siren overrides mute)
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !preferences.audioEnabled;
                    onUpdatePreferences({ audioEnabled: next });
                    if (next) void audioEngine.playSafeWalkChime();
                    onNotify(next ? 'Audio enabled' : 'Non-panic audio muted', 'neutral');
                  }}
                  className={`btn-compact shrink-0 ${
                    preferences.audioEnabled
                      ? 'bg-[var(--text-primary)] text-[var(--bg-main)]'
                      : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {preferences.audioEnabled ? 'On' : 'Muted'}
                </button>
              </div>

              <div className="py-3 last:pb-0 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Vibrate className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                  <div>
                    <div className="font-semibold text-[var(--text-primary)]">Haptic Feedback</div>
                    <div className="text-[var(--text-secondary)]">
                      Hardware vibration: {isHapticsSupported() ? 'Supported' : 'Unavailable'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = !preferences.hapticsEnabled;
                    onUpdatePreferences({ hapticsEnabled: next });
                    if (next) triggerHaptic([30, 40, 30], true);
                  }}
                  className={`btn-compact shrink-0 ${
                    preferences.hapticsEnabled
                      ? 'bg-[var(--text-primary)] text-[var(--bg-main)]'
                      : 'bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)]'
                  }`}
                >
                  {preferences.hapticsEnabled ? 'On' : 'Off'}
                </button>
              </div>
            </div>
          </section>
        </div>

        <div className="lg:col-span-6 space-y-5">
          {/* PWA Installation */}
          <section className="rounded-2xl surface-card p-5 space-y-3.5">
            <div className="flex items-center gap-2.5">
              <Smartphone className="w-5 h-5 text-[var(--accent-medical)]" />
              <h2 className="text-sm font-display font-bold text-[var(--text-primary)]">
                App Installation (PWA &amp; Android APK)
              </h2>
            </div>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              PulseID precaches its interface via service worker and stores your records locally in IndexedDB so core features launch offline.
            </p>

            {isNativeAndroid() ? (
              <div className="rounded-xl bg-[var(--accent-safety)]/12 border border-[var(--accent-safety)]/30 px-3.5 py-2.5 text-xs font-semibold text-[var(--accent-safety)]">
                Running inside native Android APK container
              </div>
            ) : isInstalled ? (
              <div className="rounded-xl bg-[var(--accent-safety)]/12 border border-[var(--accent-safety)]/30 px-3.5 py-2.5 text-xs font-semibold text-[var(--accent-safety)]">
                Running in standalone installed mode
              </div>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={install}
                className="btn-primary w-full text-xs"
              >
                <Download className="w-4 h-4" />
                <span>Install PulseID on Device</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowIOSModal(true)}
                className="btn-secondary w-full text-xs"
              >
                <Download className="w-4 h-4" />
                <span>{isIOS ? 'View iOS Install Steps' : 'View Install & APK Guide'}</span>
              </button>
            )}
          </section>

          {/* Local Storage, Export, Import & Delete All Data */}
          <section className="rounded-2xl surface-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <HardDrive className="w-4 h-4 text-[var(--accent-safety)]" />
                <h2 className="text-sm font-display font-bold text-[var(--text-primary)]">
                  Local IndexedDB Storage &amp; Backup
                </h2>
              </div>
              <span className="text-xs font-mono-num text-[var(--text-secondary)]">
                {storageKB} KB used
              </span>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] text-xs">
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Connectivity</span>
                <span className="font-medium text-[var(--text-primary)]">
                  {isOnline ? 'Online' : 'Offline · Cached locally'}
                </span>
              </div>
              <div className="py-2.5 flex items-center justify-between">
                <span className="text-[var(--text-secondary)]">Recorded Safety Events</span>
                <span className="font-mono-num font-medium text-[var(--text-primary)]">
                  {events.length}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleExportAll}
                className="btn-secondary min-h-[44px] text-xs"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Data</span>
              </button>
              <button
                type="button"
                onClick={() => importInputRef.current?.click()}
                className="btn-secondary min-h-[44px] text-xs"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import Data</span>
              </button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/json"
                onChange={handleImportFile}
                className="hidden"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
              {events.length > 0 && (
                <button
                  type="button"
                  onClick={() => void onClearLogs()}
                  className="btn-compact text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Clear Activity Log
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowDeleteAllModal(true)}
                className="btn-compact min-h-[42px] bg-[var(--accent-emergency)]/12 border border-[var(--accent-emergency)]/30 text-[var(--accent-emergency)] ml-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete All My Data</span>
              </button>
            </div>
          </section>

          {/* Privacy Policy & About PulseID */}
          <section className="rounded-2xl surface-card p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Lock className="w-4 h-4 text-[var(--accent-safety)] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <h2 className="text-sm font-display font-bold text-[var(--text-primary)]">
                    Privacy Policy
                  </h2>
                  <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                    All medical profiles, contacts, QR codes, and safety logs stay exclusively in your browser&apos;s IndexedDB and localStorage. PulseID has zero servers, zero analytics, and zero AI.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(true)}
                className="btn-compact bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] shrink-0"
              >
                Read
              </button>
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] flex items-start gap-3">
              <Info className="w-4 h-4 text-[var(--text-muted)] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="text-xs font-semibold text-[var(--text-primary)]">
                  About PulseID
                </div>
                <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
                  Simulated Call is an on-device call screen and does not place or receive a cellular call. CPR and first-aid references do not replace professional medical care or calling 112 / 911.
                </p>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* Delete All Confirmation Modal */}
      {showDeleteAllModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Delete all local data"
        >
          <div className="animate-screen-in w-full max-w-sm rounded-2xl surface-modal p-6 space-y-4">
            <h3 className="text-lg font-display font-bold text-[var(--text-primary)]">
              Delete All My Data?
            </h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              This permanently erases all medical profiles, emergency contacts, generated QR/wallpaper assets, activity logs, and preferences from IndexedDB and localStorage. Export a backup first if needed.
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setShowDeleteAllModal(false)}
                className="btn-secondary min-h-[44px] text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  setShowDeleteAllModal(false);
                  await onDeleteAllData();
                }}
                className="btn-emergency min-h-[44px] text-xs"
              >
                Delete Everything
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Privacy Policy Modal */}
      {showPrivacyModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="PulseID Privacy Policy"
        >
          <div className="animate-screen-in w-full max-w-md rounded-2xl surface-modal p-6 space-y-4">
            <h3 className="text-lg font-display font-bold text-[var(--text-primary)]">
              PulseID Privacy Policy
            </h3>
            <div className="text-xs text-[var(--text-secondary)] space-y-2.5 leading-relaxed">
              <p>
                <strong>Local-Only Data:</strong> Your Medical ID, contacts, photos, and safety sessions are stored only in IndexedDB and localStorage on your device.
              </p>
              <p>
                <strong>No External Transmission:</strong> QR codes encode plain text directly into the image without external URLs. Location coordinates are accessed only when you use SOS or Safe Walk and are shared only when you explicitly open WhatsApp, SMS, or Copy Alert.
              </p>
              <p>
                <strong>User Control:</strong> You can edit, export, import, or permanently erase all stored data at any time.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowPrivacyModal(false)}
              className="btn-primary w-full text-xs"
            >
              Close
            </button>
          </div>
        </div>
      )}

      {/* Install Guide Modal */}
      {showIOSModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Install PulseID guide"
        >
          <div className="animate-screen-in w-full max-w-md rounded-2xl surface-modal p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <Database className="w-5 h-5 text-[var(--accent-medical)]" />
              <h3 className="text-lg font-display font-bold text-[var(--text-primary)]">
                {isIOS ? 'Install on iPhone / iPad' : 'Install PulseID Offline App'}
              </h3>
            </div>
            {isIOS ? (
              <ol className="text-xs sm:text-sm text-[var(--text-secondary)] space-y-2 list-decimal pl-5 leading-relaxed">
                <li>Tap the <strong>Share</strong> icon in Safari.</li>
                <li>Select <strong>Add to Home Screen</strong>.</li>
                <li>Open PulseID from your home screen — all emergency tools work offline.</li>
              </ol>
            ) : (
              <ul className="text-xs sm:text-sm text-[var(--text-secondary)] space-y-2 list-disc pl-5 leading-relaxed">
                <li>In Chrome on Android, open the browser menu and tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                <li>Inside an Android APK WebView, enable DOM storage (`setDomStorageEnabled(true)`), geolocation, and `tel:`/`sms:`/`wa.me` intent handling.</li>
              </ul>
            )}
            <button
              type="button"
              onClick={() => setShowIOSModal(false)}
              className="btn-primary w-full text-xs"
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
