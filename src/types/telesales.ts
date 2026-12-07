export type SegmentName = 'Aktivasi Ath' | 'Cashloan' | 'Paylater' | string;

export interface DailyRow {
  date: string; // YYYY-MM-DD
  agent_name: string;
  segment: SegmentName;
  team: string;
  ptb: number;
  disburse_account: number;
  disburse_amount: number;
}

export interface QaRow {
  week_start: string; // YYYY-MM-DD
  agent_name: string;
  qa_score: number;
  ko_count: number;
}

export type SwipeAction = 'like' | 'pass';

export interface SwipeRow {
  week_start: string; // YYYY-MM-DD or YYYY-MM-D
  from_agent: string;
  to_agent: string;
  action: SwipeAction;
  updated_at?: string;
  auto?: boolean;
}

export interface MatchRow {
  week_start: string;
  mentor: string;
  mentee: string;
  slot: string;
  updated_at?: string;
  sheetStatus?: 'pending' | 'sent' | 'error' | 'skipped';
  sheetSyncedAt?: string;
  sheetError?: string;
  calendarEventId?: string;
}

export interface ScheduleSheetRow {
  week_start: string;
  minggu: string;
  hari: string;
  tanggal_sesi: string;
  jam: string;
  start_iso: string;
  end_iso: string;
  segmen: string;
  agent_mentee: string;
  agent_mentor: string;
  tl_mentee: string;
  tl_mentor: string;
  email_tl: string;
  judul_event: string;
  deskripsi_event: string;
  updated_at: string;
}

export interface MissionRow {
  week_start: string;
  pair_key: string;
  mission_idx: number;
  done: boolean;
  updated_by?: string;
  updated_at?: string;
}

export interface FeedbackRow {
  week_start: string;
  mentor: string;
  mentee: string;
  slot: string;
  feedback: string;
  updated_at: string;
}

export interface SegmentTarget {
  ptb: number;
  amt: number;
}

export interface HubSettings {
  month: string; // YYYY-MM
  weekStarts: number[];
  mentorShare: number;
  demoAutoLike: boolean;
  autoLikeMin: number;
  proRataMode: 'active' | 'calendar';
  slots: string[];
  targets: Record<string, SegmentTarget>;
  googleSheetId: string;
  sheetWebhookUrl: string;
  tlEmails: Record<string, string>;
}

export interface SheetSyncMeta {
  webhookConfigured: boolean;
  sheetId: string;
  lastSyncAt: string | null;
  lastError: string | null;
}

export interface HubDataset {
  daily: DailyRow[];
  qa_weekly: QaRow[];
  swipes: SwipeRow[];
  matches: MatchRow[];
  missions: MissionRow[];
  feedbacks: FeedbackRow[];
  settings: HubSettings;
  sheetSync: SheetSyncMeta;
}

export type MetricKey = 'ptb' | 'cair' | 'ko';
export type GapKey = MetricKey;

export interface AgentPerformance {
  ptbPct: number;
  cairPct: number;
  koCount: number;
  totalPtb: number;
  totalAccounts: number;
  totalAmount: number;
  activeDays: number;
  calendarDays: number;
  effectiveDays: number;
}

export interface AgentProfile {
  id: string;
  name: string;
  segment: string;
  team: string;
  perf: AgentPerformance;
  pi: number;
  role: 'mentor' | 'mentee';
  streak: number;
  strongest: MetricKey;
  weakest: GapKey;
  matchCount: number;
}

export interface MatchBreakdown {
  score: number;
  reasons: string[];
  primaryGap: GapKey;
  sameSegment: boolean;
  crossTeam: boolean;
  mentorLoad: number;
}

export interface WeekWindow {
  index: number;
  start: number;
  end: number;
  weekKey: string; // YYYY-MM-DD
  label: string;
}
