import type {
  FeedbackRow,
  HubDataset,
  HubSettings,
  MatchRow,
  MissionRow,
  ScheduleSheetRow,
  SwipeAction,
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

const STORAGE_KEY = 'th_static_dataset_v1';

function createInitialStaticDataset(): HubDataset {
  const seed = generateSeedDataset(DEFAULT_SETTINGS.month);
  return {
    daily: seed.daily,
    qa_weekly: seed.qa_weekly,
    swipes: [],
    matches: [],
    missions: [],
    feedbacks: [],
    settings: {
      ...DEFAULT_SETTINGS,
      googleSheetId: DEFAULT_GOOGLE_SHEET_ID,
      sheetWebhookUrl: '',
      tlEmails: { ...DEFAULT_TL_EMAILS },
    },
    sheetSync: {
      webhookConfigured: false,
      sheetId: DEFAULT_GOOGLE_SHEET_ID,
      lastSyncAt: null,
      lastError: null,
    },
  };
}

export function loadStaticDataset(): HubDataset {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as HubDataset;
      if (parsed && Array.isArray(parsed.daily) && parsed.settings) {
        return refreshMeta(parsed);
      }
    }
  } catch {
    // ignore corrupted local storage
  }
  const initial = createInitialStaticDataset();
  saveStaticDataset(initial);
  return initial;
}

function refreshMeta(ds: HubDataset): HubDataset {
  const url = (ds.settings.sheetWebhookUrl || '').trim();
  return {
    ...ds,
    sheetSync: {
      webhookConfigured: isAllowedAppsScriptUrl(url),
      sheetId: ds.settings.googleSheetId || DEFAULT_GOOGLE_SHEET_ID,
      lastSyncAt: ds.sheetSync?.lastSyncAt ?? null,
      lastError: ds.sheetSync?.lastError ?? null,
    },
  };
}

export function saveStaticDataset(ds: HubDataset): HubDataset {
  const next = refreshMeta(ds);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export async function postAppsScriptDirect(
  webhookUrl: string,
  sheetId: string,
  row: ScheduleSheetRow,
  isTest = false
): Promise<{ ok: boolean; calendarEventId?: string; action?: string; error?: string }> {
  const cleanUrl = webhookUrl.trim();
  if (!cleanUrl) {
    return { ok: false, error: 'URL Apps Script Web App belum diatur.' };
  }
  if (!isAllowedAppsScriptUrl(cleanUrl)) {
    return {
      ok: false,
      error: 'URL webhook harus berupa HTTPS script.google.com atau script.googleusercontent.com.',
    };
  }
  if (/\/dev(\?|$)/i.test(cleanUrl)) {
    return {
      ok: false,
      error: 'URL berakhir /dev (mode test editor). Gunakan URL deployment Web App yang berakhir /exec.',
    };
  }

  try {
    const response = await fetch(cleanUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        sheetId: parseSpreadsheetId(sheetId) || DEFAULT_GOOGLE_SHEET_ID,
        isTest,
        row,
      }),
      redirect: 'follow',
    });

    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          error:
            'HTTP 403 dari Apps Script: Pastikan saat Deploy Web App pilihan "Who has access" diset ke "Anyone".',
        };
      }
      return { ok: false, error: `HTTP ${response.status} dari Apps Script.` };
    }

    const text = await response.text();
    try {
      const parsed = JSON.parse(text) as {
        ok?: boolean;
        calendarEventId?: string;
        action?: string;
        error?: string;
      };
      if (parsed.ok === false) {
        return { ok: false, error: parsed.error || 'Apps Script mengembalikan error.' };
      }
      return {
        ok: true,
        calendarEventId: parsed.calendarEventId,
        action: parsed.action,
      };
    } catch {
      return { ok: true };
    }
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Gagal menghubungi Apps Script webhook.',
    };
  }
}

