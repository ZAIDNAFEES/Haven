import { triggerHaptic } from './haptics';

interface RingNodeGroup {
  osc1: OscillatorNode;
  osc2: OscillatorNode;
  gain: GainNode;
}

class EmergencyAudioEngine {
  private ctx: AudioContext | null = null;
  private sirenInterval: number | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenActive = false;
  private sirenToken = 0;
  private ringtoneInterval: number | null = null;
  private ringtoneActive = false;
  private ringtoneToken = 0;
  private ringMasterGain: GainNode | null = null;
  private activeRingNodes: RingNodeGroup[] = [];
  private audioEnabled = true;
  private lastError: string | null = null;

  public setAudioEnabled(enabled: boolean): void {
    this.audioEnabled = enabled;
    if (!enabled) {
      this.stopRingtone();
    }
  }

  public isAudioSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean(
      window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    );
  }

  public isSirenActive(): boolean {
    return this.sirenActive;
  }

  public isRingtoneActive(): boolean {
    return this.ringtoneActive;
  }

  public getContextState(): string {
    return this.ctx?.state ?? (this.isAudioSupported() ? 'ready' : 'unsupported');
  }

  public getLastError(): string | null {
    return this.lastError;
  }

  public async unlockContext(): Promise<boolean> {
    const ctx = await this.ensureContext();
    return Boolean(ctx);
  }

  private async ensureContext(): Promise<AudioContext | null> {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      this.lastError = 'Web Audio API is unavailable in this browser.';
      return null;
    }

    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') {
        await this.ctx.resume();
      }
      this.lastError = null;
      return this.ctx;
    } catch {
      this.lastError = 'Audio playback was blocked or interrupted by the system.';
      return null;
    }
  }

  private clearSirenNodes(): void {
    this.sirenActive = false;
    if (this.sirenInterval !== null) {
      clearInterval(this.sirenInterval);
      this.sirenInterval = null;
    }
    if (this.sirenOsc) {
      try {
        this.sirenOsc.stop();
        this.sirenOsc.disconnect();
      } catch {
        // Already stopped
      }
      this.sirenOsc = null;
    }
    if (this.sirenGain) {
      try {
        this.sirenGain.disconnect();
      } catch {
        // Ignore
      }
      this.sirenGain = null;
    }
  }

  public async startSiren(forceEmergency = true): Promise<boolean> {
    const token = ++this.sirenToken;
    this.clearSirenNodes();
    if (!forceEmergency && !this.audioEnabled) return false;
    const ctx = await this.ensureContext();
    if (!ctx || token !== this.sirenToken) return false;

    this.clearSirenNodes();

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      gain.gain.setValueAtTime(0.32, ctx.currentTime);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();

      this.sirenOsc = osc;
      this.sirenGain = gain;
      this.sirenActive = true;

      let high = true;
      const sweep = () => {
        if (
          token !== this.sirenToken ||
          !this.ctx ||
          !this.sirenOsc ||
          !this.sirenActive
        ) {
          return;
        }
        if (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') {
          void this.ctx.resume().catch(() => {});
        }
        const now = this.ctx.currentTime;
        const targetFreq = high ? 1480 : 780;
        this.sirenOsc.frequency.exponentialRampToValueAtTime(targetFreq, now + 0.22);
        high = !high;
        triggerHaptic([180, 70], true);
      };

      sweep();
      this.sirenInterval = window.setInterval(sweep, 260);
      return true;
    } catch {
      this.lastError = 'Could not start emergency siren audio.';
      this.stopSiren();
      return false;
    }
  }

  public stopSiren(): void {
    this.sirenToken += 1;
    this.clearSirenNodes();
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(0);
      } catch {
        // Ignore
      }
    }
  }

  private clearRingtoneNodes(): void {
    this.ringtoneActive = false;
    if (this.ringtoneInterval !== null) {
      clearInterval(this.ringtoneInterval);
      this.ringtoneInterval = null;
    }
    if (this.ringMasterGain) {
      try {
        if (this.ctx) {
          this.ringMasterGain.gain.setValueAtTime(0, this.ctx.currentTime);
        }
        this.ringMasterGain.disconnect();
      } catch {
        // Ignore
      }
      this.ringMasterGain = null;
    }
    const nodes = [...this.activeRingNodes];
    this.activeRingNodes = [];
    nodes.forEach(({ osc1, osc2, gain }) => {
      try {
        osc1.onended = null;
        osc1.stop();
      } catch {
        // Already stopped
      }
      try {
        osc2.stop();
      } catch {
        // Already stopped
      }
      try {
        osc1.disconnect();
        osc2.disconnect();
        gain.disconnect();
      } catch {
        // Already disconnected
      }
    });
  }

  public async startRingtone(): Promise<boolean> {
    const token = ++this.ringtoneToken;
    this.clearRingtoneNodes();
    if (!this.audioEnabled) {
      triggerHaptic([400, 150, 400]);
      return false;
    }
    const ctx = await this.ensureContext();
    if (!ctx || token !== this.ringtoneToken || !this.audioEnabled) {
      return false;
    }

    this.clearRingtoneNodes();
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(1, ctx.currentTime);
    masterGain.connect(ctx.destination);
    this.ringMasterGain = masterGain;
    this.ringtoneActive = true;

    const playRingBurst = () => {
      if (
        token !== this.ringtoneToken ||
        !this.ringtoneActive ||
        !this.ctx ||
        !this.ringMasterGain ||
        !this.audioEnabled
      ) {
        if (this.ringtoneInterval !== null && token !== this.ringtoneToken) {
          clearInterval(this.ringtoneInterval);
          this.ringtoneInterval = null;
        }
        return;
      }
      if (this.ctx.state === 'suspended' || (this.ctx.state as string) === 'interrupted') {
        void this.ctx.resume().catch(() => {});
      }

      const scheduleTone = (startOffset: number, duration: number) => {
        if (!this.ctx || !this.ringMasterGain || !this.ringtoneActive) return;
        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc1.type = 'sine';
        osc2.type = 'sine';
        osc1.frequency.setValueAtTime(440, this.ctx.currentTime + startOffset);
        osc2.frequency.setValueAtTime(480, this.ctx.currentTime + startOffset);
        gain.gain.setValueAtTime(0.001, this.ctx.currentTime + startOffset);
        gain.gain.linearRampToValueAtTime(0.18, this.ctx.currentTime + startOffset + 0.04);
        gain.gain.setValueAtTime(0.18, this.ctx.currentTime + startOffset + duration - 0.05);
        gain.gain.linearRampToValueAtTime(0.001, this.ctx.currentTime + startOffset + duration);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(this.ringMasterGain);

        const group: RingNodeGroup = { osc1, osc2, gain };
        this.activeRingNodes.push(group);

        osc1.onended = () => {
          try {
            osc1.disconnect();
            osc2.disconnect();
            gain.disconnect();
          } catch {
            // Already disconnected
          }
          this.activeRingNodes = this.activeRingNodes.filter((item) => item !== group);
        };

        osc1.start(this.ctx.currentTime + startOffset);
        osc2.start(this.ctx.currentTime + startOffset);
        osc1.stop(this.ctx.currentTime + startOffset + duration);
        osc2.stop(this.ctx.currentTime + startOffset + duration);
      };

      scheduleTone(0, 0.42);
      scheduleTone(0.55, 0.42);
      triggerHaptic([400, 150, 400]);
    };

    playRingBurst();
    this.ringtoneInterval = window.setInterval(playRingBurst, 2600);
    return true;
  }

  public stopRingtone(): void {
    this.ringtoneToken += 1;
    this.clearRingtoneNodes();
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(0);
      } catch {
        // Ignore
      }
    }
  }

  public dispose(): void {
    this.stopSiren();
    this.stopRingtone();
    if (this.ctx && this.ctx.state !== 'closed' && typeof this.ctx.close === 'function') {
      try {
        void this.ctx.close();
      } catch {
        // Ignore
      }
    }
    this.ctx = null;
  }

  public async playCprTick(isThirtyCycleEnd: boolean): Promise<void> {
    triggerHaptic(isThirtyCycleEnd ? 65 : 22);
    if (!this.audioEnabled) return;
    const ctx = await this.ensureContext();
    if (!ctx) return;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isThirtyCycleEnd ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(isThirtyCycleEnd ? 1120 : 760, ctx.currentTime);
      gain.gain.setValueAtTime(0.24, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.065);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {
          // Ignore
        }
      };
      osc.start();
      osc.stop(ctx.currentTime + 0.07);
    } catch {
      // Ignore transient audio interruption
    }
  }

  public async playSafeWalkChime(): Promise<void> {
    if (!this.audioEnabled) return;
    const ctx = await this.ensureContext();
    if (!ctx) return;
    try {
      [880, 1046.5, 1318.5].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const t = ctx.currentTime + idx * 0.16;
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.2, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.onended = () => {
          try {
            osc.disconnect();
            gain.disconnect();
          } catch {
            // Ignore
          }
        };
        osc.start(t);
        osc.stop(t + 0.3);
      });
    } catch {
      // Ignore
    }
  }
}

export const audioEngine = new EmergencyAudioEngine();
