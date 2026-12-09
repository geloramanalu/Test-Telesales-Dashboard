import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type {
  FeedbackRow,
  HubDataset,
  HubSettings,
  MatchRow,
  MissionRow,
  SheetSyncMeta,
  SwipeAction,
  SwipeRow,
} from '../types/telesales.ts';
import {
  buildAgentProfiles,
  buildWeeks,
  computeMatchBreakdown,
  DEFAULT_GOOGLE_SHEET_ID,
  DEFAULT_SETTINGS,
  DEFAULT_TL_EMAILS,
  generateSeedDataset,
  getCoachingPlan,
  getConflictingSlots,
  getReferenceDay,
  isAllowedAppsScriptUrl,
  isSameSegment,
  makePairKey,
  normalizeWeekKey,
  parseSpreadsheetId,
} from './telesalesEngine.ts';
import { buildScheduleSheetRow, resolveSlotWibParts } from './calendarIcs.ts';
import { postAppsScriptDirect } from './staticFallback.ts';

const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim();

let client: SupabaseClient | null = null;

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

function getSupabase(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      realtime: {
        params: {
          eventsPerSecond: 10,
        },
      },
    });
  }
  return client;
}

function defaultSettingsObject(): HubSettings {
  return {
    ...DEFAULT_SETTINGS,
    googleSheetId: DEFAULT_GOOGLE_SHEET_ID,
    sheetWebhookUrl: '',
    tlEmails: { ...DEFAULT_TL_EMAILS },
  };
}

function defaultSheetSync(settings: HubSettings, prev?: Partial<SheetSyncMeta>): SheetSyncMeta {
  const webhookUrl = (settings.sheetWebhookUrl || '').trim();
  return {
    webhookConfigured: isAllowedAppsScriptUrl(webhookUrl),
    sheetId: settings.googleSheetId || DEFAULT_GOOGLE_SHEET_ID,
    lastSyncAt: prev?.lastSyncAt ?? null,
    lastError: prev?.lastError ?? null,
  };
}

interface DbSwipeRow {
  week_start: string;
  from_agent: string;
  to_agent: string;
  action: SwipeAction;
  updated_at: string;
  auto: boolean;
}

interface DbMatchRow {
  week_start: string;
  mentor: string;
  mentee: string;
  slot: string;
  updated_at: string;
  sheet_status: 'pending' | 'sent' | 'error' | 'skipped' | null;
  sheet_synced_at: string | null;
  sheet_error: string | null;
  calendar_event_id: string | null;
}

interface DbMissionRow {
  week_start: string;
  pair_key: string;
  mission_idx: number;
  done: boolean;
  updated_by: string | null;
  updated_at: string;
}

interface DbFeedbackRow {
  week_start: string;
  mentor: string;
  mentee: string;
  slot: string;
  feedback: string;
  updated_at: string;
}

interface DbSettingsRow {
  id: string;
  settings: Partial<HubSettings>;
  sheet_sync: Partial<SheetSyncMeta>;
  updated_at: string;
}

