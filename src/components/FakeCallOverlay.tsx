import React, { useEffect, useRef, useState } from 'react';
import { Grid3X3, Mic, MicOff, Phone, PhoneOff, Volume2, VolumeX } from 'lucide-react';
import { useDialogLifecycle } from '../hooks/useDialogLifecycle';
import { audioEngine } from '../utils/audioEngine';
import { triggerHaptic } from '../utils/haptics';

interface FakeCallOverlayProps {
  callerName: string;
  callerLabel: string;
  onClose: () => void;
}

export const FakeCallOverlay: React.FC<FakeCallOverlayProps> = ({
  callerName,
  callerLabel,
  onClose,
}) => {
  const [phase, setPhase] = useState<'ringing' | 'connected'>('ringing');
  const [seconds, setSeconds] = useState(0);
  const [muted, setMuted] = useState(false);
  const [speaker, setSpeaker] = useState(false);
  const [showKeypad, setShowKeypad] = useState(false);
  const [dialedDigits, setDialedDigits] = useState('');
  const connectedAtRef = useRef<number | null>(null);

  const handleEnd = () => {
    triggerHaptic(12);
    audioEngine.stopRingtone();
    onClose();
  };

  useDialogLifecycle(true, handleEnd);

  useEffect(() => {
    if (phase === 'ringing') {
      void audioEngine.startRingtone();
    } else {
      audioEngine.stopRingtone();
    }
    return () => {
      audioEngine.stopRingtone();
    };
  }, [phase]);

  // Drift-free wall-clock duration counter
  useEffect(() => {
    if (phase !== 'connected') return;
    connectedAtRef.current = Date.now();
    const updateElapsed = () => {
      if (connectedAtRef.current !== null) {
        setSeconds(Math.max(0, Math.floor((Date.now() - connectedAtRef.current) / 1000)));
      }
    };
    const id = window.setInterval(updateElapsed, 250);
    return () => clearInterval(id);
  }, [phase]);

  const handleAnswer = () => {
    triggerHaptic(15);
    audioEngine.stopRingtone();
    setPhase('connected');
  };

  const formatDuration = (total: number) => {
    const mins = Math.floor(total / 60);
    const secs = total % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const initials = (callerName || 'ID')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('');

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col justify-between bg-[#0B0D10] text-[#F5F5F2] px-6 py-10 pt-safe pb-safe select-none animate-screen-in"
      role="dialog"
      aria-modal="true"
      aria-label="Simulated incoming call"
    >
      {/* Honest quiet indicator */}
      <div className="text-center">
        <span className="text-[11px] font-medium tracking-[0.06em] text-[#69727E]">
          Simulated On-Device Call
        </span>
      </div>

      {/* Caller Identity */}
      <div className="flex flex-col items-center text-center -mt-4">
        <div className="relative flex items-center justify-center mb-5">
          {phase === 'ringing' && (
            <span
              className="absolute w-32 h-32 rounded-full border border-[#5487D8]/35 animate-call-ring"
              aria-hidden="true"
            />
          )}
          <div className="relative w-24 h-24 rounded-full bg-[#12161B] border border-white/10 flex items-center justify-center text-3xl font-display font-bold tracking-tight text-[#F5F5F2]">
            {initials || 'ID'}
          </div>
        </div>

        <h2 className="text-3xl font-display font-bold tracking-tight text-[#F5F5F2]">
          {callerName || 'Caller'}
        </h2>
        <p className="mt-2 text-sm text-[#9299A3] font-mono-num">
          {phase === 'ringing' ? callerLabel || 'Incoming call' : formatDuration(seconds)}
        </p>
        {dialedDigits && phase === 'connected' && (
          <p className="mt-2 text-xs font-mono-num text-[#69727E] tracking-widest">
            {dialedDigits}
          </p>
        )}
      </div>

      {/* Call Controls */}
      {phase === 'ringing' ? (
        <div className="w-full max-w-xs mx-auto flex items-center justify-between pb-6">
          <div className="flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={handleEnd}
              className="w-[70px] h-[70px] rounded-full bg-[#E54855] hover:opacity-95 active:scale-95 transition flex items-center justify-center text-white shadow-lg cursor-pointer"
              aria-label="Decline simulated call"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
            <span className="text-xs font-medium text-[#9299A3]">Decline</span>
          </div>

          <div className="flex flex-col items-center gap-3">
            <button
              type="button"
              onClick={handleAnswer}
              className="w-[70px] h-[70px] rounded-full bg-[#359B76] hover:opacity-95 active:scale-95 transition flex items-center justify-center text-white shadow-lg cursor-pointer"
              aria-label="Answer simulated call"
            >
              <Phone className="w-7 h-7" />
            </button>
            <span className="text-xs font-medium text-[#9299A3]">Answer</span>
          </div>
        </div>
      ) : (
        <div className="w-full max-w-sm mx-auto space-y-6 pb-4">
          {showKeypad && (
            <div className="grid grid-cols-3 gap-2.5 max-w-[240px] mx-auto">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((digit) => (
                <button
                  key={digit}
                  type="button"
                  onClick={() => {
                    triggerHaptic(8);
                    setDialedDigits((d) => (d + digit).slice(-12));
                  }}
                  className="h-12 rounded-xl bg-[#191E25] border border-white/10 text-[#F5F5F2] font-mono-num text-base font-semibold active:scale-95 transition cursor-pointer"
                >
                  {digit}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-3 gap-3.5 text-center">
            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                setMuted((m) => !m);
              }}
              className={`min-h-[68px] rounded-2xl border flex flex-col items-center justify-center gap-1.5 transition cursor-pointer ${
                muted
                  ? 'bg-[#F5F5F2] text-[#0B0D10] border-[#F5F5F2]'
                  : 'bg-[#12161B] text-[#F5F5F2] border-white/10 hover:bg-[#191E25]'
              }`}
            >
              {muted ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              <span className="text-xs font-medium">{muted ? 'Muted' : 'Mute'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                setShowKeypad((k) => !k);
              }}
              className={`min-h-[68px] rounded-2xl border flex flex-col items-center justify-center gap-1.5 transition cursor-pointer ${
                showKeypad
                  ? 'bg-[#F5F5F2] text-[#0B0D10] border-[#F5F5F2]'
                  : 'bg-[#12161B] text-[#F5F5F2] border-white/10 hover:bg-[#191E25]'
              }`}
            >
              <Grid3X3 className="w-5 h-5" />
              <span className="text-xs font-medium">Keypad</span>
            </button>

            <button
              type="button"
              onClick={() => {
                triggerHaptic(8);
                setSpeaker((s) => !s);
              }}
              className={`min-h-[68px] rounded-2xl border flex flex-col items-center justify-center gap-1.5 transition cursor-pointer ${
                speaker
                  ? 'bg-[#F5F5F2] text-[#0B0D10] border-[#F5F5F2]'
                  : 'bg-[#12161B] text-[#F5F5F2] border-white/10 hover:bg-[#191E25]'
              }`}
            >
              {speaker ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
              <span className="text-xs font-medium">Speaker</span>
            </button>
          </div>

          <div className="flex flex-col items-center">
            <button
              type="button"
              onClick={handleEnd}
              className="w-[70px] h-[70px] rounded-full bg-[#E54855] hover:opacity-95 active:scale-95 transition flex items-center justify-center text-white shadow-lg cursor-pointer"
              aria-label="End simulated call"
            >
              <PhoneOff className="w-7 h-7" />
            </button>
            <span className="mt-2.5 text-xs font-medium text-[#9299A3]">End Call</span>
          </div>
        </div>
      )}
    </div>
  );
};
