import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, HeartPulse, Pause, Phone, Play, RotateCcw } from 'lucide-react';
import { audioEngine } from '../utils/audioEngine';
import { triggerHaptic } from '../utils/haptics';

type GuideCategory = 'cpr' | 'firstaid';
type FirstAidTopicId = 'choking' | 'bleeding' | 'stroke' | 'burns';

interface PlaybookGuide {
  id: FirstAidTopicId;
  title: string;
  urgency: string;
  steps: { heading: string; detail: string }[];
}

const CPR_STEPS = [
  {
    heading: '1. Confirm unresponsiveness & call 112',
    detail:
      'Tap shoulders and shout. If unresponsive and not breathing normally (or only gasping), call 112 (India/EU) or local emergency services on speakerphone and send someone for an AED.',
  },
  {
    heading: '2. Hand placement on center of chest',
    detail:
      'Place the heel of one hand on the lower half of the breastbone (center of chest), place your other hand on top, interlock fingers, and lock your elbows.',
  },
  {
    heading: '3. Compress hard and fast at 100–120 BPM',
    detail:
      'Push down 5–6 cm (2–2.4 inches) and allow full chest recoil after every compression. Match the 110 BPM pacer.',
  },
  {
    heading: '4. Continue until help or AED arrives',
    detail:
      'If trained in rescue breathing, deliver 2 breaths after every 30 compressions. Otherwise perform uninterrupted hands-only compressions.',
  },
];

const FIRST_AID_GUIDES: PlaybookGuide[] = [
  {
    id: 'choking',
    title: 'Severe Choking',
    urgency: 'Person cannot cough, speak, or breathe',
    steps: [
      {
        heading: '1. Give 5 firm back blows',
        detail:
          'Lean the person forward at the waist. Deliver 5 sharp blows between the shoulder blades using the heel of your hand.',
      },
      {
        heading: '2. Deliver 5 abdominal thrusts',
        detail:
          'Stand behind them, place a fist just above the navel, grasp it with your other hand, and pull sharply inward and upward.',
      },
      {
        heading: '3. Alternate 5 blows & 5 thrusts',
        detail:
          'Repeat until the airway clears. If the person becomes unresponsive, lower them gently to the floor, call 112, and begin CPR.',
      },
    ],
  },
  {
    id: 'bleeding',
    title: 'Severe Bleeding',
    urgency: 'Heavy, pulsing, or soaking blood loss',
    steps: [
      {
        heading: '1. Apply continuous direct pressure',
        detail:
          'Press firmly directly over the wound using clean gauze, cloth, or gloved hands. Maintain uninterrupted pressure.',
      },
      {
        heading: '2. Layer new dressing without lifting',
        detail:
          'If blood soaks through, place fresh cloth directly on top and press harder. Removing the base layer disrupts clotting.',
      },
      {
        heading: '3. Use a tourniquet only for severe limb hemorrhage',
        detail:
          'If bleeding from an arm or leg remains life-threatening, apply a wide band 5–8 cm above the wound (never over a joint), tighten until bleeding stops, and note the exact time.',
      },
    ],
  },
  {
    id: 'stroke',
    title: 'Stroke (F.A.S.T.) & Anaphylaxis',
    urgency: 'Sudden droop, slurred speech, or airway swelling',
    steps: [
      {
        heading: '1. Run the F.A.S.T. stroke check',
        detail:
          'Face drooping on one side? Arm drifting downward when raised? Speech slurred or confused? Call 112 immediately.',
      },
      {
        heading: '2. Note exact symptom onset time',
        detail:
          'Emergency doctors rely on the exact minute symptoms started to determine time-critical stroke treatment.',
      },
      {
        heading: '3. For severe allergic shock (Anaphylaxis)',
        detail:
          'Check their Medical ID for an epinephrine auto-injector. Inject into the outer mid-thigh, keep them lying flat with legs raised unless breathing is difficult.',
      },
    ],
  },
  {
    id: 'burns',
    title: 'Burns & Heatstroke',
    urgency: 'Thermal injury or high-heat collapse',
    steps: [
      {
        heading: '1. Cool thermal burns with running water',
        detail:
          'Hold the burned area under cool (not ice-cold) running water for 20 minutes. Remove tight rings or watches before swelling begins.',
      },
      {
        heading: '2. Do not apply ice, butter, or toothpaste',
        detail:
          'Cover loosely with clean cling film or sterile non-fluffy dressing. Never burst blisters.',
      },
      {
        heading: '3. Heatstroke cooling',
        detail:
          'Move to shade, loosen clothing, apply cool wet cloths to neck, armpits, and groin, and call 112 if confused or vomiting.',
      },
    ],
  },
];