export async function loadSupabaseDataset(): Promise<HubDataset> {
  const sb = getSupabase();

  const [swipesRes, matchesRes, missionsRes, feedbacksRes, settingsRes] = await Promise.all([
    sb.from('swipes').select('*'),
    sb.from('matches').select('*'),
    sb.from('missions').select('*'),
    sb.from('feedbacks').select('*'),
    sb.from('hub_settings').select('*').eq('id', 'default').maybeSingle(),
  ]);

  if (swipesRes.error) throw new Error(swipesRes.error.message);
  if (matchesRes.error) throw new Error(matchesRes.error.message);
  if (missionsRes.error) throw new Error(missionsRes.error.message);
  if (feedbacksRes.error) throw new Error(feedbacksRes.error.message);
  if (settingsRes.error) throw new Error(settingsRes.error.message);

  let settings = defaultSettingsObject();
  let sheetSync = defaultSheetSync(settings);

  const existingSettings = settingsRes.data as DbSettingsRow | null;
  if (existingSettings?.settings) {
    settings = {
      ...settings,
      ...existingSettings.settings,
      targets: { ...settings.targets, ...(existingSettings.settings.targets || {}) },
      tlEmails: { ...settings.tlEmails, ...(existingSettings.settings.tlEmails || {}) },
    };
    sheetSync = defaultSheetSync(settings, existingSettings.sheet_sync);
  } else {
    await sb.from('hub_settings').upsert({
      id: 'default',
      settings,
      sheet_sync: sheetSync,
      updated_at: new Date().toISOString(),
    });
  }

  const seed = generateSeedDataset(settings.month);

  const swipes: SwipeRow[] = ((swipesRes.data || []) as DbSwipeRow[]).map((r) => ({
    week_start: r.week_start,
    from_agent: r.from_agent,
    to_agent: r.to_agent,
    action: r.action,
    updated_at: r.updated_at,
    auto: r.auto || undefined,
  }));

  const matches: MatchRow[] = ((matchesRes.data || []) as DbMatchRow[]).map((r) => ({
    week_start: r.week_start,
    mentor: r.mentor,
    mentee: r.mentee,
    slot: r.slot || '',
    updated_at: r.updated_at,
    sheetStatus: r.sheet_status ?? undefined,
    sheetSyncedAt: r.sheet_synced_at ?? undefined,
    sheetError: r.sheet_error ?? undefined,
    calendarEventId: r.calendar_event_id ?? undefined,
  }));

  const missions: MissionRow[] = ((missionsRes.data || []) as DbMissionRow[]).map((r) => ({
    week_start: r.week_start,
    pair_key: r.pair_key,
    mission_idx: r.mission_idx,
    done: r.done,
    updated_by: r.updated_by ?? undefined,
    updated_at: r.updated_at,
  }));

  const feedbacks: FeedbackRow[] = ((feedbacksRes.data || []) as DbFeedbackRow[]).map((r) => ({
    week_start: r.week_start,
    mentor: r.mentor,
    mentee: r.mentee,
    slot: r.slot || '',
    feedback: r.feedback || '',
    updated_at: r.updated_at,
  }));

  return {
    daily: seed.daily,
    qa_weekly: seed.qa_weekly,
    swipes,
    matches,
    missions,
    feedbacks,
    settings,
    sheetSync,
  };
}

export function subscribeSupabaseChanges(onRefresh: () => void): () => void {
  const sb = getSupabase();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const scheduleRefresh = () => {
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      onRefresh();
    }, 120);
  };

  const channel = sb
    .channel('telesales-hub-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'swipes' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'matches' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'missions' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'feedbacks' }, scheduleRefresh)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'hub_settings' }, scheduleRefresh)
    .subscribe();

  return () => {
    if (timer) clearTimeout(timer);
    void sb.removeChannel(channel);
  };
}

