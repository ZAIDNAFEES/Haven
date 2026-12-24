import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  LocateFixed,
  MessageSquare,
  Pause,
  Phone,
  PhoneIncoming,
  Play,
  Plus,
  Radio,
  Send,
  ShieldAlert,
  VolumeX,
} from 'lucide-react';
import { useDialogLifecycle } from '../hooks/useDialogLifecycle';
import type {
  EmergencyContact,
  EmergencyProfile,
  GeoLocationState,
  SafetyEvent,
  SafetySubTab,
  SafeWalkSession,
} from '../types/pulse';
import { audioEngine } from '../utils/audioEngine';
import { isHapticsSupported, triggerHaptic } from '../utils/haptics';
import { isHardwareTorchSupported, isNativeAndroid } from '../utils/nativeBridge';

interface SafetyHubViewProps {
  subTab: SafetySubTab;
  onChangeSubTab: (tab: SafetySubTab) => void;
  profile: EmergencyProfile | null;
  geo: GeoLocationState;
  isOnline: boolean;
  onRefreshGeo: () => void;
  sirenActive: boolean;
  sirenError: string | null;
  strobeEnabled: boolean;
  onToggleStrobe: () => void;
  onActivateSiren: () => Promise<void>;
  onStopSiren: () => void;
  safeWalk: SafeWalkSession | null;
  onStartSafeWalk: (destination: string, minutes: number, selectedContactIds: string[]) => void;
  onPauseSafeWalk: () => void;
  onResumeSafeWalk: () => void;
  onExtendSafeWalk: (extraMinutes: number) => void;
  onMarkSafe: () => void;
  onEscalateSafeWalk: () => void;
  onTriggerFakeCall: (callerName: string, callerLabel: string, delaySeconds: number) => void;
  pendingFakeCallSeconds: number | null;
  onCancelPendingFakeCall: () => void;
  events: SafetyEvent[];
  onLogEvent: (type: SafetyEvent['type'], label: string) => void;
  onGoToMedicalId: () => void;
  onNotify: (text: string, tone?: 'neutral' | 'success' | 'warning' | 'danger') => void;
}

const DURATION_OPTIONS = [5, 15, 30, 45, 60];
const GLOBAL_LINES = [
  { code: '112', label: 'India / EU Emergency' },
  { code: '911', label: 'US / Canada' },
  { code: '999', label: 'UK Emergency' },
  { code: '108', label: 'Ambulance (IN)' },
];
const EMPTY_CONTACTS: EmergencyContact[] = [];

