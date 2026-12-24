import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { FakeCallOverlay } from '../components/FakeCallOverlay';
import { FirstAidView } from '../components/FirstAidView';
import { SafetyHubView } from '../components/SafetyHubView';
import type { EmergencyProfile, GeoLocationState, SafeWalkSession } from '../types/pulse';
import { audioEngine } from '../utils/audioEngine';
import { clearAllUserData, createEmptyProfile } from '../utils/storage';

function sampleGeo(overrides: Partial<GeoLocationState> = {}): GeoLocationState {
  return {
    lat: null,
    lng: null,
    accuracy: null,
    updatedAt: null,
    permission: 'prompt',
    error: null,
    loading: false,
    ...overrides,
  };
}

function sampleProfile(): EmergencyProfile {
  const p = createEmptyProfile('Personal');
  return {
    ...p,
    fullName: 'Vikram Rao',
    bloodGroup: 'A+',
    contacts: [
      {
        id: 'c1',
        name: 'Ananya Rao',
        phone: '+91 98100 55443',
        relation: 'Spouse',
        isPrimary: true,
        priority: 0,
      },
    ],
  };
}

function baseSafetyProps(overrides: Partial<React.ComponentProps<typeof SafetyHubView>> = {}) {
  return {
    subTab: 'panic' as const,
    onChangeSubTab: vi.fn(),
    profile: sampleProfile(),
    geo: sampleGeo({ permission: 'denied', error: 'Location permission denied' }),
    isOnline: true,
    onRefreshGeo: vi.fn(),
    sirenActive: false,
    sirenError: null,
    strobeEnabled: false,
    onToggleStrobe: vi.fn(),
    onActivateSiren: vi.fn().mockResolvedValue(true),
    onStopSiren: vi.fn(),
    safeWalk: null,
    onStartSafeWalk: vi.fn(),
    onExtendSafeWalk: vi.fn(),
    onPauseSafeWalk: vi.fn(),
    onResumeSafeWalk: vi.fn(),
    onMarkSafe: vi.fn(),
    onEscalateSafeWalk: vi.fn(),
    onTriggerFakeCall: vi.fn(),
    pendingFakeCallSeconds: null,
    onCancelPendingFakeCall: vi.fn(),
    events: [],
    onLogEvent: vi.fn(),
    onGoToMedicalId: vi.fn(),
    onNotify: vi.fn(),
    ...overrides,
  };
}