export async function supabaseSwipe(
  ds: HubDataset,
  params: {
    week_start: string;
    from_agent: string;
    to_agent: string;
    action: SwipeAction;
    weekIndex: number;
  }
): Promise<{ ok: boolean; isMatch?: boolean; error?: string }> {
  const sb = getSupabase();
  const wk = normalizeWeekKey(params.week_start, ds.settings.month);
  const nowIso = new Date().toISOString();
  const weeks = buildWeeks(ds.settings.month, ds.settings.weekStarts);
  const wIdx = weeks[params.weekIndex] ? params.weekIndex : 0;
  const profiles = buildAgentProfiles(ds.daily, ds.qa_weekly, ds.swipes, wIdx, weeks, ds.settings);
  const me = profiles.find((p) => p.id === params.from_agent);
  const target = profiles.find((p) => p.id === params.to_agent);

  if (me && target && !isSameSegment(me.segment, target.segment)) {
    return { ok: false, error: 'Matching hanya diperbolehkan dalam segmen yang sama.' };
  }

  const { error: swipeErr } = await sb.from('swipes').upsert({
    week_start: wk,
    from_agent: params.from_agent,
    to_agent: params.to_agent,
    action: params.action,
    updated_at: nowIso,
    auto: false,
  });
  if (swipeErr) return { ok: false, error: swipeErr.message };

  let isMatch = false;

  if (params.action === 'like') {
    const { data: reciprocals, error: recErr } = await sb
      .from('swipes')
      .select('*')
      .eq('week_start', wk)
      .eq('from_agent', params.to_agent)
      .eq('to_agent', params.from_agent)
      .eq('action', 'like');

    if (recErr) return { ok: false, error: recErr.message };

    const alreadyReciprocated = (reciprocals || []).length > 0;
    if (
      !alreadyReciprocated &&
      ds.settings.demoAutoLike &&
      me &&
      target &&
      computeMatchBreakdown(me, target).score >= ds.settings.autoLikeMin
    ) {
      await sb.from('swipes').upsert({
        week_start: wk,
        from_agent: params.to_agent,
        to_agent: params.from_agent,
        action: 'like',
        updated_at: nowIso,
        auto: true,
      });
      isMatch = true;
    } else {
      isMatch = alreadyReciprocated;
    }

    if (isMatch && me && target) {
      const mentorId = me.role === 'mentor' ? me.id : target.id;
      const menteeId = me.role === 'mentor' ? target.id : me.id;
      const { data: existingMatch } = await sb
        .from('matches')
        .select('slot')
        .eq('week_start', wk)
        .eq('mentor', mentorId)
        .eq('mentee', menteeId)
        .maybeSingle();

      if (!existingMatch) {
        await sb.from('matches').upsert({
          week_start: wk,
          mentor: mentorId,
          mentee: menteeId,
          slot: '',
          updated_at: nowIso,
        });
      }
    }
  }

  return { ok: true, isMatch };
}

export async function supabaseUndo(
  ds: HubDataset,
  params: { week_start: string; from_agent: string; to_agent: string }
): Promise<void> {
  const sb = getSupabase();
  const wk = normalizeWeekKey(params.week_start, ds.settings.month);

  await sb
    .from('swipes')
    .delete()
    .eq('week_start', wk)
    .eq('from_agent', params.from_agent)
    .eq('to_agent', params.to_agent);

  await sb
    .from('swipes')
    .delete()
    .eq('week_start', wk)
    .eq('from_agent', params.to_agent)
    .eq('to_agent', params.from_agent)
    .eq('auto', true);

  const pairKey = makePairKey(params.from_agent, params.to_agent);
  const matchingPairs = ds.matches.filter(
    (m) =>
      normalizeWeekKey(m.week_start, ds.settings.month) === wk &&
      makePairKey(m.mentor, m.mentee) === pairKey
  );
  for (const m of matchingPairs) {
    await sb
      .from('matches')
      .delete()
      .eq('week_start', wk)
      .eq('mentor', m.mentor)
      .eq('mentee', m.mentee);
  }
}

