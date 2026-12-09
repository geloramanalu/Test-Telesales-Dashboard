import type {
  AgentPerformance,
  AgentProfile,
  DailyRow,
  FeedbackRow,
  GapKey,
  HubSettings,
  MatchBreakdown,
  MatchRow,
  MetricKey,
  MissionRow,
  QaRow,
  SwipeRow,
  WeekWindow,
} from '../types/telesales.ts';

export const DEFAULT_TARGETS = {
  'Aktivasi Ath': { ptb: 45, amt: 28_000_000 },
  Cashloan: { ptb: 38, amt: 6_000_000 },
  Paylater: { ptb: 80, amt: 24_000_000 },
};

export const DEFAULT_SLOTS = [
  'Rabu 16:00',
  'Rabu 17:00',
  'Kamis 16:00',
  'Kamis 17:00',
  'Jumat 16:00',
  'Jumat 17:00',
];

export const DEFAULT_GOOGLE_SHEET_ID = '1d9oX43Wjlpmw-_7zFh7LIT1R7FZkSU3vfSpmfuNVpAI';

export const DEFAULT_TL_EMAILS: Record<string, string> = {
  'Selly Anita Pratiwi': 'gelora.manalu@indodanafintech.co.id',
  Renny: 'gelora.manalu@indodanafintech.co.id',
  'Elida Wati Manalu': 'gelora.manalu@indodanafintech.co.id',
  'Hudi Alfianto': 'gelora.manalu@indodanafintech.co.id',
};

function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export const DEFAULT_SETTINGS: HubSettings = {
  month: getCurrentMonthKey(),
  weekStarts: [1, 8, 15, 22],
  mentorShare: 0.35,
  demoAutoLike: false,
  autoLikeMin: 82,
  proRataMode: 'active',
  slots: DEFAULT_SLOTS,
  targets: DEFAULT_TARGETS,
  googleSheetId: DEFAULT_GOOGLE_SHEET_ID,
  sheetWebhookUrl: '',
  tlEmails: { ...DEFAULT_TL_EMAILS },
};

export const MISSIONS_BY_GAP: Record<GapKey, string[]> = {
  ko: [
    'Bedah penyebab KO terakhir biar insentif aman tanpa deduction',
    'Cek bareng checklist anti-KO sebelum submit ACW',
  ],
  ptb: [
    'Latihan bedain PTB valid vs bukan PTB di rekaman terakhir',
    'Roleplay teknik probing & konfirmasi komitmen biar % PTB makin tinggi',
  ],
  cair: [
    'Bedah rekaman call buat poles delivery offering biar lebih meyakinkan',
    'Roleplay intonation yang natural plus sisipin urgency buat dorong disburse',
  ],
};

export type MetricStatus = 'ok' | 'need improvement';
export type KoBucket = '> 1' | '<= 1';

export interface CoachingPlan {
  ptbStatus: MetricStatus;
  disburseStatus: MetricStatus;
  koBucket: KoBucket;
  loveLanguage: string;
  missions: string[];
}