export function applyStaticSwipe(
  ds: HubDataset,
  params: {
    week_start: string;
    from_agent: string;
    to_agent: string;
    action: SwipeAction;
    weekIndex: number;
  }
): { dataset: HubDataset; ok: boolean; isMatch?: boolean; error?: string } {
  const wk = normalizeWeekKey(params.week_start, ds.settings.month);
  const nowIso = new Date().toISOString();
  const weeks = buildWeeks(ds.settings.month, ds.settings.weekStarts);
  const wIdx = weeks[params.weekIndex] ? params.weekIndex : 0;
  const profiles = buildAgentProfiles(ds.daily, ds.qa_weekly, ds.swipes, wIdx, weeks, ds.settings);
  const me = profiles.find((p) => p.id === params.from_agent);
  const target = profiles.find((p) => p.id === params.to_agent);

  if (me && target && !isSameSegment(me.segment, target.segment)) {
    return { dataset: ds, ok: false, error: 'Matching hanya diperbolehkan dalam segmen yang sama.' };
  }

  const nextSwipes = ds.swipes.filter(
    (s) =>
      !(
        normalizeWeekKey(s.week_start, ds.settings.month) === wk &&
        s.from_agent === params.from_agent &&
        s.to_agent === params.to_agent
      )
  );
  nextSwipes.push({
    week_start: wk,
    from_agent: params.from_agent,
    to_agent: params.to_agent,
    action: params.action,
    updated_at: nowIso,
  });

  let isMatch = false;
  const nextMatches = [...ds.matches];

  if (params.action === 'like') {
    const alreadyReciprocated = nextSwipes.some(
      (s) =>
        normalizeWeekKey(s.week_start, ds.settings.month) === wk &&
        s.from_agent === params.to_agent &&
        s.to_agent === params.from_agent &&
        s.action === 'like'
    );

    if (
      !alreadyReciprocated &&
      ds.settings.demoAutoLike &&
      me &&
      target &&
      computeMatchBreakdown(me, target).score >= ds.settings.autoLikeMin
    ) {
      nextSwipes.push({
        week_start: wk,
        from_agent: params.to_agent,
        to_agent: params.from_agent,
        action: 'like',
        updated_at: nowIso,
        auto: true,
      });
    }

    isMatch = nextSwipes.some(
      (s) =>
        normalizeWeekKey(s.week_start, ds.settings.month) === wk &&
        s.from_agent === params.to_agent &&
        s.to_agent === params.from_agent &&
        s.action === 'like'
    );

    if (isMatch && me && target) {
      const mentorId = me.role === 'mentor' ? me.id : target.id;
      const menteeId = me.role === 'mentor' ? target.id : me.id;
      const existingMatch = nextMatches.find(
        (m) =>
          normalizeWeekKey(m.week_start, ds.settings.month) === wk &&
          m.mentor === mentorId &&
          m.mentee === menteeId
      );
      if (!existingMatch) {
        nextMatches.push({
          week_start: wk,
          mentor: mentorId,
          mentee: menteeId,
          slot: '',
          updated_at: nowIso,
        });
      }
    }
  }

  const next = saveStaticDataset({ ...ds, swipes: nextSwipes, matches: nextMatches });
  return { dataset: next, ok: true, isMatch };
}

export function applyStaticUndo(
  ds: HubDataset,
  params: { week_start: string; from_agent: string; to_agent: string }
): HubDataset {
  const wk = normalizeWeekKey(params.week_start, ds.settings.month);
  const nextSwipes = ds.swipes.filter(
    (s) =>
      !(
        normalizeWeekKey(s.week_start, ds.settings.month) === wk &&
        ((s.from_agent === params.from_agent && s.to_agent === params.to_agent) ||
          (s.auto && s.from_agent === params.to_agent && s.to_agent === params.from_agent))
      )
  );
  const pairKey = makePairKey(params.from_agent, params.to_agent);
  const nextMatches = ds.matches.filter(
    (m) =>
      !(
        normalizeWeekKey(m.week_start, ds.settings.month) === wk &&
        makePairKey(m.mentor, m.mentee) === pairKey
      )
  );
  return saveStaticDataset({ ...ds, swipes: nextSwipes, matches: nextMatches });
}