export async function supabaseSyncMatchRow(ds: HubDataset, match: MatchRow): Promise<void> {
  if (!match.slot) return;
  const sb = getSupabase();
  const webhookUrl = (ds.settings.sheetWebhookUrl || '').trim();

  if (!isAllowedAppsScriptUrl(webhookUrl)) {
    await sb
      .from('matches')
      .update({
        sheet_status: 'skipped',
        sheet_error: 'URL Apps Script belum diatur.',
      })
      .eq('week_start', match.week_start)
      .eq('mentor', match.mentor)
      .eq('mentee', match.mentee);
    return;
  }

  const weeks = buildWeeks(ds.settings.month, ds.settings.weekStarts);
  const wk = normalizeWeekKey(match.week_start, ds.settings.month);
  const weekIdx = Math.max(
    0,
    weeks.findIndex((w) => w.weekKey === wk)
  );
  const week = weeks[weekIdx] || weeks[0];
  const profiles = buildAgentProfiles(ds.daily, ds.qa_weekly, ds.swipes, weekIdx, weeks, ds.settings);
  const mentorProfile = profiles.find((p) => p.id === match.mentor);
  const menteeProfile = profiles.find((p) => p.id === match.mentee);
  if (!week || !mentorProfile || !menteeProfile) return;

  const plan = getCoachingPlan(menteeProfile.perf);
  const pairKey = makePairKey(mentorProfile.id, menteeProfile.id);
  const { data: freshMissionsRaw } = await sb
    .from('missions')
    .select('mission_idx, done')
    .eq('week_start', wk)
    .eq('pair_key', pairKey);

  const missionDoneFlags = plan.missions.map((_t, idx) => {
    if (freshMissionsRaw) {
      const found = (freshMissionsRaw as Array<{ mission_idx: number; done: boolean }>).find(
        (ms) => ms.mission_idx === idx
      );
      if (found !== undefined) return Boolean(found.done);
    }
    return Boolean(
      ds.missions.find(
        (ms) =>
          normalizeWeekKey(ms.week_start, ds.settings.month) === wk &&
          ms.pair_key === pairKey &&
          ms.mission_idx === idx
      )?.done
    );
  });

  const row = buildScheduleSheetRow({
    weekKey: wk,
    weekLabel: week.label,
    month: ds.settings.month,
    slot: match.slot,
    mentorName: mentorProfile.name,
    menteeName: menteeProfile.name,
    mentorTeam: mentorProfile.team,
    menteeTeam: menteeProfile.team,
    segment: mentorProfile.segment,
    focusGap: menteeProfile.weakest,
    focusLabel: plan.loveLanguage,
    missions: plan.missions,
    missionDoneFlags,
    tlEmails: ds.settings.tlEmails,
    updatedAt: match.updated_at,
  });
  if (!row) return;

  const result = await postAppsScriptDirect(webhookUrl, ds.settings.googleSheetId, row, false);
  const nowIso = new Date().toISOString();

  await sb
    .from('matches')
    .update({
      sheet_status: result.ok ? 'sent' : 'error',
      sheet_synced_at: result.ok ? nowIso : match.sheetSyncedAt ?? null,
      sheet_error: result.ok ? null : result.error || 'Gagal sinkronisasi ke Google Sheet.',
      calendar_event_id: result.calendarEventId || match.calendarEventId || null,
    })
    .eq('week_start', wk)
    .eq('mentor', match.mentor)
    .eq('mentee', match.mentee);

  const nextSheetSync = defaultSheetSync(ds.settings, {
    lastSyncAt: result.ok ? nowIso : ds.sheetSync.lastSyncAt,
    lastError: result.ok ? null : result.error || 'Gagal sinkronisasi ke Google Sheet.',
  });
  await sb.from('hub_settings').upsert({
    id: 'default',
    settings: ds.settings,
    sheet_sync: nextSheetSync,
    updated_at: nowIso,
  });
}