export function getCoachingPlanFromStatus(
  ptbStatus: MetricStatus,
  disburseStatus: MetricStatus,
  koBucket: KoBucket
): CoachingPlan {
  if (ptbStatus === 'ok' && disburseStatus === 'ok' && koBucket === '> 1') {
    return {
      ptbStatus,
      disburseStatus,
      koBucket,
      loveLanguage: 'ngobrolin anti-KO',
      missions: [
        'Bedah penyebab KO terakhir biar insentif aman tanpa deduction',
        'Cek bareng checklist anti-KO sebelum submit ACW',
      ],
    };
  }
  if (ptbStatus === 'need improvement' && disburseStatus === 'ok' && koBucket === '> 1') {
    return {
      ptbStatus,
      disburseStatus,
      koBucket,
      loveLanguage: 'naikin % PTB & anti-KO',
      missions: [
        'Latihan bedain PTB valid vs bukan PTB dari rekaman terakhir',
        'Cari bareng 1–2 cara konkret buat naikin % PTB minggu ini',
        'Cek cepat checklist anti-KO sebelum submit ACW biar insentif aman',
      ],
    };
  }
  if (ptbStatus === 'ok' && disburseStatus === 'need improvement' && koBucket === '> 1') {
    return {
      ptbStatus,
      disburseStatus,
      koBucket,
      loveLanguage: 'poles offering & anti-KO',
      missions: [
        'Roleplay offering quality fokus di delivery yang jelas & nggak berbelit',
        'Latihan intonation & bangun urgency biar nasabah langsung mantap cair',
        'Review singkat poin anti-KO biar closing naik tanpa potongan insentif',
      ],
    };
  }
  if (ptbStatus === 'need improvement' && disburseStatus === 'need improvement' && koBucket === '> 1') {
    return {
      ptbStatus,
      disburseStatus,
      koBucket,
      loveLanguage: 'glow up bareng (KO, PTB, Offering)',
      missions: [
        'Cek bareng checklist anti-KO sebelum submit ACW biar bebas deduction',
        'Bedah rekaman terakhir buat cari cara cepat naikin % PTB',
        'Roleplay offering quality: rapihin delivery, intonation, dan urgency',
      ],
    };
  }
  if (ptbStatus === 'ok' && disburseStatus === 'ok' && koBucket === '<= 1') {
    return {
      ptbStatus,
      disburseStatus,
      koBucket,
      loveLanguage: 'tukar jurus top performer',
      missions: [
        'Tukar 1 best practice paling ampuh yang bikin PTB & Disburse stabil',
        'Bahas cara jaga konsistensi biar tetap zero-KO sampai akhir bulan',
      ],
    };
  }
  if (ptbStatus === 'need improvement' && disburseStatus === 'ok' && koBucket === '<= 1') {
    return {
      ptbStatus,
      disburseStatus,
      koBucket,
      loveLanguage: 'gaspol naikin % PTB',
      missions: [
        'Latihan bedain PTB valid vs bukan PTB di rekaman terakhir',
        'Roleplay teknik probing & konfirmasi komitmen biar % PTB makin tinggi',
      ],
    };
  }
  if (ptbStatus === 'ok' && disburseStatus === 'need improvement' && koBucket === '<= 1') {
    return {
      ptbStatus,
      disburseStatus,
      koBucket,
      loveLanguage: 'upgrade offering biar makin cair',
      missions: [
        'Bedah rekaman call buat poles delivery offering biar lebih meyakinkan',
        'Roleplay intonation yang natural plus sisipin urgency buat dorong disburse',
      ],
    };
  }
  return {
    ptbStatus,
    disburseStatus,
    koBucket,
    loveLanguage: 'duet maut PTB & offering',
    missions: [
      'Review rekaman terakhir buat cari celah paling cepat naikin % PTB',
      'Roleplay offering quality fokus di delivery, intonation, dan urgency',
    ],
  };
}

export function getCoachingPlan(perf: AgentPerformance): CoachingPlan {
  const ptbStatus: MetricStatus = perf.ptbPct >= 100 ? 'ok' : 'need improvement';
  const disburseStatus: MetricStatus = perf.cairPct >= 100 ? 'ok' : 'need improvement';
  const koBucket: KoBucket = perf.koCount > 1 ? '> 1' : '<= 1';
  return getCoachingPlanFromStatus(ptbStatus, disburseStatus, koBucket);
}

export const STRENGTH_LABELS: Record<MetricKey, string> = {
  ptb: 'Jago Validasi PTB',
  cair: 'Jago Closing Pencairan',
  ko: 'Si Rapi Anti-KO',
};

export const GAP_LABELS: Record<GapKey, string> = {
  ptb: 'PTB',
  cair: 'pencairan',
  ko: 'anti-KO',
};