export function applyStaticSlot(
  ds: HubDataset,
  params: { week_start: string; mentor: string; mentee: string; slot: string; requested_by?: string }
): { dataset: HubDataset; ok: boolean; match?: MatchRow; error?: string } {
  if (params.requested_by && params.requested_by !== params.mentor) {
    return {
      dataset: ds,
      ok: false,
      error: 'Hanya mentor yang dapat mengatur jadwal sesi.',
    };
  }
  const wk = normalizeWeekKey(params.week_start, ds.settings.month);
  const existing = ds.matches.find(
    (m) =>
      normalizeWeekKey(m.week_start, ds.settings.month) === wk &&
      m.mentor === params.mentor &&
      m.mentee === params.mentee
  );
  if (existing && existing.slot) {
    return {
      dataset: ds,
      ok: false,
      error: 'Jadwal kencan sudah dikunci saat match dan tidak dapat diubah lagi.',
    };
  }

  const conflicts = getConflictingSlots(
    params.mentor,
    params.mentee,
    ds.matches,
    wk,
    ds.settings.month
  );
  if (conflicts.has(params.slot)) {
    return {
      dataset: ds,
      ok: false,
      error: `Jadwal "${params.slot}" sudah terpakai oleh pasangan lain.`,
    };
  }

  const nowIso = new Date().toISOString();
  const webhookUrl = (ds.settings.sheetWebhookUrl || '').trim();
  const row: MatchRow = {
    week_start: wk,
    mentor: params.mentor,
    mentee: params.mentee,
    slot: params.slot,
    updated_at: nowIso,
    sheetStatus: isAllowedAppsScriptUrl(webhookUrl) ? 'pending' : 'skipped',
  };

  const nextMatches = ds.matches.filter(
    (m) =>
      !(
        normalizeWeekKey(m.week_start, ds.settings.month) === wk &&
        m.mentor === params.mentor &&
        m.mentee === params.mentee
      )
  );
  nextMatches.push(row);

  return {
    dataset: saveStaticDataset({ ...ds, matches: nextMatches }),
    ok: true,
    match: row,
  };
}

