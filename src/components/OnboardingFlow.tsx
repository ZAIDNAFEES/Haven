import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Camera,
  Check,
  CheckCircle2,
  LocateFixed,
  Lock,
  ShieldCheck,
  Volume2,
} from 'lucide-react';
import type { BloodGroup, EmergencyProfile, GeoLocationState } from '../types/pulse';
import { audioEngine } from '../utils/audioEngine';
import { isHapticsSupported, triggerHaptic } from '../utils/haptics';
import {
  getNotificationPermissionStatus,
  isHardwareTorchSupported,
  requestNotificationPermission,
} from '../utils/nativeBridge';
import { createEmptyProfile } from '../utils/storage';
import { ContactsEditor } from './ContactsEditor';
import { PulseMark } from './PulseMark';

interface OnboardingFlowProps {
  geo: GeoLocationState;
  onRequestGeo: () => void;
  onComplete: (profile: EmergencyProfile, notificationsEnabled: boolean) => Promise<void>;
  onSkip: () => void;
}

const BLOOD_GROUPS: BloodGroup[] = [
  'Not provided',
  'O+',
  'O-',
  'A+',
  'A-',
  'B+',
  'B-',
  'AB+',
  'AB-',
];

export const OnboardingFlow: React.FC<OnboardingFlowProps> = ({
  geo,
  onRequestGeo,
  onComplete,
  onSkip,
}) => {
  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [draft, setDraft] = useState<EmergencyProfile>(() => createEmptyProfile('Personal'));
  const [nameError, setNameError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [notifStatus, setNotifStatus] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window
      ? Notification.permission
      : 'prompt'
  );
  const [audioTested, setAudioTested] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  React.useEffect(() => {
    void getNotificationPermissionStatus().then(setNotifStatus);
  }, []);

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoError(null);
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
          setDraft((prev) => ({
            ...prev,
            photoDataUrl: canvas.toDataURL('image/jpeg', 0.82),
          }));
        }
      } catch {
        setPhotoError('Could not process that image.');
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      setPhotoError('Unsupported or invalid image file.');
    };
    img.src = objectUrl;
    e.target.value = '';
  };

  const handleRequestNotifications = async () => {
    const result = await requestNotificationPermission();
    setNotifStatus(result);
  };

  const handleNextFromProfile = () => {
    if (!draft.fullName.trim()) {
      setNameError('Enter your name to create your Medical ID, or skip setup.');
      return;
    }
    setNameError(null);
    triggerHaptic(10);
    setStep(3);
  };

  const handleFinish = async () => {
    if (submitting) return;
    setSubmitting(true);
    triggerHaptic(15);
    const now = Date.now();
    try {
      await onComplete(
        {
          ...draft,
          fullName: draft.fullName.trim(),
          createdAt: now,
          updatedAt: now,
        },
        notifStatus === 'granted'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-main)] text-[var(--text-primary)] flex items-center justify-center p-4 sm:p-6 pt-safe pb-safe">
      <div className="w-full max-w-2xl rounded-2xl surface-card p-6 sm:p-8 space-y-6 animate-screen-in">
        {/* Step Progress Header */}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <PulseMark className="w-7 h-7" />
            <span className="text-sm font-display font-bold">PulseID Setup</span>
          </div>
          <span className="text-xs font-mono-num text-[var(--text-secondary)]">
            Step {step} of 5
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1.5" aria-hidden="true">
          {[1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className={`h-1 rounded-full transition-colors ${
                n <= step ? 'bg-[var(--accent-emergency)]' : 'bg-[var(--bg-elevated)]'
              }`}
            />
          ))}
        </div>

        {/* Step 1: Welcome */}
        {step === 1 && (
          <div className="space-y-6 py-2">
            <div className="space-y-2.5">
              <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-[var(--text-primary)]">
                Welcome to PulseID
              </h1>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                Your offline-first personal safety and emergency readiness kit. Create a genuine Medical ID for your lock screen, add real emergency contacts, and keep offline siren, Safe Walk, simulated call, and 110 BPM CPR tools ready.
              </p>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-4">
              <div className="py-3.5 flex items-start gap-3">
                <Lock className="w-4 h-4 text-[var(--accent-safety)] shrink-0 mt-0.5" />
                <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  <strong className="text-[var(--text-primary)] font-semibold">100% On-Device Storage</strong> — Saved locally in IndexedDB with zero cloud accounts, zero analytics, and zero AI.
                </div>
              </div>
              <div className="py-3.5 flex items-start gap-3">
                <ShieldCheck className="w-4 h-4 text-[var(--accent-medical)] shrink-0 mt-0.5" />
                <div className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  <strong className="text-[var(--text-primary)] font-semibold">Zero Fabricated Data</strong> — Only the medical details and contacts you explicitly enter appear on your cards and QR codes.
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={onSkip}
                className="btn-compact text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Skip setup for now
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  setStep(2);
                }}
                className="btn-primary px-6"
              >
                <span>Create Medical Profile</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 2: Create Personal Medical Profile */}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-display font-bold text-[var(--text-primary)]">
                Create Your Medical Profile
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Only your name is required. Leave any optional field blank if you prefer not to include it.
              </p>
            </div>

            {/* Optional Photo */}
            <div className="flex flex-wrap items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] overflow-hidden flex items-center justify-center text-xs font-display font-bold text-[var(--text-secondary)] shrink-0">
                {draft.photoDataUrl ? (
                  <img
                    src={draft.photoDataUrl}
                    alt="Profile preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  'Photo'
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => photoInputRef.current?.click()}
                  className="btn-compact bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Add Photo (Optional)</span>
                </button>
                {draft.photoDataUrl && (
                  <button
                    type="button"
                    onClick={() => setDraft((d) => ({ ...d, photoDataUrl: undefined }))}
                    className="btn-compact text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    Remove
                  </button>
                )}
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoSelect}
                  className="hidden"
                />
              </div>
              {photoError && (
                <p className="text-xs text-[var(--accent-emergency)] w-full">{photoError}</p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Full Name *
                </label>
                <input
                  type="text"
                  value={draft.fullName}
                  onChange={(e) => {
                    setNameError(null);
                    setDraft((d) => ({ ...d, fullName: e.target.value }));
                  }}
                  placeholder="Your full name"
                  maxLength={40}
                  className="input-field"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Date of Birth (Optional)
                </label>
                <input
                  type="date"
                  value={draft.dateOfBirth}
                  onChange={(e) => setDraft((d) => ({ ...d, dateOfBirth: e.target.value }))}
                  className="input-field font-mono-num"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Blood Group (Optional)
                </label>
                <select
                  value={draft.bloodGroup}
                  onChange={(e) =>
                    setDraft((d) => ({ ...d, bloodGroup: e.target.value as BloodGroup }))
                  }
                  className="input-field font-mono-num"
                >
                  {BLOOD_GROUPS.map((bg) => (
                    <option key={bg} value={bg}>
                      {bg}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Allergies (Optional)
                </label>
                <input
                  type="text"
                  value={draft.allergies}
                  onChange={(e) => setDraft((d) => ({ ...d, allergies: e.target.value }))}
                  placeholder="Drugs, foods, stings..."
                  maxLength={80}
                  className="input-field"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Medical Conditions (Optional)
                </label>
                <input
                  type="text"
                  value={draft.conditions}
                  onChange={(e) => setDraft((d) => ({ ...d, conditions: e.target.value }))}
                  placeholder="Asthma, diabetes..."
                  maxLength={60}
                  className="input-field"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Current Medications (Optional)
                </label>
                <input
                  type="text"
                  value={draft.medications}
                  onChange={(e) => setDraft((d) => ({ ...d, medications: e.target.value }))}
                  placeholder="Inhaler, insulin..."
                  maxLength={60}
                  className="input-field"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Important Medical Notes (Optional)
              </label>
              <input
                type="text"
                value={draft.medicalNotes}
                onChange={(e) => setDraft((d) => ({ ...d, medicalNotes: e.target.value }))}
                placeholder="Notes for paramedics or first responders..."
                maxLength={100}
                className="input-field"
              />
            </div>

            {nameError && (
              <p className="text-xs font-medium text-[var(--accent-emergency)]" role="alert">
                {nameError}
              </p>
            )}

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="btn-secondary min-h-[44px] px-4 text-xs"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onSkip}
                  className="btn-compact text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  Skip
                </button>
                <button
                  type="button"
                  onClick={handleNextFromProfile}
                  className="btn-primary px-5 text-xs"
                >
                  <span>Continue</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Emergency Contacts */}
        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-display font-bold text-[var(--text-primary)]">
                Add Emergency Contacts
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Add trusted people for SOS calls, Safe Walk check-in alerts, and your lock-screen card. You can also skip this and add them later.
              </p>
            </div>

            <ContactsEditor
              contacts={draft.contacts}
              onChange={(nextContacts) => setDraft((d) => ({ ...d, contacts: nextContacts }))}
            />

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                className="btn-secondary min-h-[44px] px-4 text-xs"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  setStep(4);
                }}
                className="btn-primary px-5 text-xs"
              >
                <span>{draft.contacts.length > 0 ? 'Continue' : 'Skip for Now'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 4: Permissions */}
        {step === 4 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-xl font-display font-bold text-[var(--text-primary)]">
                Device Permissions &amp; Capabilities
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-1">
                Permissions are requested only when you tap below or use the corresponding tool.
              </p>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] px-4">
              <div className="py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <LocateFixed className="w-4 h-4 text-[var(--accent-medical)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">Location (GPS)</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Status: <span className="capitalize font-medium">{geo.permission}</span> · Used for SOS &amp; Safe Walk map links
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onRequestGeo}
                  className="btn-compact bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-primary)] shrink-0"
                >
                  {geo.permission === 'granted' ? 'Active' : 'Enable'}
                </button>
              </div>

              <div className="py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <Bell className="w-4 h-4 text-[var(--accent-warning)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">Notifications</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Status: <span className="capitalize font-medium">{notifStatus}</span> · Alerts when Safe Walk expires
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleRequestNotifications}
                  disabled={notifStatus === 'unavailable' || notifStatus === 'granted'}
                  className="btn-compact bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-primary)] shrink-0 disabled:opacity-50"
                >
                  {notifStatus === 'granted' ? 'Enabled' : notifStatus === 'unavailable' ? 'Unsupported' : 'Allow'}
                </button>
              </div>

              <div className="py-3.5 flex items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <Volume2 className="w-4 h-4 text-[var(--accent-safety)] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-xs font-semibold text-[var(--text-primary)]">Audio &amp; Vibration</div>
                    <div className="text-[11px] text-[var(--text-secondary)]">
                      Audio: {audioEngine.isAudioSupported() ? 'Supported' : 'Unavailable'} · Vibration: {isHapticsSupported() ? 'Supported' : 'Unavailable'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic([30, 40, 30]);
                    void audioEngine.playSafeWalkChime();
                    setAudioTested(true);
                  }}
                  className="btn-compact bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-primary)] shrink-0"
                >
                  {audioTested ? 'Tested' : 'Test'}
                </button>
              </div>
            </div>

            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              {isHardwareTorchSupported()
                ? 'Native Android LED torch strobe and LocalNotifications alarms are available in this APK build.'
                : 'Camera permissions are not requested. Hardware camera flashlight control is unavailable in standard web browsers/WebViews; Panic Alert uses screen strobe flashes instead.'}
            </p>

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(3)}
                className="btn-secondary min-h-[44px] px-4 text-xs"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(10);
                  setStep(5);
                }}
                className="btn-primary px-5 text-xs"
              >
                <span>Review Profile</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* Step 5: Complete Setup */}
        {step === 5 && (
          <div className="space-y-5">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="w-6 h-6 text-[var(--accent-safety)]" />
              <div>
                <h2 className="text-xl font-display font-bold text-[var(--text-primary)]">
                  Ready to Save Locally
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  Review your actual saved details below before finishing.
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)] px-4 text-xs">
              <div className="py-3 flex justify-between gap-3">
                <span className="text-[var(--text-secondary)]">Full Name</span>
                <span className="font-semibold text-[var(--text-primary)]">{draft.fullName}</span>
              </div>
              <div className="py-3 flex justify-between gap-3">
                <span className="text-[var(--text-secondary)]">Blood Group</span>
                <span className="font-mono-num font-semibold text-[var(--text-primary)]">
                  {draft.bloodGroup}
                </span>
              </div>
              <div className="py-3 flex justify-between gap-3">
                <span className="text-[var(--text-secondary)]">Allergies</span>
                <span className="text-[var(--text-primary)]">
                  {draft.allergies.trim() || 'Not provided'}
                </span>
              </div>
              <div className="py-3 flex justify-between gap-3">
                <span className="text-[var(--text-secondary)]">Emergency Contacts</span>
                <span className="font-mono-num text-[var(--text-primary)]">
                  {draft.contacts.length} added
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep(4)}
                className="btn-secondary min-h-[44px] px-4 text-xs"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </button>
              <button
                type="button"
                onClick={handleFinish}
                disabled={submitting}
                className="min-h-[48px] px-6 rounded-xl bg-[var(--accent-safety)] text-white text-sm font-semibold inline-flex items-center gap-2 hover:opacity-95 active:scale-[0.98] transition cursor-pointer disabled:opacity-50"
              >
                <Check className="w-4 h-4" />
                <span>{submitting ? 'Saving...' : 'Complete Setup'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
