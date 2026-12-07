import { useCallback, useEffect, useMemo, useState } from 'react';
import type { HubDataset, HubSettings, SwipeAction } from './types/telesales.ts';
import {
  buildAgentProfiles,
  buildWeeks,
  firstName,
  getDeckForAgent,
  getMutualMatches,
  getReferenceDay,
  PASS_TOASTS,
  QUIPS,
  SENT_TOASTS,
} from './lib/telesalesEngine.ts';
import { TopBar, type NavSection } from './components/TopBar.tsx';
import { SwipeDeck } from './components/SwipeDeck.tsx';
import { MatchesView } from './components/MatchesView.tsx';
import { LeaderboardView } from './components/LeaderboardView.tsx';
import { MatchModal } from './components/MatchModal.tsx';
import { SheetAutomationModal } from './components/SheetAutomationModal.tsx';

function pickRandom<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

export default function App() {
  const [dataset, setDataset] = useState<HubDataset | null>(null);
  const [section, setSection] = useState<NavSection>('biro');
  const [biroTab, setBiroTab] = useState<'swipe' | 'learn'>('swipe');
  const [weekIndex, setWeekIndex] = useState<number | null>(null);
  const [currentAgentId, setCurrentAgentId] = useState<string>('');
  const [undoHistory, setUndoHistory] = useState<string[]>([]);
  const [modalPartnerId, setModalPartnerId] = useState<string | null>(null);
  const [modalQuip, setModalQuip] = useState<string>(QUIPS[0]);
  const [sheetModalOpen, setSheetModalOpen] = useState<boolean>(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('th_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      localStorage.setItem('th_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore storage failure
    }
  }, [darkMode]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
  }, []);

  useEffect(() => {
    if (!toastMsg) return;
    const t = setTimeout(() => setToastMsg(null), 2600);
    return () => clearTimeout(t);
  }, [toastMsg]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/state')
      .then((r) => r.json())
      .then((data: HubDataset) => {
        if (!cancelled) setDataset(data);
      })
      .catch(() => {
        showToast('Gagal memuat state awal dari server.');
      });

    const es = new EventSource('/api/events');
    es.addEventListener('state', (evt) => {
      if (cancelled) return;
      try {
        const next = JSON.parse((evt as MessageEvent<string>).data) as HubDataset;
        setDataset(next);
      } catch {
        // ignore parse errors
      }
    });

    return () => {
      cancelled = true;
      es.close();
    };
  }, [showToast]);

  const weeks = useMemo(() => {
    if (!dataset) return [];
    return buildWeeks(dataset.settings.month, dataset.settings.weekStarts);
  }, [dataset]);

  useEffect(() => {
    if (!dataset || weeks.length === 0) return;
    if (weekIndex === null || weekIndex >= weeks.length) {
      const refDay = getReferenceDay(dataset.settings.month);
      const foundIdx = weeks.findIndex((w) => refDay >= w.start && refDay <= w.end);
      setWeekIndex(foundIdx >= 0 ? foundIdx : 0);
    }
  }, [dataset, weeks, weekIndex]);

  const activeWeekIndex = weekIndex ?? 0;
  const activeWeek = weeks[activeWeekIndex];

  const agents = useMemo(() => {
    if (!dataset || weeks.length === 0) return [];
    return buildAgentProfiles(
      dataset.daily,
      dataset.qa_weekly,
      dataset.swipes,
      activeWeekIndex,
      weeks,
      dataset.settings
    );
  }, [dataset, weeks, activeWeekIndex]);

  useEffect(() => {
    if (agents.length === 0) return;
    if (!agents.find((a) => a.id === currentAgentId)) {
      let preferred = '';
      try {
        preferred = localStorage.getItem('th_agent_id') || '';
      } catch {
        preferred = '';
      }
      if (preferred && agents.some((a) => a.id === preferred)) {
        setCurrentAgentId(preferred);
      } else {
        const lowest = [...agents].sort((a, b) => a.pi - b.pi)[0];
        if (lowest) setCurrentAgentId(lowest.id);
      }
    }
  }, [agents, currentAgentId]);

  const me = useMemo(() => agents.find((a) => a.id === currentAgentId), [agents, currentAgentId]);

  const mutualMatches = useMemo(() => {
    if (!me || !dataset || !activeWeek) return [];
    return getMutualMatches(me.id, agents, dataset.swipes, activeWeek.weekKey, dataset.settings.month);
  }, [me, agents, dataset, activeWeek]);

  const deck = useMemo(() => {
    if (!me || !dataset || !activeWeek) return [];
    return getDeckForAgent(me, agents, dataset.swipes, activeWeek.weekKey, dataset.settings.month);
  }, [me, agents, dataset, activeWeek]);

  const handleChangeAgent = (id: string) => {
    setCurrentAgentId(id);
    setUndoHistory([]);
    try {
      localStorage.setItem('th_agent_id', id);
    } catch {
      // ignore
    }
  };

  const handleSwipe = async (targetId: string, action: SwipeAction) => {
    if (!me || !activeWeek) return;
    const target = agents.find((a) => a.id === targetId);
    setUndoHistory((prev) => [...prev, targetId]);

    try {
      const res = await fetch('/api/swipe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          week_start: activeWeek.weekKey,
          from_agent: me.id,
          to_agent: targetId,
          action,
          weekIndex: activeWeekIndex,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; isMatch?: boolean; error?: string };
      if (!res.ok) {
        showToast(json.error || 'Swipe ditolak.');
        return;
      }
      if (action === 'pass') {
        showToast(pickRandom(PASS_TOASTS));
      } else if (json.isMatch) {
        setModalQuip(pickRandom(QUIPS));
        setModalPartnerId(targetId);
      } else if (target) {
        showToast(pickRandom(SENT_TOASTS).replace('{n}', firstName(target.name)));
      }
    } catch {
      showToast('Gagal menyimpan swipe ke server.');
    }
  };

  const handleUndo = async () => {
    if (!me || !activeWeek || undoHistory.length === 0) return;
    const lastTarget = undoHistory[undoHistory.length - 1];
    setUndoHistory((prev) => prev.slice(0, -1));

    try {
      await fetch('/api/undo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          week_start: activeWeek.weekKey,
          from_agent: me.id,
          to_agent: lastTarget,
        }),
      });
      showToast('Swipe terakhir dibatalkan.');
    } catch {
      showToast('Gagal membatalkan swipe.');
    }
  };

  const handleSelectSlot = async (mentorId: string, menteeId: string, slot: string): Promise<boolean> => {
    if (!activeWeek) return false;
    try {
      const res = await fetch('/api/match/slot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          week_start: activeWeek.weekKey,
          mentor: mentorId,
          mentee: menteeId,
          slot,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        showToast(err.error || 'Slot bentrok dengan jadwal lain.');
        return false;
      }
      showToast(`Jadwal dikunci ke ${slot}`);
      return true;
    } catch {
      showToast('Gagal menyimpan jadwal.');
      return false;
    }
  };

  const handleToggleMission = async (pairKey: string, missionIdx: number, nextDone: boolean) => {
    if (!activeWeek || !me) return;
    try {
      await fetch('/api/mission/toggle', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          week_start: activeWeek.weekKey,
          pair_key: pairKey,
          mission_idx: missionIdx,
          done: nextDone,
          updated_by: me.id,
        }),
      });
    } catch {
      showToast('Gagal memperbarui progres misi.');
    }
  };

  const handleSaveFeedback = async (
    mentorId: string,
    menteeId: string,
    slot: string,
    feedback: string
  ): Promise<boolean> => {
    if (!activeWeek || !me) return false;
    try {
      const res = await fetch('/api/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          week_start: activeWeek.weekKey,
          mentor: mentorId,
          mentee: menteeId,
          slot,
          feedback,
          author_id: me.id,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        showToast(err.error || 'Gagal menyimpan feedback.');
        return false;
      }
      showToast('Feedback mentor tersimpan.');
      return true;
    } catch {
      showToast('Gagal menyimpan feedback.');
      return false;
    }
  };

  const handleUpdateSettings = async (patch: Partial<HubSettings>): Promise<boolean> => {
    try {
      const res = await fetch('/api/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(err.error || 'Gagal memperbarui pengaturan.');
        return false;
      }
      return true;
    } catch {
      showToast('Gagal memperbarui pengaturan.');
      return false;
    }
  };

  const modalPartner = modalPartnerId ? agents.find((a) => a.id === modalPartnerId) : undefined;

  return (
    <div className="min-h-screen flex flex-col">
      {dataset && (
        <TopBar
          section={section}
          onSelectSection={setSection}
          matchCount={mutualMatches.length}
          agents={agents}
          currentAgentId={currentAgentId}
          onChangeAgent={handleChangeAgent}
          weeks={weeks}
          weekIndex={activeWeekIndex}
          onChangeWeek={(idx) => {
            setWeekIndex(idx);
            setUndoHistory([]);
          }}
          settings={dataset.settings}
          onUpdateSettings={(patch) => void handleUpdateSettings(patch)}
          onOpenSheetModal={() => setSheetModalOpen(true)}
          sheetConfigured={dataset.sheetSync.webhookConfigured}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
        />
      )}

      <main className="max-w-[1120px] w-full mx-auto mt-[38px] mb-12 px-5 flex flex-col items-center gap-[30px] flex-1">
        {!dataset ? (
          <div className="py-20 text-center text-[var(--mut)] text-[16px]">
            Memuat data Telesales Dashboard...
          </div>
        ) : section === 'biro' ? (
          <>
            {/* Segmented Pill Switcher */}
            <div className="flex gap-1.5 p-1.5 th-box th-shadow-seg rounded-full">
              <button
                type="button"
                onClick={() => setBiroTab('swipe')}
                className={`font-extrabold text-[14px] px-[18px] py-[10px] rounded-full border-2 cursor-pointer transition-colors ${
                  biroTab === 'swipe'
                    ? 'bg-[var(--pink)] text-white border-[var(--bd)] th-shadow-sm'
                    : 'border-transparent text-[var(--mut)] hover:text-[var(--ink)]'
                }`}
              >
                ♥ Swipe Buddy
              </button>
              <button
                type="button"
                onClick={() => setBiroTab('learn')}
                className={`font-extrabold text-[14px] px-[18px] py-[10px] rounded-full border-2 cursor-pointer transition-colors ${
                  biroTab === 'learn'
                    ? 'bg-[var(--g)] text-white border-[var(--bd)] th-shadow-sm'
                    : 'border-transparent text-[var(--mut)] hover:text-[var(--ink)]'
                }`}
              >
                💍 Jodoh Belajar
                <span className="inline-grid place-items-center min-w-[22px] h-[22px] px-1 rounded-full bg-[var(--y)] text-[#1c1a3a] text-[12px] ml-1.5 border-2 border-[var(--bd)] tabular-nums">
                  {mutualMatches.length}
                </span>
              </button>
            </div>

            {biroTab === 'swipe' ? (
              <SwipeDeck
                me={me}
                deck={deck}
                canUndo={undoHistory.length > 0}
                onSwipe={(id, act) => void handleSwipe(id, act)}
                onUndo={() => void handleUndo()}
              />
            ) : (
              activeWeek && (
                <MatchesView
                  me={me}
                  mutualMatches={mutualMatches}
                  matches={dataset.matches}
                  missions={dataset.missions}
                  feedbacks={dataset.feedbacks}
                  weekKey={activeWeek.weekKey}
                  month={dataset.settings.month}
                  sheetConfigured={dataset.sheetSync.webhookConfigured}
                  onOpenSheetModal={() => setSheetModalOpen(true)}
                  onToggleMission={(pk, idx, done) => void handleToggleMission(pk, idx, done)}
                  onSaveFeedback={handleSaveFeedback}
                />
              )
            )}
          </>
        ) : (
          <LeaderboardView
            agents={agents}
            settings={dataset.settings}
            onUpdateSettings={(patch) => void handleUpdateSettings(patch)}
            onSelectAgent={(id) => {
              handleChangeAgent(id);
              setSection('biro');
              setBiroTab('swipe');
            }}
          />
        )}
      </main>

      <footer className="fixed left-5 bottom-3.5 text-[12px] text-[var(--mut)] pointer-events-none">
        Matching intra-segmen · sinkron ke Google Sheet &amp; Calendar
      </footer>

      {me && modalPartner && activeWeek && dataset && (
        <MatchModal
          me={me}
          partner={modalPartner}
          quip={modalQuip}
          slots={dataset.settings.slots}
          matches={dataset.matches}
          weekKey={activeWeek.weekKey}
          month={dataset.settings.month}
          onConfirmSlot={handleSelectSlot}
          onClose={() => setModalPartnerId(null)}
          onOpenMatches={() => {
            setModalPartnerId(null);
            setSection('biro');
            setBiroTab('learn');
          }}
        />
      )}

      {dataset && (
        <SheetAutomationModal
          isOpen={sheetModalOpen}
          onClose={() => setSheetModalOpen(false)}
          settings={dataset.settings}
          matches={dataset.matches}
          agents={agents}
          weeks={weeks}
          sheetSync={dataset.sheetSync}
          onUpdateSettings={handleUpdateSettings}
          onNotify={showToast}
        />
      )}

      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-7 left-1/2 -translate-x-1/2 z-40 bg-[var(--ink)] text-[var(--card)] px-[22px] py-3 rounded-full font-bold text-[14px] shadow-lg"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
