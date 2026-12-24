/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  HeartPulse,
  Home,
  IdCard,
  Settings,
  ShieldAlert,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { FakeCallOverlay } from './components/FakeCallOverlay';
import { FirstAidView } from './components/FirstAidView';
import { HomeView } from './components/HomeView';
import { MedicalIdView } from './components/MedicalIdView';
import { OnboardingFlow } from './components/OnboardingFlow';
import { PWAInstallButton } from './components/PWAInstallSheet';
import { PulseMark } from './components/PulseMark';
import { SafetyHubView } from './components/SafetyHubView';
import { SettingsView } from './components/SettingsView';
import { ToastContainer } from './components/Toast';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import type {
  AppPreferences,
  AppTab,
  EmergencyProfile,
  GeoLocationState,
  SafetyEvent,
  SafetySubTab,
  SafeWalkSession,
  ToastMessage,
} from './types/pulse';
import { audioEngine } from './utils/audioEngine';
import { setHapticsEnabled, triggerHaptic } from './utils/haptics';
import {
  cancelSafeWalkAlarm,
  checkLocationPermission,
  getCurrentGeoPosition,
  isNativeAndroid,
  scheduleSafeWalkAlarm,
  setHardwareTorch,
} from './utils/nativeBridge';
import {
  clearAllUserData,
  clearEventHistory,
  DEFAULT_PREFERENCES,
  initializeLocalStore,
  loadPreferences,
  persistProfile,
  recordSafetyEvent,
  removeProfile,
  savePreferences,
  saveSafeWalkSession,
} from './utils/storage';

