import React, { useEffect, useMemo, useRef, useState } from 'react';
import type {
  AgentProfile,
  HubSettings,
  MatchRow,
  MissionRow,
  ScheduleSheetRow,
  SheetSyncMeta,
  WeekWindow,
} from '../types/telesales.ts';
import {
  buildAppsScriptTemplate,
  DEFAULT_GOOGLE_SHEET_ID,
  getCoachingPlan,
  isAllowedAppsScriptUrl,
  makePairKey,
  normalizeWeekKey,
  parseSpreadsheetId,
} from '../lib/telesalesEngine.ts';
import { buildScheduleSheetRow, buildSchedulesCsv } from '../lib/calendarIcs.ts';

interface SheetAutomationModalProps {
  isOpen: boolean;
  onClose: () => void;
  settings: HubSettings;
  matches: MatchRow[];
  missions?: MissionRow[];
  agents: AgentProfile[];
  weeks: WeekWindow[];
  sheetSync: SheetSyncMeta;
  onUpdateSettings: (patch: Partial<HubSettings>) => Promise<boolean>;
  onTestSync: (params: { webhookUrl: string; sheetId: string; testEmail: string }) => Promise<{
    ok: boolean;
    calendarEventId?: string;
    tanggalSesi?: string;
    jam?: string;
    error?: string;
  }>;
  onSyncAll: () => Promise<{
    ok: boolean;
    syncedCount?: number;
    errorCount?: number;
    error?: string;
  }>;
  onNotify: (msg: string) => void;
}

