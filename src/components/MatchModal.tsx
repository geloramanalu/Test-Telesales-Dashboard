import React, { useEffect, useState } from 'react';
import type { AgentProfile, MatchRow } from '../types/telesales.ts';
import {
  firstName,
  getConflictingSlots,
  normalizeWeekKey,
} from '../lib/telesalesEngine.ts';
import { downloadMatchIcs } from '../lib/calendarIcs.ts';
import { AgentAvatar } from './AgentAvatar.tsx';

interface MatchModalProps {
  me: AgentProfile;
  partner: AgentProfile;
  quip: string;
  slots: string[];
  matches: MatchRow[];
  weekKey: string;
  month: string;
  onConfirmSlot: (mentorId: string, menteeId: string, slot: string) => Promise<boolean>;
  onClose: () => void;
  onOpenMatches: () => void;
}

export const MatchModal: React.FC<MatchModalProps> = ({
  me,
  partner,
  quip,
  slots,
  matches,
  weekKey,
  month,
  onConfirmSlot,
  onClose,
  onOpenMatches,
}) => {
  const mentor = me.role === 'mentor' ? me : partner;
  const mentee = me.role === 'mentor' ? partner : me;
  const currentMatch = matches.find(
    (m) =>
      normalizeWeekKey(m.week_start, month) === weekKey &&
      m.mentor === mentor.id &&
      m.mentee === mentee.id
  );
  const lockedSlot = currentMatch?.slot || '';
  const conflictingSlots = getConflictingSlots(me.id, partner.id, matches, weekKey, month);
  const availableSlots = slots.filter((s) => !conflictingSlots.has(s));

  const [selectedSlot, setSelectedSlot] = useState<string>(() => lockedSlot || availableSlots[0] || '');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (lockedSlot) {
      setSelectedSlot(lockedSlot);
    } else if (!selectedSlot || conflictingSlots.has(selectedSlot)) {
      setSelectedSlot(availableSlots[0] || '');
    }
  }, [lockedSlot, selectedSlot, conflictingSlots, availableSlots]);

  const handleConfirm = async (afterConfirm: () => void) => {
    if (submitting) return;
    if (lockedSlot || availableSlots.length === 0) {
      afterConfirm();
      return;
    }
    if (!selectedSlot) return;

    setSubmitting(true);
    try {
      const ok = await onConfirmSlot(mentor.id, mentee.id, selectedSlot);
      if (ok) {
        afterConfirm();
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-[rgba(20,19,42,0.65)] backdrop-blur-xs grid place-items-center z-30 p-5"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-[440px] max-w-full th-box th-shadow-mc rounded-[24px] p-8 text-center th-pop">
        <span className="inline-block text-[12px] font-extrabold px-3 py-[5px] rounded-full border-2 border-[var(--bd)] bg-[var(--y)] text-[#1c1a3a] th-shadow-sm">
          💍 RESMI BERJODOH
        </span>
        <h2 className="text-[30px] mt-4 mb-2 text-[var(--ink)]">It’s a match! 💘</h2>
        <p className="mb-[22px] text-[var(--mut)] text-[15px]">
          {quip.replace('{n}', firstName(partner.name))}
        </p>

        <div className="flex justify-center items-center gap-3.5 mb-[26px]">
          <AgentAvatar name={me.name} size={92} />
          <div className="w-11 h-11 rounded-full bg-[var(--pink)] border-2 border-[var(--bd)] grid place-items-center text-white text-[20px]">
            ♥
          </div>
          <AgentAvatar name={partner.name} size={92} />
        </div>

        <p className="text-[12px] font-extrabold text-[var(--mut)] tracking-[0.04em] mb-2">
          PILIH JAM KENCAN PERTAMA (15 MENIT, NGGAK USAH DANDAN)
        </p>
        <p className="text-[11px] text-[var(--mut)] mb-3">
          {lockedSlot
            ? 'Jadwal sudah terkunci dan tidak bisa diubah lagi.'
            : 'Pilih sekali di sini — jadwal otomatis terkunci & tidak bisa diubah di akhir.'}
        </p>

        <div className="flex flex-wrap justify-center gap-2.5 mb-6">
          {slots.map((slot) => {
            const isSelected = (lockedSlot || selectedSlot) === slot;
            const isConflict = conflictingSlots.has(slot);
            const isLockedOther = Boolean(lockedSlot && lockedSlot !== slot);
            return (
              <button
                key={slot}
                type="button"
                disabled={(isConflict && !isSelected) || isLockedOther || submitting}
                onClick={() => setSelectedSlot(slot)}
                className={`text-[14px] font-bold px-[18px] py-[9px] rounded-full border-2 border-[var(--bd)] cursor-pointer disabled:cursor-not-allowed ${
                  isSelected
                    ? 'bg-[var(--y)] text-[#1c1a3a]'
                    : isConflict || isLockedOther
                      ? 'bg-[var(--card)] text-[var(--mut)] opacity-45 line-through'
                      : 'bg-[var(--card)] text-[var(--ink)]'
                }`}
              >
                {slot}
              </button>
            );
          })}
        </div>

        <div className="flex gap-3.5">
          <button
            type="button"
            disabled={submitting || (!lockedSlot && availableSlots.length > 0 && !selectedSlot)}
            onClick={() => void handleConfirm(onClose)}
            className="flex-1 font-extrabold text-[15px] p-3.5 rounded-[14px] border-2 border-[var(--bd)] bg-[var(--card)] text-[var(--ink)] th-shadow-btn cursor-pointer disabled:opacity-50"
          >
            Cari Jodoh Lagi 😏
          </button>
          <button
            type="button"
            disabled={submitting || (!lockedSlot && availableSlots.length > 0 && !selectedSlot)}
            onClick={() => void handleConfirm(onOpenMatches)}
            className="flex-1 font-extrabold text-[15px] p-3.5 rounded-[14px] border-2 border-[var(--bd)] bg-[var(--g)] text-[#052e18] th-shadow-btn cursor-pointer disabled:opacity-50"
          >
            Lanjut Kencan 💌
          </button>
        </div>

        {(lockedSlot || selectedSlot) && (
          <button
            type="button"
            disabled={submitting}
            onClick={() =>
              void handleConfirm(() => {
                const slotToSave = lockedSlot || selectedSlot;
                if (slotToSave) {
                  downloadMatchIcs({
                    weekKey,
                    month,
                    slot: slotToSave,
                    mentorName: mentor.name,
                    menteeName: mentee.name,
                    segment: me.segment,
                    focusGap: mentee.weakest,
                  });
                }
              })
            }
            className="mt-3 w-full font-extrabold text-[13px] py-2.5 px-4 rounded-[12px] border-2 border-[var(--bd)] bg-[var(--card)] text-[var(--ink)] th-shadow-sm cursor-pointer hover:bg-[var(--t2)] transition-colors disabled:opacity-50"
          >
            📅 {lockedSlot ? 'Download .ics Kalender' : 'Kunci Jadwal & Download .ics'}
          </button>
        )}
      </div>
    </div>
  );
};