export async function supabaseLockSlot(
  ds: HubDataset,
  params: { week_start: string; mentor: string; mentee: string; slot: string; requested_by?: string }
): Promise<{ ok: boolean; match?: MatchRow; error?: string }> {
  if (params.requested_by && params.requested_by !== params.mentor) {
    return { ok: false, error: 'Hanya mentor yang dapat mengatur jadwal sesi.' };
  }
  const sb = getSupabase();
  const wk = normalizeWeekKey(params.week_start, ds.settings.month);

  const { data: latestMatchesRaw, error: fetchErr } = await sb
    .from('matches')
    .select('*')
    .eq('week_start', wk);
  if (fetchErr) return { ok: false, error: fetchErr.message };

  const latestMatches: MatchRow[] = ((latestMatchesRaw || []) as DbMatchRow[]).map((r) => ({
    week_start: r.week_start,
    mentor: r.mentor,
    mentee: r.mentee,
    slot: r.slot || '',
    updated_at: r.updated_at,
  }));

  const existing = latestMatches.find(
    (m) => m.mentor === params.mentor && m.mentee === params.mentee
  );
  if (existing && existing.slot) {
    return {
      ok: false,
      error: 'Jadwal kencan sudah dikunci saat match dan tidak dapat diubah lagi.',
    };
  }

  const conflicts = getConflictingSlots(
    params.mentor,
    params.mentee,
    latestMatches,
    wk,
    ds.settings.month
  );
  if (conflicts.has(params.slot)) {
    return {
      ok: false,
      error: `Jadwal "${params.slot}" sudah terpakai oleh pasangan lain.`,
    };
  }

  const nowIso = new Date().toISOString();
  const webhookUrl = (ds.settings.sheetWebhookUrl || '').trim();
  const sheetStatus = isAllowedAppsScriptUrl(webhookUrl) ? 'pending' : 'skipped';

  const { error: upsertErr } = await sb.from('matches').upsert({
    week_start: wk,
    mentor: params.mentor,
    mentee: params.mentee,
    slot: params.slot,
    updated_at: nowIso,
    sheet_status: sheetStatus,
    sheet_error: null,
  });
  if (upsertErr) return { ok: false, error: upsertErr.message };

  return {
    ok: true,
    match: {
      week_start: wk,
      mentor: params.mentor,
      mentee: params.mentee,
      slot: params.slot,
      updated_at: nowIso,
      sheetStatus,
    },
  };
}

export async function supabaseToggleMission(
  ds: HubDataset,
  params: { week_start: string; pair_key: string; mission_idx: number; done: boolean; updated_by?: string }
): Promise<void> {
  const sb = getSupabase();
  const wk = normalizeWeekKey(params.week_start, ds.settings.month);
  await sb.from('missions').upsert({
    week_start: wk,
    pair_key: params.pair_key,
    mission_idx: params.mission_idx,
    done: params.done,
    updated_by: params.updated_by || null,
    updated_at: new Date().toISOString(),
  });
}