export const QUIPS = [
  'Kamu & {n} resmi jodoh belajar. KUA-nya di jam huddle, penghulunya TL.',
  '{n} ternyata swipe kanan juga! Ini bukan kebetulan, ini kecocokan performa.',
  'Belajar bareng di sela ACW. Kamu & {n} siap kejar target bareng.',
  'Fix berjodoh! Target minggu ini: 15 menit ngobrol santai & nol KO.',
  'Restu TL sudah turun. Tinggal pilih jam kencan belajar sama {n}.',
];

export const SENT_TOASTS = [
  'Terkirim ke {n}. Tinggal tunggu dia swipe balik.',
  'Sinyal belajar terkirim ke {n}. Tunggu konfirmasi partner.',
  'Sudah kirim ajakan ke {n}. Cek lagi saat dia online.',
];

export const PASS_TOASTS = [
  'Lewat dulu, lanjut cek kandidat berikutnya.',
  'Oke, simpan energi buat partner yang lebih pas.',
  'Next! Masih ada kandidat lain di deck.',
];

const METRIC_KEYS: MetricKey[] = ['ptb', 'cair', 'ko'];

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

export function normalizeSegment(seg: string): string {
  return seg.trim().toLowerCase();
}

export function isSameSegment(a: string, b: string): boolean {
  return normalizeSegment(a) === normalizeSegment(b);
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

export function initials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .map((w) => w[0]?.toUpperCase() || '')
    .slice(0, 2)
    .join('');
}

export function makePairKey(a: string, b: string): string {
  return [a, b].sort((x, y) => x.localeCompare(y)).join('|');
}

export function daysInMonth(monthStr: string): number {
  const [y, m] = monthStr.split('-').map(Number);
  if (!y || !m) return 30;
  return new Date(y, m, 0).getDate();
}

export function getReferenceDay(monthStr: string, now = new Date()): number {
  const [y, m] = monthStr.split('-').map(Number);
  if (now.getFullYear() === y && now.getMonth() + 1 === m) {
    return now.getDate();
  }
  return daysInMonth(monthStr);
}

export function formatMonthShort(monthStr: string): string {
  const [y, m] = monthStr.split('-').map(Number);
  if (!y || !m) return monthStr;
  return new Date(y, m - 1, 1).toLocaleDateString('id-ID', { month: 'short' });
}

export function buildWeeks(monthStr: string, starts: number[]): WeekWindow[] {
  const dim = daysInMonth(monthStr);
  const cleanStarts = [...new Set(starts.filter((n) => n >= 1 && n <= dim))].sort((a, b) => a - b);
  if (cleanStarts.length === 0 || cleanStarts[0] !== 1) {
    cleanStarts.unshift(1);
  }
  const monLabel = formatMonthShort(monthStr);
  return cleanStarts.map((s, idx) => {
    const end = (cleanStarts[idx + 1] ?? dim + 1) - 1;
    return {
      index: idx,
      start: s,
      end,
      weekKey: `${monthStr}-${pad2(s)}`,
      label: `${s}–${end} ${monLabel}`,
    };
  });
}

export function normalizeWeekKey(raw: string, monthStr?: string): string {
  if (!raw) return '';
  const parts = raw.trim().split('-');
  if (parts.length === 3) {
    const y = parts[0];
    const m = pad2(Number(parts[1]));
    const d = pad2(Number(parts[2]));
    return `${y}-${m}-${d}`;
  }
  if (monthStr && /^\d+$/.test(raw.trim())) {
    return `${monthStr}-${pad2(Number(raw.trim()))}`;
  }
  return raw.trim();
}

export function extractDayFromIso(dateStr: string): number {
  const parts = dateStr.trim().split('-');
  return parts.length === 3 ? Number(parts[2]) || 0 : 0;
}