export const SafetyHubView: React.FC<SafetyHubViewProps> = ({
  subTab,
  onChangeSubTab,
  profile,
  geo,
  isOnline,
  onRefreshGeo,
  sirenActive,
  sirenError,
  strobeEnabled,
  onToggleStrobe,
  onActivateSiren,
  onStopSiren,
  safeWalk,
  onStartSafeWalk,
  onPauseSafeWalk,
  onResumeSafeWalk,
  onExtendSafeWalk,
  onMarkSafe,
  onEscalateSafeWalk,
  onTriggerFakeCall,
  pendingFakeCallSeconds,
  onCancelPendingFakeCall,
  events,
  onLogEvent,
  onGoToMedicalId,
  onNotify,
}) => {
  const contacts: EmergencyContact[] = profile?.contacts ?? EMPTY_CONTACTS;
  const primaryContact = contacts.find((c) => c.isPrimary) ?? contacts[0] ?? null;

  const [holdProgress, setHoldProgress] = useState(0);
  const [isHolding, setIsHolding] = useState(false);
  const [confirmPanicModal, setConfirmPanicModal] = useState(false);
  const [copiedSos, setCopiedSos] = useState(false);
  const holdTimerRef = useRef<number | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const [destination, setDestination] = useState('');
  const [duration, setDuration] = useState(15);
  const [selectedContactIds, setSelectedContactIds] = useState<string[]>(() =>
    primaryContact ? [primaryContact.id] : []
  );
  const [walkError, setWalkError] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const [callerName, setCallerName] = useState(() => primaryContact?.name ?? '');
  const [callDelay, setCallDelay] = useState(0);
  const [callerError, setCallerError] = useState<string | null>(null);

  useDialogLifecycle(confirmPanicModal, () => setConfirmPanicModal(false));

  // Prune stale contact IDs if contacts are edited/deleted
  useEffect(() => {
    const validIds = new Set(contacts.map((c) => c.id));
    setSelectedContactIds((prev) => {
      const filtered = prev.filter((id) => validIds.has(id));
      const next =
        filtered.length === 0 && primaryContact ? [primaryContact.id] : filtered;
      if (
        next.length === prev.length &&
        next.every((id, index) => id === prev[index])
      ) {
        return prev;
      }
      return next;
    });
    if (primaryContact && !callerName) {
      setCallerName(primaryContact.name);
    }
  }, [contacts, primaryContact, callerName]);

  useEffect(() => {
    return () => {
      if (holdTimerRef.current !== null) clearInterval(holdTimerRef.current);
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
    };
  }, []);

  // Re-sync UI countdown display & visibility recovery
  useEffect(() => {
    if (!safeWalk?.isActive || safeWalk.pausedAt) return;

    const checkSession = () => {
      const current = Date.now();
      setNow(current);
      if (current >= safeWalk.endsAt && !safeWalk.escalated) {
        onEscalateSafeWalk();
      }
    };

    checkSession();
    const id = window.setInterval(checkSession, 500);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkSession();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [safeWalk, onEscalateSafeWalk]);

  const handleConfirmActivate = async () => {
    setConfirmPanicModal(false);
    setHoldProgress(0);
    setIsHolding(false);
    if (holdTimerRef.current !== null) {
      clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    await onActivateSiren();
  };

  const startHold = () => {
    if (sirenActive) return;
    setIsHolding(true);
    triggerHaptic(15, true);
    const start = Date.now();
    const durationMs = 1350;
    if (holdTimerRef.current !== null) clearInterval(holdTimerRef.current);
    holdTimerRef.current = window.setInterval(() => {
      const elapsed = Date.now() - start;
      const pct = Math.min(100, (elapsed / durationMs) * 100);
      setHoldProgress(pct);
      if (pct >= 100) {
        if (holdTimerRef.current !== null) {
          clearInterval(holdTimerRef.current);
          holdTimerRef.current = null;
        }
        void handleConfirmActivate();
      }
    }, 30);
  };

  const cancelHold = () => {
    if (holdTimerRef.current !== null) {
      clearInterval(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    setIsHolding(false);
    setHoldProgress(0);
  };

  const hasCoords = geo.lat !== null && geo.lng !== null && !geo.error;
  const mapsLink = hasCoords
    ? `https://maps.google.com/?q=${geo.lat!.toFixed(6)},${geo.lng!.toFixed(6)}`
    : `Location unavailable (${geo.error || (isOnline ? 'GPS permission not granted' : 'device offline')})`;

  const sosMessage = [
    profile?.fullName ? `EMERGENCY SOS from ${profile.fullName}` : 'EMERGENCY SOS ALERT',
    profile?.bloodGroup && profile.bloodGroup !== 'Not provided'
      ? `Blood Group: ${profile.bloodGroup}`
      : null,
    profile?.allergies.trim() ? `Allergies: ${profile.allergies.trim()}` : null,
    `Location: ${mapsLink}`,
    `Time: ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
  ]
    .filter(Boolean)
    .join('\n');

  const handleCopySos = async () => {
    try {
      await navigator.clipboard.writeText(sosMessage);
      setCopiedSos(true);
      onLogEvent('sos', 'Copied SOS dispatch message');
      onNotify('SOS message copied', 'success');
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedSos(false), 2000);
    } catch {
      onNotify('Clipboard unavailable in this browser', 'warning');
    }
  };

  const primaryPhoneClean = primaryContact ? primaryContact.phone.replace(/\s+/g, '') : '';
  const primaryWhatsappDigits = primaryContact ? primaryContact.phone.replace(/\D/g, '') : '';
  const whatsappSosUrl = primaryWhatsappDigits
    ? `https://wa.me/${primaryWhatsappDigits}?text=${encodeURIComponent(sosMessage)}`
    : `https://wa.me/?text=${encodeURIComponent(sosMessage)}`;
  const smsSosUrl = primaryPhoneClean
    ? `sms:${primaryPhoneClean}?body=${encodeURIComponent(sosMessage)}`
    : `sms:?body=${encodeURIComponent(sosMessage)}`;

  // Safe Walk calculations
  const estArrival = new Date(Date.now() + duration * 60000).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
  const totalWalkMs = safeWalk ? Math.max(1, safeWalk.endsAt - safeWalk.startedAt) : 1;
  const remainingWalkMs = safeWalk
    ? safeWalk.pausedAt
      ? Math.max(0, safeWalk.remainingPausedMs ?? 0)
      : Math.max(0, safeWalk.endsAt - now)
    : 0;
  const remainingWalkSecs = Math.ceil(remainingWalkMs / 1000);
  const walkMins = Math.floor(remainingWalkSecs / 60);
  const walkSecs = remainingWalkSecs % 60;
  const walkProgress = safeWalk ? Math.min(1, Math.max(0, remainingWalkMs / totalWalkMs)) : 1;
  const walkRadius = 82;
  const walkCirc = 2 * Math.PI * walkRadius;
  const walkOffset = walkCirc * (1 - walkProgress);

  const selectedWalkContacts = safeWalk
    ? contacts.filter((c) => safeWalk.selectedContactIds.includes(c.id))
    : contacts.filter((c) => selectedContactIds.includes(c.id));
  const walkTargetContact = selectedWalkContacts[0] ?? primaryContact;
  const walkTargetPhone = walkTargetContact ? walkTargetContact.phone.replace(/\s+/g, '') : '';
  const walkTargetWhatsapp = walkTargetContact ? walkTargetContact.phone.replace(/\D/g, '') : '';

  const overdueText = [
    `SAFE WALK ALERT: ${profile?.fullName || 'PulseID user'} missed check-in heading to "${safeWalk?.destination || destination}".`,
    `Location: ${mapsLink}`,
  ].join('\n');

  const toggleWalkContact = (id: string) => {
    setSelectedContactIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleStartWalkSubmit = () => {
    if (!destination.trim()) {
      setWalkError('Enter your destination before starting.');
      return;
    }
    setWalkError(null);
    triggerHaptic(15);
    onStartSafeWalk(destination.trim(), duration, selectedContactIds);
  };

  const handleStartSimulatedCall = () => {
    if (!callerName.trim()) {
      setCallerError('Enter a caller name for the simulated call screen.');
      return;
    }
    setCallerError(null);
    triggerHaptic(12);
    void audioEngine.unlockContext();
    onLogEvent('fakecall', `Simulated call (${callerName.trim()})`);
    onTriggerFakeCall(callerName.trim(), 'Simulated Call', callDelay);
  };

  return (
    <div className="space-y-5 animate-screen-in">
      {/* Header + Segmented Sub-Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[var(--text-primary)]">
            Safety Tools
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Synthesized siren, timed Safe Walk, and simulated exit call
          </p>
        </div>

        <div
          className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)]"
          role="tablist"
          aria-label="Safety modules"
        >
          {[
            { id: 'panic' as SafetySubTab, label: 'Panic Alert' },
            {
              id: 'safewalk' as SafetySubTab,
              label: safeWalk?.isActive
                ? safeWalk.pausedAt
                  ? 'Safe Walk · Paused'
                  : 'Safe Walk · Active'
                : 'Safe Walk',
            },
            { id: 'fakecall' as SafetySubTab, label: 'Simulated Call' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={subTab === tab.id}
              onClick={() => {
                triggerHaptic(8);
                onChangeSubTab(tab.id);
              }}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                subTab === tab.id
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* 1. PANIC ALERT */}
      {subTab === 'panic' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-7 rounded-2xl surface-card p-6 flex flex-col items-center text-center space-y-6">
            <div className="space-y-1.5 max-w-md">
              <h2 className="text-xl font-display font-bold text-[var(--text-primary)]">
                {sirenActive ? 'Panic Alert Active' : 'Panic Alert Beacon'}
              </h2>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                {sirenActive
                  ? 'Synthesized emergency siren is active at device media volume. Tap Stop once you are safe.'
                  : 'Hold for 1.5 seconds to activate the synthesized emergency siren. Holding prevents accidental triggers.'}
              </p>
            </div>

            {!sirenActive ? (
              <div className="flex flex-col items-center gap-4 py-2">
                <div className="relative w-44 h-44 flex items-center justify-center">
                  <svg className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none" viewBox="0 0 180 180">
                    <circle
                      cx="90"
                      cy="90"
                      r="82"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="6"
                      className="text-[var(--border-subtle)]"
                    />
                    <circle
                      cx="90"
                      cy="90"
                      r="82"
                      fill="none"
                      stroke="#E54855"
                      strokeWidth="6"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 82}
                      strokeDashoffset={2 * Math.PI * 82 * (1 - holdProgress / 100)}
                    />
                  </svg>

                  <button
                    type="button"
                    onPointerDown={startHold}
                    onPointerUp={cancelHold}
                    onPointerLeave={cancelHold}
                    onPointerCancel={cancelHold}
                    className={`w-36 h-36 rounded-full bg-[var(--accent-emergency)] text-white flex flex-col items-center justify-center gap-1.5 shadow-lg transition-transform select-none touch-none cursor-pointer ${
                      isHolding ? 'scale-95' : 'hover:scale-[1.02]'
                    }`}
                    aria-label="Hold to activate emergency panic siren"
                  >
                    <ShieldAlert className="w-8 h-8" />
                    <span className="text-sm font-display font-bold tracking-tight">
                      {isHolding ? 'Hold...' : 'Hold SOS'}
                    </span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setConfirmPanicModal(true)}
                  className="btn-compact text-[var(--text-secondary)] hover:text-[var(--text-primary)] underline underline-offset-4"
                >
                  Tap with confirmation instead
                </button>
              </div>
            ) : (
              <div className="space-y-3 w-full flex flex-col items-center">
                <button
                  type="button"
                  onClick={onStopSiren}
                  className="btn-primary w-full max-w-xs min-h-[60px] text-base ring-4 ring-[var(--accent-emergency)]/35"
                >
                  <VolumeX className="w-5 h-5" />
                  <span>Stop Panic Alert</span>
                </button>
                {sirenError && (
                  <p className="text-xs text-[var(--accent-warning)] max-w-sm">{sirenError}</p>
                )}
              </div>
            )}

            <div className="w-full pt-4 border-t border-[var(--border-subtle)] space-y-3 text-left">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-[var(--text-primary)]">
                    Screen Strobe Flash
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    {isHardwareTorchSupported()
                      ? 'Pulses screen flash and native Android rear camera LED torch'
                      : 'Uses screen flash only (web browsers & WebViews cannot control camera torch hardware)'}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onToggleStrobe();
                  }}
                  className={`btn-compact min-h-[40px] border ${
                    strobeEnabled
                      ? 'border-[var(--accent-emergency)] bg-[var(--accent-emergency)]/12 text-[var(--accent-emergency)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                  }`}
                >
                  <Radio className="w-3.5 h-3.5" />
                  <span>{strobeEnabled ? 'Strobe Armed' : 'Strobe Off'}</span>
                </button>
              </div>

              <div className="text-[11px] text-[var(--text-muted)] flex flex-wrap gap-x-3 gap-y-1">
                <span>Audio: {audioEngine.isAudioSupported() ? 'Supported' : 'Unavailable'}</span>
                <span aria-hidden="true">·</span>
                <span>Vibration: {isHapticsSupported() ? 'Supported' : 'Unavailable'}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Camera Torch:{' '}
                  {isHardwareTorchSupported() ? 'Native Android LED ready' : 'Unavailable in browser'}
                </span>
              </div>
            </div>
          </section>

          <aside className="lg:col-span-5 space-y-5">
            <section className="rounded-2xl surface-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-display font-bold text-[var(--text-primary)]">
                  Location &amp; SOS Dispatch
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    onRefreshGeo();
                  }}
                  className="btn-compact bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Refresh GPS
                </button>
              </div>

              <div className="rounded-xl bg-[var(--bg-elevated)] p-3 flex items-center gap-2.5 text-xs">
                <LocateFixed className="w-4 h-4 text-[var(--accent-medical)] shrink-0" />
                {geo.loading ? (
                  <span className="text-[var(--text-secondary)]">Acquiring GPS signal...</span>
                ) : hasCoords ? (
                  <span className="font-mono-num text-[var(--text-primary)]">
                    {geo.lat!.toFixed(5)}, {geo.lng!.toFixed(5)}
                    {geo.accuracy ? ` (±${Math.round(geo.accuracy)}m)` : ''}
                  </span>
                ) : (
                  <span className="text-[var(--accent-warning)]">
                    {geo.error || 'Location permission not granted'}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {primaryContact ? (
                  <a
                    href={`tel:${primaryPhoneClean}`}
                    onClick={() => onLogEvent('sos', `Called ${primaryContact.name}`)}
                    className="btn-primary px-2 text-xs truncate"
                  >
                    <Phone className="w-4 h-4 shrink-0" />
                    <span className="truncate">Call {primaryContact.name}</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={onGoToMedicalId}
                    className="btn-secondary px-2 text-xs text-[var(--text-secondary)]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add ICE Contact</span>
                  </button>
                )}

                <a
                  href={whatsappSosUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onLogEvent('sos', 'Opened WhatsApp SOS')}
                  className="btn-secondary px-2 text-xs"
                >
                  <Send className="w-4 h-4 text-[var(--accent-safety)]" />
                  <span>WhatsApp SOS</span>
                </a>

                <a
                  href={smsSosUrl}
                  onClick={() => onLogEvent('sos', 'Opened SMS SOS')}
                  className="btn-secondary px-2 text-xs"
                >
                  <MessageSquare className="w-4 h-4 text-[var(--accent-medical)]" />
                  <span>SMS SOS</span>
                </a>

                <button
                  type="button"
                  onClick={handleCopySos}
                  className="btn-secondary px-2 text-xs"
                >
                  {copiedSos ? (
                    <Check className="w-4 h-4 text-[var(--accent-safety)]" />
                  ) : (
                    <Copy className="w-4 h-4 text-[var(--text-secondary)]" />
                  )}
                  <span>{copiedSos ? 'Copied' : 'Copy Alert'}</span>
                </button>
              </div>
            </section>

            <section className="rounded-2xl surface-card p-5 space-y-3">
              <h3 className="text-sm font-display font-bold text-[var(--text-primary)]">
                Emergency Services
              </h3>
              <div className="grid grid-cols-2 gap-2.5">
                {GLOBAL_LINES.map((line) => (
                  <a
                    key={line.code}
                    href={`tel:${line.code}`}
                    onClick={() => onLogEvent('sos', `Dialed ${line.code}`)}
                    className="min-h-[56px] rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] hover:border-[var(--accent-emergency)]/60 p-3 flex flex-col justify-between transition"
                  >
                    <span className="text-lg font-mono-num font-bold text-[var(--text-primary)]">
                      {line.code}
                    </span>
                    <span className="text-[11px] text-[var(--text-secondary)] truncate">
                      {line.label}
                    </span>
                  </a>
                ))}
              </div>
            </section>
          </aside>
        </div>
      )}

      {/* 2. SAFE WALK */}
      {subTab === 'safewalk' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-7 rounded-2xl surface-card p-6 space-y-5">
            {!safeWalk?.isActive ? (
              <>
                <div>
                  <h2 className="text-xl font-display font-bold text-[var(--text-primary)]">
                    Safe Walk Journey
                  </h2>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
                    Set a destination and check-in countdown. If your timer expires before check-in, dispatch links open with your latest verified GPS reading.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label
                      htmlFor="safewalk-dest"
                      className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
                    >
                      Destination *
                    </label>
                    <input
                      id="safewalk-dest"
                      type="text"
                      value={destination}
                      onChange={(e) => {
                        setWalkError(null);
                        setDestination(e.target.value);
                      }}
                      placeholder="Enter where you are heading..."
                      maxLength={50}
                      className="input-field"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-medium text-[var(--text-secondary)]">
                        Countdown Duration
                      </span>
                      <span className="text-xs font-mono-num text-[var(--accent-safety)]">
                        Est. arrival {estArrival}
                      </span>
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {DURATION_OPTIONS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setDuration(m)}
                          className={`min-h-[44px] rounded-xl text-xs font-mono-num font-semibold border transition cursor-pointer ${
                            duration === m
                              ? 'bg-[var(--accent-safety)] text-white border-[var(--accent-safety)]'
                              : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {m}m
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                      Select Emergency Contact(s)
                    </span>
                    {contacts.length === 0 ? (
                      <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] p-3 flex items-center justify-between gap-3">
                        <span className="text-xs text-[var(--text-secondary)]">
                          No emergency contacts saved yet.
                        </span>
                        <button
                          type="button"
                          onClick={onGoToMedicalId}
                          className="btn-compact bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-primary)] shrink-0"
                        >
                          Add Contact
                        </button>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {contacts.map((c) => {
                          const selected = selectedContactIds.includes(c.id);
                          return (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => toggleWalkContact(c.id)}
                              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold border transition cursor-pointer ${
                                selected
                                  ? 'bg-[var(--text-primary)] text-[var(--bg-main)] border-transparent'
                                  : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {c.name} ({c.relation})
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {walkError && (
                    <p className="text-xs font-medium text-[var(--accent-emergency)]" role="alert">
                      {walkError}
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={handleStartWalkSubmit}
                    className="w-full min-h-[50px] rounded-xl bg-[var(--accent-safety)] text-white font-semibold text-sm flex items-center justify-center gap-2 hover:opacity-95 active:scale-[0.98] transition cursor-pointer"
                  >
                    <Clock className="w-4 h-4" />
                    <span>Start Safe Walk ({duration} min)</span>
                  </button>
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center text-center space-y-6 py-2">
                {safeWalk.escalated && (
                  <div className="w-full rounded-xl bg-[var(--accent-emergency)]/12 border border-[var(--accent-emergency)] p-4 text-left space-y-3">
                    <div className="flex items-center gap-2 text-[var(--accent-emergency)] font-semibold text-sm">
                      <AlertTriangle className="w-5 h-5 shrink-0" />
                      <span>
                        Check-in expired — dispatch alert
                        {walkTargetContact ? ` to ${walkTargetContact.name}` : ''}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <a
                        href={
                          walkTargetWhatsapp
                            ? `https://wa.me/${walkTargetWhatsapp}?text=${encodeURIComponent(overdueText)}`
                            : `https://wa.me/?text=${encodeURIComponent(overdueText)}`
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn-emergency min-h-[44px] text-xs"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                      <a
                        href={
                          walkTargetPhone
                            ? `sms:${walkTargetPhone}?body=${encodeURIComponent(overdueText)}`
                            : `sms:?body=${encodeURIComponent(overdueText)}`
                        }
                        className="btn-primary min-h-[44px] text-xs"
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>SMS Alert</span>
                      </a>
                      <a
                        href={walkTargetPhone ? `tel:${walkTargetPhone}` : 'tel:112'}
                        className="btn-secondary min-h-[44px] border-[var(--accent-emergency)] text-[var(--accent-emergency)] text-xs"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>{walkTargetContact ? `Call ${walkTargetContact.name}` : 'Call 112'}</span>
                      </a>
                    </div>
                  </div>
                )}

                <div className="relative w-48 h-48 flex items-center justify-center">
                  <svg className="w-full h-full -rotate-90" viewBox="0 0 200 200">
                    <circle
                      cx="100"
                      cy="100"
                      r={walkRadius}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="10"
                      className="text-[var(--bg-elevated)]"
                    />
                    <circle
                      cx="100"
                      cy="100"
                      r={walkRadius}
                      fill="none"
                      stroke={
                        safeWalk.escalated
                          ? '#E54855'
                          : safeWalk.pausedAt
                            ? '#D69B42'
                            : '#359B76'
                      }
                      strokeWidth="10"
                      strokeLinecap="round"
                      strokeDasharray={walkCirc}
                      strokeDashoffset={walkOffset}
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center">
                    <span className="text-xs font-medium text-[var(--text-secondary)]">
                      {safeWalk.escalated
                        ? 'Expired'
                        : safeWalk.pausedAt
                          ? 'Paused'
                          : 'Remaining'}
                    </span>
                    <span
                      className={`text-4xl font-mono-num font-bold tracking-tight mt-0.5 ${
                        safeWalk.escalated
                          ? 'text-[var(--accent-emergency)]'
                          : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {String(walkMins).padStart(2, '0')}:{String(walkSecs).padStart(2, '0')}
                    </span>
                    <span className="text-xs text-[var(--text-muted)] mt-1 max-w-[130px] truncate">
                      To {safeWalk.destination}
                    </span>
                  </div>
                </div>

                <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(15);
                      onMarkSafe();
                    }}
                    className="col-span-2 min-h-[48px] rounded-xl bg-[var(--accent-safety)] text-white font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Check In — I&apos;m Safe</span>
                  </button>

                  {!safeWalk.escalated && (
                    <button
                      type="button"
                      onClick={() => {
                        triggerHaptic(10);
                        if (safeWalk.pausedAt) {
                          onResumeSafeWalk();
                        } else {
                          onPauseSafeWalk();
                        }
                      }}
                      className="btn-secondary min-h-[48px] text-xs"
                    >
                      {safeWalk.pausedAt ? (
                        <Play className="w-3.5 h-3.5" />
                      ) : (
                        <Pause className="w-3.5 h-3.5" />
                      )}
                      <span>{safeWalk.pausedAt ? 'Resume' : 'Pause'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(10);
                      onExtendSafeWalk(5);
                    }}
                    className={`btn-secondary min-h-[48px] text-xs ${
                      safeWalk.escalated ? 'col-span-2' : ''
                    }`}
                  >
                    <Plus className="w-4 h-4" />
                    <span>+5 min</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={onMarkSafe}
                  className="btn-compact text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  End Walk Early
                </button>
              </div>
            )}
          </section>

          <aside className="lg:col-span-5 rounded-2xl surface-card p-5 space-y-4">
            <h3 className="text-sm font-display font-bold text-[var(--text-primary)]">
              Location &amp; Session Notes
            </h3>
            <div className="divide-y divide-[var(--border-subtle)] text-xs">
              <div className="py-3 flex items-center justify-between gap-3">
                <span className="text-[var(--text-secondary)]">GPS Status</span>
                <span className="font-mono-num font-medium text-[var(--text-primary)]">
                  {hasCoords
                    ? `${geo.lat!.toFixed(4)}, ${geo.lng!.toFixed(4)}`
                    : geo.permission === 'denied'
                      ? 'Permission denied'
                      : 'Unavailable'}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <span className="text-[var(--text-secondary)]">Selected Contacts</span>
                <span className="font-semibold text-[var(--text-primary)] truncate max-w-[180px]">
                  {selectedWalkContacts.length > 0
                    ? selectedWalkContacts.map((c) => c.name).join(', ')
                    : 'None selected'}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <span className="text-[var(--text-secondary)]">Network</span>
                <span className="font-medium text-[var(--text-primary)]">
                  {isOnline ? 'Online' : 'Offline'}
                </span>
              </div>
            </div>
            {geo.permission === 'denied' && (
              <p className="text-xs text-[var(--accent-warning)] leading-relaxed">
                Location permission is denied. Safe Walk countdown works locally, but GPS coordinates cannot be attached to alert links until access is granted.
              </p>
            )}
            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              {isNativeAndroid()
                ? 'Session timing is saved locally in IndexedDB and schedules a native Android notification alarm at expiry.'
                : 'Session timing is saved locally in IndexedDB and syncs cleanly across reloads, though background execution and automatic notifications depend on browser or OS support. Keep PulseID open during active walks.'}
            </p>
          </aside>
        </div>
      )}

      {/* 3. SIMULATED INCOMING CALL */}
      {subTab === 'fakecall' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-7 rounded-2xl surface-card p-6 space-y-5">
            <div>
              <div className="flex items-center gap-2">
                <PhoneIncoming className="w-5 h-5 text-[var(--accent-medical)]" />
                <h2 className="text-xl font-display font-bold text-[var(--text-primary)]">
                  Simulated Incoming Call
                </h2>
              </div>
              <p className="text-xs sm:text-sm text-[var(--text-secondary)] mt-1">
                Displays a realistic locally simulated call screen with synthesized ringtone and vibration. This is an on-device simulation and does not place or receive a cellular call.
              </p>
            </div>

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="fake-caller-name"
                  className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5"
                >
                  Caller Display Name *
                </label>
                <input
                  id="fake-caller-name"
                  type="text"
                  value={callerName}
                  onChange={(e) => {
                    setCallerError(null);
                    setCallerName(e.target.value);
                  }}
                  placeholder="Type caller name..."
                  maxLength={32}
                  className="input-field"
                />
                {contacts.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {contacts.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          setCallerError(null);
                          setCallerName(c.name);
                        }}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-medium border transition cursor-pointer ${
                          callerName === c.name
                            ? 'bg-[var(--text-primary)] text-[var(--bg-main)] border-transparent'
                            : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {c.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <span className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Delay Timer
                </span>
                <div className="grid grid-cols-4 gap-2">
                  {[
                    { label: 'Now', sec: 0 },
                    { label: '10 sec', sec: 10 },
                    { label: '30 sec', sec: 30 },
                    { label: '1 min', sec: 60 },
                  ].map((opt) => (
                    <button
                      key={opt.sec}
                      type="button"
                      onClick={() => setCallDelay(opt.sec)}
                      className={`min-h-[44px] rounded-xl text-xs font-semibold border transition cursor-pointer ${
                        callDelay === opt.sec
                          ? 'bg-[var(--accent-medical)] text-white border-[var(--accent-medical)]'
                          : 'bg-[var(--bg-elevated)] border-[var(--border-subtle)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {callerError && (
              <p className="text-xs font-medium text-[var(--accent-emergency)]" role="alert">
                {callerError}
              </p>
            )}

            {pendingFakeCallSeconds !== null ? (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-[var(--accent-medical)]/12 border border-[var(--accent-medical)]/40 px-4 py-3">
                <span className="text-sm font-mono-num font-semibold text-[var(--text-primary)]">
                  Simulated call ringing in {pendingFakeCallSeconds}s...
                </span>
                <button
                  type="button"
                  onClick={onCancelPendingFakeCall}
                  className="btn-compact bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-primary)]"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={handleStartSimulatedCall}
                className="btn-primary w-full min-h-[50px]"
              >
                <PhoneIncoming className="w-4 h-4" />
                <span>
                  {callDelay === 0
                    ? 'Start Simulated Call Now'
                    : `Schedule Simulated Call (${callDelay}s)`}
                </span>
              </button>
            )}
          </section>

          <aside className="lg:col-span-5 rounded-2xl surface-card p-5 space-y-3">
            <h3 className="text-sm font-display font-bold text-[var(--text-primary)]">
              Recorded Device Events
            </h3>
            {events.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-3">
                No safety events recorded yet. Real actions you trigger appear here.
              </p>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)] max-h-56 overflow-y-auto">
                {events.slice(0, 8).map((ev) => (
                  <li key={ev.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <span className="text-[var(--text-primary)] truncate">{ev.label}</span>
                    <span className="font-mono-num text-[var(--text-muted)] shrink-0">
                      {new Date(ev.timestamp).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </aside>
        </div>
      )}

      {confirmPanicModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm Panic Alert"
        >
          <div className="animate-screen-in w-full max-w-sm rounded-2xl surface-modal p-6 space-y-4">
            <h3 className="text-lg font-display font-bold text-[var(--text-primary)]">
              Activate Panic Alert?
            </h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              This will immediately play a loud synthesized emergency siren
              {strobeEnabled ? ' and activate screen strobe flashes' : ''}.
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setConfirmPanicModal(false)}
                className="btn-secondary min-h-[44px] text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmActivate()}
                className="btn-emergency min-h-[44px] text-xs"
              >
                Activate Siren
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
