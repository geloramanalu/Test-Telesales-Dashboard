import React, { useState } from 'react';
import type { AgentProfile, HubSettings, WeekWindow } from '../types/telesales.ts';
import { daysInMonth, firstName } from '../lib/telesalesEngine.ts';

export type NavSection = 'biro' | 'leaderboard';

interface TopBarProps {
  section: NavSection;
  onSelectSection: (s: NavSection) => void;
  matchCount: number;
  agents: AgentProfile[];
  currentAgentId: string;
  onChangeAgent: (id: string) => void;
  weeks: WeekWindow[];
  weekIndex: number;
  onChangeWeek: (idx: number) => void;
  settings: HubSettings;
  onUpdateSettings: (patch: Partial<HubSettings>) => void;
  onOpenSheetModal: () => void;
  sheetConfigured: boolean;
  darkMode: boolean;
  onToggleDark: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  section,
  onSelectSection,
  matchCount,
  agents,
  currentAgentId,
  onChangeAgent,
  weeks,
  weekIndex,
  onChangeWeek,
  settings,
  onUpdateSettings,
  onOpenSheetModal,
  sheetConfigured,
  darkMode,
  onToggleDark,
}) => {
  const [startsDraft, setStartsDraft] = useState(settings.weekStarts.join(','));
  const sortedAgents = [...agents].sort((a, b) => a.name.localeCompare(b.name));

  const applyStarts = (raw: string) => {
    setStartsDraft(raw);
    const dim = daysInMonth(settings.month);
    const parsed = [...new Set(raw.split(',').map((s) => Number(s.trim())).filter((n) => n >= 1 && n <= dim))].sort(
      (a, b) => a - b
    );
    if (parsed.length > 0) {
      if (parsed[0] !== 1) parsed.unshift(1);
      onUpdateSettings({ weekStarts: parsed });
    }
  };

  return (
    <header className="max-w-[1300px] w-[calc(100%-24px)] mx-auto mt-6 px-[22px] py-[14px] flex flex-wrap items-center gap-5 lg:gap-7 th-box th-shadow-nav rounded-[22px]">
      {/* Logo */}
      <button
        type="button"
        onClick={() => onSelectSection('biro')}
        className="flex items-center gap-3 text-[21px] fr cursor-pointer text-[var(--ink)] shrink-0"
      >
        <i className="not-italic w-[42px] h-[42px] rounded-[12px] bg-[var(--pur)] text-[var(--y)] grid place-items-center text-[15px] border-2 border-[var(--bd)]">
          CFG
        </i>
        <span>Telesales Dashboard</span>
      </button>

      {/* Navigation Tabs */}
      <nav className="flex items-center gap-2.5 flex-1 flex-wrap" aria-label="Navigasi Utama">
        <button
          type="button"
          onClick={() => onSelectSection('biro')}
          className={`font-extrabold text-[14px] px-[18px] py-[10px] rounded-[14px] border-2 transition-colors whitespace-nowrap cursor-pointer ${
            section === 'biro'
              ? 'bg-[var(--pink)] text-white border-[var(--bd)] th-shadow-sm'
              : 'border-transparent text-[var(--mut)] hover:text-[var(--ink)]'
          }`}
        >
          Tinder for Telesales
          {matchCount > 0 && (
            <span className="inline-grid place-items-center min-w-[22px] h-[22px] px-1 rounded-full bg-[var(--y)] text-[#1c1a3a] text-[12px] ml-1.5 border-2 border-[var(--bd)] tabular-nums">
              {matchCount}
            </span>
          )}
        </button>

        {/* <button
          type="button"
          disabled
          title="Segera"
          className="font-extrabold text-[14px] px-[14px] py-[10px] rounded-[14px] border-2 border-transparent text-[var(--mut)] opacity-45 cursor-default whitespace-nowrap"
        >
          Daily Quest
        </button> */}

        <button
          type="button"
          onClick={() => onSelectSection('leaderboard')}
          className={`font-extrabold text-[14px] px-[18px] py-[10px] rounded-[14px] border-2 transition-colors whitespace-nowrap cursor-pointer ${
            section === 'leaderboard'
              ? 'bg-[var(--pink)] text-white border-[var(--bd)] th-shadow-sm'
              : 'border-transparent text-[var(--mut)] hover:text-[var(--ink)]'
          }`}
        >
          Leaderboard
        </button>

        {/* <button
          type="button"
          disabled
          title="Segera"
          className="font-extrabold text-[14px] px-[14px] py-[10px] rounded-[14px] border-2 border-transparent text-[var(--mut)] opacity-45 cursor-default whitespace-nowrap"
        >
          KO Board
        </button> */}
      </nav>

      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2.5">
        <select
          aria-label="Pilih Minggu"
          value={weekIndex}
          onChange={(e) => onChangeWeek(Number(e.target.value))}
          className="font-bold text-[13px] text-[var(--ink)] bg-[var(--card)] border-2 border-[var(--bd)] rounded-[12px] px-2.5 py-2 cursor-pointer"
        >
          {weeks.map((w) => (
            <option key={w.weekKey} value={w.index}>
              {w.label}
            </option>
          ))}
        </select>

        <details className="relative">
          <summary
            className="list-none cursor-pointer text-[18px] px-2 py-1 select-none"
            title="Pengaturan periode & matching"
          >
            ⚙️
          </summary>
          <div className="absolute right-0 top-11 z-30 w-[270px] th-box th-shadow-seg rounded-[14px] p-3.5 grid gap-2.5 text-[12px] text-[var(--mut)]">
            <label className="grid gap-1 font-bold text-[var(--ink)]">
              <span>Awal minggu (tanggal, pisah koma)</span>
              <input
                type="text"
                value={startsDraft}
                onChange={(e) => applyStarts(e.target.value)}
                className="font-bold text-[13px] text-[var(--ink)] bg-[var(--card)] border-2 border-[var(--bd)] rounded-[10px] px-2.5 py-1.5"
              />
            </label>

            <label className="grid gap-1 font-bold text-[var(--ink)]">
              <span>Bulan Data</span>
              <input
                type="month"
                value={settings.month}
                onChange={(e) => {
                  if (e.target.value) onUpdateSettings({ month: e.target.value });
                }}
                className="font-bold text-[13px] text-[var(--ink)] bg-[var(--card)] border-2 border-[var(--bd)] rounded-[10px] px-2.5 py-1.5"
              />
            </label>

            <label className="flex items-center justify-between gap-2 font-bold text-[var(--ink)] pt-1">
              <span>Pro-rata Hari Aktif</span>
              <input
                type="checkbox"
                checked={settings.proRataMode === 'active'}
                onChange={(e) =>
                  onUpdateSettings({ proRataMode: e.target.checked ? 'active' : 'calendar' })
                }
                className="w-4 h-4 accent-[var(--pink)] cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-2 font-bold text-[var(--ink)]">
              <span>Demo auto-match ≥ {settings.autoLikeMin}%</span>
              <input
                type="checkbox"
                checked={settings.demoAutoLike}
                onChange={(e) => onUpdateSettings({ demoAutoLike: e.target.checked })}
                className="w-4 h-4 accent-[var(--pink)] cursor-pointer"
              />
            </label>

            <button
              type="button"
              onClick={onOpenSheetModal}
              className="w-full text-left font-extrabold text-[12px] px-3 py-2 rounded-[10px] border-2 border-[var(--bd)] bg-[var(--y)] text-[#1c1a3a] th-shadow-sm cursor-pointer flex items-center justify-between gap-2"
            >
              <span>📊 Google Sheet &amp; Calendar</span>
              <span className="text-[10px] opacity-80">{sheetConfigured ? 'Aktif' : 'Setup'}</span>
            </button>

            <p className="text-[11px] leading-snug">
              Matching dikunci khusus untuk anggota dalam <strong>segmen yang sama</strong> agar target &amp; materi
              sharing session relevan.
            </p>
          </div>
        </details>

        <select
          aria-label="Pilih Agent Aktif"
          value={currentAgentId}
          onChange={(e) => onChangeAgent(e.target.value)}
          className="max-w-[190px] font-bold text-[13px] text-[var(--ink)] bg-[var(--card)] border-2 border-[var(--bd)] rounded-[12px] px-2.5 py-2 cursor-pointer"
        >
          {sortedAgents.length === 0 ? (
            <option value="">Belum ada agent</option>
          ) : (
            sortedAgents.map((a) => (
              <option key={a.id} value={a.id}>
                {firstName(a.name)} ({a.role === 'mentor' ? 'mentor' : 'partner'})
              </option>
            ))
          )}
        </select>

        <button
          type="button"
          onClick={onToggleDark}
          title={darkMode ? 'Mode terang' : 'Mode gelap'}
          aria-label={darkMode ? 'Aktifkan mode terang' : 'Aktifkan mode gelap'}
          className="font-bold text-[14px] bg-[var(--card)] border-2 border-[var(--bd)] rounded-[12px] px-2.5 py-1.5 cursor-pointer"
        >
          {darkMode ? '☀️' : '🌙'}
        </button>
      </div>
    </header>
  );
};