export function getScheduledWorkingDays(monthStr: string, week: WeekWindow, refDay: number): number {
  const [y, m] = monthStr.split('-').map(Number);
  const limit = Math.min(week.end, refDay);
  let count = 0;
  for (let d = week.start; d <= limit; d++) {
    if (new Date(y, m - 1, d).getDay() !== 0) count++;
  }
  return count;
}

export function getMetricAchievement(perf: AgentPerformance, key: MetricKey): number {
  if (key === 'ko') {
    return Math.max(0, 100 - perf.koCount * 40);
  }
  return key === 'ptb' ? perf.ptbPct : perf.cairPct;
}

export function computePerformance(
  agentName: string,
  segment: string,
  week: WeekWindow,
  dailyRows: DailyRow[],
  qaRows: QaRow[],
  settings: HubSettings,
  refDay: number
): AgentPerformance {
  const weekDaily = dailyRows.filter((r) => {
    if (r.agent_name !== agentName || !r.date.startsWith(settings.month)) return false;
    const d = extractDayFromIso(r.date);
    return d >= week.start && d <= week.end;
  });

  const activeDays = new Set(weekDaily.map((r) => r.date)).size;
  const calendarDays = getScheduledWorkingDays(settings.month, week, refDay);
  const effectiveDays =
    settings.proRataMode === 'active'
      ? activeDays > 0
        ? activeDays
        : calendarDays
      : calendarDays;

  const target = settings.targets[segment] || { ptb: 40, amt: 10_000_000 };
  const totalPtb = weekDaily.reduce((acc, r) => acc + r.ptb, 0);
  const totalAccounts = weekDaily.reduce((acc, r) => acc + r.disburse_account, 0);
  const totalAmount = weekDaily.reduce((acc, r) => acc + r.disburse_amount, 0);

  const ptbDenom = target.ptb * effectiveDays;
  const amtDenom = target.amt * effectiveDays;

  const ptbPct = ptbDenom > 0 ? Math.round((totalPtb / ptbDenom) * 100) : 0;
  const cairPct = amtDenom > 0 ? Math.round((totalAmount / amtDenom) * 100) : 0;

  const weekKo = qaRows.filter((q) => {
    if (q.agent_name !== agentName || !q.week_start.startsWith(settings.month)) return false;
    const d = extractDayFromIso(q.week_start);
    return d >= week.start && d <= week.end;
  });

  const koCount = weekKo.reduce((acc, q) => acc + q.ko_count, 0);

  return {
    ptbPct,
    cairPct,
    koCount,
    totalPtb,
    totalAccounts,
    totalAmount,
    activeDays,
    calendarDays,
    effectiveDays,
  };
}

export function computePerformanceIndex(perf: AgentPerformance): number {
  // Soft-cap PTB & Pencairan at 120% so one spike does not mask the other, minus 15 per KO
  const ptbPart = Math.min(120, perf.ptbPct) * 0.3;
  const cairPart = Math.min(120, perf.cairPct) * 0.7;
  const koPenalty = perf.koCount * 15;
  return Number((ptbPart + cairPart - koPenalty).toFixed(1));
}

export function computeKoFreeStreak(
  agentName: string,
  segment: string,
  currentWeekIndex: number,
  weeks: WeekWindow[],
  dailyRows: DailyRow[],
  qaRows: QaRow[],
  settings: HubSettings,
  refDay: number
): number {
  let streak = 0;
  for (let i = currentWeekIndex; i >= 0; i--) {
    const p = computePerformance(agentName, segment, weeks[i], dailyRows, qaRows, settings, refDay);
    if (p.activeDays === 0 || p.koCount > 0) break;
    streak++;
  }
  return streak;
}

export function getWeakestDimension(perf: AgentPerformance): GapKey {
  if (perf.koCount > 0) return 'ko';
  return perf.ptbPct <= perf.cairPct ? 'ptb' : 'cair';
}

