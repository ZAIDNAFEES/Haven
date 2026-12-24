import React from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronRight,
  Clock,
  HeartPulse,
  IdCard,
  Phone,
  PhoneIncoming,
  Plus,
  Settings,
  ShieldAlert,
  WifiOff,
} from 'lucide-react';
import type {
  AppTab,
  EmergencyProfile,
  GeoLocationState,
  SafetySubTab,
  SafeWalkSession,
} from '../types/pulse';
import { triggerHaptic } from '../utils/haptics';
import { PulseMark } from './PulseMark';

interface HomeViewProps {
  profile: EmergencyProfile | null;
  geo: GeoLocationState;
  isOnline: boolean;
  swCached: boolean;
  safeWalk: SafeWalkSession | null;
  onNavigateTab: (tab: AppTab) => void;
  onNavigateSafety: (subTab: SafetySubTab) => void;
  onOpenLockScreenPreview: () => void;
  onStartCreateProfile: () => void;
  onStartOnboarding: () => void;
}

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

function formatUpdatedTimestamp(timestamp: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (diffSec < 60) return 'Updated just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `Updated ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Updated ${hrs}h ago`;
  return `Updated ${new Date(timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ID';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

function countCompletedMedicalFields(profile: EmergencyProfile): number {
  let count = 0;
  if (profile.fullName.trim()) count += 1;
  if (profile.bloodGroup !== 'Not provided') count += 1;
  if (profile.dateOfBirth.trim()) count += 1;
  if (profile.allergies.trim()) count += 1;
  if (profile.conditions.trim() || profile.medications.trim()) count += 1;
  if (profile.contacts.length > 0) count += 1;
  return count;
}

export const HomeView: React.FC<HomeViewProps> = ({
  profile,
  geo,
  isOnline,
  swCached,
  safeWalk,
  onNavigateTab,
  onNavigateSafety,
  onOpenLockScreenPreview,
  onStartCreateProfile,
  onStartOnboarding,
}) => {
  const firstName = profile?.fullName?.trim().split(/\s+/)[0] ?? '';
  const hasBloodGroup = Boolean(profile?.bloodGroup && profile.bloodGroup !== 'Not provided');
  const completedFields = profile ? countCompletedMedicalFields(profile) : 0;

  const gpsSummary =
    geo.lat !== null && geo.lng !== null
      ? `GPS ready (${geo.lat.toFixed(3)}, ${geo.lng.toFixed(3)})`
      : geo.permission === 'denied'
        ? 'Location permission denied'
        : geo.error
          ? geo.error
          : 'GPS not requested';

  const connectivitySummary = isOnline
    ? swCached
      ? 'Offline ready (cached)'
      : 'Online · Local storage ready'
    : swCached
      ? 'Offline · Cached resources active'
      : 'Offline · Local data active';

  return (
    <div className="space-y-5 animate-screen-in">
      {/* Top Identity Row */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <PulseMark className="w-9 h-9 shrink-0" />
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-[var(--text-muted)] truncate">
              Personal Safety
            </div>
            <div className="text-sm font-display font-bold tracking-tight text-[var(--text-primary)] truncate">
              {profile ? `PulseID · ${profile.label}` : 'PulseID'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onNavigateTab('medical');
            }}
            className="w-11 h-11 rounded-full bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-center overflow-hidden text-[13px] font-display font-bold text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-95 transition cursor-pointer"
            aria-label="Open Medical ID"
          >
            {profile?.photoDataUrl ? (
              <img
                src={profile.photoDataUrl}
                alt={profile.fullName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : profile?.fullName ? (
              getInitials(profile.fullName)
            ) : (
              'ID'
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(10);
              onNavigateTab('settings');
            }}
            className="w-11 h-11 rounded-full bg-[var(--bg-card)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] active:scale-95 transition cursor-pointer"
            aria-label="Open Settings"
          >
            <Settings className="w-[18px] h-[18px]" />
          </button>
        </div>
      </div>

      {/* Hero Greeting & Real Device Status */}
      <section className="space-y-2 pt-0.5">
        <p className="text-[13px] font-medium text-[var(--text-secondary)]">
          {firstName ? `${getGreeting()}, ${firstName}` : getGreeting()}
        </p>
        <h1 className="text-[26px] sm:text-3xl font-display font-bold leading-[1.12] tracking-[-0.025em] text-[var(--text-primary)] max-w-xl">
          Your safety. Always within reach.
        </h1>
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-[var(--text-secondary)] pt-0.5">
          <span
            className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap ${
              isOnline ? 'text-[var(--accent-safety)]' : 'text-[var(--accent-warning)]'
            }`}
          >
            {isOnline ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
            )}
            <span>{connectivitySummary}</span>
          </span>
          {profile && (
            <span className="text-[var(--text-secondary)] whitespace-nowrap">
              {formatUpdatedTimestamp(profile.updatedAt)}
            </span>
          )}
          <span className="text-[var(--text-muted)] font-mono-num text-[11px] whitespace-nowrap">
            {gpsSummary}
          </span>
        </div>
      </section>

      {/* Main Dashboard Layout: Real Medical ID + Real Emergency Contacts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
        {/* Medical ID Card */}
        <section className="lg:col-span-7 rounded-2xl surface-card p-4 sm:p-5 flex flex-col justify-between space-y-4">
          {!profile ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--accent-medical)] flex items-center justify-center shrink-0">
                  <IdCard className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">
                    Medical ID
                  </span>
                  <h2 className="text-lg sm:text-xl font-display font-bold tracking-tight text-[var(--text-primary)]">
                    Your safety profile isn&apos;t set up yet.
                  </h2>
                </div>
              </div>
              <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                Create a local Medical ID to store your blood group, allergies, emergency contacts, and generate an offline lock-screen QR wallpaper.
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(12);
                    onStartCreateProfile();
                  }}
                  className="btn-primary"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Medical ID</span>
                </button>
                <button
                  type="button"
                  onClick={onStartOnboarding}
                  className="btn-secondary text-xs"
                >
                  Guided Setup
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--accent-medical)] flex items-center justify-center shrink-0">
                    <IdCard className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="text-lg sm:text-xl font-display font-bold tracking-tight text-[var(--text-primary)] truncate">
                      {profile.fullName || 'Unnamed Profile'}
                    </h2>
                    <span className="block text-xs text-[var(--text-secondary)] whitespace-nowrap">
                      Medical ID · {completedFields}/6 key fields filled
                    </span>
                  </div>
                </div>

                <div className="text-right shrink-0 pl-2">
                  <span className="block text-[11px] font-medium text-[var(--text-muted)] whitespace-nowrap">
                    Blood Type
                  </span>
                  <span
                    className={`font-display font-bold tracking-tight tabular-nums ${
                      hasBloodGroup
                        ? 'text-xl sm:text-2xl text-[var(--accent-emergency)]'
                        : 'text-xs text-[var(--text-secondary)]'
                    }`}
                  >
                    {profile.bloodGroup}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-3 text-xs">
                <div className="min-w-0">
                  <span className="text-[11px] text-[var(--text-muted)] block">
                    Emergency Contacts
                  </span>
                  <strong className="font-semibold text-[var(--text-primary)] font-mono-num">
                    {profile.contacts.length} saved
                  </strong>
                </div>
                <div className="min-w-0 text-right">
                  <span className="text-[11px] text-[var(--text-muted)] block">
                    Allergies
                  </span>
                  <span className="font-medium text-[var(--text-primary)] truncate block">
                    {profile.allergies.trim() || 'Not provided'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 min-[390px]:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    onNavigateTab('medical');
                  }}
                  className="btn-primary w-full px-3 text-[13px]"
                >
                  <span>View Medical ID</span>
                  <ChevronRight className="w-4 h-4 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic(10);
                    onOpenLockScreenPreview();
                  }}
                  className="btn-secondary w-full px-3 text-[13px]"
                >
                  <span>Generate Lock Screen</span>
                  <ArrowUpRight className="w-4 h-4 text-[var(--text-secondary)] shrink-0" />
                </button>
              </div>
            </>
          )}
        </section>

        {/* Compact Emergency Contacts Section */}
        <section className="lg:col-span-5 rounded-2xl surface-card p-4 sm:p-5 flex flex-col justify-between space-y-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-display font-bold text-[var(--text-primary)]">
                Emergency Contacts
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">
                Direct dial &amp; SOS targets
              </p>
            </div>
            {profile && profile.contacts.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  onNavigateTab('medical');
                }}
                className="btn-compact bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
              >
                Manage
              </button>
            )}
          </div>

          {!profile || profile.contacts.length === 0 ? (
            <div className="space-y-3 py-1 my-auto">
              <p className="text-xs text-[var(--text-secondary)]">
                No emergency contacts added.
              </p>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  if (!profile) {
                    onStartCreateProfile();
                  } else {
                    onNavigateTab('medical');
                  }
                }}
                className="btn-secondary text-xs min-h-[42px]"
              >
                <Plus className="w-3.5 h-3.5 text-[var(--accent-safety)]" />
                <span>Add Emergency Contact</span>
              </button>
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-subtle)]">
              {profile.contacts.slice(0, 3).map((c) => (
                <div
                  key={c.id}
                  className="py-2.5 first:pt-0.5 last:pb-0 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[var(--text-primary)] truncate">
                      {c.name}
                    </div>
                    <div className="text-xs text-[var(--text-secondary)] flex items-center gap-1.5">
                      <span className="shrink-0">{c.relation}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num truncate">{c.phone}</span>
                    </div>
                  </div>
                  <a
                    href={`tel:${c.phone.replace(/\s+/g, '')}`}
                    onClick={() => triggerHaptic(12)}
                    className="btn-compact min-h-[38px] bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)] shrink-0"
                    aria-label={`Call ${c.name}`}
                  >
                    <Phone className="w-3.5 h-3.5 text-[var(--accent-safety)]" />
                    <span>Call</span>
                  </a>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Balanced 2x2 / 4-Column Quick Readiness Tools */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-[var(--text-muted)]">
            Quick Safety Tools
          </h2>
        </div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
          <button
            type="button"
            onClick={() => {
              triggerHaptic(15);
              onNavigateSafety('panic');
            }}
            className="min-h-[106px] rounded-2xl surface-card hover:border-[var(--accent-emergency)]/50 p-4 text-left flex flex-col justify-between active:scale-[0.98] transition cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-emergency)]/12 text-[var(--accent-emergency)] flex items-center justify-center">
              <ShieldAlert className="w-[18px] h-[18px]" />
            </div>
            <div className="pt-3">
              <div className="text-sm sm:text-[15px] font-display font-bold text-[var(--text-primary)]">
                Panic Alert
              </div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">
                Siren, strobe &amp; GPS SOS
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(12);
              onNavigateSafety('safewalk');
            }}
            className="min-h-[106px] rounded-2xl surface-card hover:border-[var(--accent-safety)]/50 p-4 text-left flex flex-col justify-between active:scale-[0.98] transition cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[var(--bg-elevated)] text-[var(--accent-safety)] flex items-center justify-center">
              <Clock className="w-[18px] h-[18px]" />
            </div>
            <div className="pt-3">
              <div className="text-sm sm:text-[15px] font-display font-bold text-[var(--text-primary)]">
                Safe Walk
              </div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">
                {safeWalk?.isActive
                  ? safeWalk.pausedAt
                    ? `Paused · ${safeWalk.destination}`
                    : `Active · ${safeWalk.destination}`
                  : 'Timed check-in timer'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(12);
              onNavigateSafety('fakecall');
            }}
            className="min-h-[106px] rounded-2xl surface-card hover:border-[var(--accent-medical)]/50 p-4 text-left flex flex-col justify-between active:scale-[0.98] transition cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[var(--bg-elevated)] text-[var(--accent-medical)] flex items-center justify-center">
              <PhoneIncoming className="w-[18px] h-[18px]" />
            </div>
            <div className="pt-3">
              <div className="text-sm sm:text-[15px] font-display font-bold text-[var(--text-primary)]">
                Simulated Call
              </div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">
                On-device exit call
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={() => {
              triggerHaptic(12);
              onNavigateTab('firstaid');
            }}
            className="min-h-[106px] rounded-2xl surface-card hover:border-[var(--accent-warning)]/50 p-4 text-left flex flex-col justify-between active:scale-[0.98] transition cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[var(--bg-elevated)] text-[var(--accent-warning)] flex items-center justify-center">
              <HeartPulse className="w-[18px] h-[18px]" />
            </div>
            <div className="pt-3">
              <div className="text-sm sm:text-[15px] font-display font-bold text-[var(--text-primary)]">
                First Aid
              </div>
              <div className="text-xs text-[var(--text-secondary)] mt-0.5 truncate">
                110 BPM CPR &amp; steps
              </div>
            </div>
          </button>
        </div>
      </section>
    </div>
  );
};
