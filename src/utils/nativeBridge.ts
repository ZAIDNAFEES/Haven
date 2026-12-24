import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Geolocation } from '@capacitor/geolocation';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import type { GeoLocationState } from '../types/pulse';

export interface PulseNativePlugin {
  setTorch(options: { enabled: boolean }): Promise<{ active: boolean }>;
  isTorchAvailable(): Promise<{ available: boolean }>;
  openExternalIntent(options: { url: string }): Promise<{ opened: boolean }>;
}

const PulseNative = registerPlugin<PulseNativePlugin>('PulseNative');

const SAFE_WALK_NOTIFICATION_ID = 7001;

export function isNativeAndroid(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export function isHardwareTorchSupported(): boolean {
  try {
    return isNativeAndroid() && Capacitor.isPluginAvailable('PulseNative');
  } catch {
    return false;
  }
}

export async function setHardwareTorch(enabled: boolean): Promise<boolean> {
  if (!isHardwareTorchSupported()) return false;
  try {
    const res = await PulseNative.setTorch({ enabled });
    return Boolean(res?.active);
  } catch {
    return false;
  }
}

export async function openExternalSafeLink(url: string): Promise<boolean> {
  if (isNativeAndroid() && Capacitor.isPluginAvailable('PulseNative')) {
    try {
      const res = await PulseNative.openExternalIntent({ url });
      if (res?.opened) return true;
    } catch {
      // Fallback to standard link navigation
    }
  }
  return false;
}

export function triggerNativeHaptic(pattern: number | number[]): boolean {
  if (!isNativeAndroid()) return false;
  try {
    const duration = Array.isArray(pattern) ? pattern[0] ?? 20 : pattern;
    if (duration <= 0) {
      return true;
    }
    if (duration <= 15) {
      void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
    } else {
      void Haptics.vibrate({ duration: Math.min(duration, 600) }).catch(() => {});
    }
    return true;
  } catch {
    return false;
  }
}

export async function checkLocationPermission(): Promise<GeoLocationState['permission']> {
  if (isNativeAndroid()) {
    try {
      const status = await Geolocation.checkPermissions();
      if (status.location === 'granted' || status.coarseLocation === 'granted') {
        return 'granted';
      }
      if (status.location === 'denied') {
        return 'denied';
      }
      return 'prompt';
    } catch {
      return 'prompt';
    }
  }

  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return 'unavailable';
  }
  if ('permissions' in navigator) {
    try {
      const res = await navigator.permissions.query({ name: 'geolocation' });
      return res.state as GeoLocationState['permission'];
    } catch {
      return 'prompt';
    }
  }
  return 'prompt';
}

export async function getCurrentGeoPosition(): Promise<{
  ok: boolean;
  lat?: number;
  lng?: number;
  accuracy?: number;
  permission: GeoLocationState['permission'];
  error: string | null;
}> {
  if (isNativeAndroid()) {
    try {
      const perm = await Geolocation.requestPermissions();
      const granted =
        perm.location === 'granted' || perm.coarseLocation === 'granted';
      if (!granted) {
        return {
          ok: false,
          permission: 'denied',
          error: 'Location permission denied',
        };
      }
      const pos = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 8000,
        maximumAge: 30000,
      });
      return {
        ok: true,
        lat: pos.coords.latitude,
        lng: pos.coords.longitude,
        accuracy: pos.coords.accuracy,
        permission: 'granted',
        error: null,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      const denied = msg.includes('denied') || msg.includes('permission');
      const timedOut = msg.includes('timeout');
      return {
        ok: false,
        permission: denied ? 'denied' : 'prompt',
        error: denied
          ? 'Location permission denied'
          : timedOut
            ? 'GPS request timed out'
            : 'Location currently unavailable',
      };
    }
  }

  if (typeof navigator === 'undefined' || !('geolocation' in navigator)) {
    return {
      ok: false,
      permission: 'unavailable',
      error: 'Geolocation not supported',
    };
  }

  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          ok: true,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          permission: 'granted',
          error: null,
        });
      },
      (err) => {
        const denied = err.code === 1;
        const timedOut = err.code === 3;
        resolve({
          ok: false,
          permission: denied ? 'denied' : 'prompt',
          error: denied
            ? 'Location permission denied'
            : timedOut
              ? 'GPS request timed out'
              : 'Location currently unavailable',
        });
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 30000 }
    );
  });
}

export async function getNotificationPermissionStatus(): Promise<string> {
  if (isNativeAndroid()) {
    try {
      const status = await LocalNotifications.checkPermissions();
      return status.display;
    } catch {
      return 'prompt';
    }
  }
  if (typeof window !== 'undefined' && 'Notification' in window) {
    return Notification.permission;
  }
  return 'unavailable';
}

export async function requestNotificationPermission(): Promise<'granted' | 'denied' | 'unavailable'> {
  if (isNativeAndroid()) {
    try {
      const res = await LocalNotifications.requestPermissions();
      return res.display === 'granted' ? 'granted' : 'denied';
    } catch {
      return 'denied';
    }
  }
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unavailable';
  }
  try {
    const res = await Notification.requestPermission();
    return res === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

export async function scheduleSafeWalkAlarm(
  destination: string,
  endsAt: number
): Promise<boolean> {
  if (!isNativeAndroid()) return false;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') {
      const req = await LocalNotifications.requestPermissions();
      if (req.display !== 'granted') return false;
    }
    await LocalNotifications.cancel({
      notifications: [{ id: SAFE_WALK_NOTIFICATION_ID }],
    });
    await LocalNotifications.schedule({
      notifications: [
        {
          id: SAFE_WALK_NOTIFICATION_ID,
          title: 'PulseID Safe Walk Expired',
          body: `Check-in missed for ${destination}. Open PulseID to confirm safety or send SOS.`,
          schedule: {
            at: new Date(Math.max(Date.now() + 1000, endsAt)),
            allowWhileIdle: true,
          },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export async function cancelSafeWalkAlarm(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await LocalNotifications.cancel({
      notifications: [{ id: SAFE_WALK_NOTIFICATION_ID }],
    });
  } catch {
    // Ignore
  }
}

export async function exportDataUrlFile(options: {
  filename: string;
  dataUrl: string;
  title: string;
  text?: string;
}): Promise<boolean> {
  if (isNativeAndroid()) {
    try {
      const base64 = options.dataUrl.split(',')[1] ?? '';
      const saved = await Filesystem.writeFile({
        path: options.filename,
        data: base64,
        directory: Directory.Cache,
      });
      await Share.share({
        title: options.title,
        text: options.text,
        url: saved.uri,
        dialogTitle: options.title,
      });
      return true;
    } catch {
      return false;
    }
  }

  const a = document.createElement('a');
  a.href = options.dataUrl;
  a.download = options.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  return true;
}

export async function exportTextFile(options: {
  filename: string;
  content: string;
  mimeType: string;
  title: string;
}): Promise<boolean> {
  if (isNativeAndroid()) {
    try {
      const saved = await Filesystem.writeFile({
        path: options.filename,
        data: options.content,
        directory: Directory.Cache,
        encoding: Encoding.UTF8,
      });
      await Share.share({
        title: options.title,
        url: saved.uri,
        dialogTitle: options.title,
      });
      return true;
    } catch {
      return false;
    }
  }

  const blob = new Blob([options.content], { type: options.mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = options.filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return true;
}