export function getStrongestDimension(perf: AgentPerformance): MetricKey {
  return METRIC_KEYS.reduce<MetricKey>(
    (maxKey, k) => (getMetricAchievement(perf, k) > getMetricAchievement(perf, maxKey) ? k : maxKey),
    'ptb'
  );
}

export function buildAgentProfiles(
  dailyRows: DailyRow[],
  qaRows: QaRow[],
  swipes: SwipeRow[],
  weekIndex: number,
  weeks: WeekWindow[],
  settings: HubSettings
): AgentProfile[] {
  const week = weeks[weekIndex] || weeks[0];
  if (!week) return [];
  const refDay = getReferenceDay(settings.month);

  // Build unique agent registry from monthly daily rows (or fallback all daily rows)
  const monthRows = dailyRows.filter((r) => r.date.startsWith(settings.month));
  const sourceRows = monthRows.length > 0 ? monthRows : dailyRows;
  const registry = new Map<string, { name: string; segment: string; team: string }>();
  for (const row of sourceRows) {
    registry.set(row.agent_name, {
      name: row.agent_name,
      segment: row.segment,
      team: row.team,
    });
  }

  // Count mutual matches in this week for mentor load balancing
  const weekSwipes = swipes.filter((s) => normalizeWeekKey(s.week_start, settings.month) === week.weekKey);
  const likeSet = new Set(
    weekSwipes.filter((s) => s.action === 'like').map((s) => `${s.from_agent}::${s.to_agent}`)
  );

  const matchCounts = new Map<string, number>();
  for (const key of likeSet) {
    const [from, to] = key.split('::');
    if (likeSet.has(`${to}::${from}`) && from < to) {
      matchCounts.set(from, (matchCounts.get(from) || 0) + 1);
      matchCounts.set(to, (matchCounts.get(to) || 0) + 1);
    }
  }

  const rawProfiles = [...registry.values()].map((meta) => {
    const perf = computePerformance(meta.name, meta.segment, week, dailyRows, qaRows, settings, refDay);
    const pi = computePerformanceIndex(perf);
    const streak = computeKoFreeStreak(
      meta.name,
      meta.segment,
      weekIndex,
      weeks,
      dailyRows,
      qaRows,
      settings,
      refDay
    );
    return {
      id: meta.name,
      name: meta.name,
      segment: meta.segment,
      team: meta.team,
      perf,
      pi,
      role: 'mentee' as 'mentor' | 'mentee',
      streak,
      strongest: getStrongestDimension(perf),
      weakest: getWeakestDimension(perf),
      matchCount: matchCounts.get(meta.name) || 0,
    };
  });

  // Group by segment so every segment has its own mentor(s) and sharing sessions stay viable
  const bySegment = new Map<string, typeof rawProfiles>();
  for (const profile of rawProfiles) {
    const segKey = normalizeSegment(profile.segment);
    const list = bySegment.get(segKey) || [];
    list.push(profile);
    bySegment.set(segKey, list);
  }

  const mentorIds = new Set<string>();
  for (const segMembers of bySegment.values()) {
    if (segMembers.length < 2) continue;
    const desiredMentors = Math.min(
      segMembers.length - 1,
      Math.max(1, Math.round(segMembers.length * settings.mentorShare))
    );
    const eligibleInSeg = segMembers
      .filter((a) => a.perf.koCount === 0 && a.perf.cairPct > 100 && a.perf.ptbPct > 100)
      .sort((a, b) => b.pi - a.pi);
    eligibleInSeg.slice(0, desiredMentors).forEach((m) => mentorIds.add(m.id));
  }

  return rawProfiles.map((p) => ({
    ...p,
    role: mentorIds.has(p.id) ? 'mentor' : 'mentee',
  }));
}

