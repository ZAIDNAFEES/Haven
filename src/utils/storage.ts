import type {
  AppPreferences,
  BloodGroup,
  EmergencyContact,
  EmergencyProfile,
  PulseExportBundle,
  QrSharePreferences,
  SafetyEvent,
} from '../types/pulse';
import {
  dbAddSafetyEvent,
  dbClearAllData,
  dbClearSafetyEvents,
  dbDeleteProfile,
  dbEstimateUsageKB,
  dbGetActiveSafeWalk,
  dbGetAllProfiles,
  dbGetSafetyEvents,
  dbPutProfile,
  dbReplaceAllProfiles,
  dbSaveActiveSafeWalk,
} from './db';

const PREFS_KEY = 'pulseid_prefs_v2';
const LEGACY_KEYS = [
  'pulseid_profiles_v1',
  'pulseid_active_profile_v1',
  'pulseid_safewalk_v1',
  'pulseid_events_v1',
  'pulseid_theme_v1',
];

export const DEFAULT_QR_SHARE: QrSharePreferences = {
  includeName: true,
  includeDob: false,
  includeBloodGroup: true,
  includeAllergies: true,
  includeConditions: true,
  includeMedications: true,
  includeNotes: true,
  includeContacts: true,
};

export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'dark',
  activeProfileId: null,
  onboardingCompleted: false,
  audioEnabled: true,
  hapticsEnabled: true,
  notificationsEnabled: false,
};

const VALID_BLOOD_GROUPS: BloodGroup[] = [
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

export function createEmptyProfile(label = 'Personal'): EmergencyProfile {
  const now = Date.now();
  return {
    id: `profile-${now}-${Math.random().toString(36).slice(2, 6)}`,
    label: label.trim() || 'Personal',
    fullName: '',
    dateOfBirth: '',
    bloodGroup: 'Not provided',
    city: '',
    allergies: '',
    conditions: '',
    medications: '',
    organDonor: false,
    contacts: [],
    languageNote: '',
    medicalNotes: '',
    qrShare: { ...DEFAULT_QR_SHARE },
    wallpaperTheme: 'obsidian',
    clockClearance: 'standard',
    createdAt: now,
    updatedAt: now,
  };
}

export function validatePhoneNumber(phone: string): { valid: boolean; error: string | null } {
  const trimmed = phone.trim();
  if (!trimmed) {
    return { valid: false, error: 'Enter a phone number' };
  }
  if (!/^[+\d\s\-().]+$/.test(trimmed)) {
    return { valid: false, error: 'Use digits, +, spaces, or hyphens only' };
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) {
    return { valid: false, error: 'Enter 7 to 15 digits' };
  }
  return { valid: true, error: null };
}

export function normalizeContacts(contacts: EmergencyContact[]): EmergencyContact[] {
  const sorted = [...contacts].sort((a, b) => {
    if (a.isPrimary !== b.isPrimary) return a.isPrimary ? -1 : 1;
    return a.priority - b.priority;
  });
  const hasPrimary = sorted.some((c) => c.isPrimary);
  return sorted.map((c, idx) => ({
    ...c,
    priority: idx,
    isPrimary: hasPrimary ? c.isPrimary : idx === 0,
  }));
}

export function sanitizeProfile(raw: unknown): EmergencyProfile | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.fullName !== 'string' && typeof obj.label !== 'string') {
    return null;
  }

  const now = Date.now();
  const bloodRaw = String(obj.bloodGroup ?? 'Not provided');
  const bloodGroup = VALID_BLOOD_GROUPS.includes(bloodRaw as BloodGroup)
    ? (bloodRaw as BloodGroup)
    : 'Not provided';

  const rawContacts = Array.isArray(obj.contacts) ? obj.contacts : [];
  const contacts: EmergencyContact[] = rawContacts
    .map((item, idx): EmergencyContact | null => {
      if (!item || typeof item !== 'object') return null;
      const c = item as Record<string, unknown>;
      const name = typeof c.name === 'string' ? c.name.trim() : '';
      const phone = typeof c.phone === 'string' ? c.phone.trim() : '';
      if (!name || !phone) return null;
      return {
        id: typeof c.id === 'string' && c.id ? c.id : `contact-${now}-${idx}`,
        name,
        phone,
        relation: typeof c.relation === 'string' && c.relation.trim() ? c.relation.trim() : 'Emergency',
        isPrimary: Boolean(c.isPrimary),
        priority: typeof c.priority === 'number' ? c.priority : idx,
      };
    })
    .filter((c): c is EmergencyContact => Boolean(c));

  const qrRaw = (obj.qrShare && typeof obj.qrShare === 'object'
    ? obj.qrShare
    : {}) as Record<string, unknown>;

  return {
    id:
      typeof obj.id === 'string' && obj.id
        ? obj.id
        : `profile-${now}-${Math.random().toString(36).slice(2, 6)}`,
    label: typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : 'Personal',
    fullName: typeof obj.fullName === 'string' ? obj.fullName.trim() : '',
    photoDataUrl: typeof obj.photoDataUrl === 'string' ? obj.photoDataUrl : undefined,
    dateOfBirth: typeof obj.dateOfBirth === 'string' ? obj.dateOfBirth : '',
    bloodGroup,
    city: typeof obj.city === 'string' ? obj.city.trim() : '',
    allergies: typeof obj.allergies === 'string' ? obj.allergies.trim() : '',
    conditions: typeof obj.conditions === 'string' ? obj.conditions.trim() : '',
    medications: typeof obj.medications === 'string' ? obj.medications.trim() : '',
    organDonor: Boolean(obj.organDonor),
    contacts: normalizeContacts(contacts),
    languageNote: typeof obj.languageNote === 'string' ? obj.languageNote.trim() : '',
    medicalNotes: typeof obj.medicalNotes === 'string' ? obj.medicalNotes.trim() : '',
    qrShare: {
      includeName: qrRaw.includeName !== false,
      includeDob: Boolean(qrRaw.includeDob),
      includeBloodGroup: qrRaw.includeBloodGroup !== false,
      includeAllergies: qrRaw.includeAllergies !== false,
      includeConditions: qrRaw.includeConditions !== false,
      includeMedications: qrRaw.includeMedications !== false,
      includeNotes: qrRaw.includeNotes !== false,
      includeContacts: qrRaw.includeContacts !== false,
    },
    wallpaperTheme:
      obj.wallpaperTheme === 'alpine' ||
      obj.wallpaperTheme === 'crimson' ||
      obj.wallpaperTheme === 'slate'
        ? obj.wallpaperTheme
        : 'obsidian',
    clockClearance: obj.clockClearance === 'tall' ? 'tall' : 'standard',
    createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : now,
    updatedAt: typeof obj.updatedAt === 'number' ? obj.updatedAt : now,
  };
}

