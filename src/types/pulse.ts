export type WallpaperTheme = 'obsidian' | 'alpine' | 'crimson' | 'slate';

export type ClockClearance = 'standard' | 'tall';

export type BloodGroup =
  | 'Not provided'
  | 'O+'
  | 'O-'
  | 'A+'
  | 'A-'
  | 'B+'
  | 'B-'
  | 'AB+'
  | 'AB-';

export type ContactRelation =
  | 'Mother'
  | 'Father'
  | 'Partner'
  | 'Spouse'
  | 'Sibling'
  | 'Child'
  | 'Friend'
  | 'Doctor'
  | 'Other';

export interface EmergencyContact {
  id: string;
  name: string;
  phone: string;
  relation: ContactRelation | string;
  isPrimary: boolean;
  priority: number;
}

export interface QrSharePreferences {
  includeName: boolean;
  includeDob: boolean;
  includeBloodGroup: boolean;
  includeAllergies: boolean;
  includeConditions: boolean;
  includeMedications: boolean;
  includeNotes: boolean;
  includeContacts: boolean;
}

export interface EmergencyProfile {
  id: string;
  label: string;
  fullName: string;
  photoDataUrl?: string;
  dateOfBirth: string;
  bloodGroup: BloodGroup;
  city: string;
  allergies: string;
  conditions: string;
  medications: string;
  organDonor: boolean;
  contacts: EmergencyContact[];
  languageNote: string;
  medicalNotes: string;
  qrShare: QrSharePreferences;
  wallpaperTheme: WallpaperTheme;
  clockClearance: ClockClearance;
  createdAt: number;
  updatedAt: number;
}

export interface SafeWalkSession {
  id: string;
  isActive: boolean;
  destination: string;
  durationMinutes: number;
  selectedContactIds: string[];
  startedAt: number;
  endsAt: number;
  pausedAt?: number | null;
  remainingPausedMs?: number | null;
  escalated: boolean;
}

export interface SafetyEvent {
  id: string;
  type:
    | 'sos'
    | 'safewalk_started'
    | 'safewalk_safe'
    | 'safewalk_alert'
    | 'fakecall'
    | 'wallpaper_export'
    | 'qr_export';
  label: string;
  timestamp: number;
}

export interface GeneratedAssetRecord {
  id: string;
  profileId: string;
  kind: 'qr' | 'wallpaper';
  dataUrl: string;
  createdAt: number;
}

export interface AppPreferences {
  theme: 'dark' | 'light';
  activeProfileId: string | null;
  onboardingCompleted: boolean;
  audioEnabled: boolean;
  hapticsEnabled: boolean;
  notificationsEnabled: boolean;
}

export interface PulseExportBundle {
  schemaVersion: 2;
  exportedAt: number;
  profiles: EmergencyProfile[];
  events: SafetyEvent[];
  preferences: Partial<AppPreferences>;
}

export type AppTab = 'home' | 'medical' | 'safety' | 'firstaid' | 'settings';
export type SafetySubTab = 'panic' | 'safewalk' | 'fakecall';

export interface GeoLocationState {
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  updatedAt: number | null;
  permission: 'granted' | 'denied' | 'prompt' | 'unavailable';
  error: string | null;
  loading: boolean;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'neutral' | 'success' | 'warning' | 'danger';
}
