import { isNativeAndroid, triggerNativeHaptic } from './nativeBridge';

let hapticsEnabledPref = true;

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabledPref = enabled;
}

export function isHapticsSupported(): boolean {
  return (
    isNativeAndroid() ||
    (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function')
  );
}

export function triggerHaptic(
  pattern: number | number[] = 12,
  forceEmergency = false
): boolean {
  if (!forceEmergency && !hapticsEnabledPref) return false;
  try {
    if (isNativeAndroid()) {
      return triggerNativeHaptic(pattern);
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      return navigator.vibrate(pattern);
    }
    return false;
  } catch {
    return false;
  }
}