export function loadPreferences(): AppPreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<AppPreferences>;
    return {
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      activeProfileId: typeof parsed.activeProfileId === 'string' ? parsed.activeProfileId : null,
      onboardingCompleted: Boolean(parsed.onboardingCompleted),
      audioEnabled: parsed.audioEnabled !== false,
      hapticsEnabled: parsed.hapticsEnabled !== false,
      notificationsEnabled: Boolean(parsed.notificationsEnabled),
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function savePreferences(prefs: AppPreferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors in restricted webviews
  }
}

export function cleanupLegacyDemoStorage(): void {
  try {
    LEGACY_KEYS.forEach((key) => {
      localStorage.removeItem(key);
    });
  } catch {
    // Ignore
  }
}

export async function initializeLocalStore(): Promise<{
  profiles: EmergencyProfile[];
  preferences: AppPreferences;
  events: SafetyEvent[];
  safeWalk: Awaited<ReturnType<typeof dbGetActiveSafeWalk>>;
}> {
  cleanupLegacyDemoStorage();
  const [profiles, events, safeWalk] = await Promise.all([
    dbGetAllProfiles(),
    dbGetSafetyEvents(),
    dbGetActiveSafeWalk(),
  ]);
  const preferences = loadPreferences();
  const normalizedProfiles = profiles.map((p) => ({
    ...p,
    contacts: normalizeContacts(p.contacts ?? []),
    qrShare: { ...DEFAULT_QR_SHARE, ...(p.qrShare ?? {}) },
  }));

  return {
    profiles: normalizedProfiles,
    preferences,
    events,
    safeWalk,
  };
}

export async function persistProfile(profile: EmergencyProfile): Promise<void> {
  const clean: EmergencyProfile = {
    ...profile,
    contacts: normalizeContacts(profile.contacts),
  };
  await dbPutProfile(clean);
}

export async function removeProfile(id: string): Promise<void> {
  await dbDeleteProfile(id);
}

export async function recordSafetyEvent(
  type: SafetyEvent['type'],
  label: string
): Promise<SafetyEvent[]> {
  const event: SafetyEvent = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    type,
    label,
    timestamp: Date.now(),
  };
  await dbAddSafetyEvent(event);
  return dbGetSafetyEvents();
}

