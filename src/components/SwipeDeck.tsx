import React, { useEffect, useState } from 'react';
import { motion, useMotionValue, useTransform } from 'motion/react';
import type { AgentProfile, SwipeAction } from '../types/telesales.ts';
import {
  computeMatchBreakdown,
  firstName,
  GAP_LABELS,
  STRENGTH_LABELS,
} from '../lib/telesalesEngine.ts';
import { AgentAvatar } from './AgentAvatar.tsx';

interface SwipeDeckProps {
  me: AgentProfile | undefined;
  deck: AgentProfile[];
  canUndo: boolean;
  onSwipe: (targetId: string, action: SwipeAction) => void;
  onUndo: () => void;
}

export const SwipeDeck: React.FC<SwipeDeckProps> = ({
  me,
  deck,
  canUndo,
  onSwipe,
  onUndo,
}) => {
  const topCandidate = deck[0];
  const [exitingDir, setExitingDir] = useState<'like' | 'pass' | null>(null);

  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], [-16, 16]);
  const likeOpacity = useTransform(x, [45, 115], [0, 1]);
  const passOpacity = useTransform(x, [-115, -45], [1, 0]);

  useEffect(() => {
    x.set(0);
    setExitingDir(null);
  }, [topCandidate?.id, x]);

  const triggerSwipe = (action: SwipeAction) => {
    if (!topCandidate || exitingDir) return;
    setExitingDir(action);
    setTimeout(() => {
      onSwipe(topCandidate.id, action);
    }, 190);
  };

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (!topCandidate) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        triggerSwipe('like');
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        triggerSwipe('pass');
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  });

  if (!me) {
    return (
      <div className="text-center text-[var(--mut)] py-16 text-[16px]">
        Belum ada data agent.
      </div>
    );
  }

  if (!topCandidate) {
    return (
      <div className="flex flex-col items-center gap-6">
        <div className="text-center text-[var(--mut)] py-14 text-[16px] leading-relaxed">
          Stok gebetan di segmen <strong>{me.segment}</strong> abis ☕
          <br />
          Cek tab <strong>Jodoh Belajar</strong>, siapa tau ada yang nunggu 💌
        </div>
        <div className="flex gap-[22px] items-center">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Batalin"
            className="w-[50px] h-[50px] rounded-full border-2 border-[var(--bd)] bg-[var(--card)] text-[20px] text-[var(--mut)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            ↺
          </button>
        </div>
      </div>
    );
  }

  const breakdown = computeMatchBreakdown(me, topCandidate);
  const tag =
    topCandidate.role === 'mentor'
      ? STRENGTH_LABELS[topCandidate.strongest]
      : `Lagi Ngejar ${GAP_LABELS[topCandidate.weakest]}`;
  const whyText = breakdown.reasons.join(' · ');

  return (
    <div className="flex flex-col items-center gap-[26px] w-full">
      <motion.div
        key={topCandidate.id}
        style={{ x, rotate }}
        animate={
          exitingDir === 'like'
            ? { x: 520, opacity: 0, rotate: 16 }
            : exitingDir === 'pass'
              ? { x: -520, opacity: 0, rotate: -16 }
              : { x: 0, opacity: 1, rotate: 0 }
        }
        transition={{ duration: 0.2, ease: 'easeOut' }}
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.85}
        onDragEnd={(_event, info) => {
          if (info.offset.x > 110) {
            triggerSwipe('like');
          } else if (info.offset.x < -110) {
            triggerSwipe('pass');
          }
        }}
        className="w-full max-w-[440px] th-box th-shadow-card rounded-[28px] overflow-hidden select-none cursor-grab active:cursor-grabbing relative"
      >
        {/* Drag Stamps */}
        <motion.div
          style={{ opacity: likeOpacity }}
          className="pointer-events-none absolute top-[92px] left-6 z-10 fr font-bold text-[22px] px-3.5 py-1 border-[3px] border-[var(--g)] text-[var(--g)] rounded-[12px] bg-[var(--card)] -rotate-8"
        >
          JODOH 💚
        </motion.div>
        <motion.div
          style={{ opacity: passOpacity }}
          className="pointer-events-none absolute top-[92px] right-6 z-10 fr font-bold text-[22px] px-3.5 py-1 border-[3px] border-[var(--pink)] text-[var(--pink)] rounded-[12px] bg-[var(--card)] rotate-8"
        >
          BUKAN JODOH
        </motion.div>

        {/* Card Header */}
        <div className="bg-[var(--hd)] px-6 pt-[22px] pb-[26px] text-center border-b-2 border-[var(--bd)] grid gap-[18px] justify-items-center">
          <div className="flex justify-between items-center w-full gap-2">
            <span className="text-[12px] font-extrabold px-3 py-[5px] rounded-full border-2 border-[var(--bd)] bg-[var(--card)]">
              Tim {firstName(topCandidate.team)}
            </span>
            <span className="text-[12px] font-extrabold px-3 py-[5px] rounded-full border-2 border-[var(--bd)] bg-[var(--y)] text-[#1c1a3a] th-shadow-sm tabular-nums">
              ⚡ {breakdown.score}% Match
            </span>
          </div>

          <AgentAvatar name={topCandidate.name} size={104} />

          <span className="text-[12px] font-extrabold px-3 py-[5px] rounded-full border-2 border-[var(--bd)] bg-[var(--card)] text-[var(--g)]">
            {topCandidate.perf.koCount > 0
              ? `${topCandidate.perf.koCount} KO minggu ini`
              : topCandidate.streak > 0
                ? `🛡 ${topCandidate.streak} minggu 0 KO`
                : '0 KO minggu ini'}
          </span>
        </div>

        {/* Card Body */}
        <div className="px-7 pt-[26px] pb-[30px] text-center">
          <h2 className="text-[30px] leading-tight text-[var(--ink)]">{topCandidate.name}</h2>
          <p className="mt-1.5 text-[var(--mut)] text-[15px]">
            {tag} · {topCandidate.segment}
          </p>

          <div className="grid grid-cols-3 gap-3.5 mt-[26px] mb-[22px]">
            <div className="border-2 border-[var(--bd)] rounded-[16px] py-4 px-1 bg-[var(--t1)]">
              <b className="block fr text-[28px] leading-[1.1] text-[var(--pur)] tabular-nums">
                {topCandidate.perf.ptbPct}%
              </b>
              <small className="text-[12px] text-[var(--mut)] font-bold">Target PTB</small>
            </div>
            <div className="border-2 border-[var(--bd)] rounded-[16px] py-4 px-1 bg-[var(--t2)]">
              <b className="block fr text-[28px] leading-[1.1] text-[#00964d] tabular-nums">
                {topCandidate.perf.cairPct}%
              </b>
              <small className="text-[12px] text-[var(--mut)] font-bold">Pencairan</small>
            </div>
            <div className="border-2 border-[var(--bd)] rounded-[16px] py-4 px-1 bg-[var(--t3)]">
              <b
                className={`block fr text-[28px] leading-[1.1] tabular-nums ${
                  topCandidate.perf.koCount > 0 ? 'text-[var(--pink)]' : 'text-[#b45f00]'
                }`}
              >
                {topCandidate.perf.koCount}
              </b>
              <small className="text-[12px] text-[var(--mut)] font-bold">Jumlah KO</small>
            </div>
          </div>

          {whyText && (
            <div className="bg-[var(--ps)] rounded-[14px] px-4 py-3 text-[13px] font-bold text-[var(--ink)]">
              {whyText}
            </div>
          )}
        </div>
      </motion.div>

      {/* Action Buttons */}
      <div className="flex gap-[22px] items-center">
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          title="Batalin"
          aria-label="Batalkan swipe terakhir"
          className="w-[50px] h-[50px] rounded-full border-2 border-[var(--bd)] bg-[var(--card)] text-[20px] text-[var(--mut)] cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        >
          ↺
        </button>

        <button
          type="button"
          onClick={() => triggerSwipe('pass')}
          title="Lewati"
          aria-label="Lewati kandidat"
          className="w-[64px] h-[64px] rounded-full border-2 border-[var(--bd)] bg-[var(--card)] text-[26px] text-[var(--pink)] th-shadow-btn cursor-pointer"
        >
          ✕
        </button>

        <button
          type="button"
          onClick={() => triggerSwipe('like')}
          title="Jodoh belajar"
          aria-label="Jodoh belajar"
          className="w-[64px] h-[64px] rounded-full border-2 border-[var(--bd)] bg-[var(--g)] text-[26px] text-white th-shadow-btn cursor-pointer"
        >
          ♥
        </button>
      </div>

      <p className="text-[var(--mut)] text-[13px] text-center m-0">
        Geser kanan kalau cocok, geser kiri kalau belum jodoh · segmen {me.segment} ({deck.length} kandidat) · bisa pakai ← →
      </p>
    </div>
  );
};