export function computeMatchBreakdown(pairA: AgentProfile, pairB: AgentProfile): MatchBreakdown {
  const mentor = pairA.role === 'mentor' ? pairA : pairB;
  const mentee = pairA.role === 'mentor' ? pairB : pairA;

  const primaryGap = mentee.weakest;
  const primaryKey: MetricKey = primaryGap;

  const sortedByWeakness = [...METRIC_KEYS].sort(
    (x, y) => getMetricAchievement(mentee.perf, x) - getMetricAchievement(mentee.perf, y)
  );
  const secondaryKey = sortedByWeakness.find((k) => k !== primaryKey) || 'cair';

  const primaryDelta = getMetricAchievement(mentor.perf, primaryKey) - getMetricAchievement(mentee.perf, primaryKey);
  const secondaryDelta =
    getMetricAchievement(mentor.perf, secondaryKey) - getMetricAchievement(mentee.perf, secondaryKey);

  const sameSegment = isSameSegment(mentor.segment, mentee.segment);
  const sameTeam = mentor.team === mentee.team;

  let score = 63;
  score += clamp(primaryDelta * 0.42, -5, 24);
  score += clamp(secondaryDelta * 0.16, -2, 7);
  if (sameTeam) score += 4;
  score += Math.min(5, mentor.streak * 1.5);
  score -= mentor.matchCount * 5;

  const finalScore = clamp(Math.round(score), 58, 99);

  const reasons: string[] = [];
  if (primaryDelta > 0) {
    reasons.push(`Mentor unggul +${Math.round(primaryDelta)}% di ${GAP_LABELS[primaryGap]}`);
  }

  return {
    score: finalScore,
    reasons,
    primaryGap,
    sameSegment,
    crossTeam: !sameTeam,
    mentorLoad: mentor.matchCount,
  };
}

export function getMutualMatches(
  agentId: string,
  agents: AgentProfile[],
  swipes: SwipeRow[],
  weekKey: string,
  monthStr: string
): AgentProfile[] {
  const me = agents.find((a) => a.id === agentId);
  if (!me) return [];
  const weekSwipes = swipes.filter((s) => normalizeWeekKey(s.week_start, monthStr) === weekKey);
  const likesFromMe = new Set(
    weekSwipes.filter((s) => s.from_agent === agentId && s.action === 'like').map((s) => s.to_agent)
  );
  const likesToMe = new Set(
    weekSwipes.filter((s) => s.to_agent === agentId && s.action === 'like').map((s) => s.from_agent)
  );

  return agents.filter(
    (a) => a.id !== agentId && isSameSegment(a.segment, me.segment) && likesFromMe.has(a.id) && likesToMe.has(a.id)
  );
}

export function getDeckForAgent(
  me: AgentProfile | undefined,
  agents: AgentProfile[],
  swipes: SwipeRow[],
  weekKey: string,
  monthStr: string
): AgentProfile[] {
  if (!me) return [];
  const weekSwipes = swipes.filter((s) => normalizeWeekKey(s.week_start, monthStr) === weekKey);
  const alreadySwiped = new Set(weekSwipes.filter((s) => s.from_agent === me.id).map((s) => s.to_agent));

  return agents
    .filter(
      (candidate) =>
        candidate.id !== me.id &&
        isSameSegment(candidate.segment, me.segment) &&
        candidate.role !== me.role &&
        !alreadySwiped.has(candidate.id)
    )
    .sort((a, b) => computeMatchBreakdown(me, b).score - computeMatchBreakdown(me, a).score);
}

export function getConflictingSlots(
  agentId: string,
  otherAgentId: string,
  matches: MatchRow[],
  weekKey: string,
  monthStr: string
): Set<string> {
  const currentPair = makePairKey(agentId, otherAgentId);
  const conflicts = new Set<string>();
  for (const m of matches) {
    if (normalizeWeekKey(m.week_start, monthStr) !== weekKey || !m.slot) continue;
    const pair = makePairKey(m.mentor, m.mentee);
    if (pair === currentPair) continue;
    if (m.mentor === agentId || m.mentee === agentId || m.mentor === otherAgentId || m.mentee === otherAgentId) {
      conflicts.add(m.slot);
    }
  }
  return conflicts;
}