export async function clearAllUserData(): Promise<void> {
  await dbClearAllData();
  try {
    localStorage.removeItem(PREFS_KEY);
    cleanupLegacyDemoStorage();
  } catch {
    // Ignore
  }
}

export async function clearEventHistory(): Promise<void> {
  await dbClearSafetyEvents();
}

export async function saveSafeWalkSession(
  session: Parameters<typeof dbSaveActiveSafeWalk>[0]
): Promise<void> {
  await dbSaveActiveSafeWalk(session);
}

export function buildExportBundle(
  profiles: EmergencyProfile[],
  events: SafetyEvent[],
  preferences: AppPreferences
): PulseExportBundle {
  return {
    schemaVersion: 2,
    exportedAt: Date.now(),
    profiles,
    events,
    preferences: {
      theme: preferences.theme,
      audioEnabled: preferences.audioEnabled,
      hapticsEnabled: preferences.hapticsEnabled,
      notificationsEnabled: preferences.notificationsEnabled,
    },
  };
}

export async function importExportBundle(rawJson: string): Promise<{
  profiles: EmergencyProfile[];
  events: SafetyEvent[];
  preferences: AppPreferences;
}> {
  const parsed = JSON.parse(rawJson) as unknown;
  let candidateProfiles: unknown[] = [];
  let candidateEvents: unknown[] = [];
  let candidatePrefs: Partial<AppPreferences> = {};

  if (Array.isArray(parsed)) {
    candidateProfiles = parsed;
  } else if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.profiles)) {
      candidateProfiles = obj.profiles;
    }
    if (Array.isArray(obj.events)) {
      candidateEvents = obj.events;
    }
    if (obj.preferences && typeof obj.preferences === 'object') {
      candidatePrefs = obj.preferences as Partial<AppPreferences>;
    }
  } else {
    throw new Error('Invalid backup file format');
  }

  const sanitized = candidateProfiles
    .map(sanitizeProfile)
    .filter((p): p is EmergencyProfile => Boolean(p));

  if (sanitized.length === 0 && candidateProfiles.length > 0) {
    throw new Error('No valid medical profiles found in backup');
  }

  await dbReplaceAllProfiles(sanitized);

  await dbClearSafetyEvents();
  const validEvents: SafetyEvent[] = [];
  for (const item of candidateEvents) {
    if (item && typeof item === 'object') {
      const ev = item as Record<string, unknown>;
      if (typeof ev.id === 'string' && typeof ev.label === 'string' && typeof ev.timestamp === 'number') {
        const cleanEvent: SafetyEvent = {
          id: ev.id,
          type: (ev.type as SafetyEvent['type']) ?? 'sos',
          label: ev.label,
          timestamp: ev.timestamp,
        };
        validEvents.push(cleanEvent);
        await dbAddSafetyEvent(cleanEvent);
      }
    }
  }

  const currentPrefs = loadPreferences();
  const nextPrefs: AppPreferences = {
    ...currentPrefs,
    theme: candidatePrefs.theme === 'light' ? 'light' : candidatePrefs.theme === 'dark' ? 'dark' : currentPrefs.theme,
    audioEnabled:
      typeof candidatePrefs.audioEnabled === 'boolean'
        ? candidatePrefs.audioEnabled
        : currentPrefs.audioEnabled,
    hapticsEnabled:
      typeof candidatePrefs.hapticsEnabled === 'boolean'
        ? candidatePrefs.hapticsEnabled
        : currentPrefs.hapticsEnabled,
    notificationsEnabled:
      typeof candidatePrefs.notificationsEnabled === 'boolean'
        ? candidatePrefs.notificationsEnabled
        : currentPrefs.notificationsEnabled,
    activeProfileId: sanitized[0]?.id ?? null,
    onboardingCompleted: sanitized.length > 0 ? true : currentPrefs.onboardingCompleted,
  };
  savePreferences(nextPrefs);

  return {
    profiles: sanitized,
    events: validEvents.sort((a, b) => b.timestamp - a.timestamp),
    preferences: nextPrefs,
  };
}

export async function estimateTotalStorageKB(): Promise<number> {
  const idbKB = await dbEstimateUsageKB();
  let lsBytes = 0;
  try {
    const prefs = localStorage.getItem(PREFS_KEY) ?? '';
    lsBytes = prefs.length * 2;
  } catch {
    lsBytes = 0;
  }
  return Math.max(idbKB, Math.round(lsBytes / 1024) + idbKB);
}