export async function syncStaticMatch(
  ds: HubDataset,
  match: MatchRow
): Promise<HubDataset> {
  if (!match.slot) return ds;
  const webhookUrl = (ds.settings.sheetWebhookUrl || '').trim();
  if (!isAllowedAppsScriptUrl(webhookUrl)) {
    return saveStaticDataset({
      ...ds,
      matches: ds.matches.map((m) =>
        m.week_start === match.week_start && m.mentor === match.mentor && m.mentee === match.mentee
          ? { ...m, sheetStatus: 'skipped', sheetError: 'URL Apps Script belum diatur.' }
          : m
      ),
    });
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

  if (!week || !mentorProfile || !menteeProfile) return ds;

  const plan = getCoachingPlan(menteeProfile.perf);
  const pairKey = makePairKey(mentorProfile.id, menteeProfile.id);
  const missionDoneFlags = plan.missions.map((_t, idx) =>
    Boolean(
      ds.missions.find(
        (ms) =>
          normalizeWeekKey(ms.week_start, ds.settings.month) === wk &&
          ms.pair_key === pairKey &&
          ms.mission_idx === idx
      )?.done
    )
  );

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

  if (!row) return ds;

  const result = await postAppsScriptDirect(webhookUrl, ds.settings.googleSheetId, row, false);
  const nowIso = new Date().toISOString();

  return saveStaticDataset({
    ...ds,
    matches: ds.matches.map((m) =>
      m.week_start === match.week_start && m.mentor === match.mentor && m.mentee === match.mentee
        ? {
            ...m,
            sheetStatus: result.ok ? 'sent' : 'error',
            sheetSyncedAt: result.ok ? nowIso : m.sheetSyncedAt,
            sheetError: result.ok ? undefined : result.error,
            calendarEventId: result.calendarEventId || m.calendarEventId,
          }
        : m
    ),
    sheetSync: {
      ...ds.sheetSync,
      lastSyncAt: result.ok ? nowIso : ds.sheetSync.lastSyncAt,
      lastError: result.ok ? null : result.error || 'Gagal sinkronisasi ke Google Sheet.',
    },
  });
}

export function applyStaticMission(
  ds: HubDataset,
  params: { week_start: string; pair_key: string; mission_idx: number; done: boolean; updated_by?: string }
): HubDataset {
  const wk = normalizeWeekKey(params.week_start, ds.settings.month);
  const row: MissionRow = {
    week_start: wk,
    pair_key: params.pair_key,
    mission_idx: params.mission_idx,
    done: params.done,
    updated_by: params.updated_by,
    updated_at: new Date().toISOString(),
  };
  const nextMissions = ds.missions.filter(
    (m) =>
      !(
        normalizeWeekKey(m.week_start, ds.settings.month) === wk &&
        m.pair_key === params.pair_key &&
        m.mission_idx === params.mission_idx
      )
  );
  nextMissions.push(row);
  return saveStaticDataset({ ...ds, missions: nextMissions });
}

export function applyStaticFeedback(
  ds: HubDataset,
  params: {
    week_start: string;
    mentor: string;
    mentee: string;
    slot: string;
    feedback: string;
    author_id?: string;
  }
): { dataset: HubDataset; ok: boolean; error?: string } {
  if (params.author_id && params.author_id !== params.mentor) {
    return { dataset: ds, ok: false, error: 'Hanya mentor sesi ini yang dapat menulis feedback.' };
  }
  const wk = normalizeWeekKey(params.week_start, ds.settings.month);
  const row: FeedbackRow = {
    week_start: wk,
    mentor: params.mentor,
    mentee: params.mentee,
    slot: params.slot || '',
    feedback: params.feedback.trim(),
    updated_at: new Date().toISOString(),
  };
  const nextFeedbacks = ds.feedbacks.filter(
    (f) =>
      !(
        normalizeWeekKey(f.week_start, ds.settings.month) === wk &&
        f.mentor === params.mentor &&
        f.mentee === params.mentee
      )
  );
  nextFeedbacks.push(row);
  return { dataset: saveStaticDataset({ ...ds, feedbacks: nextFeedbacks }), ok: true };
}

export function applyStaticSettings(
  ds: HubDataset,
  patch: Partial<HubSettings>
): { dataset: HubDataset; ok: boolean; error?: string } {
  if (patch.sheetWebhookUrl !== undefined && !isAllowedAppsScriptUrl(patch.sheetWebhookUrl)) {
    return {
      dataset: ds,
      ok: false,
      error: 'URL Apps Script harus HTTPS dari domain script.google.com atau script.googleusercontent.com.',
    };
  }

  const prevMonth = ds.settings.month;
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

  let nextDaily = ds.daily;
  let nextQa = ds.qa_weekly;
  if (patch.month && patch.month !== prevMonth) {
    const nextSeed = generateSeedDataset(patch.month);
    nextDaily = nextSeed.daily;
    nextQa = nextSeed.qa_weekly;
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

  return {
    dataset: saveStaticDataset({
      ...ds,
      daily: nextDaily,
      qa_weekly: nextQa,
      settings: nextSettings,
    }),
    ok: true,
  };
}

export async function runStaticTestSync(
  ds: HubDataset,
  params: { webhookUrl?: string; sheetId?: string; testEmail?: string }
): Promise<{
  dataset: HubDataset;
  ok: boolean;
  calendarEventId?: string;
  tanggalSesi?: string;
  jam?: string;
  emailTl?: string;
  error?: string;
}> {
  const targetWebhook = (params.webhookUrl ?? ds.settings.sheetWebhookUrl ?? '').trim();
  const targetSheetId =
    parseSpreadsheetId(params.sheetId ?? ds.settings.googleSheetId) || DEFAULT_GOOGLE_SHEET_ID;

  if (!targetWebhook) {
    return { dataset: ds, ok: false, error: 'Tempel URL Apps Script Web App terlebih dahulu.' };
  }
  if (!isAllowedAppsScriptUrl(targetWebhook)) {
    return {
      dataset: ds,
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
    return { dataset: ds, ok: false, error: 'Gagal membangun baris jadwal tes.' };
  }

  const result = await postAppsScriptDirect(targetWebhook, targetSheetId, testRow, true);
  if (!result.ok) {
    const nextDs = saveStaticDataset({
      ...ds,
      sheetSync: { ...ds.sheetSync, lastError: result.error || 'Tes sinkronisasi gagal.' },
    });
    return { dataset: nextDs, ok: false, error: result.error };
  }

  const nowIso = new Date().toISOString();
  const nextDs = saveStaticDataset({
    ...ds,
    sheetSync: { ...ds.sheetSync, lastSyncAt: nowIso, lastError: null },
  });

  return {
    dataset: nextDs,
    ok: true,
    calendarEventId: result.calendarEventId || '',
    tanggalSesi: testRow.tanggal_sesi,
    jam: testRow.jam,
    emailTl: testRow.email_tl,
  };
}
