import React, { useState } from 'react';
import {
  Settings,
  RefreshCw,
  Server,
  Download,
  Upload,
  Database,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Save,
  Wifi,
  WifiOff,
  Activity,
  Globe,
  ShieldCheck,
} from 'lucide-react';
import { apiService } from '../services/apiService';
import { PRODUCTION_API_URL } from '../services/storageService';

export default function SyncSettingsPage({
  settings,
  onSaveSettings,
  isOnline,
  isServerReachable,
  pendingCount,
  pendingDeleteCount = 0,
  onSyncAll,
  onPullMaster,
  onResetAll,
  isSyncing,
  calculations,
  tanks,
  showToast,
}) {
  const getCleanInitialUrl = () => {
    const raw = settings?.api_base_url;
    if (!raw || raw.includes('127.0.0') || raw.includes('localhost') || raw.includes('0.0.0.0')) {
      return PRODUCTION_API_URL;
    }
    return raw;
  };

  const [baseUrl, setBaseUrl] = useState(getCleanInitialUrl);
  const [autoSync, setAutoSync] = useState(settings.auto_sync ?? true);
  const [confirmReset, setConfirmReset] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState(null);

  const isHttps = typeof window !== 'undefined' && window.location.protocol === 'https:';
  const currentBaseUrl = apiService.getBaseUrl();

  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await apiService.testConnection();
      setTestResult(res);
      if (res.ok) {
        showToast('Koneksi ke server backend aktif dan terverifikasi!', 'success');
      } else {
        showToast(`Koneksi server gagal: ${res.message}`, 'error');
      }
    } catch (e) {
      setTestResult({
        ok: false,
        message: e.message || 'Gagal menghubungi server',
      });
      showToast('Koneksi gagal', 'error');
    } finally {
      setIsTesting(false);
    }
  };

  const handleSave = (e) => {
    e.preventDefault();
    let cleaned = baseUrl.trim().replace(/\/+$/, '');
    if (!cleaned || cleaned.includes('127.0.0') || cleaned.includes('localhost') || cleaned.includes('0.0.0.0')) {
      cleaned = PRODUCTION_API_URL;
      setBaseUrl(cleaned);
    }
    onSaveSettings({
      api_base_url: cleaned,
      auto_sync: autoSync,
    });
    showToast('Pengaturan sinkronisasi berhasil disimpan', 'success');
  };

  const handleExportBackup = () => {
    const backupData = {
      app: 'vimcs-offline',
      version: '1.0.0',
      exported_at: new Date().toISOString(),
      tanks,
      calculations,
    };

    const blob = new Blob([JSON.stringify(backupData, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `vimcs_backup_${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('File backup offline berhasil diunduh', 'success');
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto w-full overflow-x-hidden">
      {/* Header bar */}
      <div className="border-b border-slate-200 pb-3">
        <div className="flex items-center gap-2">
          <span className="p-2 bg-slate-100 text-slate-700 rounded-lg">
            <Settings className="w-5 h-5" />
          </span>
          <h1 className="text-lg sm:text-xl font-bold text-slate-800">
            Pusat Sinkronisasi & Pengaturan
          </h1>
        </div>
        <p className="text-xs text-slate-500 mt-1">
          Kelola koneksi server Django API, antrean sinkronisasi offline, dan pencadangan data.
        </p>
      </div>

      {/* STATUS KONEKSI CARD */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
            <Server className="w-3.5 h-3.5 text-sky-600" />
            <span>Status Koneksi Jaringan & Server</span>
          </h2>
          <button
            onClick={handleTestConnection}
            disabled={isTesting}
            className="px-2.5 py-1 text-xs font-semibold rounded-lg bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-200 transition-colors flex items-center gap-1.5 disabled:opacity-50"
            title="Uji koneksi ke endpoint server sekarang"
          >
            <Activity className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
            <span>{isTesting ? 'Menguji...' : 'Uji Koneksi Server'}</span>
          </button>
        </div>

        {/* Diagnostic Banner if tested */}
        {testResult && (
          <div
            className={`p-3 rounded-lg border text-xs flex items-start gap-2.5 ${
              testResult.ok
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {testResult.ok ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="space-y-1">
              <div className="font-semibold">{testResult.message}</div>
              <div className="text-[11px] opacity-80 font-mono">
                Target Endpoint: {testResult.endpoint}
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="p-4 rounded-xl border border-slate-100 bg-slate-50 flex items-center gap-3">
            <div
              className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                isOnline && isServerReachable
                  ? 'bg-emerald-100 text-emerald-600'
                  : !isOnline
                  ? 'bg-rose-100 text-rose-600'
                  : 'bg-amber-100 text-amber-600'
              }`}
            >
              {isOnline && isServerReachable ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : !isOnline ? (
                <WifiOff className="w-5 h-5" />
              ) : (
                <AlertTriangle className="w-5 h-5" />
              )}
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {isOnline && isServerReachable
                  ? 'Terhubung ke Backend Django'
                  : !isOnline
                  ? 'HP Tidak Ada Internet'
                  : 'Server Belum Terjangkau (Lokal)'}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {isOnline && isServerReachable
                  ? 'Koneksi aktif & sinkronisasi siap'
                  : !isOnline
                  ? 'Periksa Wi-Fi atau data seluler HP'
                  : 'Data tersimpan lokal di browser HP'}
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl border border-slate-100 bg-slate-50 flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-sky-100 text-sky-600 flex items-center justify-center shrink-0">
              <RefreshCw className="w-5 h-5" />
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-800">
                {pendingCount} Data Menunggu Sync
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                {calculations.filter((c) => c.sync_status === 'synced').length} data sudah tersinkronisasi
                {pendingDeleteCount > 0 ? ` • ${pendingDeleteCount} antre hapus` : ''}
              </div>
            </div>
          </div>
        </div>

        {/* HTTPS Mixed Content Notice */}
        {isHttps && (
          <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg text-xs text-amber-900 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-semibold">Info Protokol Browser (HTTPS &rarr; HTTP):</span> Aplikasi dibuka via HTTPS Vercel, sedangkan backend langsung dihubungi di <code className="font-mono bg-amber-100 px-1 py-0.5 rounded text-amber-900 font-bold">{PRODUCTION_API_URL}</code>. Jika browser HP memblokir panggilan data, buka pengaturan izin situs Chrome HP Anda lalu setel <em>"Insecure content"</em> ke <em>"Allow / Izinkan"</em>, atau pasang domain & SSL pada server backend.
            </div>
          </div>
        )}

        {/* Action Sync Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100">
          <button
            onClick={onSyncAll}
            disabled={isSyncing}
            className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg text-xs shadow-xs transition-all flex items-center gap-2 disabled:opacity-50"
          >
            <Upload className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>Sync 2 Arah Server ↔ Client ({pendingCount} Pending)</span>
          </button>

          <button
            onClick={onPullMaster}
            disabled={isSyncing}
            className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg text-xs transition-all flex items-center gap-2 disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Tarik Master Tangki Terbaru</span>
          </button>
        </div>
      </div>

      {/* FORM PENGATURAN API */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
          <Settings className="w-3.5 h-3.5 text-sky-600" />
          <span>Konfigurasi Endpoint API</span>
        </h2>

        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Base URL Django Backend
            </label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="http://103.15.226.184"
              className="w-full text-sm font-mono px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500/20 bg-slate-50/50"
              required
            />
            <span className="text-xs text-slate-400 mt-1 block">
              Default: http://103.15.226.184 (atau URL server produksi Anda)
            </span>
          </div>

          <div className="pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoSync}
                onChange={(e) => setAutoSync(e.target.checked)}
                className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500"
              />
              <span className="text-xs font-semibold text-slate-700">
                Otomatis Coba Sync Saat Koneksi Tersedia
              </span>
            </label>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="px-4 py-2 bg-slate-800 hover:bg-slate-900 text-white font-semibold rounded-lg text-xs shadow-xs transition-all flex items-center gap-2"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Simpan Konfigurasi</span>
            </button>
          </div>
        </form>
      </div>

      {/* BACKUP & DANGER ZONE */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
          <Database className="w-3.5 h-3.5 text-sky-600" />
          <span>Cadangan & Pemeliharaan Data Browser</span>
        </h2>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3 bg-slate-50 rounded-lg border border-slate-100">
          <div>
            <div className="text-xs font-semibold text-slate-800">
              Cadangkan Data ke File JSON
            </div>
            <div className="text-xs text-slate-500">
              Unduh salinan riwayat kalkulasi dan master tangki untuk arsip cadangan
            </div>
          </div>
          <button
            onClick={handleExportBackup}
            className="px-3.5 py-1.5 bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold rounded-lg text-xs transition-colors flex items-center gap-1.5 shadow-xs"
          >
            <Download className="w-3.5 h-3.5 text-sky-600" />
            <span>Ekspor JSON</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3 bg-rose-50/60 rounded-lg border border-rose-100">
          <div>
            <div className="text-xs font-semibold text-rose-800">
              Reset Penyimpanan Lokal Browser
            </div>
            <div className="text-xs text-rose-600/80">
              Menghapus seluruh riwayat sounding lokal dan mengembalikan master ke kondisi awal
            </div>
          </div>

          {confirmReset ? (
            <div className="flex items-center gap-2">
              <button
                onClick={() => setConfirmReset(false)}
                className="px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-white rounded"
              >
                Batal
              </button>
              <button
                onClick={() => {
                  onResetAll();
                  setConfirmReset(false);
                }}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-lg text-xs shadow-xs"
              >
                Ya, Reset Sekarang
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmReset(true)}
              className="px-3.5 py-1.5 bg-rose-100 hover:bg-rose-200 text-rose-800 font-semibold rounded-lg text-xs transition-colors flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Data</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
