import { firstName, GAP_LABELS, MISSIONS_BY_GAP, normalizeWeekKey } from './telesalesEngine.ts';
import type { GapKey, ScheduleSheetRow } from '../types/telesales.ts';

const DAY_MAP: Record<string, number> = {
  minggu: 0,
  senin: 1,
  selasa: 2,
  rabu: 3,
  kamis: 4,
  jumat: 5,
  sabtu: 6,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function stripControlChars(text: string): string {
  return text.replace(/[\r\n]+/g, ' ').trim();
}

function escapeIcsText(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function formatIcsUtc(date: Date): string {
  return (
    `${date.getUTCFullYear()}` +
    `${pad2(date.getUTCMonth() + 1)}` +
    `${pad2(date.getUTCDate())}T` +
    `${pad2(date.getUTCHours())}` +
    `${pad2(date.getUTCMinutes())}` +
    `${pad2(date.getUTCSeconds())}Z`
  );
}

export interface ResolvedSlotSchedule {
  hari: string;
  tanggalSesi: string; // YYYY-MM-DD
  jam: string; // HH:mm
  startIso: string; // YYYY-MM-DDTHH:mm:00+07:00
  endIso: string; // YYYY-MM-DDTHH:mm:00+07:00
  startUtc: Date;
  endUtc: Date;
}

export function resolveSlotWibParts(
  weekKey: string,
  month: string,
  slot: string,
  durationMinutes = 15
): ResolvedSlotSchedule | null {
  const normWeek = normalizeWeekKey(weekKey, month);
  const [y, m, d] = normWeek.split('-').map(Number);
  if (!y || !m || !d) return null;

  const parts = slot.trim().split(/\s+/);
  if (parts.length < 2) return null;

  const hari = parts[0];
  const dayName = hari.toLowerCase();
  const targetDow = DAY_MAP[dayName];
  if (targetDow === undefined) return null;

  const timeMatch = parts[1].match(/^(\d{1,2}):(\d{2})$/);
  if (!timeMatch) return null;
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  let resolvedDate = new Date(y, m - 1, d);
  for (let offset = 0; offset < 7; offset++) {
    const probe = new Date(y, m - 1, d + offset);
    if (probe.getDay() === targetDow) {
      resolvedDate = probe;
      break;
    }
  }

  const ry = resolvedDate.getFullYear();
  const rm = resolvedDate.getMonth() + 1;
  const rd = resolvedDate.getDate();

  const totalEndMin = hour * 60 + minute + durationMinutes;
  const endHour = Math.floor(totalEndMin / 60) % 24;
  const endMinute = totalEndMin % 60;

  const tanggalSesi = `${ry}-${pad2(rm)}-${pad2(rd)}`;
  const jam = `${pad2(hour)}:${pad2(minute)}`;
  const endJam = `${pad2(endHour)}:${pad2(endMinute)}`;

  // Slot times are in WIB (UTC+07:00)
  const startUtcMs = Date.UTC(ry, rm - 1, rd, hour - 7, minute, 0);
  const endUtcMs = startUtcMs + durationMinutes * 60 * 1000;

  return {
    hari,
    tanggalSesi,
    jam,
    startIso: `${tanggalSesi}T${jam}:00+07:00`,
    endIso: `${tanggalSesi}T${endJam}:00+07:00`,
    startUtc: new Date(startUtcMs),
    endUtc: new Date(endUtcMs),
  };
}

export function resolveSlotUtcWindow(
  weekKey: string,
  month: string,
  slot: string,
  durationMinutes = 15
): { start: Date; end: Date } | null {
  const resolved = resolveSlotWibParts(weekKey, month, slot, durationMinutes);
  if (!resolved) return null;
  return {
    start: resolved.startUtc,
    end: resolved.endUtc,
  };
}

export interface MatchIcsParams {
  weekKey: string;
  month: string;
  slot: string;
  mentorName: string;
  menteeName: string;
  segment: string;
  focusGap: GapKey;
  focusLabel?: string;
  missions?: string[];
  method?: 'PUBLISH' | 'REQUEST';
  organizerEmail?: string;
  attendeeEmails?: string[];
  uidOverride?: string;
}

export function buildMatchIcsContent(params: MatchIcsParams): string | null {
  const window = resolveSlotUtcWindow(params.weekKey, params.month, params.slot, 15);
  if (!window) return null;

  const mentorShort = firstName(params.mentorName);
  const menteeShort = firstName(params.menteeName);
  const focusLabel = params.focusLabel || GAP_LABELS[params.focusGap];
  const missions = params.missions && params.missions.length > 0 ? params.missions : MISSIONS_BY_GAP[params.focusGap];

  const summary = stripControlChars(`Jodoh Belajar: ${mentorShort} x ${menteeShort} (${params.segment})`);
  const description = [
    `Sharing session 15 menit (Telesales Dashboard)`,
    `Mentor: ${params.mentorName}`,
    `Partner: ${params.menteeName}`,
    `Segmen: ${params.segment}`,
    `Fokus Pembahasan: ${focusLabel}`,
    `Jadwal: ${params.slot} WIB`,
    '',
    'Misi PDKT:',
    ...missions.map((m, i) => `${i + 1}. ${m}`),
  ].join('\n');

  const safeSlug = `${mentorShort}-${menteeShort}-${params.slot}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const uid = params.uidOverride || `jodoh-belajar-${params.weekKey}-${safeSlug}@telesales-dashboard`;
  const nowUtc = formatIcsUtc(new Date());
  const method = params.method || 'PUBLISH';

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Telesales Dashboard//Jodoh Belajar//ID',
    'CALSCALE:GREGORIAN',
    `METHOD:${method}`,
    'BEGIN:VEVENT',
    `UID:${stripControlChars(uid)}`,
    `DTSTAMP:${nowUtc}`,
    `DTSTART:${formatIcsUtc(window.start)}`,
    `DTEND:${formatIcsUtc(window.end)}`,
    `SUMMARY:${escapeIcsText(summary)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    'STATUS:CONFIRMED',
    'SEQUENCE:0',
  ];

  if (params.organizerEmail) {
    const cleanOrg = stripControlChars(params.organizerEmail);
    lines.push(`ORGANIZER;CN=Telesales Dashboard:mailto:${cleanOrg}`);
  }

  if (params.attendeeEmails && params.attendeeEmails.length > 0) {
    for (const email of params.attendeeEmails) {
      const cleanEmail = stripControlChars(email);
      if (!cleanEmail) continue;
      lines.push(`ATTENDEE;ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${cleanEmail}`);
    }
  }

  lines.push(
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`10 menit lagi: ${summary}`)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR'
  );

  return lines.join('\r\n');
}

export function downloadMatchIcs(params: MatchIcsParams): boolean {
  const content = buildMatchIcsContent({ ...params, method: 'PUBLISH' });
  if (!content) return false;

  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const filename = `jodoh-belajar-${firstName(params.mentorName).toLowerCase()}-${firstName(params.menteeName).toLowerCase()}-${params.weekKey}.ics`;

  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export interface BuildScheduleSheetRowParams {
  weekKey: string;
  weekLabel: string;
  month: string;
  slot: string;
  mentorName: string;
  menteeName: string;
  mentorTeam: string;
  menteeTeam: string;
  segment: string;
  focusGap: GapKey;
  focusLabel?: string;
  missions?: string[];
  missionDoneFlags?: boolean[];
  tlEmails: Record<string, string>;
  updatedAt?: string;
}

export function resolveTlEmailArray(
  tlMentor: string,
  tlMentee: string,
  tlEmails: Record<string, string>
): string[] {
  const normalized = new Map<string, string>();
  for (const [k, v] of Object.entries(tlEmails || {})) {
    const email = v.trim();
    if (email) normalized.set(k.trim().toLowerCase(), email);
  }
  const uniqueEmails = new Set<string>();
  for (const tlName of [tlMentor, tlMentee]) {
    const found = normalized.get(tlName.trim().toLowerCase());
    if (found) uniqueEmails.add(found);
  }
  return [...uniqueEmails];
}

function sanitizeSheetCell(val: string): string {
  const raw = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(raw)) {
    return `'${raw}`;
  }
  return raw;
}

export function buildScheduleSheetRow(params: BuildScheduleSheetRowParams): ScheduleSheetRow | null {
  const resolved = resolveSlotWibParts(params.weekKey, params.month, params.slot, 15);
  if (!resolved) return null;

  const mentorShort = firstName(params.mentorName);
  const menteeShort = firstName(params.menteeName);
  const focusLabel = params.focusLabel || GAP_LABELS[params.focusGap];
  const baseMissions =
    params.missions && params.missions.length > 0 ? params.missions : MISSIONS_BY_GAP[params.focusGap];
  const missionLines = baseMissions.map((m, idx) =>
    params.missionDoneFlags ? `${params.missionDoneFlags[idx] ? '✅' : '⬜'} ${m}` : m
  );

  const emailTl = resolveTlEmailArray(params.mentorTeam, params.menteeTeam, params.tlEmails).join(', ');
  const judulEvent = `Test Matchmaking: ${mentorShort} x ${menteeShort} (${params.segment})`;
  const deskripsiEvent = [
    `Sharing session 15 menit`,
    `Minggu: ${params.weekLabel}`,
    `Hari & Jam: ${resolved.hari}, ${resolved.jam} WIB`,
    `Segmen: ${params.segment}`,
    `Mentor: ${params.mentorName} (TL: ${params.mentorTeam})`,
    `Mentee: ${params.menteeName} (TL: ${params.mentorTeam === params.menteeTeam ? params.mentorTeam : params.menteeTeam})`,
    `Fokus: ${focusLabel}`,
    `Misi PDKT: ${missionLines.join(' | ')}`,
  ].join('\n');

  return {
    week_start: normalizeWeekKey(params.weekKey, params.month),
    minggu: sanitizeSheetCell(params.weekLabel),
    hari: sanitizeSheetCell(resolved.hari),
    tanggal_sesi: resolved.tanggalSesi,
    jam: resolved.jam,
    start_iso: resolved.startIso,
    end_iso: resolved.endIso,
    segmen: sanitizeSheetCell(params.segment),
    agent_mentee: sanitizeSheetCell(params.menteeName),
    agent_mentor: sanitizeSheetCell(params.mentorName),
    tl_mentee: sanitizeSheetCell(params.menteeTeam),
    tl_mentor: sanitizeSheetCell(params.mentorTeam),
    email_tl: sanitizeSheetCell(emailTl),
    judul_event: sanitizeSheetCell(judulEvent),
    deskripsi_event: sanitizeSheetCell(deskripsiEvent),
    updated_at: params.updatedAt || new Date().toISOString(),
  };
}

function escapeCsvCell(val: string): string {
  const safe = sanitizeSheetCell(String(val ?? ''));
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildSchedulesCsv(rows: ScheduleSheetRow[]): string {
  const headers: Array<keyof ScheduleSheetRow> = [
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
    'updated_at',
  ];
  const lines = [headers.join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsvCell(row[h])).join(','));
  }
  return lines.join('\r\n');
}
