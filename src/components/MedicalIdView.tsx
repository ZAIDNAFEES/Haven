import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Download,
  Edit3,
  Plus,
  QrCode,
  Share2,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import { useDialogLifecycle } from '../hooks/useDialogLifecycle';
import type {
  BloodGroup,
  ClockClearance,
  EmergencyProfile,
  QrSharePreferences,
  SafetyEvent,
  WallpaperTheme,
} from '../types/pulse';
import { dbSaveAsset } from '../utils/db';
import { triggerHaptic } from '../utils/haptics';
import { exportDataUrlFile, exportTextFile } from '../utils/nativeBridge';
import { createEmptyProfile } from '../utils/storage';
import {
  buildEmergencyQrPayload,
  renderLockScreenWallpaper,
  renderQrDataUrl,
} from '../utils/wallpaperCanvas';
import { ContactsEditor } from './ContactsEditor';

interface MedicalIdViewProps {
  profiles: EmergencyProfile[];
  activeProfile: EmergencyProfile | null;
  initialOpenLockPreview?: boolean;
  initialCreateMode?: boolean;
  onConsumeTriggers?: () => void;
  onSelectProfile: (id: string) => void;
  onSaveProfile: (profile: EmergencyProfile, isNew?: boolean) => Promise<void>;
  onDeleteProfile: (id: string) => Promise<void>;
  onLogEvent: (type: SafetyEvent['type'], label: string) => void;
  onNotify: (text: string, tone?: 'neutral' | 'success' | 'warning' | 'danger') => void;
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

const THEMES: { id: WallpaperTheme; label: string; swatch: string }[] = [
  { id: 'obsidian', label: 'Obsidian', swatch: 'bg-[#0B0D10]' },
  { id: 'alpine', label: 'Ivory', swatch: 'bg-[#F7F7F5]' },
  { id: 'crimson', label: 'Crimson', swatch: 'bg-[#22090F]' },
  { id: 'slate', label: 'Charcoal', swatch: 'bg-[#191E25]' },
];

const QR_FIELDS: { key: keyof QrSharePreferences; label: string }[] = [
  { key: 'includeName', label: 'Full Name' },
  { key: 'includeBloodGroup', label: 'Blood Group' },
  { key: 'includeDob', label: 'Date of Birth' },
  { key: 'includeAllergies', label: 'Allergies' },
  { key: 'includeConditions', label: 'Conditions' },
  { key: 'includeMedications', label: 'Medications' },
  { key: 'includeNotes', label: 'Medical Notes' },
  { key: 'includeContacts', label: 'Emergency Contacts' },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ID';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ''}${parts[1][0] ?? ''}`.toUpperCase();
}

export const MedicalIdView: React.FC<MedicalIdViewProps> = ({
  profiles,
  activeProfile,
  initialOpenLockPreview = false,
  initialCreateMode = false,
  onConsumeTriggers,
  onSelectProfile,
  onSaveProfile,
  onDeleteProfile,
  onLogEvent,
  onNotify,
}) => {
  const [editorMode, setEditorMode] = useState<'none' | 'create' | 'edit'>('none');
  const [draft, setDraft] = useState<EmergencyProfile>(() => createEmptyProfile('Personal'));
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [showQrModal, setShowQrModal] = useState(false);
  const [showLockPreviewModal, setShowLockPreviewModal] = useState(false);

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [wallpaperUrl, setWallpaperUrl] = useState<string>('');
  const [renderingWallpaper, setRenderingWallpaper] = useState(false);
  const [downloadedWallpaper, setDownloadedWallpaper] = useState(false);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const downloadTimerRef = useRef<number | null>(null);

  useDialogLifecycle(showQrModal, () => setShowQrModal(false));
  useDialogLifecycle(showLockPreviewModal, () => setShowLockPreviewModal(false));
  useDialogLifecycle(Boolean(confirmDeleteId), () => setConfirmDeleteId(null));

  useEffect(() => {
    return () => {
      if (downloadTimerRef.current !== null) {
        clearTimeout(downloadTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (initialCreateMode) {
      setDraft(createEmptyProfile(profiles.length === 0 ? 'Personal' : 'Family Member'));
      setFormError(null);
      setEditorMode('create');
      onConsumeTriggers?.();
    } else if (initialOpenLockPreview && activeProfile) {
      setShowLockPreviewModal(true);
      onConsumeTriggers?.();
    }
  }, [initialCreateMode, initialOpenLockPreview, activeProfile, profiles.length, onConsumeTriggers]);

  useEffect(() => {
    if (!activeProfile && editorMode === 'edit') {
      setEditorMode('none');
    }
  }, [activeProfile, editorMode]);

  useEffect(() => {
    if (!activeProfile) {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    renderQrDataUrl(activeProfile)
      .then((url) => {
        if (!cancelled) {
          setQrDataUrl(url);
          void dbSaveAsset({
            id: `qr-${activeProfile.id}`,
            profileId: activeProfile.id,
            kind: 'qr',
            dataUrl: url,
            createdAt: Date.now(),
          }).catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeProfile]);

  useEffect(() => {
    if (!showLockPreviewModal || !activeProfile) return;
    let cancelled = false;
    setRenderingWallpaper(true);
    const timer = window.setTimeout(() => {
      renderLockScreenWallpaper(activeProfile, 1080, 2400)
        .then((url) => {
          if (!cancelled) {
            setWallpaperUrl(url);
            setRenderingWallpaper(false);
            void dbSaveAsset({
              id: `wallpaper-${activeProfile.id}`,
              profileId: activeProfile.id,
              kind: 'wallpaper',
              dataUrl: url,
              createdAt: Date.now(),
            }).catch(() => {});
          }
        })
        .catch(() => {
          if (!cancelled) {
            setRenderingWallpaper(false);
            onNotify('Could not render wallpaper canvas', 'warning');
          }
        });
    }, 50);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeProfile, showLockPreviewModal, onNotify]);

  const startCreate = () => {
    triggerHaptic(10);
    setDraft(createEmptyProfile(profiles.length === 0 ? 'Personal' : 'Family Member'));
    setFormError(null);
    setEditorMode('create');
  };

  const startEdit = () => {
    if (!activeProfile) return;
    triggerHaptic(10);
    setDraft({
      ...activeProfile,
      contacts: [...activeProfile.contacts],
      qrShare: { ...activeProfile.qrShare },
    });
    setFormError(null);
    setEditorMode('edit');
  };

  const handleSaveDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.fullName.trim()) {
      setFormError('Full name is required to save a Medical ID.');
      return;
    }
    const isNew = editorMode === 'create';
    const now = Date.now();
    const cleaned: EmergencyProfile = {
      ...draft,
      label: draft.label.trim() || 'Personal',
      fullName: draft.fullName.trim(),
      updatedAt: now,
      createdAt: isNew ? now : draft.createdAt,
    };
    await onSaveProfile(cleaned, isNew);
    triggerHaptic(12);
    setEditorMode('none');
    onNotify(isNew ? 'Medical ID created' : 'Medical ID changes saved', 'success');
  };

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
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
        onNotify('Could not process selected photo', 'warning');
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      onNotify('Unsupported or invalid image file', 'warning');
    };
    img.src = objectUrl;
    e.target.value = '';
  };

  const handleToggleQrField = async (key: keyof QrSharePreferences) => {
    if (!activeProfile) return;
    triggerHaptic(8);
    const updated: EmergencyProfile = {
      ...activeProfile,
      qrShare: {
        ...activeProfile.qrShare,
        [key]: !activeProfile.qrShare[key],
      },
      updatedAt: Date.now(),
    };
    await onSaveProfile(updated, false);
  };

  const handleDownloadQrPng = async () => {
    if (!qrDataUrl || !activeProfile) return;
    triggerHaptic(10);
    const slug = activeProfile.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const saved = await exportDataUrlFile({
      filename: `PulseID-QR-${slug}.png`,
      dataUrl: qrDataUrl,
      title: `PulseID Emergency QR — ${activeProfile.fullName}`,
    });
    if (saved) {
      onLogEvent('qr_export', `Downloaded QR for ${activeProfile.fullName}`);
      onNotify('Offline QR PNG saved', 'success');
    } else {
      onNotify('Could not export QR image', 'warning');
    }
  };

  const handleDownloadWallpaper = async () => {
    if (!activeProfile) return;
    triggerHaptic(12);
    const url = wallpaperUrl || (await renderLockScreenWallpaper(activeProfile, 1080, 2400));
    setWallpaperUrl(url);
    const slug = activeProfile.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const saved = await exportDataUrlFile({
      filename: `PulseID-LockScreen-${slug}.png`,
      dataUrl: url,
      title: `PulseID Lock-Screen Card — ${activeProfile.fullName}`,
    });
    if (saved) {
      setDownloadedWallpaper(true);
      onLogEvent('wallpaper_export', `Downloaded 1080x2400 wallpaper for ${activeProfile.fullName}`);
      onNotify('1080×2400 Lock-Screen PNG saved', 'success');
      if (downloadTimerRef.current !== null) clearTimeout(downloadTimerRef.current);
      downloadTimerRef.current = window.setTimeout(() => setDownloadedWallpaper(false), 2000);
    } else {
      onNotify('Could not export wallpaper image', 'warning');
    }
  };

  const handleExportMedicalInfo = async () => {
    if (!activeProfile) return;
    triggerHaptic(10);
    const payload = buildEmergencyQrPayload(activeProfile);
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `Medical ID — ${activeProfile.fullName}`,
          text: payload,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
      }
    }
    const slug = activeProfile.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    await exportTextFile({
      filename: `PulseID-Medical-${slug}.txt`,
      content: payload,
      mimeType: 'text/plain;charset=utf-8',
      title: `Medical ID — ${activeProfile.fullName}`,
    });
    onNotify('Medical summary exported', 'success');
  };

  if (!activeProfile && editorMode === 'none') {
    return (
      <div className="space-y-5 animate-screen-in">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[var(--text-primary)]">
            Medical ID
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Offline digital medical identity &amp; lock-screen QR generator
          </p>
        </div>

        <section className="rounded-2xl surface-card p-8 text-center space-y-4">
          <h2 className="text-lg font-display font-bold text-[var(--text-primary)]">
            No Medical ID created yet
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
            Create your Medical ID using real information. Nothing is uploaded or fabricated, and you choose which fields appear in your offline QR code.
          </p>
          <button
            type="button"
            onClick={startCreate}
            className="btn-primary"
          >
            <Plus className="w-4 h-4" />
            <span>Create Medical ID</span>
          </button>
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-screen-in">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[var(--text-primary)]">
            Medical ID
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Offline digital medical identity &amp; lock-screen QR generator
          </p>
        </div>
        {editorMode === 'none' && (
          <button
            type="button"
            onClick={startCreate}
            className="btn-compact bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Profile</span>
          </button>
        )}
      </div>

      {/* Profile Switcher */}
      {profiles.length > 0 && editorMode === 'none' && (
        <div className="flex flex-wrap items-center gap-2">
          {profiles.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                triggerHaptic(8);
                onSelectProfile(p.id);
              }}
              className={`min-h-[40px] px-3.5 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
                p.id === activeProfile?.id
                  ? 'bg-[var(--text-primary)] text-[var(--bg-main)]'
                  : 'bg-[var(--bg-card)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {p.fullName || p.label}
              {p.bloodGroup !== 'Not provided' ? ` · ${p.bloodGroup}` : ''}
            </button>
          ))}
        </div>
      )}

      {editorMode === 'none' && activeProfile ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Identity Card */}
          <section className="lg:col-span-8 rounded-2xl surface-card overflow-hidden">
            <div className="p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)]">
              <div className="flex items-center gap-4 min-w-0">
                <div className="w-16 h-16 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] overflow-hidden flex items-center justify-center text-xl font-display font-bold text-[var(--text-primary)] shrink-0">
                  {activeProfile.photoDataUrl ? (
                    <img
                      src={activeProfile.photoDataUrl}
                      alt={activeProfile.fullName}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    getInitials(activeProfile.fullName)
                  )}
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                    <span>{activeProfile.label}</span>
                    {activeProfile.dateOfBirth && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-num">DOB {activeProfile.dateOfBirth}</span>
                      </>
                    )}
                    {activeProfile.city && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{activeProfile.city}</span>
                      </>
                    )}
                  </div>
                  <h2 className="text-xl sm:text-2xl font-display font-bold text-[var(--text-primary)] truncate mt-0.5">
                    {activeProfile.fullName}
                  </h2>
                  <div className="text-xs text-[var(--text-secondary)] mt-0.5">
                    {activeProfile.organDonor ? 'Registered Organ Donor' : 'Organ Donor: Not specified'}
                    {activeProfile.languageNote ? ` · Speaks ${activeProfile.languageNote}` : ''}
                  </div>
                </div>
              </div>

              <div className="px-4 py-2.5 rounded-xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-center shrink-0">
                <div className="text-[11px] font-medium text-[var(--text-muted)]">Blood Group</div>
                <div
                  className={`font-display font-bold tracking-tight tabular-nums ${
                    activeProfile.bloodGroup !== 'Not provided'
                      ? 'text-2xl text-[var(--accent-emergency)]'
                      : 'text-xs text-[var(--text-secondary)] mt-1'
                  }`}
                >
                  {activeProfile.bloodGroup}
                </div>
              </div>
            </div>

            <div className="divide-y divide-[var(--border-subtle)] px-5 sm:px-6">
              <div className="py-4 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                <div className="text-xs font-semibold text-[var(--accent-emergency)]">
                  Allergies
                </div>
                <div className="sm:col-span-2 text-sm text-[var(--text-primary)] font-medium">
                  {activeProfile.allergies.trim() || 'Not provided'}
                </div>
              </div>

              <div className="py-4 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  Medical Conditions
                </div>
                <div className="sm:col-span-2 text-sm text-[var(--text-primary)]">
                  {activeProfile.conditions.trim() || 'Not provided'}
                </div>
              </div>

              <div className="py-4 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  Current Medications
                </div>
                <div className="sm:col-span-2 text-sm text-[var(--text-primary)]">
                  {activeProfile.medications.trim() || 'Not provided'}
                </div>
              </div>

              <div className="py-4 grid grid-cols-1 sm:grid-cols-3 gap-1 sm:gap-4">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  Important Medical Notes
                </div>
                <div className="sm:col-span-2 text-sm text-[var(--text-secondary)]">
                  {activeProfile.medicalNotes.trim() || 'Not provided'}
                </div>
              </div>

              <div className="py-4 space-y-3">
                <div className="text-xs font-semibold text-[var(--text-secondary)]">
                  Emergency Contacts
                </div>
                <ContactsEditor
                  contacts={activeProfile.contacts}
                  showDispatchActions
                  onChange={(nextContacts) =>
                    void onSaveProfile(
                      { ...activeProfile, contacts: nextContacts, updatedAt: Date.now() },
                      false
                    )
                  }
                />
              </div>
            </div>
          </section>

          {/* Actions Panel */}
          <aside className="lg:col-span-4 rounded-2xl surface-card p-5 space-y-3">
            <h2 className="text-sm font-display font-bold text-[var(--text-primary)]">
              Medical ID Actions
            </h2>

            <button
              type="button"
              onClick={startEdit}
              className="btn-primary w-full"
            >
              <Edit3 className="w-4 h-4" />
              <span>Edit Medical Profile</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setShowQrModal(true);
              }}
              className="btn-secondary w-full"
            >
              <QrCode className="w-4 h-4 text-[var(--accent-medical)]" />
              <span>Generate QR</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(10);
                setShowLockPreviewModal(true);
              }}
              className="btn-secondary w-full"
            >
              <Smartphone className="w-4 h-4 text-[var(--accent-safety)]" />
              <span>Preview Lock Screen</span>
            </button>

            <button
              type="button"
              onClick={handleExportMedicalInfo}
              className="btn-secondary w-full"
            >
              <Share2 className="w-4 h-4 text-[var(--text-secondary)]" />
              <span>Export Medical ID</span>
            </button>

            <button
              type="button"
              onClick={() => setConfirmDeleteId(activeProfile.id)}
              className="w-full min-h-[42px] px-4 rounded-xl text-[var(--accent-emergency)] hover:bg-[var(--accent-emergency)]/10 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Delete Profile</span>
            </button>

            {qrDataUrl && (
              <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center gap-3">
                <img
                  src={qrDataUrl}
                  alt="Offline emergency QR preview"
                  referrerPolicy="no-referrer"
                  className="w-16 h-16 rounded-lg bg-white p-1 shrink-0"
                />
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  Scans offline. Open <strong>Generate QR</strong> to customize fields or download PNG.
                </p>
              </div>
            )}
          </aside>
        </div>
      ) : (
        /* Create / Edit Profile Form */
        <form
          onSubmit={handleSaveDraft}
          className="rounded-2xl surface-card p-5 sm:p-6 space-y-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[var(--border-subtle)]">
            <h2 className="text-lg font-display font-bold text-[var(--text-primary)]">
              {editorMode === 'create' ? 'Create Medical Profile' : `Edit Profile — ${draft.fullName || draft.label}`}
            </h2>
            <button
              type="button"
              onClick={() => setEditorMode('none')}
              className="btn-compact bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              Cancel
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="w-16 h-16 rounded-2xl bg-[var(--bg-elevated)] border border-[var(--border-subtle)] overflow-hidden flex items-center justify-center text-lg font-display font-bold text-[var(--text-primary)]">
              {draft.photoDataUrl ? (
                <img
                  src={draft.photoDataUrl}
                  alt={draft.fullName || 'Profile'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                getInitials(draft.fullName || draft.label)
              )}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="btn-compact bg-[var(--bg-elevated)] border border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>Upload Photo</span>
              </button>
              {draft.photoDataUrl && (
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, photoDataUrl: undefined }))}
                  className="btn-compact text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                >
                  Remove
                </button>
              )}
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoUpload}
                className="hidden"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Full Name *
              </label>
              <input
                type="text"
                value={draft.fullName}
                onChange={(e) => {
                  setFormError(null);
                  setDraft((d) => ({ ...d, fullName: e.target.value }));
                }}
                placeholder="Your full name"
                maxLength={40}
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Profile Label
              </label>
              <input
                type="text"
                value={draft.label}
                onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
                placeholder="Personal, Mom, Child..."
                maxLength={20}
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Blood Group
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
                City / Country (Optional)
              </label>
              <input
                type="text"
                value={draft.city}
                onChange={(e) => setDraft((d) => ({ ...d, city: e.target.value }))}
                maxLength={28}
                className="input-field"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Spoken Languages (Optional)
              </label>
              <input
                type="text"
                value={draft.languageNote}
                onChange={(e) => setDraft((d) => ({ ...d, languageNote: e.target.value }))}
                maxLength={28}
                className="input-field"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Allergies (Optional)
              </label>
              <input
                type="text"
                value={draft.allergies}
                onChange={(e) => setDraft((d) => ({ ...d, allergies: e.target.value }))}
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
                maxLength={60}
                className="input-field"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Important Medical Notes (Optional)
              </label>
              <input
                type="text"
                value={draft.medicalNotes}
                onChange={(e) => setDraft((d) => ({ ...d, medicalNotes: e.target.value }))}
                maxLength={100}
                className="input-field"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2.5 text-sm text-[var(--text-primary)] cursor-pointer min-h-[44px]">
            <input
              type="checkbox"
              checked={draft.organDonor}
              onChange={(e) => setDraft((d) => ({ ...d, organDonor: e.target.checked }))}
              className="w-4 h-4 rounded accent-[var(--accent-safety)]"
            />
            <span>Registered Organ Donor</span>
          </label>

          <div className="pt-4 border-t border-[var(--border-subtle)] space-y-3">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">
              Emergency Contacts
            </h3>
            <ContactsEditor
              contacts={draft.contacts}
              onChange={(nextContacts) => setDraft((d) => ({ ...d, contacts: nextContacts }))}
            />
          </div>

          {formError && (
            <p className="text-xs font-medium text-[var(--accent-emergency)]" role="alert">
              {formError}
            </p>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setEditorMode('none')}
              className="btn-secondary min-h-[44px] px-4 text-xs"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-primary px-5 text-xs"
            >
              <Check className="w-4 h-4" />
              <span>Save Changes</span>
            </button>
          </div>
        </form>
      )}

      {/* Offline QR Modal */}
      {showQrModal && activeProfile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Offline Emergency QR Code"
        >
          <div className="animate-screen-in w-full max-w-lg rounded-2xl surface-modal p-6 space-y-5 my-auto max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-display font-bold text-[var(--text-primary)]">
                  Offline Emergency QR
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Plain-text QR payload — works offline with no external URL
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="w-10 h-10 rounded-xl bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Close QR modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex justify-center">
              {qrDataUrl ? (
                <div className="bg-white p-4 rounded-2xl border border-[#E9EAEB]">
                  <img
                    src={qrDataUrl}
                    alt={`Emergency QR code for ${activeProfile.fullName}`}
                    referrerPolicy="no-referrer"
                    className="w-48 h-48"
                  />
                </div>
              ) : (
                <div className="w-52 h-52 rounded-2xl bg-[var(--bg-elevated)] animate-pulse" />
              )}
            </div>

            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[var(--text-primary)]">
                Choose Fields Included in QR
              </span>
              <div className="grid grid-cols-2 gap-2">
                {QR_FIELDS.map((field) => (
                  <label
                    key={field.key}
                    className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer min-h-[36px]"
                  >
                    <input
                      type="checkbox"
                      checked={activeProfile.qrShare[field.key]}
                      onChange={() => void handleToggleQrField(field.key)}
                      className="w-4 h-4 rounded accent-[var(--accent-medical)]"
                    />
                    <span>{field.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <pre className="rounded-xl bg-[var(--bg-main)] border border-[var(--border-subtle)] p-3.5 text-[11px] font-mono-num text-[var(--text-secondary)] whitespace-pre-wrap max-h-36 overflow-y-auto">
              {buildEmergencyQrPayload(activeProfile)}
            </pre>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={handleDownloadQrPng}
                disabled={!qrDataUrl}
                className="btn-primary w-full text-xs"
              >
                <Download className="w-4 h-4" />
                <span>Download QR PNG</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowQrModal(false);
                  setShowLockPreviewModal(true);
                }}
                className="btn-secondary w-full text-xs"
              >
                <Smartphone className="w-4 h-4" />
                <span>Lock-Screen Studio</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Lock-Screen Wallpaper Studio Modal */}
      {showLockPreviewModal && activeProfile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label="Lock-Screen Wallpaper Preview"
        >
          <div className="animate-screen-in w-full max-w-2xl rounded-2xl surface-modal p-5 sm:p-6 space-y-5 my-auto max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h3 className="text-lg font-display font-bold text-[var(--text-primary)]">
                  1080×2400 Lock-Screen Wallpaper
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Generated offline on-device using your saved Medical ID
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowLockPreviewModal(false)}
                className="w-10 h-10 rounded-xl bg-[var(--bg-elevated)] flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
                aria-label="Close wallpaper preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-6 flex justify-center">
                <div className="relative w-full max-w-[240px] aspect-[9/20] rounded-[32px] border-[5px] border-zinc-800 overflow-hidden bg-[var(--bg-main)] shadow-xl">
                  {renderingWallpaper || !wallpaperUrl ? (
                    <div className="w-full h-full bg-[var(--bg-elevated)] animate-pulse flex items-center justify-center text-xs text-[var(--text-muted)]">
                      Rendering 1080×2400...
                    </div>
                  ) : (
                    <img
                      src={wallpaperUrl}
                      alt={`Lock screen preview for ${activeProfile.fullName}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
              </div>

              <div className="md:col-span-6 space-y-5">
                <div className="space-y-2">
                  <span className="block text-xs font-medium text-[var(--text-secondary)]">
                    Wallpaper Finish
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    {THEMES.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          void onSaveProfile(
                            { ...activeProfile, wallpaperTheme: t.id, updatedAt: Date.now() },
                            false
                          )
                        }
                        className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold flex items-center gap-2 cursor-pointer transition ${
                          activeProfile.wallpaperTheme === t.id
                            ? 'border-[var(--accent-medical)] bg-[var(--accent-medical)]/12 text-[var(--text-primary)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <span className={`w-3.5 h-3.5 rounded-full border border-white/25 ${t.swatch}`} />
                        <span>{t.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="block text-xs font-medium text-[var(--text-secondary)]">
                    Clock Clearance
                  </span>
                  <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[var(--bg-elevated)]">
                    {(['standard', 'tall'] as ClockClearance[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() =>
                          void onSaveProfile(
                            { ...activeProfile, clockClearance: mode, updatedAt: Date.now() },
                            false
                          )
                        }
                        className={`min-h-[38px] rounded-lg text-xs font-semibold capitalize cursor-pointer transition ${
                          activeProfile.clockClearance === mode
                            ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm'
                            : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleDownloadWallpaper}
                  disabled={renderingWallpaper}
                  className="btn-emergency w-full"
                >
                  {downloadedWallpaper ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {downloadedWallpaper ? 'Saved Lock-Screen PNG' : 'Download 1080×2400 PNG'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Delete Profile Confirmation Modal */}
      {confirmDeleteId && activeProfile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm delete medical profile"
        >
          <div className="animate-screen-in w-full max-w-sm rounded-2xl surface-modal p-6 space-y-4">
            <h3 className="text-lg font-display font-bold text-[var(--text-primary)]">
              Delete {activeProfile.fullName}?
            </h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              This permanently removes this medical profile and its contacts from local IndexedDB storage.
            </p>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDeleteId(null)}
                className="btn-secondary min-h-[44px] text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const id = confirmDeleteId;
                  setConfirmDeleteId(null);
                  await onDeleteProfile(id);
                  onNotify('Medical profile deleted', 'neutral');
                }}
                className="btn-emergency min-h-[44px] text-xs"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