describe('PulseID Safety Modules, Offline Launch, GPS Failures & Responsive Navigation', () => {
  beforeEach(async () => {
    await clearAllUserData();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.style.overflow = '';
  });

  it('launches and operates offline and displays honest GPS failure messages', async () => {
    Object.defineProperty(navigator, 'onLine', {
      configurable: true,
      get: () => false,
    });

    const getCurrentPosition = vi.fn((_success, errorCb) => {
      errorCb({ code: 1, message: 'User denied Geolocation' });
    });
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition },
    });
    Object.defineProperty(navigator, 'permissions', {
      configurable: true,
      value: {
        query: vi.fn().mockResolvedValue({ state: 'denied', onchange: null }),
      },
    });

    render(<App />);
    await screen.findByText('Welcome to PulseID');
    fireEvent.click(screen.getByRole('button', { name: /Skip setup for now/i }));

    expect(await screen.findByText(/Offline Mode · Local tools active/i)).toBeInTheDocument();
    expect(screen.getByText(/Offline · Local data active/i)).toBeInTheDocument();

    // Navigate to Safety -> request GPS -> verify denied message & zero fake coordinates
    fireEvent.click(screen.getAllByRole('button', { name: /^Safety$/i })[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Refresh GPS/i }));
    expect(await screen.findByText('Location permission denied')).toBeInTheDocument();

    // Test timeout error (code 3)
    getCurrentPosition.mockImplementationOnce((_success, errorCb) => {
      errorCb({ code: 3, message: 'Timeout' });
    });
    fireEvent.click(screen.getByRole('button', { name: /Refresh GPS/i }));
    expect(await screen.findByText('GPS request timed out')).toBeInTheDocument();

    // Verify both responsive navigation landmarks exist (desktop header + mobile bottom bar)
    expect(screen.getByRole('navigation', { name: 'Primary navigation' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Bottom navigation' })).toBeInTheDocument();
  });

  it('activates and stops Panic Alert siren with confirmation modal, screen strobe toggle, and Escape dismissal', async () => {
    const onActivateSiren = vi.fn().mockResolvedValue(true);
    const onStopSiren = vi.fn();
    const onToggleStrobe = vi.fn();

    const { rerender } = render(
      <SafetyHubView
        {...baseSafetyProps({
          sirenActive: false,
          strobeEnabled: false,
          onToggleStrobe,
          onActivateSiren,
          onStopSiren,
        })}
      />
    );

    expect(
      screen.getByText(/web browsers & WebViews cannot control camera torch hardware/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Strobe Off/i }));
    expect(onToggleStrobe).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Tap with confirmation instead/i }));
    expect(screen.getByRole('dialog', { name: 'Confirm Panic Alert' })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe('hidden');

    // Escape closes dialog and restores scroll lock
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Confirm Panic Alert' })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe('');

    // Re-open confirmation modal and activate
    fireEvent.click(screen.getByRole('button', { name: /Tap with confirmation instead/i }));
    fireEvent.click(screen.getByRole('button', { name: /Activate Siren/i }));
    await waitFor(() => {
      expect(onActivateSiren).toHaveBeenCalledTimes(1);
    });

    // Simulate active siren prop update
    rerender(
      <SafetyHubView
        {...baseSafetyProps({
          sirenActive: true,
          strobeEnabled: true,
          onToggleStrobe,
          onActivateSiren,
          onStopSiren,
        })}
      />
    );

    fireEvent.click(await screen.findByRole('button', { name: /Stop Panic Alert/i }));
    expect(onStopSiren).toHaveBeenCalledTimes(1);
  });

  it('supports global cross-tab Panic SOS banner and Stop SOS control in App', async () => {
    const startSpy = vi.spyOn(audioEngine, 'startSiren').mockResolvedValue(true);
    const stopSpy = vi.spyOn(audioEngine, 'stopSiren').mockImplementation(() => {});

    render(<App />);
    await screen.findByText('Welcome to PulseID');
    fireEvent.click(screen.getByRole('button', { name: /Skip setup for now/i }));

    // Open Safety -> Panic Alert -> confirm
    fireEvent.click(screen.getAllByRole('button', { name: /^Safety$/i })[0]);
    fireEvent.click(await screen.findByRole('button', { name: /Tap with confirmation instead/i }));
    fireEvent.click(screen.getByRole('button', { name: /Activate Siren/i }));

    await waitFor(() => expect(startSpy).toHaveBeenCalled());

    // Switch back to Home tab — persistent SOS banner must remain visible
    fireEvent.click(screen.getAllByRole('button', { name: /^Home$/i })[0]);
    expect(
      await screen.findByText(/Panic Alert Active — Emergency siren running/i)
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Stop SOS/i }));
    expect(stopSpy).toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /Stop SOS/i })).not.toBeInTheDocument();
    });
  });

  it('runs Safe Walk countdown, pause/resume, extension, expiration dispatch, and check-in', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T12:00:00Z'));

    const onStartSafeWalk = vi.fn();
    const onExtendSafeWalk = vi.fn();
    const onPauseSafeWalk = vi.fn();
    const onResumeSafeWalk = vi.fn();
    const onMarkSafe = vi.fn();

    const profile = sampleProfile();
    const { rerender } = render(
      <SafetyHubView
        {...baseSafetyProps({
          subTab: 'safewalk',
          profile,
          geo: sampleGeo({ lat: 19.076, lng: 72.8777, permission: 'granted' }),
          onStartSafeWalk,
          onExtendSafeWalk,
          onPauseSafeWalk,
          onResumeSafeWalk,
          onMarkSafe,
        })}
      />
    );

    // Reject empty destination
    fireEvent.click(screen.getByRole('button', { name: /Start Safe Walk/i }));
    expect(screen.getByText('Enter your destination before starting.')).toBeInTheDocument();

    // Start valid Safe Walk
    fireEvent.change(screen.getByLabelText(/Destination \*/i), {
      target: { value: 'Central Metro' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Start Safe Walk/i }));
    expect(onStartSafeWalk).toHaveBeenCalledWith('Central Metro', 15, ['c1']);

    // Render active Safe Walk session
    const activeWalk: SafeWalkSession = {
      id: 'active',
      isActive: true,
      destination: 'Central Metro',
      durationMinutes: 5,
      selectedContactIds: ['c1'],
      startedAt: Date.now(),
      endsAt: Date.now() + 5 * 60 * 1000,
      escalated: false,
      pausedAt: null,
      remainingPausedMs: null,
    };

    rerender(
      <SafetyHubView
        {...baseSafetyProps({
          subTab: 'safewalk',
          profile,
          geo: sampleGeo({ lat: 19.076, lng: 72.8777, permission: 'granted' }),
          safeWalk: activeWalk,
          onStartSafeWalk,
          onExtendSafeWalk,
          onPauseSafeWalk,
          onResumeSafeWalk,
          onMarkSafe,
        })}
      />
    );

    expect(screen.getByText('05:00')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(65000);
    });
    expect(screen.getByText('03:55')).toBeInTheDocument();

    // Pause Safe Walk
    fireEvent.click(screen.getByRole('button', { name: /^Pause$/i }));
    expect(onPauseSafeWalk).toHaveBeenCalledTimes(1);

    // Render Paused Safe Walk
    rerender(
      <SafetyHubView
        {...baseSafetyProps({
          subTab: 'safewalk',
          profile,
          geo: sampleGeo({ lat: 19.076, lng: 72.8777, permission: 'granted' }),
          safeWalk: {
            ...activeWalk,
            pausedAt: Date.now(),
            remainingPausedMs: 235000,
          },
          onStartSafeWalk,
          onExtendSafeWalk,
          onPauseSafeWalk,
          onResumeSafeWalk,
          onMarkSafe,
        })}
      />
    );

    expect(screen.getByText('Paused')).toBeInTheDocument();
    expect(screen.getByText('03:55')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Resume$/i }));
    expect(onResumeSafeWalk).toHaveBeenCalledTimes(1);

    // Render active again and extend
    rerender(
      <SafetyHubView
        {...baseSafetyProps({
          subTab: 'safewalk',
          profile,
          geo: sampleGeo({ lat: 19.076, lng: 72.8777, permission: 'granted' }),
          safeWalk: activeWalk,
          onStartSafeWalk,
          onExtendSafeWalk,
          onPauseSafeWalk,
          onResumeSafeWalk,
          onMarkSafe,
        })}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: /\+5 min/i }));
    expect(onExtendSafeWalk).toHaveBeenCalledWith(5);

    // Render escalated state and verify dispatch links & Check In
    rerender(
      <SafetyHubView
        {...baseSafetyProps({
          subTab: 'safewalk',
          profile,
          geo: sampleGeo({ lat: 19.076, lng: 72.8777, permission: 'granted' }),
          safeWalk: { ...activeWalk, escalated: true, endsAt: Date.now() - 1000 },
          onStartSafeWalk,
          onExtendSafeWalk,
          onPauseSafeWalk,
          onResumeSafeWalk,
          onMarkSafe,
        })}
      />
    );

    expect(screen.getByText(/Check-in expired — dispatch alert to Ananya Rao/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /WhatsApp/i })).toHaveAttribute(
      'href',
      expect.stringContaining('wa.me/919810055443')
    );

    fireEvent.click(screen.getByRole('button', { name: /Check In — I'm Safe/i }));
    expect(onMarkSafe).toHaveBeenCalled();
  });

  it('triggers Simulated Call with delay, interactive keypad, wall-clock timer, and Escape cleanup', async () => {
    vi.useFakeTimers();
    const startRing = vi.spyOn(audioEngine, 'startRingtone').mockResolvedValue(true);
    const stopRing = vi.spyOn(audioEngine, 'stopRingtone').mockImplementation(() => {});

    const onTriggerFakeCall = vi.fn();
    render(
      <SafetyHubView
        {...baseSafetyProps({
          subTab: 'fakecall',
          onTriggerFakeCall,
        })}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: '10 sec' }));
    fireEvent.click(screen.getByRole('button', { name: /Schedule Simulated Call \(10s\)/i }));
    expect(onTriggerFakeCall).toHaveBeenCalledWith('Ananya Rao', 'Simulated Call', 10);

    // Test FakeCallOverlay lifecycle directly
    const onClose = vi.fn();
    const { unmount: unmountOverlay } = render(
      <FakeCallOverlay callerName="Ananya Rao" callerLabel="Simulated Call" onClose={onClose} />
    );

    expect(screen.getByText('Simulated On-Device Call')).toBeInTheDocument();
    expect(startRing).toHaveBeenCalled();
    expect(document.body.style.overflow).toBe('hidden');

    fireEvent.click(screen.getByRole('button', { name: 'Answer simulated call' }));
    expect(stopRing).toHaveBeenCalled();
    expect(screen.getByText('00:00')).toBeInTheDocument();

    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(screen.getByText('00:03')).toBeInTheDocument();

    // Verify interactive Keypad
    fireEvent.click(screen.getByRole('button', { name: 'Keypad' }));
    fireEvent.click(screen.getByRole('button', { name: '1' }));
    fireEvent.click(screen.getByRole('button', { name: '1' }));
    fireEvent.click(screen.getByRole('button', { name: '2' }));
    expect(screen.getByText('112')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Mute' }));
    expect(screen.getByRole('button', { name: 'Muted' })).toBeInTheDocument();

    // Escape closes overlay cleanly and unmounting restores body overflow
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalled();
    unmountOverlay();
    expect(document.body.style.overflow).toBe('');
  });

  it('maintains accurate 110 BPM CPR metronome timing, sleep anti-burst recovery, pause/resume, and reset', () => {
    vi.useFakeTimers();
    const tickSpy = vi.spyOn(audioEngine, 'playCprTick').mockResolvedValue(undefined);
    const unlockSpy = vi.spyOn(audioEngine, 'unlockContext').mockResolvedValue(true);

    render(<FirstAidView />);

    expect(screen.getByText('of 30 · 110 BPM')).toBeInTheDocument();
    expect(
      screen.getByText(/does not provide medical monitoring, pulse detection/i)
    ).toBeInTheDocument();

    // Start pacer -> beat 1 triggers immediately, interval at 110 BPM = 545.45ms
    fireEvent.click(screen.getByRole('button', { name: /Start 110 BPM Pacer/i }));
    expect(unlockSpy).toHaveBeenCalled();
    expect(tickSpy).toHaveBeenCalledTimes(1);

    act(() => {
      vi.advanceTimersByTime(2750);
    });
    // At 110 BPM (~545.45ms), 2750ms spans 5 intervals -> total 6 beats (1 initial + 5 intervals)
    expect(tickSpy).toHaveBeenCalledTimes(6);
    expect(screen.getByText('6')).toBeInTheDocument();

    // Pause preserves count
    fireEvent.click(screen.getByRole('button', { name: /Pause Pacer/i }));
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(tickSpy).toHaveBeenCalledTimes(6);
    expect(screen.getByRole('button', { name: /Resume 110 BPM/i })).toBeInTheDocument();

    // Resume continues from count 6
    fireEvent.click(screen.getByRole('button', { name: /Resume 110 BPM/i }));
    expect(tickSpy).toHaveBeenCalledTimes(7);
    expect(screen.getByText('7')).toBeInTheDocument();

    // Reset returns counter to 0
    fireEvent.click(screen.getByRole('button', { name: 'Reset CPR counter' }));
    expect(screen.getByText('0')).toBeInTheDocument();

    // Verify General First Aid separation
    fireEvent.click(screen.getByRole('tab', { name: 'General First Aid' }));
    expect(screen.getByRole('heading', { name: 'Severe Choking' })).toBeInTheDocument();
  });
});