export function generateSeedDataset(monthStr = '2026-11'): {
  daily: DailyRow[];
  qa_weekly: QaRow[];
  swipes: SwipeRow[];
  matches: MatchRow[];
  missions: MissionRow[];
  feedbacks: FeedbackRow[];
} {
  const BASE: Array<[string, string, string, number, number]> = [
    ['Adesty Karunia Fatma', 'Aktivasi Ath', 'Selly Anita Pratiwi', 50, 7.2],
    ['Adilah Indrayanti', 'Cashloan', 'Renny', 36, 2.0],
    ['Affdhalus Kafful', 'Paylater', 'Hudi Alfianto', 88, 5.9],
    ['Agung Syahrial Ibrahim', 'Cashloan', 'Elida Wati Manalu', 46, 2.9],
    ['Alda Marda Ningsih', 'Cashloan', 'Elida Wati Manalu', 35, 1.7],
    ['Alfi Hidayatullah', 'Cashloan', 'Elida Wati Manalu', 31, 0.9],
    ['Bella Safitri', 'Paylater', 'Hudi Alfianto', 95, 7.0],
    ['Citra Permata', 'Aktivasi Ath', 'Selly Anita Pratiwi', 58, 9.0],
    ['Dewi Lestari', 'Cashloan', 'Renny', 44, 4.5],
    ['Eko Prasetyo', 'Paylater', 'Hudi Alfianto', 70, 3.2],
    ['Fina Rahmawati', 'Aktivasi Ath', 'Selly Anita Pratiwi', 42, 4.0],
    ['Galih Wicaksono', 'Cashloan', 'Renny', 40, 3.6],
  ];

  const ticketSizes: Record<string, number> = {
    'Aktivasi Ath': 8_400_000,
    Cashloan: 4_500_000,
    Paylater: 4_900_000,
  };

  const rand = (a: number, b: number) => {
    const x = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };

  const [y, m] = monthStr.split('-').map(Number);
  const limit = getReferenceDay(monthStr);
  const daily: DailyRow[] = [];
  const qa_weekly: QaRow[] = [];

  BASE.forEach((b, i) => {
    for (let d = 1; d <= limit; d++) {
      if (new Date(y, m - 1, d).getDay() === 0) continue;
      const ptb = Math.round(b[3] * (0.75 + 0.5 * rand(i, d)));
      const acc = Math.round(((ptb * b[4]) / 100) * (0.7 + 0.6 * rand(i + 50, d)));
      const amt = Math.round(acc * (ticketSizes[b[1]] || 5_000_000) * (0.8 + 0.4 * rand(i + 90, d)));
      daily.push({
        date: `${monthStr}-${pad2(d)}`,
        agent_name: b[0],
        segment: b[1],
        team: b[2],
        ptb,
        disburse_account: acc,
        disburse_amount: amt,
      });
    }

    [1, 8, 15, 22].forEach((d) => {
      if (d <= limit) {
        const ko = rand(i, d + 9) > 0.8 ? 1 : 0;
        qa_weekly.push({
          week_start: `${monthStr}-${pad2(d)}`,
          agent_name: b[0],
          qa_score: Number((80 + 17 * rand(i * 3, d) - ko * 5).toFixed(1)),
          ko_count: ko,
        });
      }
    });
  });

  return {
    daily,
    qa_weekly,
    swipes: [],
    matches: [],
    missions: [],
    feedbacks: [],
  };
}

export function parseSpreadsheetId(input: string): string {
  const clean = input.trim();
  if (!clean) return '';
  const match = clean.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) return match[1];
  return clean;
}