const NAV_ITEMS: {
  id: AppTab;
  label: string;
  icon: React.FC<{ className?: string }>;
}[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'medical', label: 'Medical ID', icon: IdCard },
  { id: 'safety', label: 'Safety', icon: ShieldAlert },
  { id: 'firstaid', label: 'First Aid', icon: HeartPulse },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const isOnline = useOnlineStatus();
  const [hydrated, setHydrated] = useState(false);
  const [swCached, setSwCached] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [safetySubTab, setSafetySubTab] = useState<SafetySubTab>('panic');
  const [openLockPreviewOnMedical, setOpenLockPreviewOnMedical] = useState(false);
  const [openCreateOnMedical, setOpenCreateOnMedical] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);

  const [preferences, setPreferences] = useState<AppPreferences>(() => loadPreferences());
  const [profiles, setProfiles] = useState<EmergencyProfile[]>([]);
  const [safeWalk, setSafeWalk] = useState<SafeWalkSession | null>(null);
  const [events, setEvents] = useState<SafetyEvent[]>([]);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Global Panic SOS & Screen Strobe state so SOS is never invisible across tabs
  const [sirenActive, setSirenActive] = useState(false);
  const [sirenError, setSirenError] = useState<string | null>(null);
  const [strobeEnabled, setStrobeEnabled] = useState(false);
  const [strobePhase, setStrobePhase] = useState(false);
  const sirenLockRef = useRef(false);

  const [geo, setGeo] = useState<GeoLocationState>({
    lat: null,
    lng: null,
    accuracy: null,
    updatedAt: null,
    permission: 'prompt',
    error: null,
    loading: false,
  });

  // Wall-clock Simulated Call state (immune to timer throttling when backgrounded)
  const [fakeCallConfig, setFakeCallConfig] = useState<{
    active: boolean;
    callerName: string;
    callerLabel: string;
  }>({ active: false, callerName: '', callerLabel: 'Simulated Call' });
  const [fakeCallTargetAt, setFakeCallTargetAt] = useState<number | null>(null);
  const [callClockNow, setCallClockNow] = useState(() => Date.now());

  const escalatedKeyRef = useRef<string | null>(null);
  const toastTimersRef = useRef<number[]>([]);

  const notify = useCallback(
    (text: string, tone: ToastMessage['tone'] = 'neutral') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-2), { id, text, tone }]);
      const timer = window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
        toastTimersRef.current = toastTimersRef.current.filter((t) => t !== timer);
      }, 2800);
      toastTimersRef.current.push(timer);
    },
    []
  );

  const refreshGeo = useCallback(async () => {
    setGeo((prev) => ({ ...prev, loading: true, error: null }));
    const res = await getCurrentGeoPosition();
    if (res.ok && res.lat !== undefined && res.lng !== undefined) {
      setGeo({
        lat: res.lat,
        lng: res.lng,
        accuracy: res.accuracy ?? null,
        updatedAt: Date.now(),
        permission: 'granted',
        error: null,
        loading: false,
      });
    } else {
      setGeo((prev) => ({
        ...prev,
        loading: false,
        permission: res.permission,
        error: res.error,
      }));
    }
  }, []);

  // Hydrate real IndexedDB data on mount
  useEffect(() => {
    let active = true;
    initializeLocalStore()
      .then((data) => {
        if (!active) return;
        setProfiles(data.profiles);
        setPreferences(data.preferences);
        setEvents(data.events);
        setSafeWalk(data.safeWalk);
        setShowOnboarding(!data.preferences.onboardingCompleted && data.profiles.length === 0);
        setHydrated(true);
      })
      .catch(() => {
        if (active) setHydrated(true);
      });

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      setSwCached(Boolean(navigator.serviceWorker.controller));
      navigator.serviceWorker.ready
        .then(() => {
          if (active) setSwCached(true);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
      audioEngine.stopSiren();
      audioEngine.stopRingtone();
      toastTimersRef.current.forEach((t) => clearTimeout(t));
      toastTimersRef.current = [];
    };
  }, []);

  // Sync theme, audio, and haptic preferences
  useEffect(() => {
    const root = document.documentElement;
    if (preferences.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    audioEngine.setAudioEnabled(preferences.audioEnabled);
    setHapticsEnabled(preferences.hapticsEnabled);
    savePreferences(preferences);
  }, [preferences]);

  // Passive permission state observer
  useEffect(() => {
    let active = true;
    void checkLocationPermission().then((perm) => {
      if (!active) return;
      setGeo((prev) => ({
        ...prev,
        permission: perm,
        error: perm === 'unavailable' ? 'Geolocation unavailable' : prev.error,
      }));
      if (perm === 'granted') {
        void refreshGeo();
      }
    });

    if (typeof navigator !== 'undefined' && 'permissions' in navigator && !isNativeAndroid()) {
      let permStatus: PermissionStatus | null = null;
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((res) => {
          permStatus = res;
          res.onchange = () => {
            setGeo((prev) => ({
              ...prev,
              permission: res.state as GeoLocationState['permission'],
            }));
          };
        })
        .catch(() => {});
      return () => {
        active = false;
        if (permStatus) permStatus.onchange = null;
      };
    }

    return () => {
      active = false;
    };
  }, [refreshGeo]);

  // Global Strobe loop when SOS is active (drives screen strobe + native Android LED torch)
  useEffect(() => {
    if (!sirenActive || !strobeEnabled) {
      setStrobePhase(false);
      void setHardwareTorch(false);
      return;
    }
    let nextOn = true;
    const id = window.setInterval(() => {
      setStrobePhase(nextOn);
      void setHardwareTorch(nextOn);
      nextOn = !nextOn;
    }, 180);
    return () => {
      clearInterval(id);
      void setHardwareTorch(false);
    };
  }, [sirenActive, strobeEnabled]);

  const handleLogEvent = useCallback(async (type: SafetyEvent['type'], label: string) => {
    const next = await recordSafetyEvent(type, label);
    setEvents(next);
  }, []);

  const handleEscalateSafeWalk = useCallback(() => {
    setSafeWalk((prev) => {
      if (!prev || prev.pausedAt || prev.escalated) return prev;
      const escalationKey = `${prev.startedAt}-${prev.endsAt}`;
      if (escalatedKeyRef.current === escalationKey) return prev;
      escalatedKeyRef.current = escalationKey;
      const next = { ...prev, escalated: true };
      void saveSafeWalkSession(next);
      return next;
    });

    void audioEngine.playSafeWalkChime();
    triggerHaptic([300, 120, 300, 120, 400], true);
    void handleLogEvent('safewalk_alert', 'Safe Walk timer expired');
    notify('Safe Walk check-in expired', 'danger');

    if (
      preferences.notificationsEnabled &&
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification('PulseID Safe Walk Expired', {
          body: 'Tap to check in or dispatch your emergency alert.',
        });
      } catch {
        // Notification blocked in restricted WebView
      }
    }
  }, [handleLogEvent, notify, preferences.notificationsEnabled]);

  // Global Safe Walk expiry monitor across all tabs & visibility transitions
  useEffect(() => {
    if (!safeWalk?.isActive || safeWalk.pausedAt || safeWalk.escalated) return;

    const checkExpiry = () => {
      if (Date.now() >= safeWalk.endsAt) {
        handleEscalateSafeWalk();
      }
    };

    checkExpiry();
    const id = window.setInterval(checkExpiry, 1000);
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        checkExpiry();
      }
    };
    window.addEventListener('focus', checkExpiry);
    document.addEventListener('visibilitychange', onResume);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', checkExpiry);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [safeWalk, handleEscalateSafeWalk]);

  // Global wall-clock Simulated Call scheduler
  useEffect(() => {
    if (fakeCallTargetAt === null) return;

    const checkCallTime = () => {
      const now = Date.now();
      setCallClockNow(now);
      if (now >= fakeCallTargetAt) {
        setFakeCallTargetAt(null);
        setFakeCallConfig((prev) => ({ ...prev, active: true }));
      }
    };

    checkCallTime();
    const id = window.setInterval(checkCallTime, 250);
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        checkCallTime();
      }
    };
    window.addEventListener('focus', checkCallTime);
    document.addEventListener('visibilitychange', onResume);
    return () => {
      clearInterval(id);
      window.removeEventListener('focus', checkCallTime);
      document.removeEventListener('visibilitychange', onResume);
    };
  }, [fakeCallTargetAt]);

  const pendingFakeCallSeconds =
    fakeCallTargetAt !== null
      ? Math.max(0, Math.ceil((fakeCallTargetAt - callClockNow) / 1000))
      : null;

  const activateSiren = useCallback(async () => {
    if (sirenLockRef.current || sirenActive) return;
    sirenLockRef.current = true;
    try {
      const started = await audioEngine.startSiren(true);
      setSirenActive(true);
      setSirenError(
        started
          ? null
          : audioEngine.getLastError() ??
              'Audio synthesis unavailable; visual alert and vibration remain active.'
      );
      void handleLogEvent('sos', 'Panic alert activated');
      notify('Panic alert active', 'danger');
    } finally {
      sirenLockRef.current = false;
    }
  }, [handleLogEvent, notify, sirenActive]);

  const stopSiren = useCallback(() => {
    audioEngine.stopSiren();
    void setHardwareTorch(false);
    setSirenActive(false);
    setSirenError(null);
    triggerHaptic(10);
    notify('Panic alert stopped', 'neutral');
  }, [notify]);

  const activeProfile =
    profiles.find((p) => p.id === preferences.activeProfileId) ?? profiles[0] ?? null;

  const updatePreferences = useCallback((patch: Partial<AppPreferences>) => {
    setPreferences((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSaveProfile = async (profile: EmergencyProfile, isNew = false) => {
    await persistProfile(profile);
    setProfiles((prev) => {
      if (isNew || !prev.some((p) => p.id === profile.id)) {
        return [...prev, profile];
      }
      return prev.map((p) => (p.id === profile.id ? profile : p));
    });
    updatePreferences({ activeProfileId: profile.id, onboardingCompleted: true });
  };

  const handleDeleteProfile = async (id: string) => {
    await removeProfile(id);
    setProfiles((prev) => {
      const next = prev.filter((p) => p.id !== id);
      updatePreferences({ activeProfileId: next[0]?.id ?? null });
      return next;
    });
  };

  const handleCompleteOnboarding = async (
    profile: EmergencyProfile,
    notificationsEnabled: boolean
  ) => {
    await persistProfile(profile);
    setProfiles([profile]);
    updatePreferences({
      activeProfileId: profile.id,
      onboardingCompleted: true,
      notificationsEnabled,
    });
    setShowOnboarding(false);
    setActiveTab('home');
    notify('Safety profile created', 'success');
  };

  const handleSkipOnboarding = () => {
    updatePreferences({ onboardingCompleted: true });
    setShowOnboarding(false);
    setActiveTab('home');
  };

  const handleStartSafeWalk = (
    destination: string,
    minutes: number,
    selectedContactIds: string[]
  ) => {
    const startedAt = Date.now();
    escalatedKeyRef.current = null;
    const next: SafeWalkSession = {
      id: 'active',
      isActive: true,
      destination,
      durationMinutes: minutes,
      selectedContactIds,
      startedAt,
      endsAt: startedAt + minutes * 60 * 1000,
      pausedAt: null,
      remainingPausedMs: null,
      escalated: false,
    };
    setSafeWalk(next);
    void saveSafeWalkSession(next);
    void scheduleSafeWalkAlarm(destination, next.endsAt);
    void handleLogEvent('safewalk_started', `Safe Walk to ${destination} (${minutes}m)`);
    notify(`Safe Walk started (${minutes}m)`, 'success');
  };

  const handlePauseSafeWalk = () => {
    if (!safeWalk || safeWalk.pausedAt || safeWalk.escalated) return;
    const remainingPausedMs = Math.max(0, safeWalk.endsAt - Date.now());
    const next: SafeWalkSession = {
      ...safeWalk,
      pausedAt: Date.now(),
      remainingPausedMs,
    };
    setSafeWalk(next);
    void saveSafeWalkSession(next);
    void cancelSafeWalkAlarm();
    notify('Safe Walk paused', 'neutral');
  };

  const handleResumeSafeWalk = () => {
    if (!safeWalk || !safeWalk.pausedAt) return;
    const remaining = safeWalk.remainingPausedMs ?? 0;
    const next: SafeWalkSession = {
      ...safeWalk,
      endsAt: Date.now() + remaining,
      pausedAt: null,
      remainingPausedMs: null,
      escalated: false,
    };
    setSafeWalk(next);
    void saveSafeWalkSession(next);
    void scheduleSafeWalkAlarm(safeWalk.destination, next.endsAt);
    notify('Safe Walk resumed', 'success');
  };

  const handleExtendSafeWalk = (extraMinutes: number) => {
    if (!safeWalk) return;
    escalatedKeyRef.current = null;
    const extraMs = extraMinutes * 60 * 1000;
    const next: SafeWalkSession = safeWalk.pausedAt
      ? {
          ...safeWalk,
          remainingPausedMs: (safeWalk.remainingPausedMs ?? 0) + extraMs,
          escalated: false,
        }
      : {
          ...safeWalk,
          endsAt: Math.max(Date.now(), safeWalk.endsAt) + extraMs,
          escalated: false,
        };
    setSafeWalk(next);
    void saveSafeWalkSession(next);
    if (!next.pausedAt) {
      void scheduleSafeWalkAlarm(safeWalk.destination, next.endsAt);
    }
    notify(`Extended Safe Walk by ${extraMinutes}m`, 'neutral');
  };

  const handleMarkSafe = () => {
    if (safeWalk) {
      void handleLogEvent('safewalk_safe', `Checked in safely at ${safeWalk.destination}`);
    }
    escalatedKeyRef.current = null;
    setSafeWalk(null);
    void saveSafeWalkSession(null);
    void cancelSafeWalkAlarm();
    notify('Check-in saved', 'success');
  };

  const handleTriggerFakeCall = (
    callerName: string,
    callerLabel: string,
    delaySeconds: number
  ) => {
    setFakeCallConfig({ active: delaySeconds === 0, callerName, callerLabel });
    if (delaySeconds > 0) {
      const target = Date.now() + delaySeconds * 1000;
      setCallClockNow(Date.now());
      setFakeCallTargetAt(target);
      notify(`Simulated call scheduled (${delaySeconds}s)`, 'neutral');
    } else {
      setFakeCallTargetAt(null);
    }
  };

  const handleDeleteAllData = async () => {
    audioEngine.stopSiren();
    audioEngine.stopRingtone();
    void setHardwareTorch(false);
    await cancelSafeWalkAlarm();
    setSirenActive(false);
    setFakeCallTargetAt(null);
    setFakeCallConfig((prev) => ({ ...prev, active: false }));
    await clearAllUserData();
    setProfiles([]);
    setEvents([]);
    setSafeWalk(null);
    setPreferences({ ...DEFAULT_PREFERENCES });
    setActiveTab('home');
    setShowOnboarding(true);
    notify('All local data erased', 'neutral');
  };

  if (!hydrated) {
    return (
      <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-primary)] flex items-center justify-center p-6">
        <div className="w-full max-w-md space-y-4">
          <div className="h-8 w-36 rounded-lg bg-[var(--bg-card)] animate-pulse" />
          <div className="h-36 w-full rounded-2xl bg-[var(--bg-card)] animate-pulse" />
          <div className="grid grid-cols-2 gap-3.5">
            <div className="h-28 rounded-2xl bg-[var(--bg-card)] animate-pulse" />
            <div className="h-28 rounded-2xl bg-[var(--bg-card)] animate-pulse" />
          </div>
        </div>
      </div>
    );
  }

  if (showOnboarding) {
    return (
      <>
        <OnboardingFlow
          geo={geo}
          onRequestGeo={refreshGeo}
          onComplete={handleCompleteOnboarding}
          onSkip={handleSkipOnboarding}
        />
        <ToastContainer
          toasts={toasts}
          onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
        />
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg-main)] text-[var(--text-primary)]">
      {sirenActive && strobeEnabled && (
        <div
          className={`fixed inset-0 z-40 pointer-events-none transition-opacity duration-75 ${
            strobePhase ? 'bg-[#E54855]/38' : 'bg-white/25'
          }`}
          aria-hidden="true"
        />
      )}

      {/* Desktop 3-Zone Top Bar */}
      <header className="hidden md:block sticky top-0 z-30 h-16 surface-glass border-b border-[var(--border-subtle)] pt-safe">
        <div className="max-w-5xl mx-auto h-full px-6 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="flex items-center gap-2.5 text-lg font-display font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <PulseMark className="w-6 h-6" />
            <span>PulseID</span>
          </button>

          <nav className="flex items-center gap-6" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    triggerHaptic(6);
                    setActiveTab(item.id);
                  }}
                  className={`min-h-[40px] text-sm font-medium transition-colors border-b-2 whitespace-nowrap shrink-0 cursor-pointer ${
                    isActive
                      ? 'border-[var(--accent-emergency)] text-[var(--text-primary)]'
                      : 'border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <PWAInstallButton />
          </div>
        </div>
      </header>

      {/* Global Active SOS Banner (prevents invisible background siren across tabs) */}
      {sirenActive && (
        <div className="bg-[var(--accent-emergency)] text-white">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-3 text-xs">
            <span className="font-semibold truncate">
              Panic Alert Active — Emergency siren running
            </span>
            <button
              type="button"
              onClick={stopSiren}
              className="btn-compact bg-white text-[#17191D] shrink-0"
            >
              <VolumeX className="w-3.5 h-3.5" />
              <span>Stop SOS</span>
            </button>
          </div>
        </div>
      )}

      {/* Active Safe Walk Banner */}
      {safeWalk?.isActive && activeTab !== 'safety' && (
        <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-secondary)]">
          <div className="max-w-5xl mx-auto px-4 sm:px-6 py-2 flex items-center justify-between gap-3 text-xs">
            <span
              className={`font-medium truncate ${
                safeWalk.escalated ? 'text-[var(--accent-emergency)]' : 'text-[var(--accent-safety)]'
              }`}
            >
              {safeWalk.escalated
                ? `Safe Walk expired · ${safeWalk.destination}`
                : safeWalk.pausedAt
                  ? `Safe Walk paused · ${safeWalk.destination}`
                  : `Safe Walk active · Heading to ${safeWalk.destination}`}
            </span>
            <button
              type="button"
              onClick={() => {
                setSafetySubTab('safewalk');
                setActiveTab('safety');
              }}
              className="btn-compact min-h-[34px] bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-primary)] shrink-0"
            >
              Open Timer
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 pt-4 md:pt-7 pb-22 md:pb-12 pt-safe">
        {activeTab === 'home' && (
          <HomeView
            profile={activeProfile}
            geo={geo}
            isOnline={isOnline}
            swCached={swCached}
            safeWalk={safeWalk}
            onNavigateTab={setActiveTab}
            onNavigateSafety={(sub) => {
              setSafetySubTab(sub);
              setActiveTab('safety');
            }}
            onOpenLockScreenPreview={() => {
              setOpenLockPreviewOnMedical(true);
              setActiveTab('medical');
            }}
            onStartCreateProfile={() => {
              setOpenCreateOnMedical(true);
              setActiveTab('medical');
            }}
            onStartOnboarding={() => setShowOnboarding(true)}
          />
        )}

        {activeTab === 'medical' && (
          <MedicalIdView
            profiles={profiles}
            activeProfile={activeProfile}
            initialOpenLockPreview={openLockPreviewOnMedical}
            initialCreateMode={openCreateOnMedical}
            onConsumeTriggers={() => {
              setOpenLockPreviewOnMedical(false);
              setOpenCreateOnMedical(false);
            }}
            onSelectProfile={(id) => updatePreferences({ activeProfileId: id })}
            onSaveProfile={handleSaveProfile}
            onDeleteProfile={handleDeleteProfile}
            onLogEvent={(type, label) => void handleLogEvent(type, label)}
            onNotify={notify}
          />
        )}

        {activeTab === 'safety' && (
          <SafetyHubView
            subTab={safetySubTab}
            onChangeSubTab={setSafetySubTab}
            profile={activeProfile}
            geo={geo}
            isOnline={isOnline}
            onRefreshGeo={refreshGeo}
            sirenActive={sirenActive}
            sirenError={sirenError}
            strobeEnabled={strobeEnabled}
            onToggleStrobe={() => setStrobeEnabled((s) => !s)}
            onActivateSiren={activateSiren}
            onStopSiren={stopSiren}
            safeWalk={safeWalk}
            onStartSafeWalk={handleStartSafeWalk}
            onPauseSafeWalk={handlePauseSafeWalk}
            onResumeSafeWalk={handleResumeSafeWalk}
            onExtendSafeWalk={handleExtendSafeWalk}
            onMarkSafe={handleMarkSafe}
            onEscalateSafeWalk={handleEscalateSafeWalk}
            onTriggerFakeCall={handleTriggerFakeCall}
            pendingFakeCallSeconds={pendingFakeCallSeconds}
            onCancelPendingFakeCall={() => setFakeCallTargetAt(null)}
            events={events}
            onLogEvent={(type, label) => void handleLogEvent(type, label)}
            onGoToMedicalId={() => {
              setOpenCreateOnMedical(profiles.length === 0);
              setActiveTab('medical');
            }}
            onNotify={notify}
          />
        )}

        {activeTab === 'firstaid' && <FirstAidView />}

        {activeTab === 'settings' && (
          <SettingsView
            preferences={preferences}
            onUpdatePreferences={updatePreferences}
            profiles={profiles}
            activeProfile={activeProfile}
            geo={geo}
            isOnline={isOnline}
            events={events}
            onRefreshGeo={refreshGeo}
            onClearLogs={async () => {
              await clearEventHistory();
              setEvents([]);
              notify('Safety activity log cleared', 'neutral');
            }}
            onImportComplete={(restored) => {
              setProfiles(restored.profiles);
              setEvents(restored.events);
              setPreferences(restored.preferences);
            }}
            onDeleteAllData={handleDeleteAllData}
            onNavigateTab={setActiveTab}
            onNotify={notify}
          />
        )}
      </main>

      {/* Fixed Bottom Navigation Bar (Mobile / APK) */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-30 surface-glass border-t border-[var(--border-subtle)] pb-safe"
        aria-label="Bottom navigation"
      >
        <div className="grid grid-cols-5 h-[60px]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            const activeColor =
              item.id === 'safety'
                ? 'text-[var(--accent-emergency)]'
                : 'text-[var(--text-primary)]';
            const barColor =
              item.id === 'safety'
                ? 'bg-[var(--accent-emergency)]'
                : 'bg-[var(--text-primary)]';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setActiveTab(item.id);
                }}
                className={`relative min-h-[48px] flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                  isActive ? activeColor : 'text-[var(--text-muted)]'
                }`}
              >
                {isActive && (
                  <span
                    className={`absolute top-0 w-5 h-[2px] rounded-full ${barColor}`}
                    aria-hidden="true"
                  />
                )}
                <Icon className="w-[19px] h-[19px]" />
                <span className="text-[10px] font-semibold tracking-tight whitespace-nowrap">
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {!isOnline && (
        <div className="fixed bottom-[72px] md:bottom-5 left-4 z-40 flex items-center gap-2 rounded-xl surface-glass border border-[var(--border-strong)] text-[var(--text-primary)] px-3 py-1.5 text-[11px] font-medium shadow-md">
          <WifiOff className="w-3.5 h-3.5 text-[var(--accent-warning)]" />
          <span>Offline Mode · Local tools active</span>
        </div>
      )}

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      {fakeCallConfig.active && (
        <FakeCallOverlay
          callerName={fakeCallConfig.callerName}
          callerLabel={fakeCallConfig.callerLabel}
          onClose={() => setFakeCallConfig((prev) => ({ ...prev, active: false }))}
        />
      )}
    </div>
  );
}
