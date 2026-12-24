import fs from 'node:fs';
import path from 'node:path';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';
import QRCode from 'qrcode';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { EmergencyProfile } from '../types/pulse';
import { audioEngine } from '../utils/audioEngine';
import { dbGetAllProfiles, dbGetSafetyEvents, dbSaveAsset } from '../utils/db';
import {
  buildExportBundle,
  clearAllUserData,
  cleanupLegacyDemoStorage,
  createEmptyProfile,
  DEFAULT_PREFERENCES,
  importExportBundle,
  initializeLocalStore,
  normalizeContacts,
  persistProfile,
  recordSafetyEvent,
  validatePhoneNumber,
} from '../utils/storage';
import { buildEmergencyQrPayload, renderLockScreenWallpaper } from '../utils/wallpaperCanvas';

function createRealTestProfile(): EmergencyProfile {
  const base = createEmptyProfile('Personal');
  return {
    ...base,
    fullName: 'Meera Nair',
    dateOfBirth: '1993-04-18',
    bloodGroup: 'B+',
    city: 'Kochi',
    allergies: 'Sulfa drugs',
    conditions: 'Mild asthma',
    medications: 'Salbutamol inhaler',
    organDonor: true,
    languageNote: 'English, Malayalam',
    medicalNotes: 'Carry inhaler in left pocket',
    contacts: [
      {
        id: 'c-1',
        name: 'Rohan Nair',
        phone: '+91 98470 11223',
        relation: 'Partner',
        isPrimary: true,
        priority: 0,
      },
      {
        id: 'c-2',
        name: 'Lakshmi Nair',
        phone: '+91 98470 44556',
        relation: 'Mother',
        isPrimary: false,
        priority: 1,
      },
    ],
  };
}

