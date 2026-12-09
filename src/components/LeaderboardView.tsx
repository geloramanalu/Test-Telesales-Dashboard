import React, { useMemo, useState } from 'react';
import type { AgentProfile, HubSettings } from '../types/telesales.ts';
import { firstName, GAP_LABELS, STRENGTH_LABELS } from '../lib/telesalesEngine.ts';
import { AgentAvatar } from './AgentAvatar.tsx';

interface LeaderboardViewProps {
  agents: AgentProfile[];
  settings: HubSettings;
  onUpdateSettings: (patch: Partial<HubSettings>) => void;
  onSelectAgent: (agentId: string) => void;
}

export const LeaderboardView: React.FC<LeaderboardViewProps> = ({
  agents,
  settings,
  onUpdateSettings,
  onSelectAgent,
}) => {
  const [teamFilter, setTeamFilter] = useState<string>('ALL');
  const [segmentFilter, setSegmentFilter] = useState<string>('ALL');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'mentor' | 'mentee'>('ALL');
  const [search, setSearch] = useState('');

  const teams = useMemo(() => {
    return ['ALL', ...Array.from(new Set(agents.map((a) => a.team))).sort()];
  }, [agents]);

  const segments = useMemo(() => {
    return ['ALL', ...Array.from(new Set(agents.map((a) => a.segment))).sort()];
  }, [agents]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return [...agents]
      .filter((a) => (teamFilter === 'ALL' ? true : a.team === teamFilter))
      .filter((a) => (segmentFilter === 'ALL' ? true : a.segment === segmentFilter))
      .filter((a) => (roleFilter === 'ALL' ? true : a.role === roleFilter))
      .filter((a) =>
        q ? a.name.toLowerCase().includes(q) || a.team.toLowerCase().includes(q) : true
      )
      .sort((a, b) => b.pi - a.pi);
  }, [agents, teamFilter, segmentFilter, roleFilter, search]);

  return (
    <div className="max-w-[1120px] w-full mx-auto space-y-6">
      {/* Header Box */}
      <div className="th-box th-shadow-mc rounded-[24px] p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-[24px] text-[var(--ink)]">Leaderboard & Mentor per Segmen</h1>
          <p className="text-[14px] text-[var(--mut)] mt-1">
            Matching khusus intra-segmen. PI = 30% PTB + 70% Pencairan (soft-cap 120%) dikurangi 15 poin per KO. Syarat Mentor: 0 KO, PTB &gt; 100%, &amp; Cair &gt; 100%.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-[13px] font-bold">
          <label className="flex items-center gap-2">
            <span className="text-[var(--mut)]">Porsi Mentor/Segmen:</span>
            <select
              value={Math.round(settings.mentorShare * 100)}
              onChange={(e) => onUpdateSettings({ mentorShare: Number(e.target.value) / 100 })}
              className="bg-[var(--card)] border-2 border-[var(--bd)] rounded-[12px] px-2.5 py-1.5 text-[var(--ink)] cursor-pointer"
            >
              {[25, 35, 50].map((pct) => (
                <option key={pct} value={pct}>
                  {pct}%
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {/* Filter Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            aria-label="Filter Tim TL"
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="font-bold text-[13px] bg-[var(--card)] text-[var(--ink)] border-2 border-[var(--bd)] rounded-[12px] px-3 py-2 cursor-pointer"
          >
            {teams.map((t) => (
              <option key={t} value={t}>
                {t === 'ALL' ? 'Semua Tim TL' : `Tim ${firstName(t)}`}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter Segmen"
            value={segmentFilter}
            onChange={(e) => setSegmentFilter(e.target.value)}
            className="font-bold text-[13px] bg-[var(--card)] text-[var(--ink)] border-2 border-[var(--bd)] rounded-[12px] px-3 py-2 cursor-pointer"
          >
            {segments.map((s) => (
              <option key={s} value={s}>
                {s === 'ALL' ? 'Semua Segmen' : s}
              </option>
            ))}
          </select>

          <div className="flex gap-1.5 p-1 th-box rounded-full">
            {(['ALL', 'mentor', 'mentee'] as const).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRoleFilter(r)}
                className={`px-3.5 py-1 rounded-full text-[13px] font-extrabold border-2 transition-colors cursor-pointer ${
                  roleFilter === r
                    ? 'bg-[var(--pink)] text-white border-[var(--bd)]'
                    : 'border-transparent text-[var(--mut)] hover:text-[var(--ink)]'
                }`}
              >
                {r === 'ALL' ? 'Semua' : r === 'mentor' ? 'Mentor' : 'Partner'}
              </button>
            ))}
          </div>
        </div>

        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nama agent / TL..."
          className="w-full sm:w-64 font-bold text-[13px] bg-[var(--card)] text-[var(--ink)] border-2 border-[var(--bd)] rounded-[12px] px-3.5 py-2"
        />
      </div>

      {/* Table */}
      <div className="th-box th-shadow-mc rounded-[24px] overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b-2 border-[var(--bd)] bg-[var(--hd)] text-[12px] font-extrabold text-[var(--ink)]">
              <th className="py-3.5 px-4">#</th>
              <th className="py-3.5 px-4">Agent</th>
              <th className="py-3.5 px-4">Tim TL</th>
              <th className="py-3.5 px-4">Segmen</th>
              <th className="py-3.5 px-4">Peran</th>
              <th className="py-3.5 px-4">Fokus / Kekuatan</th>
              <th className="py-3.5 px-4 text-right">PTB</th>
              <th className="py-3.5 px-4 text-right">Cair</th>
              <th className="py-3.5 px-4 text-right">KO</th>
              <th className="py-3.5 px-4 text-right">PI</th>
            </tr>
          </thead>
          <tbody className="divide-y-2 divide-[var(--bd)]/15 text-[13px]">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-12 text-center text-[var(--mut)]">
                  Tidak ada agent yang sesuai filter.
                </td>
              </tr>
            ) : (
              filtered.map((a, idx) => (
                <tr
                  key={a.id}
                  onClick={() => onSelectAgent(a.id)}
                  className="hover:bg-[var(--ps)]/60 transition-colors cursor-pointer"
                >
                  <td className="py-3 px-4 fr text-[15px] text-[var(--mut)] tabular-nums">{idx + 1}</td>
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-3">
                      <AgentAvatar name={a.name} size={36} />
                      <span className="font-bold text-[var(--ink)]">{a.name}</span>
                    </div>
                  </td>
                  <td className="py-3 px-4 font-bold text-[var(--ink)]">Tim {firstName(a.team)}</td>
                  <td className="py-3 px-4 text-[var(--mut)] font-bold">{a.segment}</td>
                  <td className="py-3 px-4">
                    <span
                      className={`inline-block text-[11px] font-extrabold px-2.5 py-1 rounded-full border-2 border-[var(--bd)] ${
                        a.role === 'mentor'
                          ? 'bg-[var(--t2)] text-[#00964d]'
                          : 'bg-[var(--t1)] text-[var(--pur)]'
                      }`}
                    >
                      {a.role === 'mentor' ? 'Mentor' : 'Partner'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-[var(--mut)] font-semibold">
                    {a.role === 'mentor' ? STRENGTH_LABELS[a.strongest] : `Kejar ${GAP_LABELS[a.weakest]}`}
                  </td>
                  <td className="py-3 px-4 text-right fr text-[15px] text-[var(--pur)] tabular-nums">
                    {a.perf.ptbPct}%
                  </td>
                  <td className="py-3 px-4 text-right fr text-[15px] text-[#00964d] tabular-nums">
                    {a.perf.cairPct}%
                  </td>
                  <td
                    className={`py-3 px-4 text-right fr text-[15px] tabular-nums ${
                      a.perf.koCount > 0 ? 'text-[var(--pink)]' : 'text-[var(--mut)]'
                    }`}
                  >
                    {a.perf.koCount}
                  </td>
                  <td className="py-3 px-4 text-right fr text-[16px] text-[var(--ink)] tabular-nums">
                    {a.pi.toFixed(1)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
