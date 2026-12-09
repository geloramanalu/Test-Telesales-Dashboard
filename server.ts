import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import type {
  FeedbackRow,
  HubDataset,
  HubSettings,
  MatchRow,
  MissionRow,
  ScheduleSheetRow,
  SwipeAction,
  SwipeRow,
} from './src/types/telesales.ts';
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
} from './src/lib/telesalesEngine.ts';
import { buildScheduleSheetRow, resolveSlotWibParts } from './src/lib/calendarIcs.ts';

const PORT = process.env.NODE_ENV === 'production' ? Number(process.env.PORT) || 3000 : 3000;

function parseEnvTlEmails(): Record<string, string> {
  const base: Record<string, string> = { ...DEFAULT_TL_EMAILS };
  const raw = process.env.TL_EMAILS_JSON;
  if (!raw) return base;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      for (const [k, v] of Object.entries(parsed)) {
        const cleanKey = k.trim();
        const cleanVal = String(v || '').trim();
        if (cleanKey && cleanVal) {
          base[cleanKey] = cleanVal;
        }
      }
    }
  } catch {
    // ignore malformed TL_EMAILS_JSON
  }
  return base;
}

async function postToAppsScript(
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

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    let response = await fetch(cleanUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
        Accept: 'application/json, text/plain, */*',
      },
      body: JSON.stringify({
        sheetId: parseSpreadsheetId(sheetId) || DEFAULT_GOOGLE_SHEET_ID,
        isTest,
        row,
      }),
      redirect: 'manual',
      signal: controller.signal,
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location') || '';
      if (location.includes('accounts.google.com')) {
        return {
          ok: false,
          error:
            'HTTP 403/Login: Apps Script meminta login Google. Pastikan "Who has access" di Deploy Web App diset ke "Anyone" (bukan "Only myself" atau khusus internal kantor).',
        };
      }
      if (location && isAllowedAppsScriptUrl(location)) {
        response = await fetch(location, {
          method: 'GET',
          headers: { Accept: 'application/json, text/plain, */*' },
          redirect: 'follow',
          signal: controller.signal,
        });
      }
    }

    const text = await response.text();
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) {
        return {
          ok: false,
          error:
            'HTTP 403 dari Apps Script: Pastikan saat Deploy Web App pilihan "Who has access" adalah "Anyone" (Siapa saja), bukan "Only myself" / internal domain. Jika akun kantor memblokir "Anyone", deploy Apps Script dari Gmail pribadi yang diberi akses Editor ke Google Sheet.',
        };
      }
      return { ok: false, error: `HTTP ${response.status} dari Apps Script.` };
    }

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
  } finally {
    clearTimeout(timeout);
  }
}