export const SheetAutomationModal: React.FC<SheetAutomationModalProps> = ({
  isOpen,
  onClose,
  settings,
  matches,
  missions = [],
  agents,
  weeks,
  sheetSync,
  onUpdateSettings,
  onTestSync,
  onSyncAll,
  onNotify,
}) => {
  const [sheetInput, setSheetInput] = useState(settings.googleSheetId || DEFAULT_GOOGLE_SHEET_ID);
  const [webhookInput, setWebhookInput] = useState(settings.sheetWebhookUrl || '');
  const [tlDraft, setTlDraft] = useState<Record<string, string>>(settings.tlEmails || {});
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [showScriptCode, setShowScriptCode] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setSheetInput(settings.googleSheetId || DEFAULT_GOOGLE_SHEET_ID);
      setWebhookInput(settings.sheetWebhookUrl || '');
      setTlDraft(settings.tlEmails || {});
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, settings.googleSheetId, settings.sheetWebhookUrl, settings.tlEmails]);

  const parsedSheetId = useMemo(
    () => parseSpreadsheetId(sheetInput) || DEFAULT_GOOGLE_SHEET_ID,
    [sheetInput]
  );

  const uniqueTls = useMemo(() => {
    const names = new Set<string>([
      ...agents.map((a) => a.team).filter(Boolean),
      ...Object.keys(settings.tlEmails || {}),
    ]);
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [agents, settings.tlEmails]);

  const scheduledRows = useMemo<ScheduleSheetRow[]>(() => {
    const rows: ScheduleSheetRow[] = [];
    for (const m of matches) {
      if (!m.slot) continue;
      const wk = normalizeWeekKey(m.week_start, settings.month);
      const weekObj = weeks.find((w) => w.weekKey === wk) || weeks[0];
      const mentor = agents.find((a) => a.id === m.mentor);
      const mentee = agents.find((a) => a.id === m.mentee);
      if (!weekObj || !mentor || !mentee) continue;

      const plan = getCoachingPlan(mentee.perf);
      const pairKey = makePairKey(mentor.id, mentee.id);
      const missionDoneFlags = plan.missions.map((_t, idx) =>
        Boolean(
          missions.find(
            (ms) =>
              normalizeWeekKey(ms.week_start, settings.month) === wk &&
              ms.pair_key === pairKey &&
              ms.mission_idx === idx
          )?.done
        )
      );

      const built = buildScheduleSheetRow({
        weekKey: wk,
        weekLabel: weekObj.label,
        month: settings.month,
        slot: m.slot,
        mentorName: mentor.name,
        menteeName: mentee.name,
        mentorTeam: mentor.team,
        menteeTeam: mentee.team,
        segment: mentor.segment,
        focusGap: mentee.weakest,
        focusLabel: plan.loveLanguage,
        missions: plan.missions,
        missionDoneFlags,
        tlEmails: tlDraft,
        updatedAt: m.updated_at,
      });
      if (built) rows.push(built);
    }
    return rows;
  }, [matches, missions, settings.month, weeks, agents, tlDraft]);

  const appsScriptCode = useMemo(
    () => buildAppsScriptTemplate(parsedSheetId),
    [parsedSheetId]
  );

  if (!isOpen) return null;

  const handleSaveConfig = async () => {
    const cleanWebhook = webhookInput.trim();
    if (cleanWebhook && !isAllowedAppsScriptUrl(cleanWebhook)) {
      onNotify('URL Apps Script harus HTTPS dari domain script.google.com.');
      return;
    }

    setBusyAction('save');
    try {
      const ok = await onUpdateSettings({
        googleSheetId: parsedSheetId,
        sheetWebhookUrl: cleanWebhook,
        tlEmails: tlDraft,
      });
      if (ok) {
        onNotify('Konfigurasi Google Sheet & email TL tersimpan.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveTlEmails = async () => {
    const cleaned: Record<string, string> = {};
    for (const [k, v] of Object.entries(tlDraft)) {
      const val = v.trim();
      if (val && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(val)) {
        onNotify(`Format email untuk ${k} tidak valid.`);
        return;
      }
      cleaned[k] = val;
    }

    setBusyAction('save-tl');
    try {
      const ok = await onUpdateSettings({ tlEmails: cleaned });
      if (ok) {
        setTlDraft(cleaned);
        onNotify('Email Team Leader berhasil disimpan.');
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestSync = async () => {
    const cleanWebhook = webhookInput.trim();
    if (!cleanWebhook) {
      onNotify('Tempel URL Apps Script Web App terlebih dahulu.');
      return;
    }
    if (!isAllowedAppsScriptUrl(cleanWebhook)) {
      onNotify('URL Apps Script harus HTTPS dari domain script.google.com.');
      return;
    }

    setBusyAction('test');
    try {
      await onUpdateSettings({
        googleSheetId: parsedSheetId,
        sheetWebhookUrl: cleanWebhook,
        tlEmails: tlDraft,
      });

      const firstValidTlEmail = Object.values(tlDraft).find((e) => e.trim()) || '';
      const json = await onTestSync({
        webhookUrl: cleanWebhook,
        sheetId: parsedSheetId,
        testEmail: firstValidTlEmail,
      });
      if (!json.ok) {
        onNotify(json.error || 'Tes sync ke Google Sheet gagal.');
        return;
      }
      const whenLabel = json.tanggalSesi ? ` (${json.tanggalSesi} ${json.jam || ''} WIB)` : '';
      onNotify(
        json.calendarEventId
          ? `Berhasil! Sheet & Google Calendar terbuat${whenLabel}.`
          : `Baris Sheet masuk${whenLabel}, tetapi calendarEventId kosong.`
      );
    } catch {
      onNotify('Gagal menghubungi server untuk tes sync.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncAll = async () => {
    setBusyAction('sync-all');
    try {
      const json = await onSyncAll();
      if (!json.ok) {
        onNotify(json.error || 'Gagal menyinkronkan jadwal.');
        return;
      }
      onNotify(
        `Sync selesai: ${json.syncedCount ?? 0} berhasil${
          json.errorCount ? `, ${json.errorCount} gagal` : ''
        }.`
      );
    } catch {
      onNotify('Gagal menyinkronkan jadwal.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleCopyScript = async () => {
    try {
      await navigator.clipboard.writeText(appsScriptCode);
      onNotify('Kode Apps Script disalin ke clipboard.');
    } catch {
      onNotify('Gagal menyalin otomatis. Silakan blok & copy manual.');
    }
  };

  const handleDownloadCsv = () => {
    if (scheduledRows.length === 0) {
      onNotify('Belum ada jadwal yang dikunci untuk diekspor.');
      return;
    }
    const csv = buildSchedulesCsv(scheduledRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `jodoh-belajar-schedules-${settings.month}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    onNotify('CSV jadwal berhasil diunduh.');
  };

  const sheetUrl = `https://docs.google.com/spreadsheets/d/${parsedSheetId}/edit`;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1c1a3a]/60 backdrop-blur-[2px] flex items-start justify-center p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Integrasi Google Sheet dan Calendar"
    >
      <div className="w-[680px] max-w-full my-6 th-box th-shadow-mc rounded-[24px] p-6 sm:p-8 text-left th-pop">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="text-[24px] leading-tight text-[var(--ink)]">
              Google Sheet &amp; Calendar Workflow
            </h2>
            <p className="text-[13px] text-[var(--mut)] mt-1">
              Otomatis kirim jadwal terkunci ke Google Sheet Anda dan buat event Google Calendar untuk TL.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup modal"
            className="w-9 h-9 rounded-full border-2 border-[var(--bd)] bg-[var(--card)] text-[var(--ink)] font-extrabold cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        {/* Status Summary */}
        <div className="rounded-[14px] border-2 border-[var(--bd)] bg-[var(--ps)] px-4 py-3 mb-5 text-[13px] flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="font-bold text-[var(--ink)]">
              Webhook: {sheetSync.webhookConfigured ? 'Terhubung (Apps Script)' : 'Menunggu URL Apps Script'}
              {' · '}
              <span className="tabular-nums">{scheduledRows.length} jadwal terkunci</span>
            </div>
            {sheetSync.lastSyncAt && (
              <div className="text-[12px] text-[var(--mut)] tabular-nums">
                Sync terakhir: {new Date(sheetSync.lastSyncAt).toLocaleString('id-ID')}
              </div>
            )}
            {sheetSync.lastError && (
              <div className="text-[12px] text-[var(--pink)] font-semibold">{sheetSync.lastError}</div>
            )}
          </div>
          <a
            href={sheetUrl}
            target="_blank"
            rel="noreferrer"
            className="font-extrabold text-[12px] px-3 py-1.5 rounded-[10px] border-2 border-[var(--bd)] bg-[var(--card)] text-[var(--ink)] whitespace-nowrap"
          >
            Buka Google Sheet ↗
          </a>
        </div>

        {/* Section 1: Sheet ID & Webhook URL */}
        <div className="grid gap-3 mb-5">
          <label className="grid gap-1 text-[13px]">
            <span className="font-extrabold text-[var(--ink)]">1. Link atau ID Google Sheet</span>
            <input
              type="text"
              value={sheetInput}
              onChange={(e) => setSheetInput(e.target.value)}
              placeholder="Tempel link Google Sheet atau Spreadsheet ID"
              className="w-full rounded-[12px] border-2 border-[var(--bd)] bg-[var(--card)] text-[var(--ink)] px-3.5 py-2 text-[13px] font-mono"
            />
          </label>

          <label className="grid gap-1 text-[13px]">
            <span className="font-extrabold text-[var(--ink)]">
              2. URL Web App Google Apps Script (<code className="font-mono">https://script.google.com/macros/s/.../exec</code>)
            </span>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="url"
                value={webhookInput}
                onChange={(e) => setWebhookInput(e.target.value)}
                placeholder="https://script.google.com/macros/s/.../exec"
                className="flex-1 rounded-[12px] border-2 border-[var(--bd)] bg-[var(--card)] text-[var(--ink)] px-3.5 py-2 text-[13px] font-mono"
              />
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void handleSaveConfig()}
                className="font-extrabold text-[12px] px-4 py-2 rounded-[12px] border-2 border-[var(--bd)] bg-[var(--pur)] text-white th-shadow-sm cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {busyAction === 'save' ? 'Menyimpan...' : 'Simpan'}
              </button>
              <button
                type="button"
                disabled={busyAction !== null || !webhookInput.trim()}
                onClick={() => void handleTestSync()}
                className="font-extrabold text-[12px] px-4 py-2 rounded-[12px] border-2 border-[var(--bd)] bg-[var(--y)] text-[#1c1a3a] th-shadow-sm cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {busyAction === 'test' ? 'Mengirim...' : 'Tes Sync'}
              </button>
            </div>
          </label>
        </div>

        {/* Section 2: TL Email Mapping */}
        <div className="mb-5">
          <div className="flex items-center justify-between gap-2 mb-1">
            <h3 className="text-[14px] font-extrabold text-[var(--ink)]">
              3. Mapping Email Team Leader (Undangan Google Calendar)
            </h3>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleSaveTlEmails()}
              className="font-extrabold text-[12px] px-3.5 py-1.5 rounded-[10px] border-2 border-[var(--bd)] bg-[var(--pur)] text-white th-shadow-sm cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {busyAction === 'save-tl' ? 'Menyimpan...' : 'Simpan Email TL'}
            </button>
          </div>
          <p className="text-[12px] text-[var(--mut)] mb-2.5">
            Email ini otomatis dimasukkan sebagai tamu undangan (<code className="font-mono">guests</code>) saat Apps Script membuat event Google Calendar.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {uniqueTls.map((tlName) => (
              <label
                key={tlName}
                className="grid gap-1 rounded-[12px] border-2 border-[var(--bd)] bg-[var(--card)] p-2.5 text-[12px]"
              >
                <span className="font-bold text-[var(--ink)]">{tlName}</span>
                <input
                  type="email"
                  value={tlDraft[tlName] || ''}
                  onChange={(e) =>
                    setTlDraft((prev) => ({
                      ...prev,
                      [tlName]: e.target.value,
                    }))
                  }
                  placeholder="nama.tl@perusahaan.co.id"
                  className="w-full rounded-[8px] border border-[var(--bd)]/50 bg-[var(--bg)] text-[var(--ink)] px-2.5 py-1.5 text-[13px] focus:outline-none focus:ring-2 focus:ring-[var(--pur)]"
                />
              </label>
            ))}
          </div>
        </div>

        {/* Section 3: Apps Script Code
        <div className="rounded-[16px] border-2 border-[var(--bd)] bg-[var(--ps)] p-4 mb-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[14px] font-extrabold text-[var(--ink)]">
                4. Kode Google Apps Script (Sekali Pasang di Sheet)
              </h3>
              <p className="text-[12px] text-[var(--mut)] mt-0.5">
                Di Google Sheet: klik <strong>Extensions → Apps Script</strong> → tempel kode → <strong>Deploy → New deployment → Web app</strong> (Execute as: <strong>Me</strong>, Who has access: <strong>Anyone</strong>) → pakai URL yang berakhir <code className="font-mono">/exec</code>. Jika akun kantor memblokir <em>Anyone</em> (HTTP 403), deploy lewat akun Gmail pribadi yang diberi akses Editor ke Sheet.
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleCopyScript()}
                className="font-extrabold text-[12px] px-3 py-1.5 rounded-[10px] border-2 border-[var(--bd)] bg-[var(--y)] text-[#1c1a3a] cursor-pointer whitespace-nowrap"
              >
                Copy Kode
              </button>
              <button
                type="button"
                onClick={() => setShowScriptCode((v) => !v)}
                className="font-bold text-[12px] px-3 py-1.5 rounded-[10px] border-2 border-[var(--bd)] bg-[var(--card)] text-[var(--ink)] cursor-pointer whitespace-nowrap"
              >
                {showScriptCode ? 'Sembunyikan' : 'Lihat Kode'}
              </button>
            </div>
          </div>

          {showScriptCode && (
            <pre className="mt-3 max-h-[240px] overflow-auto rounded-[12px] border border-[var(--bd)]/40 bg-[var(--card)] p-3 text-[11px] font-mono text-[var(--ink)] whitespace-pre">
              {appsScriptCode}
            </pre>
          )}
        </div>
        */}

        {/* Section 4: Resync & CSV */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <span className="text-[12px] text-[var(--mut)]">
            Mode server in-memory aktif · jadwal terkunci dikirim ke Sheet &amp; Calendar
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busyAction !== null || scheduledRows.length === 0 || !sheetSync.webhookConfigured}
              onClick={() => void handleSyncAll()}
              className="font-bold text-[12px] px-3.5 py-2 rounded-[10px] border-2 border-[var(--bd)] bg-[var(--t2)] text-[var(--ink)] cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              {busyAction === 'sync-all'
                ? 'Menyinkronkan...'
                : `Sync Ulang (${scheduledRows.length})`}
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="font-bold text-[12px] px-3.5 py-2 rounded-[10px] border-2 border-[var(--bd)] bg-[var(--card)] text-[var(--ink)] cursor-pointer whitespace-nowrap"
            >
              Download CSV ({scheduledRows.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