export async function supabaseSaveFeedback(
  ds: HubDataset,
  params: {
    week_start: string;
    mentor: string;
    mentee: string;
    slot: string;
    feedback: string;
    author_id?: string;
  }
): Promise<{ ok: boolean; error?: string }> {
  if (params.author_id && params.author_id !== params.mentor) {
    return { ok: false, error: 'Hanya mentor sesi ini yang dapat menulis feedback.' };
  }
  const sb = getSupabase();
  const wk = normalizeWeekKey(params.week_start, ds.settings.month);
  const { error } = await sb.from('feedbacks').upsert({
    week_start: wk,
    mentor: params.mentor,
    mentee: params.mentee,
    slot: params.slot || '',
    feedback: params.feedback.trim(),
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function supabaseUpdateSettings(
  ds: HubDataset,
  patch: Partial<HubSettings>
): Promise<{ ok: boolean; settings?: HubSettings; error?: string }> {
  if (patch.sheetWebhookUrl !== undefined && !isAllowedAppsScriptUrl(patch.sheetWebhookUrl)) {
    return {
      ok: false,
      error: 'URL Apps Script harus HTTPS dari domain script.google.com atau script.googleusercontent.com.',
    };
  }

  const nextSheetId =
    patch.googleSheetId !== undefined
      ? parseSpreadsheetId(patch.googleSheetId) || DEFAULT_GOOGLE_SHEET_ID
      : ds.settings.googleSheetId;

  let nextTlEmails = ds.settings.tlEmails;
  if (patch.tlEmails) {
    nextTlEmails = {};
    for (const [k, v] of Object.entries(patch.tlEmails)) {
      const cleanKey = k.trim();
      const cleanVal = String(v || '').trim();
      if (cleanKey) nextTlEmails[cleanKey] = cleanVal;
    }
  }

  const nextSettings: HubSettings = {
    ...ds.settings,
    ...patch,
    googleSheetId: nextSheetId,
    sheetWebhookUrl:
      patch.sheetWebhookUrl !== undefined ? patch.sheetWebhookUrl.trim() : ds.settings.sheetWebhookUrl,
    targets: patch.targets ? { ...ds.settings.targets, ...patch.targets } : ds.settings.targets,
    tlEmails: nextTlEmails,
  };

  const nextSheetSync = defaultSheetSync(nextSettings, ds.sheetSync);
  const sb = getSupabase();
  const { error } = await sb.from('hub_settings').upsert({
    id: 'default',
    settings: nextSettings,
    sheet_sync: nextSheetSync,
    updated_at: new Date().toISOString(),
  });
  if (error) return { ok: false, error: error.message };
  return { ok: true, settings: nextSettings };
}

export async function supabaseTestSync(
  ds: HubDataset,
  params: { webhookUrl?: string; sheetId?: string; testEmail?: string }
): Promise<{
  ok: boolean;
  calendarEventId?: string;
  tanggalSesi?: string;
  jam?: string;
  error?: string;
}> {
  const targetWebhook = (params.webhookUrl ?? ds.settings.sheetWebhookUrl ?? '').trim();
  const targetSheetId =
    parseSpreadsheetId(params.sheetId ?? ds.settings.googleSheetId) || DEFAULT_GOOGLE_SHEET_ID;

  if (!targetWebhook) {
    return { ok: false, error: 'Tempel URL Apps Script Web App terlebih dahulu.' };
  }
  if (!isAllowedAppsScriptUrl(targetWebhook)) {
    return {
      ok: false,
      error: 'URL Apps Script harus HTTPS dari domain script.google.com atau script.googleusercontent.com.',
    };
  }

  const weeks = buildWeeks(ds.settings.month, ds.settings.weekStarts);
  const refDay = getReferenceDay(ds.settings.month);
  const activeIdx = Math.max(
    0,
    weeks.findIndex((wk) => refDay >= wk.start && refDay <= wk.end)
  );
  const testSlot = ds.settings.slots[0] || 'Rabu 16:00';
  let w = weeks[activeIdx] || weeks[0];
  const resolvedActive = resolveSlotWibParts(w.weekKey, ds.settings.month, testSlot, 15);
  if (resolvedActive && resolvedActive.startUtc.getTime() < Date.now() && weeks[activeIdx + 1]) {
    w = weeks[activeIdx + 1];
  }

  const effectiveTlEmails = params.testEmail?.trim()
    ? { 'Selly Anita Pratiwi': params.testEmail.trim() }
    : ds.settings.tlEmails;

  const testRow = buildScheduleSheetRow({
    weekKey: w.weekKey,
    weekLabel: w.label,
    month: ds.settings.month,
    slot: testSlot,
    mentorName: 'Citra Permata (Tes)',
    menteeName: 'Fina Rahmawati (Tes)',
    mentorTeam: 'Selly Anita Pratiwi',
    menteeTeam: 'Selly Anita Pratiwi',
    segment: 'Aktivasi Ath',
    focusGap: 'ptb',
    tlEmails: effectiveTlEmails,
  });

  if (!testRow) {
    return { ok: false, error: 'Gagal membangun baris jadwal tes.' };
  }

  const result = await postAppsScriptDirect(targetWebhook, targetSheetId, testRow, true);
  const sb = getSupabase();
  const nowIso = new Date().toISOString();

  if (!result.ok) {
    await sb.from('hub_settings').upsert({
      id: 'default',
      settings: ds.settings,
      sheet_sync: defaultSheetSync(ds.settings, {
        lastSyncAt: ds.sheetSync.lastSyncAt,
        lastError: result.error || 'Tes sinkronisasi gagal.',
      }),
      updated_at: nowIso,
    });
    return { ok: false, error: result.error };
  }

  await sb.from('hub_settings').upsert({
    id: 'default',
    settings: ds.settings,
    sheet_sync: defaultSheetSync(ds.settings, {
      lastSyncAt: nowIso,
      lastError: null,
    }),
    updated_at: nowIso,
  });

  return {
    ok: true,
    calendarEventId: result.calendarEventId || '',
    tanggalSesi: testRow.tanggal_sesi,
    jam: testRow.jam,
  };
}