async function startServer() {
  const initialSheetId =
    parseSpreadsheetId(process.env.GOOGLE_SHEET_ID || '') || DEFAULT_GOOGLE_SHEET_ID;
  const envWebhook = (process.env.GOOGLE_APPS_SCRIPT_URL || '').trim();
  const initialWebhook = isAllowedAppsScriptUrl(envWebhook) ? envWebhook : '';

  const seed = generateSeedDataset(DEFAULT_SETTINGS.month);

  let lastSyncAt: string | null = null;
  let lastError: string | null = null;

  const state: HubDataset = {
    daily: seed.daily,
    qa_weekly: seed.qa_weekly,
    swipes: [],
    matches: [],
    missions: [],
    feedbacks: [],
    settings: {
      ...DEFAULT_SETTINGS,
      googleSheetId: initialSheetId,
      sheetWebhookUrl: initialWebhook,
      tlEmails: parseEnvTlEmails(),
    },
    sheetSync: {
      webhookConfigured: Boolean(initialWebhook),
      sheetId: initialSheetId,
      lastSyncAt: null,
      lastError: null,
    },
  };

  function getActiveWebhookUrl(): string {
    const url = (state.settings.sheetWebhookUrl || process.env.GOOGLE_APPS_SCRIPT_URL || '').trim();
    return isAllowedAppsScriptUrl(url) ? url : '';
  }

  function refreshSheetSyncMeta(): void {
    const webhookUrl = getActiveWebhookUrl();
    state.sheetSync = {
      webhookConfigured: Boolean(webhookUrl),
      sheetId: state.settings.googleSheetId || DEFAULT_GOOGLE_SHEET_ID,
      lastSyncAt,
      lastError,
    };
  }

  const sseClients = new Set<Response>();

  function broadcastState(eventType = 'state'): void {
    refreshSheetSyncMeta();
    const payload = JSON.stringify(state);
    const msg = `event: ${eventType}\ndata: ${payload}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(msg);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  async function syncMatchToSheet(match: MatchRow): Promise<void> {
    if (!match.slot) return;
    const webhookUrl = getActiveWebhookUrl();
    if (!webhookUrl) {
      match.sheetStatus = 'skipped';
      match.sheetError = 'URL Apps Script belum diatur.';
      broadcastState('state');
      return;
    }

    const weeks = buildWeeks(state.settings.month, state.settings.weekStarts);
    const wk = normalizeWeekKey(match.week_start, state.settings.month);
    const weekIdx = Math.max(
      0,
      weeks.findIndex((w) => w.weekKey === wk)
    );
    const week = weeks[weekIdx] || weeks[0];
    const profiles = buildAgentProfiles(
      state.daily,
      state.qa_weekly,
      state.swipes,
      weekIdx,
      weeks,
      state.settings
    );
    const mentorProfile = profiles.find((p) => p.id === match.mentor);
    const menteeProfile = profiles.find((p) => p.id === match.mentee);
    if (!week || !mentorProfile || !menteeProfile) {
      match.sheetStatus = 'error';
      match.sheetError = 'Data agent atau minggu tidak ditemukan.';
      broadcastState('state');
      return;
    }

    const plan = getCoachingPlan(menteeProfile.perf);
    const pairKey = makePairKey(mentorProfile.id, menteeProfile.id);
    const missionDoneFlags = plan.missions.map((_t, idx) =>
      Boolean(
        state.missions.find(
          (ms) =>
            normalizeWeekKey(ms.week_start, state.settings.month) === wk &&
            ms.pair_key === pairKey &&
            ms.mission_idx === idx
        )?.done
      )
    );

    const row = buildScheduleSheetRow({
      weekKey: wk,
      weekLabel: week.label,
      month: state.settings.month,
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
      tlEmails: state.settings.tlEmails,
      updatedAt: match.updated_at,
    });

    if (!row) {
      match.sheetStatus = 'error';
      match.sheetError = `Format slot "${match.slot}" tidak dikenali.`;
      broadcastState('state');
      return;
    }

    match.sheetStatus = 'pending';
    match.sheetError = undefined;
    broadcastState('state');

    const result = await postToAppsScript(webhookUrl, state.settings.googleSheetId, row, false);
    if (result.ok) {
      const nowIso = new Date().toISOString();
      match.sheetStatus = 'sent';
      match.sheetSyncedAt = nowIso;
      match.sheetError = undefined;
      if (result.calendarEventId) {
        match.calendarEventId = result.calendarEventId;
      }
      lastSyncAt = nowIso;
      lastError = null;
    } else {
      match.sheetStatus = 'error';
      match.sheetError = result.error;
      lastError = result.error || 'Gagal sinkronisasi ke Google Sheet.';
    }

    broadcastState('state');
  }

  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/events', (req: Request, res: Response) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    refreshSheetSyncMeta();
    sseClients.add(res);
    res.write(`event: state\ndata: ${JSON.stringify(state)}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        sseClients.delete(res);
      }
    }, 20000);

    req.on('close', () => {
      clearInterval(keepAlive);
      sseClients.delete(res);
    });
  });

  app.get('/api/state', (_req: Request, res: Response) => {
    refreshSheetSyncMeta();
    res.json(state);
  });

  app.post('/api/swipe', (req: Request, res: Response) => {
    const { week_start, from_agent, to_agent, action, weekIndex } = req.body as {
      week_start?: string;
      from_agent?: string;
      to_agent?: string;
      action?: SwipeAction;
      weekIndex?: number;
    };

    if (!week_start || !from_agent || !to_agent || (action !== 'like' && action !== 'pass')) {
      res.status(400).json({ error: 'Payload swipe tidak lengkap.' });
      return;
    }

    const wk = normalizeWeekKey(week_start, state.settings.month);
    const nowIso = new Date().toISOString();

    const weeks = buildWeeks(state.settings.month, state.settings.weekStarts);
    const wIdx = typeof weekIndex === 'number' && weeks[weekIndex] ? weekIndex : 0;
    const profiles = buildAgentProfiles(
      state.daily,
      state.qa_weekly,
      state.swipes,
      wIdx,
      weeks,
      state.settings
    );
    const me = profiles.find((p) => p.id === from_agent);
    const target = profiles.find((p) => p.id === to_agent);

    if (me && target && !isSameSegment(me.segment, target.segment)) {
      res.status(400).json({ error: 'Matching hanya diperbolehkan dalam segmen yang sama.' });
      return;
    }

    state.swipes = state.swipes.filter(
      (s) =>
        !(
          normalizeWeekKey(s.week_start, state.settings.month) === wk &&
          s.from_agent === from_agent &&
          s.to_agent === to_agent
        )
    );
    state.swipes.push({
      week_start: wk,
      from_agent,
      to_agent,
      action,
      updated_at: nowIso,
    });

    let autoLiked = false;
    let isMatch = false;

    if (action === 'like') {
      const alreadyReciprocated = state.swipes.some(
        (s) =>
          normalizeWeekKey(s.week_start, state.settings.month) === wk &&
          s.from_agent === to_agent &&
          s.to_agent === from_agent &&
          s.action === 'like'
      );

      if (
        !alreadyReciprocated &&
        state.settings.demoAutoLike &&
        me &&
        target &&
        computeMatchBreakdown(me, target).score >= state.settings.autoLikeMin
      ) {
        state.swipes.push({
          week_start: wk,
          from_agent: to_agent,
          to_agent: from_agent,
          action: 'like',
          updated_at: nowIso,
          auto: true,
        });
        autoLiked = true;
      }

      isMatch = state.swipes.some(
        (s) =>
          normalizeWeekKey(s.week_start, state.settings.month) === wk &&
          s.from_agent === to_agent &&
          s.to_agent === from_agent &&
          s.action === 'like'
      );

      if (isMatch && me && target) {
        const mentorId = me.role === 'mentor' ? me.id : target.id;
        const menteeId = me.role === 'mentor' ? target.id : me.id;
        const existingMatch = state.matches.find(
          (m) =>
            normalizeWeekKey(m.week_start, state.settings.month) === wk &&
            m.mentor === mentorId &&
            m.mentee === menteeId
        );
        if (!existingMatch) {
          state.matches.push({
            week_start: wk,
            mentor: mentorId,
            mentee: menteeId,
            slot: '',
            updated_at: nowIso,
          });
        }
      }
    }

    broadcastState('state');
    res.json({ ok: true, isMatch, autoLiked });
  });

  app.post('/api/undo', (req: Request, res: Response) => {
    const { week_start, from_agent, to_agent } = req.body as {
      week_start?: string;
      from_agent?: string;
      to_agent?: string;
    };
    if (!week_start || !from_agent || !to_agent) {
      res.status(400).json({ error: 'Payload undo tidak lengkap.' });
      return;
    }

    const wk = normalizeWeekKey(week_start, state.settings.month);
    state.swipes = state.swipes.filter(
      (s) =>
        !(
          normalizeWeekKey(s.week_start, state.settings.month) === wk &&
          ((s.from_agent === from_agent && s.to_agent === to_agent) ||
            (s.auto && s.from_agent === to_agent && s.to_agent === from_agent))
        )
    );

    const pairKey = makePairKey(from_agent, to_agent);
    state.matches = state.matches.filter(
      (m) =>
        !(
          normalizeWeekKey(m.week_start, state.settings.month) === wk &&
          makePairKey(m.mentor, m.mentee) === pairKey
        )
    );

    broadcastState('state');
    res.json({ ok: true });
  });

  app.post('/api/match/slot', (req: Request, res: Response) => {
    const { week_start, mentor, mentee, slot, requested_by } = req.body as {
      week_start?: string;
      mentor?: string;
      mentee?: string;
      slot?: string;
      requested_by?: string;
    };
    if (!week_start || !mentor || !mentee || !slot) {
      res.status(400).json({ error: 'Payload jadwal tidak lengkap.' });
      return;
    }
    if (requested_by && requested_by !== mentor) {
      res.status(403).json({ error: 'Hanya mentor yang dapat mengatur jadwal sesi.' });
      return;
    }

    const wk = normalizeWeekKey(week_start, state.settings.month);
    const existing = state.matches.find(
      (m) =>
        normalizeWeekKey(m.week_start, state.settings.month) === wk &&
        m.mentor === mentor &&
        m.mentee === mentee
    );
    if (existing && existing.slot) {
      res.status(403).json({ error: 'Jadwal kencan sudah dikunci saat match dan tidak dapat diubah lagi.' });
      return;
    }

    const conflicts = getConflictingSlots(mentor, mentee, state.matches, wk, state.settings.month);
    if (conflicts.has(slot)) {
      res.status(409).json({ error: `Jadwal "${slot}" sudah terpakai oleh pasangan lain.` });
      return;
    }

    const nowIso = new Date().toISOString();
    const row: MatchRow = {
      week_start: wk,
      mentor,
      mentee,
      slot,
      updated_at: nowIso,
      sheetStatus: getActiveWebhookUrl() ? 'pending' : 'skipped',
    };

    state.matches = state.matches.filter(
      (m) =>
        !(
          normalizeWeekKey(m.week_start, state.settings.month) === wk &&
          m.mentor === mentor &&
          m.mentee === mentee
        )
    );
    state.matches.push(row);

    broadcastState('state');
    void syncMatchToSheet(row);
    res.json({ ok: true });
  });

  app.post('/api/mission/toggle', (req: Request, res: Response) => {
    const { week_start, pair_key, mission_idx, done, updated_by } = req.body as {
      week_start?: string;
      pair_key?: string;
      mission_idx?: number;
      done?: boolean;
      updated_by?: string;
    };
    if (!week_start || !pair_key || typeof mission_idx !== 'number' || typeof done !== 'boolean') {
      res.status(400).json({ error: 'Payload misi tidak lengkap.' });
      return;
    }

    const wk = normalizeWeekKey(week_start, state.settings.month);
    const nowIso = new Date().toISOString();
    const row: MissionRow = {
      week_start: wk,
      pair_key,
      mission_idx,
      done,
      updated_by,
      updated_at: nowIso,
    };

    state.missions = state.missions.filter(
      (m) =>
        !(
          normalizeWeekKey(m.week_start, state.settings.month) === wk &&
          m.pair_key === pair_key &&
          m.mission_idx === mission_idx
        )
    );
    state.missions.push(row);

    broadcastState('state');

    const lockedMatch = state.matches.find(
      (m) =>
        normalizeWeekKey(m.week_start, state.settings.month) === wk &&
        makePairKey(m.mentor, m.mentee) === pair_key &&
        Boolean(m.slot)
    );
    if (lockedMatch && getActiveWebhookUrl()) {
      void syncMatchToSheet(lockedMatch);
    }

    res.json({ ok: true });
  });

  app.post('/api/feedback', (req: Request, res: Response) => {
    const { week_start, mentor, mentee, slot, feedback, author_id } = req.body as {
      week_start?: string;
      mentor?: string;
      mentee?: string;
      slot?: string;
      feedback?: string;
      author_id?: string;
    };

    if (!week_start || !mentor || !mentee || typeof feedback !== 'string') {
      res.status(400).json({ error: 'Payload feedback tidak lengkap.' });
      return;
    }

    if (author_id && author_id !== mentor) {
      res.status(403).json({ error: 'Hanya mentor sesi ini yang dapat menulis feedback.' });
      return;
    }

    const wk = normalizeWeekKey(week_start, state.settings.month);
    const nowIso = new Date().toISOString();
    const row: FeedbackRow = {
      week_start: wk,
      mentor,
      mentee,
      slot: slot || '',
      feedback: feedback.trim(),
      updated_at: nowIso,
    };

    state.feedbacks = state.feedbacks.filter(
      (f) =>
        !(
          normalizeWeekKey(f.week_start, state.settings.month) === wk &&
          f.mentor === mentor &&
          f.mentee === mentee
        )
    );
    state.feedbacks.push(row);

    broadcastState('state');
    res.json({ ok: true, row });
  });

  app.post('/api/settings', (req: Request, res: Response) => {
    const patch = req.body as Partial<HubSettings>;
    const prevMonth = state.settings.month;

    if (patch.sheetWebhookUrl !== undefined && !isAllowedAppsScriptUrl(patch.sheetWebhookUrl)) {
      res.status(400).json({
        error: 'URL Apps Script harus HTTPS dari domain script.google.com atau script.googleusercontent.com.',
      });
      return;
    }

    let nextSheetId = state.settings.googleSheetId;
    if (patch.googleSheetId !== undefined) {
      nextSheetId = parseSpreadsheetId(patch.googleSheetId) || DEFAULT_GOOGLE_SHEET_ID;
    }

    let nextTlEmails = state.settings.tlEmails;
    if (patch.tlEmails) {
      nextTlEmails = {};
      for (const [k, v] of Object.entries(patch.tlEmails)) {
        const cleanKey = k.trim();
        const cleanVal = String(v || '').trim();
        if (cleanKey) nextTlEmails[cleanKey] = cleanVal;
      }
    }

    state.settings = {
      ...state.settings,
      ...patch,
      googleSheetId: nextSheetId,
      sheetWebhookUrl:
        patch.sheetWebhookUrl !== undefined
          ? patch.sheetWebhookUrl.trim()
          : state.settings.sheetWebhookUrl,
      targets: patch.targets
        ? { ...state.settings.targets, ...patch.targets }
        : state.settings.targets,
      tlEmails: nextTlEmails,
    };

    if (patch.month && patch.month !== prevMonth) {
      const nextSeed = generateSeedDataset(patch.month);
      state.daily = nextSeed.daily;
      state.qa_weekly = nextSeed.qa_weekly;
    }

    broadcastState('state');
    res.json({ ok: true, settings: state.settings });
  });

  app.post('/api/sheet/test', async (req: Request, res: Response) => {
    const { webhookUrl, sheetId, testEmail } = req.body as {
      webhookUrl?: string;
      sheetId?: string;
      testEmail?: string;
    };

    const targetWebhook = (webhookUrl ?? getActiveWebhookUrl()).trim();
    const targetSheetId = parseSpreadsheetId(sheetId ?? state.settings.googleSheetId) || DEFAULT_GOOGLE_SHEET_ID;

    if (!targetWebhook) {
      res.status(400).json({ error: 'Tempel URL Apps Script Web App terlebih dahulu.' });
      return;
    }
    if (!isAllowedAppsScriptUrl(targetWebhook)) {
      res.status(400).json({
        error: 'URL Apps Script harus HTTPS dari domain script.google.com atau script.googleusercontent.com.',
      });
      return;
    }

    const weeks = buildWeeks(state.settings.month, state.settings.weekStarts);
    const refDay = getReferenceDay(state.settings.month);
    const activeIdx = Math.max(
      0,
      weeks.findIndex((wk) => refDay >= wk.start && refDay <= wk.end)
    );
    const testSlot = state.settings.slots[0] || 'Rabu 16:00';
    let w = weeks[activeIdx] || weeks[0];
    const resolvedActive = resolveSlotWibParts(w.weekKey, state.settings.month, testSlot, 15);
    if (resolvedActive && resolvedActive.startUtc.getTime() < Date.now() && weeks[activeIdx + 1]) {
      w = weeks[activeIdx + 1];
    }

    const effectiveTlEmails = testEmail?.trim()
      ? { 'Selly Anita Pratiwi': testEmail.trim() }
      : state.settings.tlEmails;

    const testRow = buildScheduleSheetRow({
      weekKey: w.weekKey,
      weekLabel: w.label,
      month: state.settings.month,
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
      res.status(400).json({ error: 'Gagal membangun baris jadwal tes.' });
      return;
    }

    const result = await postToAppsScript(targetWebhook, targetSheetId, testRow, true);
    if (!result.ok) {
      lastError = result.error || 'Tes sinkronisasi Google Sheet gagal.';
      broadcastState('state');
      res.status(502).json({ error: lastError });
      return;
    }

    lastSyncAt = new Date().toISOString();
    lastError = null;
    broadcastState('state');
    res.json({
      ok: true,
      action: result.action || 'synced',
      calendarEventId: result.calendarEventId || '',
      tanggalSesi: testRow.tanggal_sesi,
      jam: testRow.jam,
      emailTl: testRow.email_tl,
    });
  });

  app.post('/api/sheet/sync-all', async (_req: Request, res: Response) => {
    const webhookUrl = getActiveWebhookUrl();
    if (!webhookUrl) {
      res.status(400).json({ error: 'URL Apps Script Web App belum diatur.' });
      return;
    }

    let syncedCount = 0;
    let errorCount = 0;

    for (const match of state.matches) {
      if (!match.slot) continue;
      await syncMatchToSheet(match);
      if (match.sheetStatus === 'sent') syncedCount++;
      else errorCount++;
    }

    res.json({ ok: true, syncedCount, errorCount });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Telesales Dashboard server running on http://0.0.0.0:${PORT} (in-memory + Google Sheet sync)`);
  });
}

void startServer();