export function isAllowedAppsScriptUrl(rawUrl: string): boolean {
  const clean = rawUrl.trim();
  if (!clean) return true;
  try {
    const parsed = new URL(clean);
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname === 'script.google.com' ||
      parsed.hostname.endsWith('.script.google.com') ||
      parsed.hostname === 'script.googleusercontent.com' ||
      parsed.hostname.endsWith('.googleusercontent.com')
    );
  } catch {
    return false;
  }
}

export function buildAppsScriptTemplate(sheetId: string): string {
  const safeId = parseSpreadsheetId(sheetId) || DEFAULT_GOOGLE_SHEET_ID;
  return `// Tempel di Extensions -> Apps Script pada Google Sheet Anda
const SHEET_ID = '${safeId}';
const TAB_NAME = 'Schedules';

const HEADERS = [
  'week_start',
  'minggu',
  'hari',
  'tanggal_sesi',
  'jam',
  'start_iso',
  'end_iso',
  'segmen',
  'agent_mentee',
  'agent_mentor',
  'tl_mentee',
  'tl_mentor',
  'email_tl',
  'judul_event',
  'deskripsi_event',
  'calendar_event_id',
  'updated_at'
];

function doGet() {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, sheetId: SHEET_ID, message: 'Telesales Dashboard webhook aktif' }))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const rowData = payload.row || payload;
    const targetSheetId = payload.sheetId || SHEET_ID;

    const ss = SpreadsheetApp.openById(targetSheetId);
    let sheet = ss.getSheetByName(TAB_NAME);
    if (!sheet) {
      sheet = ss.insertSheet(TAB_NAME);
      sheet.appendRow(HEADERS);
    } else if (sheet.getLastRow() === 0) {
      sheet.appendRow(HEADERS);
    }

    const values = sheet.getDataRange().getValues();
    let existingRowIndex = -1;
    let existingEventId = '';

    for (let i = 1; i < values.length; i++) {
      if (
        String(values[i][0]) === String(rowData.week_start || '') &&
        String(values[i][9]) === String(rowData.agent_mentor || '') &&
        String(values[i][8]) === String(rowData.agent_mentee || '')
      ) {
        existingRowIndex = i + 1;
        existingEventId = String(values[i][15] || '');
        break;
      }
    }

    let calendarEventId = existingEventId;
    if (rowData.start_iso && rowData.end_iso) {
      const start = new Date(rowData.start_iso);
      const end = new Date(rowData.end_iso);
      const guests = String(rowData.email_tl || '')
        .split(',')
        .map(function (s) { return s.trim(); })
        .filter(Boolean)
        .join(',');

      if (!calendarEventId) {
        const event = CalendarApp.getDefaultCalendar().createEvent(
          rowData.judul_event || 'Jodoh Belajar Mentoring',
          start,
          end,
          {
            description: rowData.deskripsi_event || '',
            guests: guests,
            sendInvites: Boolean(guests),
          }
        );
        calendarEventId = event.getId();
      }
    }

    const record = [
      rowData.week_start || '',
      rowData.minggu || '',
      rowData.hari || '',
      rowData.tanggal_sesi || '',
      rowData.jam || '',
      rowData.start_iso || '',
      rowData.end_iso || '',
      rowData.segmen || '',
      rowData.agent_mentee || '',
      rowData.agent_mentor || '',
      rowData.tl_mentee || '',
      rowData.tl_mentor || '',
      rowData.email_tl || '',
      rowData.judul_event || '',
      rowData.deskripsi_event || '',
      calendarEventId || '',
      rowData.updated_at || new Date().toISOString()
    ];

    if (existingRowIndex > 0) {
      sheet.getRange(existingRowIndex, 1, 1, HEADERS.length).setValues([record]);
    } else {
      sheet.appendRow(record);
    }

    return ContentService
      .createTextOutput(JSON.stringify({
        ok: true,
        action: existingRowIndex > 0 ? 'updated' : 'appended',
        calendarEventId: calendarEventId || ''
      }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService
      .createTextOutput(JSON.stringify({ ok: false, error: String(err && err.message ? err.message : err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}`;
}