describe('PulseID Storage, QR Decoding, Wallpaper, Audio & Backup', () => {
  beforeEach(async () => {
    await clearAllUserData();
    localStorage.clear();
  });

  it('starts completely empty on fresh installation and strips legacy demo keys', async () => {
    localStorage.setItem('pulseid_profiles_v1', JSON.stringify([{ fullName: 'Legacy Demo' }]));

    const store = await initializeLocalStore();
    expect(store.profiles).toEqual([]);
    expect(store.events).toEqual([]);
    expect(store.safeWalk).toBeNull();
    expect(store.preferences.onboardingCompleted).toBe(false);
    expect(localStorage.getItem('pulseid_profiles_v1')).toBeNull();

    cleanupLegacyDemoStorage();
    expect(await dbGetAllProfiles()).toEqual([]);
  });

  it('persists profiles across store reloads and validates/normalizes contacts', async () => {
    expect(validatePhoneNumber('').valid).toBe(false);
    expect(validatePhoneNumber('12345').valid).toBe(false);
    expect(validatePhoneNumber('abc-123').valid).toBe(false);
    expect(validatePhoneNumber('+91 98470 11223').valid).toBe(true);

    const profile = createRealTestProfile();
    await persistProfile(profile);

    const reloaded = await initializeLocalStore();
    expect(reloaded.profiles).toHaveLength(1);
    expect(reloaded.profiles[0].fullName).toBe('Meera Nair');
    expect(reloaded.profiles[0].bloodGroup).toBe('B+');
    expect(reloaded.profiles[0].contacts).toHaveLength(2);
    expect(reloaded.profiles[0].contacts[0].isPrimary).toBe(true);

    const reordered = normalizeContacts([
      { ...profile.contacts[0], isPrimary: false, priority: 1 },
      { ...profile.contacts[1], isPrimary: true, priority: 0 },
    ]);
    expect(reordered[0].name).toBe('Lakshmi Nair');
    expect(reordered[0].isPrimary).toBe(true);
  });

  it('generates and decodes offline plain-text QR respecting selective share toggles', async () => {
    const profile = createRealTestProfile();
    profile.qrShare = {
      includeName: true,
      includeDob: false,
      includeBloodGroup: true,
      includeAllergies: false,
      includeConditions: true,
      includeMedications: false,
      includeNotes: true,
      includeContacts: true,
    };

    const payload = buildEmergencyQrPayload(profile);
    expect(payload).toContain('NAME: Meera Nair');
    expect(payload).toContain('BLOOD: B+');
    expect(payload).toContain('CONDITIONS: Mild asthma');
    expect(payload).toContain('ICE 1: Rohan Nair (Partner) +91 98470 11223');
    expect(payload).not.toContain('DOB:');
    expect(payload).not.toContain('ALLERGIES:');
    expect(payload).not.toContain('MEDS:');
    expect(payload).not.toMatch(/https?:\/\//i);

    const pngBuffer = await QRCode.toBuffer(payload, {
      type: 'png',
      width: 400,
      margin: 2,
      errorCorrectionLevel: 'M',
    });
    const decodedPng = PNG.sync.read(pngBuffer);
    const qrResult = jsQR(
      new Uint8ClampedArray(decodedPng.data),
      decodedPng.width,
      decodedPng.height
    );

    expect(qrResult).not.toBeNull();
    expect(qrResult?.data).toBe(payload);
  });

  it('renders a 1080x2400 lock-screen wallpaper PNG with real profile fields only', async () => {
    const drawnTexts: string[] = [];
    const createdCanvases: HTMLCanvasElement[] = [];

    const origCreateElement = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = origCreateElement(tag);
      if (tag === 'canvas') {
        const canvas = el as HTMLCanvasElement;
        createdCanvases.push(canvas);
        const mockCtx = {
          fillStyle: '',
          strokeStyle: '',
          lineWidth: 1,
          font: '',
          createLinearGradient: () => ({ addColorStop: vi.fn() }),
          clearRect: vi.fn(),
          fillRect: vi.fn(),
          beginPath: vi.fn(),
          moveTo: vi.fn(),
          lineTo: vi.fn(),
          arcTo: vi.fn(),
          closePath: vi.fn(),
          stroke: vi.fn(),
          fill: vi.fn(),
          save: vi.fn(),
          restore: vi.fn(),
          clip: vi.fn(),
          drawImage: vi.fn(),
          createImageData: (w: number, h: number) => ({
            width: w,
            height: h,
            data: new Uint8ClampedArray(w * h * 4),
          }),
          putImageData: vi.fn(),
          measureText: (t: string) => ({ width: t.length * 14 }),
          fillText: (t: string) => {
            drawnTexts.push(t);
          },
        } as unknown as CanvasRenderingContext2D;
        vi.spyOn(canvas, 'getContext').mockReturnValue(mockCtx);
        vi.spyOn(canvas, 'toDataURL').mockReturnValue('data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==');
      }
      return el;
    }) as typeof document.createElement);

    const profile = createRealTestProfile();
    const url = await renderLockScreenWallpaper(profile, 1080, 2400);

    createSpy.mockRestore();

    expect(url.startsWith('data:image/png')).toBe(true);
    expect(createdCanvases[0].width).toBe(1080);
    expect(createdCanvases[0].height).toBe(2400);
    expect(drawnTexts).toContain('IN CASE OF EMERGENCY');
    expect(drawnTexts).toContain('B+');
    expect(drawnTexts).toContain('Meera Nair');
    expect(drawnTexts).toContain('Sulfa drugs');
    expect(drawnTexts).toContain('+91 98470 11223');
    expect(drawnTexts).toContain('SCAN OFFLINE ICE QR');
  });

  it('clamps excessively long unspaced tokens inside the 1080x2400 wallpaper canvas without overflow', async () => {
    const drawnTexts: string[] = [];
    const origCreateElement = document.createElement.bind(document);
    const createSpy = vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = origCreateElement(tag);
      if (tag === 'canvas') {
        const canvas = el as HTMLCanvasElement;
        const mockCtx = {
          fillStyle: '',
          strokeStyle: '',
          lineWidth: 1,
          font: '',
          createLinearGradient: () => ({ addColorStop: vi.fn() }),
          clearRect: vi.fn(),
          fillRect: vi.fn(),
          beginPath: vi.fn(),
          moveTo: vi.fn(),
          lineTo: vi.fn(),
          arcTo: vi.fn(),
          closePath: vi.fn(),
          stroke: vi.fn(),
          fill: vi.fn(),
          save: vi.fn(),
          restore: vi.fn(),
          clip: vi.fn(),
          drawImage: vi.fn(),
          createImageData: (w: number, h: number) => ({
            width: w,
            height: h,
            data: new Uint8ClampedArray(w * h * 4),
          }),
          putImageData: vi.fn(),
          measureText: (t: string) => ({ width: t.length * 16 }),
          fillText: (t: string) => {
            drawnTexts.push(t);
          },
        } as unknown as CanvasRenderingContext2D;
        vi.spyOn(canvas, 'getContext').mockReturnValue(mockCtx);
        vi.spyOn(canvas, 'toDataURL').mockReturnValue('data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==');
      }
      return el;
    }) as typeof document.createElement);

    const profile = createRealTestProfile();
    profile.wallpaperTheme = 'alpine';
    profile.allergies = 'SUPERLONGUNBROKENTOKENTHATSHOULDNEVEROVERFLOWTHELOCKSCREENPANELBOUNDARY1234567890';
    await renderLockScreenWallpaper(profile, 1080, 2400);
    createSpy.mockRestore();

    expect(drawnTexts.some((t) => t.endsWith('...'))).toBe(true);
    expect(drawnTexts).not.toContain(profile.allergies);
  });

  it('activates, resumes suspended AudioContext, and stops panic siren & ringtone nodes synchronously', async () => {
    const startMock = vi.fn();
    const stopMock = vi.fn();
    const disconnectMock = vi.fn();
    const resumeMock = vi.fn();

    class MockAudioContext {
      state = 'suspended';
      currentTime = 0;
      destination = {};
      resume = () => {
        resumeMock();
        this.state = 'running';
        return Promise.resolve();
      };
      createOscillator = () => ({
        type: 'sine',
        frequency: {
          setValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        start: startMock,
        stop: stopMock,
        disconnect: disconnectMock,
      });
      createGain = () => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: disconnectMock,
      });
    }

    vi.stubGlobal('AudioContext', MockAudioContext);

    const started = await audioEngine.startSiren(true);
    expect(started).toBe(true);
    expect(audioEngine.isSirenActive()).toBe(true);
    expect(resumeMock).toHaveBeenCalledTimes(1);
    expect(startMock).toHaveBeenCalledTimes(1);

    audioEngine.stopSiren();
    expect(audioEngine.isSirenActive()).toBe(false);
    expect(stopMock).toHaveBeenCalledTimes(1);
    expect(disconnectMock).toHaveBeenCalled();

    // Verify ringtone creates 2 burst oscillators (4 total osc nodes) and stopRingtone stops & disconnects all synchronously
    const ringStarted = await audioEngine.startRingtone();
    expect(ringStarted).toBe(true);
    expect(startMock).toHaveBeenCalledTimes(5);

    audioEngine.stopRingtone();
    const immediateStops = stopMock.mock.calls.filter((args) => args.length === 0);
    expect(immediateStops).toHaveLength(5);

    audioEngine.dispose();
    vi.unstubAllGlobals();
  });

  it('prevents orphaned ringtone intervals when stopRingtone or overlapping startRingtone runs mid-resume', async () => {
    audioEngine.dispose();
    vi.useFakeTimers();
    const burstStartMock = vi.fn();
    const resumeResolvers: (() => void)[] = [];
    const flushResumes = () => {
      while (resumeResolvers.length > 0) {
        resumeResolvers.shift()?.();
      }
    };

    class SlowAudioContext {
      state = 'suspended';
      currentTime = 0;
      destination = {};
      resume = () =>
        new Promise<void>((resolve) => {
          resumeResolvers.push(() => {
            this.state = 'running';
            resolve();
          });
        });
      close = () => {
        this.state = 'closed';
        return Promise.resolve();
      };
      createOscillator = () => ({
        type: 'sine',
        frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
        connect: vi.fn(),
        start: burstStartMock,
        stop: vi.fn(),
        disconnect: vi.fn(),
      });
      createGain = () => ({
        gain: {
          setValueAtTime: vi.fn(),
          linearRampToValueAtTime: vi.fn(),
          exponentialRampToValueAtTime: vi.fn(),
        },
        connect: vi.fn(),
        disconnect: vi.fn(),
      });
    }

    vi.stubGlobal('AudioContext', SlowAudioContext);

    try {
      // 1. Start ringtone, then stop BEFORE resume resolves (e.g. fast Answer / End)
      const pendingStart = audioEngine.startRingtone();
      audioEngine.stopRingtone();
      flushResumes();
      expect(await pendingStart).toBe(false);
      expect(audioEngine.isRingtoneActive()).toBe(false);
      expect(burstStartMock).not.toHaveBeenCalled();

      // Advance timers past 2.6s interval — zero phantom beeps should occur
      await vi.advanceTimersByTimeAsync(6000);
      expect(burstStartMock).not.toHaveBeenCalled();

      // Reset context state back to suspended for overlap test
      audioEngine.dispose();

      // 2. Overlapping startRingtone calls followed by a single stopRingtone
      const p1 = audioEngine.startRingtone();
      const p2 = audioEngine.startRingtone();
      flushResumes();
      expect(await p1).toBe(false);
      expect(await p2).toBe(true);
      expect(audioEngine.isRingtoneActive()).toBe(true);
      const countRightAfterStart = burstStartMock.mock.calls.length;

      audioEngine.stopRingtone();
      expect(audioEngine.isRingtoneActive()).toBe(false);
      await vi.advanceTimersByTimeAsync(8000);
      expect(burstStartMock.mock.calls.length).toBe(countRightAfterStart);
    } finally {
      audioEngine.dispose();
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });

  it('exports, imports, validates corrupted backups, and deletes all local data', async () => {
    const profile = createRealTestProfile();
    await persistProfile(profile);
    const events = await recordSafetyEvent('sos', 'Test SOS event');
    await dbSaveAsset({
      id: 'qr-test',
      profileId: profile.id,
      kind: 'qr',
      dataUrl: 'data:image/png;base64,test',
      createdAt: Date.now(),
    });

    const bundle = buildExportBundle([profile], events, {
      ...DEFAULT_PREFERENCES,
      theme: 'light',
      activeProfileId: profile.id,
      onboardingCompleted: true,
    });
    const raw = JSON.stringify(bundle);

    await clearAllUserData();
    expect(await dbGetAllProfiles()).toEqual([]);
    expect(await dbGetSafetyEvents()).toEqual([]);

    const restored = await importExportBundle(raw);
    expect(restored.profiles).toHaveLength(1);
    expect(restored.profiles[0].fullName).toBe('Meera Nair');
    expect(restored.events).toHaveLength(1);
    expect(restored.preferences.theme).toBe('light');

    await expect(importExportBundle('{"invalid": true, "profiles": [123]}')).rejects.toThrow(
      'No valid medical profiles found in backup'
    );

    await clearAllUserData();
    const afterWipe = await initializeLocalStore();
    expect(afterWipe.profiles).toEqual([]);
    expect(afterWipe.events).toEqual([]);
    expect(afterWipe.preferences.onboardingCompleted).toBe(false);
  });

  it('includes overflow-x clip, hidden scrollbars, and safe-area helpers in index.css', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), 'src/index.css'), 'utf-8');
    expect(css).toContain('overflow-x: clip');
    expect(css).toContain('scrollbar-width: none');
    expect(css).toContain('::-webkit-scrollbar');
    expect(css).toContain('safe-area-inset-bottom');
  });
});