export const FirstAidView: React.FC = () => {
  const [category, setCategory] = useState<GuideCategory>('cpr');
  const [selectedTopic, setSelectedTopic] = useState<FirstAidTopicId>('choking');
  const [bpm, setBpm] = useState<100 | 110 | 120>(110);
  const [metronomeOn, setMetronomeOn] = useState(false);
  const [beatCount, setBeatCount] = useState(0);
  const [beatFlash, setBeatFlash] = useState(false);

  const beatCountRef = useRef(0);
  beatCountRef.current = beatCount;

  // Drift-compensated, anti-burst metronome scheduler
  useEffect(() => {
    if (!metronomeOn) {
      setBeatFlash(false);
      return;
    }

    const intervalMs = 60000 / bpm;
    let nextExpected = performance.now();
    let timerId: number | null = null;
    let flashTimerId: number | null = null;
    let active = true;

    const stepBeat = () => {
      if (!active) return;
      const now = performance.now();
      // Re-anchor if app was suspended/backgrounded so it doesn't fire catch-up bursts
      if (now - nextExpected > intervalMs * 1.5) {
        nextExpected = now;
      }

      const nextCount = beatCountRef.current + 1;
      beatCountRef.current = nextCount;
      setBeatCount(nextCount);
      setBeatFlash(true);
      void audioEngine.playCprTick(nextCount % 30 === 0);

      if (flashTimerId !== null) clearTimeout(flashTimerId);
      flashTimerId = window.setTimeout(() => {
        if (active) setBeatFlash(false);
      }, 140);

      nextExpected += intervalMs;
      const delay = Math.max(10, nextExpected - performance.now());
      timerId = window.setTimeout(stepBeat, delay);
    };

    stepBeat();

    return () => {
      active = false;
      if (timerId !== null) clearTimeout(timerId);
      if (flashTimerId !== null) clearTimeout(flashTimerId);
    };
  }, [metronomeOn, bpm]);

  const activeGuide =
    FIRST_AID_GUIDES.find((g) => g.id === selectedTopic) ?? FIRST_AID_GUIDES[0];
  const cycleCount = beatCount === 0 ? 0 : ((beatCount - 1) % 30) + 1;

  return (
    <div className="space-y-5 animate-screen-in">
      <div className="rounded-2xl surface-card border border-[var(--accent-emergency)]/35 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <AlertCircle className="w-5 h-5 text-[var(--accent-emergency)] shrink-0 mt-0.5" />
          <div className="text-xs sm:text-sm text-[var(--text-primary)]">
            <strong className="font-semibold">Call emergency services immediately</strong>{' '}
            <span className="text-[var(--text-secondary)]">
              before starting care — dial 112 in India / EU, 911 in US, or 999 in UK.
            </span>
          </div>
        </div>
        <a
          href="tel:112"
          onClick={() => triggerHaptic(15)}
          className="btn-emergency min-h-[42px] px-4 text-xs shrink-0"
        >
          <Phone className="w-3.5 h-3.5" />
          <span>Call 112</span>
        </a>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-display font-bold tracking-tight text-[var(--text-primary)]">
            First Aid &amp; CPR
          </h1>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            Offline reference — does not replace professional emergency response or certified medical training
          </p>
        </div>

        <div
          className="inline-flex items-center p-1 rounded-xl bg-[var(--bg-card)] border border-[var(--border-subtle)]"
          role="tablist"
          aria-label="First aid category"
        >
          <button
            type="button"
            role="tab"
            aria-selected={category === 'cpr'}
            onClick={() => {
              triggerHaptic(8);
              setCategory('cpr');
            }}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              category === 'cpr'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            CPR &amp; Metronome
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={category === 'firstaid'}
            onClick={() => {
              triggerHaptic(8);
              setCategory('firstaid');
            }}
            className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer whitespace-nowrap ${
              category === 'firstaid'
                ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            General First Aid
          </button>
        </div>
      </div>

      {category === 'cpr' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <section className="lg:col-span-5 rounded-2xl surface-card p-6 space-y-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <HeartPulse className="w-5 h-5 text-[var(--accent-emergency)]" />
                <h2 className="text-lg font-display font-bold text-[var(--text-primary)]">
                  CPR Rhythm Pacer
                </h2>
              </div>
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-elevated)]">
                {([100, 110, 120] as const).map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => {
                      triggerHaptic(6);
                      setBpm(rate);
                    }}
                    className={`min-h-[32px] px-2.5 rounded-md text-[11px] font-mono-num font-semibold transition cursor-pointer ${
                      bpm === rate
                        ? 'bg-[var(--bg-card)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {rate}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col items-center py-2 space-y-4">
              <div
                className={`w-44 h-44 rounded-full border-4 flex flex-col items-center justify-center transition-transform duration-100 select-none ${
                  beatFlash
                    ? 'scale-105 border-[var(--accent-emergency)] bg-[var(--accent-emergency)] text-white'
                    : 'scale-100 border-[var(--border-strong)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                }`}
              >
                <span className="text-[11px] font-medium opacity-75">
                  {metronomeOn ? 'Push on beat' : beatCount > 0 ? 'Paused' : 'Ready'}
                </span>
                <span className="text-5xl font-mono-num font-bold tracking-tight mt-0.5">
                  {cycleCount}
                </span>
                <span className="text-xs font-mono-num opacity-75 mt-1">
                  of 30 · {bpm} BPM
                </span>
              </div>

              {beatCount > 0 && cycleCount === 30 && (
                <p className="text-xs font-semibold text-[var(--accent-warning)] text-center">
                  30 compressions reached — deliver 2 breaths if trained, or continue compressions
                </p>
              )}
            </div>

            <div className="grid grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(12);
                  void audioEngine.unlockContext();
                  setMetronomeOn((on) => !on);
                }}
                className={`col-span-3 min-h-[50px] rounded-xl font-semibold text-sm flex items-center justify-center gap-2 active:scale-[0.98] transition cursor-pointer ${
                  metronomeOn
                    ? 'bg-[var(--text-primary)] text-[var(--bg-main)]'
                    : 'bg-[var(--accent-emergency)] text-white'
                }`}
              >
                {metronomeOn ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>
                  {metronomeOn
                    ? 'Pause Pacer'
                    : beatCount > 0
                      ? `Resume ${bpm} BPM`
                      : `Start ${bpm} BPM Pacer`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setMetronomeOn(false);
                  setBeatCount(0);
                }}
                className="col-span-1 btn-secondary min-h-[50px] px-0"
                aria-label="Reset CPR counter"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>

            <p className="text-[11px] text-[var(--text-muted)] text-center leading-relaxed">
              Timing cue only — does not provide medical monitoring, pulse detection, or replace certified CPR training.
            </p>
          </section>

          <section className="lg:col-span-7 rounded-2xl surface-card p-6 space-y-4">
            <div>
              <span className="text-xs font-semibold text-[var(--accent-emergency)]">
                Cardiac Arrest Guidance
              </span>
              <h2 className="text-xl font-display font-bold text-[var(--text-primary)] mt-0.5">
                Adult Hands-Only &amp; Standard CPR
              </h2>
            </div>

            <ol className="divide-y divide-[var(--border-subtle)]">
              {CPR_STEPS.map((step) => (
                <li key={step.heading} className="py-3.5 first:pt-1 last:pb-0">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {step.heading}
                  </h3>
                  <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                    {step.detail}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {FIRST_AID_GUIDES.map((guide) => (
              <button
                key={guide.id}
                type="button"
                onClick={() => {
                  triggerHaptic(8);
                  setSelectedTopic(guide.id);
                }}
                className={`min-h-[54px] px-3.5 py-2.5 rounded-xl border text-left transition cursor-pointer ${
                  selectedTopic === guide.id
                    ? 'bg-[var(--text-primary)] text-[var(--bg-main)] border-transparent'
                    : 'bg-[var(--bg-card)] border-[var(--border-subtle)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
                }`}
              >
                <div className="text-xs font-semibold truncate">{guide.title}</div>
                <div
                  className={`text-[11px] truncate mt-0.5 ${
                    selectedTopic === guide.id
                      ? 'opacity-75'
                      : 'text-[var(--text-secondary)]'
                  }`}
                >
                  First Aid Protocol
                </div>
              </button>
            ))}
          </div>

          <section className="rounded-2xl surface-card p-6 space-y-4">
            <div>
              <span className="text-xs font-semibold text-[var(--accent-warning)]">
                General First-Aid Instructions
              </span>
              <h2 className="text-xl font-display font-bold text-[var(--text-primary)] mt-0.5">
                {activeGuide.title}
              </h2>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                When to act: {activeGuide.urgency}
              </p>
            </div>

            <ol className="divide-y divide-[var(--border-subtle)]">
              {activeGuide.steps.map((step) => (
                <li key={step.heading} className="py-3.5 first:pt-1 last:pb-0">
                  <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                    {step.heading}
                  </h3>
                  <p className="mt-1 text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                    {step.detail}
                  </p>
                </li>
              ))}
            </ol>
          </section>
        </div>
      )}
    </div>
  );
};
