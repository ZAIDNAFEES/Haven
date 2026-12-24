import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  isNativePlatform: vi.fn(() => false),
  getPlatform: vi.fn(() => 'web'),
  isPluginAvailable: vi.fn(() => false),
  reqGeo: vi.fn(),
  getPos: vi.fn(),
  checkNotifs: vi.fn(),
  reqNotifs: vi.fn(),
  scheduleNotif: vi.fn(),
  cancelNotif: vi.fn(),
  writeFile: vi.fn(),
  share: vi.fn(),
  setTorch: vi.fn(),
}));

vi.mock('@capacitor/core', () => ({
  Capacitor: {
    isNativePlatform: mocks.isNativePlatform,
    getPlatform: mocks.getPlatform,
    isPluginAvailable: mocks.isPluginAvailable,
  },
  registerPlugin: () => ({
    setTorch: mocks.setTorch,
  }),
}));

vi.mock('@capacitor/geolocation', () => ({
  Geolocation: {
    requestPermissions: mocks.reqGeo,
    getCurrentPosition: mocks.getPos,
    checkPermissions: vi.fn().mockResolvedValue({ location: 'prompt', coarseLocation: 'prompt' }),
  },
}));

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: mocks.checkNotifs,
    requestPermissions: mocks.reqNotifs,
    schedule: mocks.scheduleNotif,
    cancel: mocks.cancelNotif,
  },
}));

vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE', Documents: 'DOCUMENTS' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: { writeFile: mocks.writeFile },
}));

vi.mock('@capacitor/share', () => ({
  Share: { share: mocks.share },
}));

vi.mock('@capacitor/haptics', () => ({
  ImpactStyle: { Light: 'LIGHT' },
  Haptics: { impact: vi.fn().mockResolvedValue(undefined), vibrate: vi.fn().mockResolvedValue(undefined) },
}));

import {
  cancelSafeWalkAlarm,
  exportDataUrlFile,
  exportTextFile,
  getCurrentGeoPosition,
  isHardwareTorchSupported,
  isNativeAndroid,
  requestNotificationPermission,
  scheduleSafeWalkAlarm,
  setHardwareTorch,
} from '../utils/nativeBridge';

describe('Android Native Bridge & Capacitor Manifest Verification', () => {
  afterEach(() => {
    vi.clearAllMocks();
    mocks.isNativePlatform.mockReturnValue(false);
    mocks.getPlatform.mockReturnValue('web');
    mocks.isPluginAvailable.mockReturnValue(false);
  });

  it('reports browser fallback accurately when not running in native Android container', async () => {
    expect(isNativeAndroid()).toBe(false);
    expect(isHardwareTorchSupported()).toBe(false);
    expect(await setHardwareTorch(true)).toBe(false);
    expect(await scheduleSafeWalkAlarm('Station', Date.now() + 60000)).toBe(false);
  });

  it('routes GPS, torch, Safe Walk alarms, notification permissions, and file exports through Capacitor on native Android', async () => {
    mocks.isNativePlatform.mockReturnValue(true);
    mocks.getPlatform.mockReturnValue('android');
    mocks.isPluginAvailable.mockImplementation((name?: string) => name === 'PulseNative');

    expect(isNativeAndroid()).toBe(true);
    expect(isHardwareTorchSupported()).toBe(true);

    mocks.setTorch.mockResolvedValue({ active: true });
    expect(await setHardwareTorch(true)).toBe(true);
    expect(mocks.setTorch).toHaveBeenCalledWith({ enabled: true });

    mocks.reqGeo.mockResolvedValue({ location: 'granted', coarseLocation: 'granted' });
    mocks.getPos.mockResolvedValue({
      coords: { latitude: 12.9716, longitude: 77.5946, accuracy: 15 },
    });

    const geoRes = await getCurrentGeoPosition();
    expect(mocks.reqGeo).toHaveBeenCalled();
    expect(mocks.getPos).toHaveBeenCalled();
    expect(geoRes).toMatchObject({
      ok: true,
      lat: 12.9716,
      lng: 77.5946,
      permission: 'granted',
    });

    mocks.checkNotifs.mockResolvedValue({ display: 'prompt' });
    mocks.reqNotifs.mockResolvedValue({ display: 'granted' });
    mocks.cancelNotif.mockResolvedValue(undefined);
    mocks.scheduleNotif.mockResolvedValue({ notifications: [{ id: 7001 }] });

    expect(await requestNotificationPermission()).toBe('granted');
    expect(await scheduleSafeWalkAlarm('Home', Date.now() + 300000)).toBe(true);
    expect(mocks.scheduleNotif).toHaveBeenCalledTimes(1);
    await cancelSafeWalkAlarm();
    expect(mocks.cancelNotif).toHaveBeenCalled();

    mocks.writeFile.mockResolvedValue({ uri: 'file:///cache/PulseID-LockScreen.png' });
    mocks.share.mockResolvedValue({ activityType: 'android' });

    const pngSaved = await exportDataUrlFile({
      filename: 'PulseID-LockScreen.png',
      dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
      title: 'PulseID Lock Screen',
    });
    expect(pngSaved).toBe(true);
    expect(mocks.writeFile).toHaveBeenCalled();
    expect(mocks.share).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'file:///cache/PulseID-LockScreen.png' })
    );

    const txtSaved = await exportTextFile({
      filename: 'PulseID-Backup.json',
      content: '{"schemaVersion":2}',
      mimeType: 'application/json',
      title: 'Backup',
    });
    expect(txtSaved).toBe(true);
  });

  it('has valid AndroidManifest permissions, queries, and PulseNativePlugin Java bridge', () => {
    const manifest = fs.readFileSync(
      path.resolve(process.cwd(), 'android/app/src/main/AndroidManifest.xml'),
      'utf-8'
    );
    expect(manifest).toContain('android.permission.ACCESS_FINE_LOCATION');
    expect(manifest).toContain('android.permission.VIBRATE');
    expect(manifest).toContain('android.permission.POST_NOTIFICATIONS');
    expect(manifest).toContain('android.permission.SCHEDULE_EXACT_ALARM');
    expect(manifest).toContain('android:scheme="tel"');
    expect(manifest).toContain('android:scheme="sms"');
    expect(manifest).toContain('android:allowBackup="false"');

    const mainActivity = fs.readFileSync(
      path.resolve(process.cwd(), 'android/app/src/main/java/app/pulseid/safety/MainActivity.java'),
      'utf-8'
    );
    expect(mainActivity).toContain('registerPlugin(PulseNativePlugin.class)');
    expect(mainActivity).toContain('setDomStorageEnabled(true)');
    expect(mainActivity).toContain('setMediaPlaybackRequiresUserGesture(false)');

    const nativePlugin = fs.readFileSync(
      path.resolve(process.cwd(), 'android/app/src/main/java/app/pulseid/safety/PulseNativePlugin.java'),
      'utf-8'
    );
    expect(nativePlugin).toContain('setTorchMode');
    expect(nativePlugin).toContain('openExternalIntent');
  });
});
