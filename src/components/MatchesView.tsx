import React, { useEffect, useState } from 'react';
import type { AgentProfile, FeedbackRow, MatchRow, MissionRow } from '../types/telesales.ts';
import {
  firstName,
  getCoachingPlan,
  getConflictingSlots,
  makePairKey,
  normalizeWeekKey,
} from '../lib/telesalesEngine.ts';
import { downloadMatchIcs } from '../lib/calendarIcs.ts';
import { AgentAvatar } from './AgentAvatar.tsx';

interface MatchesViewProps {
  me: AgentProfile | undefined;
  mutualMatches: AgentProfile[];
  matches: MatchRow[];
  missions: MissionRow[];
  feedbacks: FeedbackRow[];
  slots: string[];
  weekKey: string;
  month: string;
  sheetConfigured: boolean;
  onOpenSheetModal: () => void;
  onConfirmSlot: (mentorId: string, menteeId: string, slot: string) => Promise<boolean>;
  onToggleMission: (pairKey: string, missionIdx: number, nextDone: boolean) => void;
  onSaveFeedback: (mentorId: string, menteeId: string, slot: string, feedback: string) => Promise<boolean>;
}

interface MentorFeedbackBoxProps {
  isMentor: boolean;
  mentorName: string;
  slot: string;
  savedRecord: FeedbackRow | undefined;
  onSave: (text: string) => Promise<boolean>;
}

const MentorFeedbackBox: React.FC<MentorFeedbackBoxProps> = ({
  isMentor,
  mentorName,
  slot,
  savedRecord,
  onSave,
}) => {
  const [draft, setDraft] = useState(savedRecord?.feedback || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setDraft(savedRecord?.feedback || '');
  }, [savedRecord?.feedback]);

  const isDirty = draft.trim() !== (savedRecord?.feedback || '').trim();
  const savedTime = savedRecord?.updated_at
    ? new Date(savedRecord.updated_at).toLocaleTimeString('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
      })
    : null;

  if (!isMentor) {
    return (
      <div className="mt-5 pt-5 border-t-2 border-dashed border-[var(--bd)]/30">
        <p className="text-[12px] font-extrabold text-[var(--mut)] tracking-[0.04em] mb-2">
          FEEDBACK MENTOR ({firstName(mentorName).toUpperCase()})
        </p>
        {savedRecord?.feedback ? (
          <div className="bg-[var(--ps)] border-2 border-[var(--bd)] rounded-[16px] p-4 text-[14px] leading-relaxed text-[var(--ink)]">
            <p className="whitespace-pre-wrap m-0">{savedRecord.feedback}</p>
            {savedTime && (
              <div className="mt-2 text-[11px] font-bold text-[var(--mut)]">
                Disimpan pukul {savedTime} {slot ? `· Sesi ${slot}` : ''}
              </div>
            )}
          </div>
        ) : (
          <div className="bg-[var(--card)] border-2 border-dashed border-[var(--bd)]/40 rounded-[16px] px-4 py-3 text-[13px] text-[var(--mut)]">
            Belum ada feedback dari {firstName(mentorName)} untuk sesi minggu ini.
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mt-5 pt-5 border-t-2 border-dashed border-[var(--bd)]/30">
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-[12px] font-extrabold text-[var(--mut)] tracking-[0.04em] m-0">
          FEEDBACK MENTOR UNTUK SESI INI
        </p>
        {savedTime && !isDirty && (
          <span className="text-[11px] font-bold text-[var(--g)]">✓ Tersimpan ({savedTime})</span>
        )}
      </div>

      <textarea
        rows={3}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        placeholder="Tulis catatan hasil diskusi, poin kekuatan partner, & PR untuk dikejar minggu ini..."
        className="w-full rounded-[16px] border-2 border-[var(--bd)] bg-[var(--card)] text-[var(--ink)] px-4 py-3 text-[14px] leading-relaxed resize-y focus:outline-none focus:ring-2 focus:ring-[var(--pur)]"
      />

      <div className="mt-2.5 flex items-center justify-between gap-3">
        <span className="text-[11px] text-[var(--mut)] font-semibold">
          {slot ? `Sesi: ${slot}` : 'Pilih jam kencan di atas'}
        </span>
        <button
          type="button"
          disabled={saving || !isDirty}
          onClick={async () => {
            setSaving(true);
            try {
              await onSave(draft);
            } finally {
              setSaving(false);
            }
          }}
          className="font-extrabold text-[13px] px-4 py-2 rounded-[12px] border-2 border-[var(--bd)] bg-[var(--pur)] text-white th-shadow-sm cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          {saving ? 'Menyimpan...' : 'Simpan Feedback'}
        </button>
      </div>
    </div>
  );
};

interface MentorSlotArrangerProps {
  slots: string[];
  conflictingSlots: Set<string>;
  onConfirm: (slot: string) => Promise<boolean>;
}

const MentorSlotArranger: React.FC<MentorSlotArrangerProps> = ({
  slots,
  conflictingSlots,
  onConfirm,
}) => {
  const availableSlots = slots.filter((s) => !conflictingSlots.has(s));
  const [selected, setSelected] = useState<string>(() => availableSlots[0] || '');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!selected || conflictingSlots.has(selected)) {
      setSelected(availableSlots[0] || '');
    }
  }, [selected, conflictingSlots, availableSlots]);

  return (
    <div className="rounded-[16px] border-2 border-[var(--bd)] bg-[var(--t3)] p-4">
      <div className="text-[12px] font-extrabold text-[#1c1a3a] mb-2">
        Atur Jadwal Sesi (Kamu Mentor · pilih 1 slot untuk mengunci &amp; kirim ke Sheet/Calendar)
      </div>
      <div className="flex flex-wrap gap-2 mb-3">
        {slots.map((slot) => {
          const isConflict = conflictingSlots.has(slot);
          const isSelected = selected === slot;
          return (
            <button
              key={slot}
              type="button"
              disabled={isConflict || saving}
              onClick={() => setSelected(slot)}
              className={`text-[13px] font-bold px-3.5 py-1.5 rounded-full border-2 border-[var(--bd)] cursor-pointer disabled:cursor-not-allowed ${
                isSelected
                  ? 'bg-[var(--y)] text-[#1c1a3a]'
                  : isConflict
                    ? 'bg-[var(--card)] text-[var(--mut)] opacity-45 line-through'
                    : 'bg-[var(--card)] text-[var(--ink)]'
              }`}
            >
              {slot}
            </button>
          );
        })}
      </div>
      {availableSlots.length === 0 ? (
        <div className="text-[12px] font-bold text-[var(--pink)]">
          Semua slot bentrok dengan jadwal lain di minggu ini.
        </div>
      ) : (
        <button
          type="button"
          disabled={saving || !selected}
          onClick={async () => {
            if (!selected) return;
            setSaving(true);
            try {
              await onConfirm(selected);
            } finally {
              setSaving(false);
            }
          }}
          className="font-extrabold text-[13px] px-4 py-2 rounded-[12px] border-2 border-[var(--bd)] bg-[var(--g)] text-[#052e18] th-shadow-sm cursor-pointer disabled:opacity-45"
        >
          {saving ? 'Mengunci Jadwal...' : `🔒 Kunci Jadwal (${selected})`}
        </button>
      )}
    </div>
  );
};

export const MatchesView: React.FC<MatchesViewProps> = ({
  me,
  mutualMatches,
  matches,
  missions,
  feedbacks,
  slots,
  weekKey,
  month,
  sheetConfigured,
  onOpenSheetModal,
  onConfirmSlot,
  onToggleMission,
  onSaveFeedback,
}) => {
  if (!me) {
    return (
      <div className="text-center text-[var(--mut)] py-16 text-[16px]">
        Belum ada data agent.
      </div>
    );
  }

  if (mutualMatches.length === 0) {
    return (
      <div className="text-center text-[var(--mut)] py-16 text-[16px] leading-relaxed">
        Belum ada gebetan di segmen <strong>{me.segment}</strong> minggu ini.
        <br />
        Swipe dulu, jangan cuma nge-stalk 👀
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-6 w-full">
      {mutualMatches.map((partner) => {
        const mentor = me.role === 'mentor' ? me : partner;
        const mentee = me.role === 'mentor' ? partner : me;
        const isMentor = me.id === mentor.id;
        const pairKey = makePairKey(me.id, partner.id);
        const k = mentee.weakest;
        const plan = getCoachingPlan(mentee.perf);
        const missionList = plan.missions;

        const matchRecord = matches.find(
          (m) =>
            normalizeWeekKey(m.week_start, month) === weekKey &&
            m.mentor === mentor.id &&
            m.mentee === mentee.id
        );
        const currentSlot = matchRecord?.slot || '';

        const missionStates = missionList.map((_t, idx) => {
          const found = missions.find(
            (m) =>
              normalizeWeekKey(m.week_start, month) === weekKey &&
              m.pair_key === pairKey &&
              m.mission_idx === idx
          );
          return Boolean(found?.done);
        });
        const doneCount = missionStates.filter(Boolean).length;
        const stagePill =
          doneCount === 0
            ? 'Baru kenalan 👀'
            : doneCount < missionList.length
              ? 'Lagi PDKT 🌱'
              : 'Jodoh resmi 💍';

        const feedbackRecord = feedbacks.find(
          (f) =>
            normalizeWeekKey(f.week_start, month) === weekKey &&
            f.mentor === mentor.id &&
            f.mentee === mentee.id
        );

        return (
          <div
            key={partner.id}
            className="w-full max-w-[560px] th-box th-shadow-mc rounded-[24px] p-7"
          >
            <div className="flex items-center gap-[18px] mb-[22px]">
              <div className="flex items-center">
                <AgentAvatar name={me.name} size={64} />
                <div className="-ml-3.5">
                  <AgentAvatar name={partner.name} size={64} />
                </div>
              </div>
              <div>
                <h3 className="text-[22px] text-[var(--ink)]">
                  {firstName(me.name)} 💞 {firstName(partner.name)}
                </h3>
                <div className="text-[var(--mut)] text-[14px] mt-0.5">
                  Love language: {plan.loveLanguage} · {me.segment}
                </div>
                <span className="inline-block mt-2 text-[12px] font-extrabold px-3 py-[5px] rounded-full border-2 border-[var(--bd)] bg-[var(--y)] text-[#1c1a3a] th-shadow-sm">
                  {stagePill}
                </span>
              </div>
            </div>

            <p className="text-[12px] font-extrabold text-[var(--mut)] tracking-[0.04em] mb-2.5">
              JADWAL KENCAN (15 MENIT)
            </p>
            <div className="mb-6">
              <div className="flex flex-wrap items-center gap-2.5">
                {currentSlot ? (
                  <>
                    <div className="inline-flex items-center gap-2 text-[14px] font-extrabold px-[18px] py-[10px] rounded-full border-2 border-[var(--bd)] bg-[var(--y)] text-[#1c1a3a] th-shadow-sm">
                      <span>🔒</span>
                      <span>{currentSlot}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        downloadMatchIcs({
                          weekKey,
                          month,
                          slot: currentSlot,
                          mentorName: mentor.name,
                          menteeName: mentee.name,
                          segment: me.segment,
                          focusGap: k,
                          focusLabel: plan.loveLanguage,
                          missions: plan.missions,
                        })
                      }
                      className="inline-flex items-center gap-1.5 text-[13px] font-extrabold px-4 py-[10px] rounded-full border-2 border-[var(--bd)] bg-[var(--card)] text-[var(--ink)] th-shadow-sm cursor-pointer hover:bg-[var(--t2)] transition-colors"
                    >
                      <span>📅</span>
                      <span>Download .ics</span>
                    </button>
                  </>
                ) : isMentor ? (
                  <div className="w-full">
                    <MentorSlotArranger
                      slots={slots}
                      conflictingSlots={getConflictingSlots(mentor.id, mentee.id, matches, weekKey, month)}
                      onConfirm={(slot) => onConfirmSlot(mentor.id, mentee.id, slot)}
                    />
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-2 text-[13px] font-bold px-4 py-2.5 rounded-full border-2 border-dashed border-[var(--bd)]/50 text-[var(--mut)]">
                    ⏳ Menunggu Mentor ({firstName(mentor.name)}) mengatur jadwal sesi
                  </div>
                )}
              </div>

              {currentSlot && (
                <div className="mt-2.5 text-[12px] text-[var(--mut)] flex flex-wrap items-center gap-1.5">
                  <span>
                    TL: {firstName(mentor.team)}
                    {mentor.team !== mentee.team ? ` & ${firstName(mentee.team)}` : ''}
                  </span>
                  <span aria-hidden="true">·</span>
                  {matchRecord?.sheetStatus === 'sent' ? (
                    <span className="font-bold text-[var(--g)]">Tersimpan di Google Sheet &amp; Calendar</span>
                  ) : matchRecord?.sheetStatus === 'pending' ? (
                    <span>Menyinkronkan ke Google Sheet &amp; Calendar...</span>
                  ) : matchRecord?.sheetStatus === 'error' ? (
                    <button
                      type="button"
                      onClick={onOpenSheetModal}
                      className="font-bold text-[var(--pink)] underline cursor-pointer"
                    >
                      Gagal sync ke Sheet (cek pengaturan)
                    </button>
                  ) : sheetConfigured ? (
                    <span>Siap sync ke Google Sheet &amp; Calendar</span>
                  ) : (
                    <button
                      type="button"
                      onClick={onOpenSheetModal}
                      className="font-semibold text-[var(--ink)] underline cursor-pointer"
                    >
                      Hubungkan Apps Script Google Sheet
                    </button>
                  )}
                </div>
              )}
            </div>

            <p className="text-[12px] font-extrabold text-[var(--mut)] tracking-[0.04em] mb-2.5">
              MISI PDKT: LATIHAN BARENG
            </p>
            <div>
              {missionList.map((missionText, idx) => {
                const done = missionStates[idx];
                return (
                  <div
                    key={missionText}
                    role="button"
                    tabIndex={0}
                    onClick={() => onToggleMission(pairKey, idx, !done)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onToggleMission(pairKey, idx, !done);
                      }
                    }}
                    className={`flex gap-3.5 items-center px-[18px] py-4 border-2 border-[var(--bd)] rounded-[16px] mb-3 cursor-pointer text-[15px] ${
                      done ? 'bg-[var(--t2)] line-through text-[var(--mut)]' : 'bg-[var(--card)]'
                    }`}
                  >
                    <i className="not-italic text-[20px]">{done ? '✅' : '⚪'}</i>
                    <span>{missionText}</span>
                  </div>
                );
              })}
            </div>

            <MentorFeedbackBox
              isMentor={isMentor}
              mentorName={mentor.name}
              slot={currentSlot}
              savedRecord={feedbackRecord}
              onSave={(text) => onSaveFeedback(mentor.id, mentee.id, currentSlot, text)}
            />
          </div>
        );
      })}
    </div>
  );
};
