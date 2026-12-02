import React, { useState, useEffect, useRef } from 'react';
import {
  Calculator,
  Save,
  RefreshCw,
  Calendar,
  User,
  Layers,
  RotateCcw,
  FileSpreadsheet,
  ChevronDown,
  ChevronUp,
  Table,
  AlertTriangle,
  CheckCircle2,
} from 'lucide-react';
import { storageService } from '../services/storageService';
import { excelExportService } from '../services/excelExportService';

export default function SoundingFormPage({
  tanks,
  calculations = [],
  editRecord,
  onSave,
  onCancelEdit,
  showToast,
  isOnline,
}) {
  const activeTanks = tanks.filter((t) => t.is_active);

  const topRef = useRef(null);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');

  const [date, setDate] = useState(
    editRecord?.calculation_date || new Date().toISOString().split('T')[0]
  );
  const [time, setTime] = useState(
    editRecord?.calculation_time ||
      new Date().toTimeString().split(' ')[0].substring(0, 5)
  );
  const [shift, setShift] = useState(editRecord?.shift || 1);
  const [soundingType, setSoundingType] = useState(() => {
    if (editRecord?.sounding_type) {
      const t = editRecord.sounding_type.toUpperCase();
      return t === 'END' ? 'END' : t === 'START' ? 'START' : '';
    }
    return '';
  });
  const [recordedBy, setRecordedBy] = useState(editRecord?.recorded_by || '');
  const [notes, setNotes] = useState(editRecord?.notes || '');
  const [showFormulaBreakdown, setShowFormulaBreakdown] = useState(false);

  // State sounding per tangki: { [tankId]: { sounding_cm: '', notes: '' } }
  const [tankInputs, setTankInputs] = useState(() => {
    const initial = {};
    if (editRecord && editRecord.items) {
      editRecord.items.forEach((item) => {
        const matched = activeTanks.find(
          (t) =>
            t.id === (item.tank_id || item.tank) ||
            (item.tank_code && t.code && t.code.toUpperCase() === item.tank_code.toUpperCase())
        );
        const key = matched ? matched.id : (item.tank_id || item.tank);
        initial[key] = {
          sounding_cm:
            item.sounding_cm !== undefined && item.sounding_cm !== null && Number(item.sounding_cm) !== 0
              ? String(item.sounding_cm)
              : '',
          notes: item.notes || '',
        };
      });
    } else {
      activeTanks.forEach((tank) => {
        initial[tank.id] = {
          sounding_cm: '',
          notes: '',
        };
      });
    }
    return initial;
  });

  // Sinkronisasi jika editRecord berubah
  useEffect(() => {
    if (editRecord) {
      setDate(editRecord.calculation_date);
      setTime(editRecord.calculation_time || '06:00');
      setShift(editRecord.shift || 1);
      const t = (editRecord.sounding_type || '').toUpperCase();
      setSoundingType(t === 'END' ? 'END' : t === 'START' ? 'START' : '');
      setRecordedBy(editRecord.recorded_by || '');
      setNotes(editRecord.notes || '');

      const loaded = {};
      (editRecord.items || []).forEach((item) => {
        const matched = activeTanks.find(
          (t) =>
            t.id === (item.tank_id || item.tank) ||
            (item.tank_code && t.code && t.code.toUpperCase() === item.tank_code.toUpperCase())
        );
        const key = matched ? matched.id : (item.tank_id || item.tank);
        loaded[key] = {
          sounding_cm:
            item.sounding_cm !== undefined && item.sounding_cm !== null && Number(item.sounding_cm) !== 0
              ? String(item.sounding_cm)
              : '',
          notes: item.notes || '',
        };
      });
      setTankInputs(loaded);
    }
  }, [editRecord]);

  const handleInputChange = (tankId, field, val) => {
    let cleanVal = val;
    if (field === 'sounding_cm') {
      // Izinkan string kosong, digit 0-9, dan maksimal satu pemisah desimal (. atau ,)
      cleanVal = String(val).replace(/[^0-9.,]/g, '');
      const sepMatch = cleanVal.match(/[.,]/);
      if (sepMatch) {
        const idx = sepMatch.index;
        const sep = sepMatch[0];
        const before = cleanVal.slice(0, idx);
        const after = cleanVal.slice(idx + 1).replace(/[.,]/g, '');
        cleanVal = `${before}${sep}${after}`;
      }
    }
    setTankInputs((prev) => ({
      ...prev,
      [tankId]: {
        ...prev[tankId],
        [field]: cleanVal,
      },
    }));
  };

  // Kalkulasi Live Real-time (mendukung interpolasi Tabel Sounding & Linear)
  let grandTotalCm = 0;
  let grandTotalLiters = 0;

  const calculatedRows = activeTanks.map((tank) => {
    const rawCm = tankInputs[tank.id]?.sounding_cm;
    const cm = parseFloat(String(rawCm ?? '').replace(',', '.')) || 0;
    const vol = storageService.calculateTankVolume(tank, cm);
    const factor = storageService.getEffectiveLiterPerCm(tank, cm);
    const details = storageService.getCalculationDetails(tank, cm);

    grandTotalCm += cm;
    grandTotalLiters += vol;

    return {
      tank,
      cm,
      factor,
      vol,
      details,
      notes: tankInputs[tank.id]?.notes || '',
    };
  });

  const handleExportDraft = () => {
    if (!soundingType) {
      showToast('Silakan pilih Tipe Sounding (START atau END) terlebih dahulu', 'error');
      return;
    }
    const items = calculatedRows.map((row) => {
      let tid = row.tank.id;
      if (typeof tid !== 'number' && row.tank.server_id && typeof row.tank.server_id === 'number') {
        tid = row.tank.server_id;
      }
      return {
        tank_id: tid,
        tank_code: row.tank.code,
        sounding_cm: row.cm,
        liter_per_cm: row.factor,
        volume_liters: row.vol,
        notes: row.notes,
      };
    });

    const draftCalc = {
      id: editRecord?.id || 'DRAFT_' + Date.now(),
      calculation_date: date,
      calculation_time: time,
      shift: parseInt(shift, 10),
      sounding_type: soundingType,
      recorded_by: recordedBy.trim() || 'Operator Checker',
      notes: notes.trim(),
      items,
      total_sounding_cm: grandTotalCm,
      total_liters: grandTotalLiters,
      sync_status: 'draft',
    };

    excelExportService.exportSingleCalculation(draftCalc, tanks, calculations);
    if (showToast) {
      showToast('Draft laporan Excel berhasil diunduh', 'success');
    }
  };

  // Live preview selisih START hari ini vs END kemarin
  const liveVariance = React.useMemo(() => {
    if (soundingType !== 'START' || !date) return null;
    const draftForVariance = {
      id: editRecord?.id || '__draft__',
      calculation_date: date,
      calculation_time: time,
      shift: parseInt(shift, 10),
      sounding_type: 'START',
      total_sounding_cm: grandTotalCm,
      total_liters: grandTotalLiters,
      items: calculatedRows.map((row) => ({
        tank_id: row.tank.id,
        tank_code: row.tank.code,
        tank_name: row.tank.name,
        sounding_cm: row.cm,
        volume_liters: row.vol,
      })),
    };
    return storageService.getCrossDayVariance(draftForVariance, calculations);
  }, [soundingType, date, time, shift, grandTotalCm, grandTotalLiters, calculatedRows, calculations, editRecord]);

  const handleSubmit = (e, autoSync = false) => {
    e?.preventDefault();

    if (!date) {
      showToast('Tanggal pengukuran harus diisi', 'error');
      return;
    }
    if (!recordedBy.trim()) {
      showToast('Nama petugas checker harus diisi', 'error');
      return;
    }
    if (!soundingType) {
      showToast('Silakan pilih Tipe Sounding (START atau END) terlebih dahulu', 'error');
      return;
    }

    const items = calculatedRows.map((row) => {
      let tid = row.tank.id;
      if (typeof tid !== 'number' && row.tank.server_id && typeof row.tank.server_id === 'number') {
        tid = row.tank.server_id;
      }

      return {
        tank_id: tid,
        tank_code: row.tank.code,
        sounding_cm: row.cm,
        liter_per_cm: row.factor,
        volume_liters: row.vol,
        notes: row.notes,
      };
    });

    const payload = {
      ...(editRecord ? { id: editRecord.id, server_id: editRecord.server_id } : {}),
      calculation_date: date,
      calculation_time: time,
      shift: parseInt(shift, 10),
      sounding_type: soundingType,
      recorded_by: recordedBy.trim(),
      notes: notes.trim(),
      items,
      total_sounding_cm: grandTotalCm,
      total_liters: grandTotalLiters,
    };

    const wasEdit = Boolean(editRecord);
    const savedType = soundingType;
    onSave(payload, autoSync);

    // Reset input sounding cm, catatan, dan tipe START/END (tanggal, waktu, shift, checker tetap dipertahankan)
    const resetInputs = {};
    activeTanks.forEach((tank) => {
      resetInputs[tank.id] = { sounding_cm: '', notes: '' };
    });
    setTankInputs(resetInputs);
    setNotes('');
    setSoundingType('');

    setSaveSuccessMsg(
      wasEdit
        ? `Data sounding (${savedType}) berhasil diperbarui. Silakan pilih tipe START atau END untuk input berikutnya.`
        : `Data sounding (${savedType}) berhasil disimpan! Silakan pilih tipe START atau END untuk input berikutnya.`
    );

    // Scroll ke bagian atas halaman agar siap input kembali
    requestAnimationFrame(() => {
      topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      topRef.current?.closest('main')?.scrollTo({ top: 0, behavior: 'smooth' });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  };

  return (
    <div ref={topRef} className="space-y-5 max-w-4xl mx-auto w-full overflow-x-hidden">
      {/* Alert Success setelah simpan */}
      {saveSuccessMsg && (
        <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-xl p-3.5 shadow-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>{saveSuccessMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setSaveSuccessMsg('')}
            className="text-xs font-semibold text-emerald-700 hover:text-emerald-900 px-2 py-1 rounded hover:bg-emerald-100 shrink-0"
          >
            Tutup
          </button>
        </div>
      )}
      {/* Header title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-sky-100 text-sky-700 rounded-lg">
              <Calculator className="w-5 h-5" />
            </span>
            <h1 className="text-lg sm:text-xl font-bold text-slate-800">
              {editRecord ? 'Edit Riwayat Kalkulasi Sounding' : 'Input Sounding Tangki Jetty & Palka'}
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Input tinggi sounding (cm) per tangki. Sistem menghitung volume otomatis berdasarkan rumus kalibrasi master data.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
          <button
            type="button"
            onClick={handleExportDraft}
            className="text-xs px-3 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg flex items-center gap-1.5 font-semibold transition-colors"
            title="Export draft hasil kalkulasi saat ini ke Excel"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>Export Draft Excel</span>
          </button>

          {editRecord && (
            <button
              onClick={onCancelEdit}
              className="text-xs px-3 py-1.5 border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-100 flex items-center gap-1 font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Batal Edit</span>
            </button>
          )}
        </div>
      </div>

      {/* FORM INPUT SESI */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1.5">
          <Calendar className="w-3.5 h-3.5 text-sky-600" />
          <span>Informasi Pengukuran & Petugas</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          {/* Tanggal */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Tanggal Sounding
            </label>
            <input
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full text-sm px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 bg-slate-50/50"
              required
            />
          </div>

          {/* Jam */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Waktu (Jam:Menit)
            </label>
            <input
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              className="w-full text-sm px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 bg-slate-50/50"
            />
          </div>

          {/* Shift */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Shift Kerja
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setShift(1)}
                className={`py-2 px-3 text-xs font-semibold rounded-lg border text-center transition-all ${
                  shift === 1
                    ? 'bg-sky-50 text-sky-700 border-sky-300 shadow-xs'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Shift 1
              </button>
              <button
                type="button"
                onClick={() => setShift(2)}
                className={`py-2 px-3 text-xs font-semibold rounded-lg border text-center transition-all ${
                  shift === 2
                    ? 'bg-purple-50 text-purple-700 border-purple-300 shadow-xs'
                    : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Shift 2
              </button>
            </div>
          </div>

          {/* Checker */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Petugas / Checker
            </label>
            <div className="relative">
              <input
                type="text"
                value={recordedBy}
                onChange={(e) => setRecordedBy(e.target.value)}
                placeholder="Nama petugas checker"
                className="w-full text-sm px-3 py-2 pl-8 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 bg-slate-50/50"
                required
              />
              <User className="w-4 h-4 text-slate-400 absolute left-2.5 top-2.5" />
            </div>
          </div>
        </div>

        {/* Tipe Sounding: START (Sebelum Penggunaan) vs END (Setelah Penggunaan) */}
        <div className="pt-1">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label className="block text-xs font-semibold text-slate-700">
              Tipe Sounding (Status Penggunaan) <span className="text-rose-500">*</span>
            </label>
            {!soundingType && (
              <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">
                Wajib dipilih manual (START / END)
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setSoundingType('START');
                if (saveSuccessMsg) setSaveSuccessMsg('');
              }}
              className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between ${
                soundingType === 'START'
                  ? 'bg-emerald-50 border-emerald-400 ring-2 ring-emerald-500/20 shadow-xs'
                  : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div>
                <div className={`text-xs sm:text-sm font-bold ${soundingType === 'START' ? 'text-emerald-800' : 'text-slate-700'}`}>
                  START — Sebelum Penggunaan
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Sounding awal sebelum operasional. Otomatis dibandingkan dengan END kemarin.
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ml-2 ${
                  soundingType === 'START'
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                START
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setSoundingType('END');
                if (saveSuccessMsg) setSaveSuccessMsg('');
              }}
              className={`p-3 rounded-xl border text-left transition-all flex items-center justify-between ${
                soundingType === 'END'
                  ? 'bg-amber-50 border-amber-400 ring-2 ring-amber-500/20 shadow-xs'
                  : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100'
              }`}
            >
              <div>
                <div className={`text-xs sm:text-sm font-bold ${soundingType === 'END' ? 'text-amber-900' : 'text-slate-700'}`}>
                  END — Setelah Penggunaan
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Sounding akhir setelah operasional selesai. Menjadi acuan START esok hari.
                </div>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ml-2 ${
                  soundingType === 'END'
                    ? 'bg-amber-500 text-white'
                    : 'bg-slate-200 text-slate-600'
                }`}
              >
                END
              </span>
            </button>
          </div>
        </div>

        {/* Live Banner Perbandingan START Hari Ini vs END Kemarin */}
        {liveVariance && (
          <div
            className={`rounded-xl border p-3.5 text-xs ${
              liveVariance.hasDiscrepancy
                ? 'bg-red-50 border-red-200 text-red-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-900'
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-start gap-2">
                {liveVariance.hasDiscrepancy ? (
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-bold">
                    {liveVariance.hasDiscrepancy
                      ? `Terdeteksi Selisih vs END Kemarin (${liveVariance.prevDate})`
                      : `Sesuai dengan END Kemarin (${liveVariance.prevDate})`}
                  </div>
                  <div className="text-[11px] opacity-90 mt-0.5">
                    END Kemarin ({liveVariance.prevEnd.calculation_time || '-'}):{' '}
                    <strong>{liveVariance.prevEndTotalLiters.toLocaleString('id-ID')} L</strong>{' '}
                    ({liveVariance.prevEndTotalCm.toLocaleString('id-ID', { maximumFractionDigits: 1 })} cm)
                    {' • '}
                    START Hari Ini:{' '}
                    <strong>{liveVariance.startTotalLiters.toLocaleString('id-ID')} L</strong>{' '}
                    ({liveVariance.startTotalCm.toLocaleString('id-ID', { maximumFractionDigits: 1 })} cm)
                  </div>
                </div>
              </div>
              <div
                className={`px-3 py-1.5 rounded-lg font-mono font-bold text-xs shrink-0 self-start sm:self-center ${
                  liveVariance.hasDiscrepancy
                    ? 'bg-red-600 text-white'
                    : 'bg-emerald-600 text-white'
                }`}
              >
                Selisih: {liveVariance.diffLiters > 0 ? '+' : ''}
                {liveVariance.diffLiters.toLocaleString('id-ID')} L
              </div>
            </div>
          </div>
        )}

        {/* Catatan Sesi */}
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Catatan Operasional (Opsional)
          </label>
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Catatan kondisi operasional lapangan..."
            className="w-full text-sm px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 bg-slate-50/50"
          />
        </div>
      </div>

      {/* LIVE ACCUMULATION SUMMARY CARD */}
      <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-sky-700 rounded-xl p-4 sm:p-5 text-white shadow-xs">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-white/20 text-white text-xs font-semibold uppercase tracking-wider mb-1">
              <span>Live Kalkulasi Akumulasi</span>
            </div>
            <div className="text-xs text-white/90">
              Perhitungan otomatis dari {calculatedRows.length} tangki aktif berdasarkan master storage
            </div>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto justify-between sm:justify-end flex-wrap">
            {/* Box 1: Total Sounding cm */}
            <div className="bg-white/10 backdrop-blur-xs border border-white/20 rounded-lg px-3.5 py-2 text-right">
              <div className="text-xs text-white/80 font-medium uppercase tracking-wider">
                Total Sounding
              </div>
              <div className="text-base sm:text-lg font-bold font-mono">
                {grandTotalCm.toLocaleString('id-ID', { maximumFractionDigits: 1 })} cm
              </div>
            </div>

            {/* Box 2: Total Akumulasi Liter */}
            <div className="bg-white rounded-lg px-4 py-2 text-right shadow-xs border border-emerald-200">
              <div className="text-xs text-emerald-800 font-semibold uppercase tracking-wider">
                Akumulasi Total Liter
              </div>
              <div className="text-lg sm:text-xl font-bold text-emerald-700 font-mono">
                {grandTotalLiters.toLocaleString('id-ID')} Liter
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* TABEL / KARTU INPUT TANGKI */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-sky-600" />
            <h2 className="text-sm font-semibold text-slate-800">
              Pengukuran Sounding Tiap Tangki
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFormulaBreakdown((prev) => !prev)}
              className="text-xs font-semibold text-sky-700 hover:text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 px-2.5 py-1 rounded-lg flex items-center gap-1 transition-colors"
            >
              {showFormulaBreakdown ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>Tutup Rumus Detail</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>Tampilkan Rumus Detail Master</span>
                </>
              )}
            </button>
            <span className="text-xs text-slate-500 font-medium hidden sm:inline">
              Faktor tera terpasang dari master
            </span>
          </div>
        </div>

        {/* Desktop Table View */}
        <div className="hidden sm:block overflow-x-auto w-full">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider text-xs">
              <tr>
                <th className="py-3 px-4">Tangki</th>
                <th className="py-3 px-3">Faktor Nilai Tera Master</th>
                <th className="py-3 px-3 w-44">Tinggi Sounding (cm)</th>
                <th className="py-3 px-3">Hasil Kalkulasi Volume</th>
                <th className="py-3 px-4">Catatan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {calculatedRows.map((row) => (
                <React.Fragment key={row.tank.id}>
                  <tr className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded text-xs">
                          {row.tank.code}
                        </span>
                        <span className="font-medium text-slate-800 text-xs">
                          {row.tank.name}
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      {row.tank.calibration_type === 'TABLE' ? (
                        <div className="flex flex-col gap-0.5">
                          {row.cm > 0 ? (
                            row.details.is_exact ? (
                              row.details.has_fraction ? (
                                <span className="font-mono font-semibold text-sky-700 bg-sky-50 px-2 py-0.5 rounded text-xs border border-sky-200 inline-flex items-center gap-1 w-fit">
                                  <Table className="w-3 h-3" />
                                  <span>Master + {row.details.rate_per_0_1_cm} L/0.1cm</span>
                                </span>
                              ) : (
                                <span className="font-mono font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded text-xs border border-emerald-200 inline-flex items-center gap-1 w-fit">
                                  <Table className="w-3 h-3" />
                                  <span>Persis Master</span>
                                </span>
                              )
                            ) : (
                              <span className="font-mono font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded text-xs border border-rose-200 inline-flex items-center gap-1 w-fit">
                                <span>⚠️ Tidak di Master (0 L)</span>
                              </span>
                            )
                          ) : (
                            <span className="font-mono font-semibold text-purple-700 bg-purple-50 px-2 py-0.5 rounded text-xs border border-purple-200 inline-flex items-center gap-1 w-fit">
                              <Table className="w-3 h-3" />
                              <span>Tabel Tera ({row.tank.sounding_table?.length || 0} pts)</span>
                            </span>
                          )}
                          {row.cm > 0 && row.details.is_exact && (
                            <span className="text-[11px] text-slate-500 font-mono">
                              1 cm ≈ {row.factor.toFixed(1)} L
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="font-mono font-semibold text-sky-700 bg-sky-50 px-2 py-1 rounded text-xs border border-sky-100">
                          1 cm = {row.factor} L
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-3">
                      <div className="relative">
                        <input
                          type="text"
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder="Isi cm"
                          value={tankInputs[row.tank.id]?.sounding_cm ?? ''}
                          onChange={(e) =>
                            handleInputChange(row.tank.id, 'sounding_cm', e.target.value)
                          }
                          className="w-full font-mono text-sm font-semibold px-3 pr-9 py-1.5 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500/20 focus:border-sky-500 bg-white placeholder:text-slate-300 placeholder:font-normal"
                        />
                        <span className="absolute right-2.5 top-2 text-xs font-medium text-slate-400">
                          cm
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className={`font-mono text-sm font-bold px-2.5 py-1 rounded border inline-block ${
                        row.vol > 0
                          ? 'text-emerald-600 bg-emerald-50/60 border-emerald-100'
                          : row.cm > 0 && row.tank.calibration_type === 'TABLE'
                          ? 'text-rose-600 bg-rose-50/60 border-rose-200'
                          : 'text-slate-500 bg-slate-50 border-slate-200'
                      }`}>
                        {row.vol.toLocaleString('id-ID')} L
                      </div>
                    </td>

                    <td className="py-3 px-4">
                      <input
                        type="text"
                        placeholder="Ket. kondisi..."
                        value={tankInputs[row.tank.id]?.notes ?? ''}
                        onChange={(e) =>
                          handleInputChange(row.tank.id, 'notes', e.target.value)
                        }
                        className="w-full text-xs px-2.5 py-1.5 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-sky-500 bg-slate-50/40"
                      />
                    </td>
                  </tr>

                  {/* Baris Rincian Rumus jika toggle aktif */}
                  {showFormulaBreakdown && (
                    <tr className="bg-slate-50/80">
                      <td colSpan="5" className="px-4 py-2 text-xs border-b border-slate-200/80">
                        <div className="p-2.5 bg-white rounded-lg border border-slate-200 space-y-1 font-mono text-[11px]">
                          <div className="flex items-center justify-between text-slate-600">
                            <span className="font-semibold text-sky-800">
                              Metode: {row.details.method_label}
                            </span>
                            <span className="text-slate-500">
                              Acuan: {row.details.master_reference}
                            </span>
                          </div>
                          <div className="text-slate-700">
                            Rumus: <span className="font-semibold text-slate-900">{row.details.formula_math}</span>
                          </div>
                          <div className="text-emerald-700 font-semibold">
                            Substitusi: {row.details.formula_substitution}
                          </div>
                        </div>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards View */}
        <div className="sm:hidden divide-y divide-slate-100 p-3 space-y-3">
          {calculatedRows.map((row) => (
            <div
              key={row.tank.id}
              className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <div>
                  <span className="font-mono text-xs font-semibold bg-sky-100 text-sky-800 px-1.5 py-0.5 rounded">
                    {row.tank.code}
                  </span>
                  <div className="font-medium text-xs text-slate-800 mt-1">
                    {row.tank.name}
                  </div>
                </div>
                <div className="text-right">
                  {row.tank.calibration_type === 'TABLE' ? (
                    row.cm > 0 ? (
                      row.details.is_exact ? (
                        row.details.has_fraction ? (
                          <span className="text-xs font-mono font-semibold text-sky-700 bg-sky-50 px-2 py-1 rounded border border-sky-200 inline-block">
                            Master + {row.details.rate_per_0_1_cm} L/0.1cm
                          </span>
                        ) : (
                          <span className="text-xs font-mono font-semibold text-emerald-700 bg-emerald-50 px-2 py-1 rounded border border-emerald-200 inline-block">
                            Persis Master
                          </span>
                        )
                      ) : (
                        <span className="text-xs font-mono font-semibold text-rose-700 bg-rose-50 px-2 py-1 rounded border border-rose-200 inline-block">
                          ⚠️ Tidak di Master (0 L)
                        </span>
                      )
                    ) : (
                      <span className="text-xs font-mono font-semibold text-purple-700 bg-purple-50 px-2 py-1 rounded border border-purple-200 inline-block">
                        Tabel Tera ({row.tank.rate_per_0_1_cm || 66} L/0.1cm)
                      </span>
                    )
                  ) : (
                    <span className="text-xs font-mono font-semibold text-sky-700 bg-white px-2 py-1 rounded border border-sky-200">
                      1 cm = {row.factor} L
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Tinggi Sounding
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder="Isi cm"
                      value={tankInputs[row.tank.id]?.sounding_cm ?? ''}
                      onChange={(e) =>
                        handleInputChange(row.tank.id, 'sounding_cm', e.target.value)
                      }
                      className="w-full font-mono text-sm font-semibold px-3 pr-8 py-1.5 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500 bg-white placeholder:text-slate-300 placeholder:font-normal"
                    />
                    <span className="absolute right-2 top-2 text-xs font-medium text-slate-400">
                      cm
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Hasil Volume
                  </label>
                  <div className={`font-mono text-sm font-bold border rounded-lg px-3 py-1.5 text-right ${
                    row.vol > 0
                      ? 'text-emerald-700 bg-emerald-50 border-emerald-200'
                      : row.cm > 0 && row.tank.calibration_type === 'TABLE'
                      ? 'text-rose-600 bg-rose-50 border-rose-200'
                      : 'text-slate-500 bg-slate-50 border-slate-200'
                  }`}>
                    {row.vol.toLocaleString('id-ID')} L
                  </div>
                </div>
              </div>

              {/* Rincian Rumus Mobile jika aktif */}
              {showFormulaBreakdown && (
                <div className="p-2 bg-white rounded-lg border border-slate-200 text-[11px] font-mono space-y-1">
                  <div className="text-sky-800 font-semibold">{row.details.formula_name}</div>
                  <div className="text-slate-600">{row.details.formula_math}</div>
                  <div className="text-emerald-700">{row.details.formula_substitution}</div>
                </div>
              )}

              <div>
                <input
                  type="text"
                  placeholder="Catatan tangki..."
                  value={tankInputs[row.tank.id]?.notes ?? ''}
                  onChange={(e) =>
                    handleInputChange(row.tank.id, 'notes', e.target.value)
                  }
                  className="w-full text-xs px-2.5 py-1.5 border border-slate-200 rounded-lg bg-white"
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ACTION BUTTONS */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5 pb-6">
        <button
          type="button"
          onClick={handleExportDraft}
          className="px-4 py-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold rounded-lg text-sm shadow-xs transition-all flex items-center justify-center gap-2"
        >
          <FileSpreadsheet className="w-4 h-4 text-emerald-700" />
          <span>Export Draft ke Excel</span>
        </button>

        <button
          type="button"
          onClick={(e) => handleSubmit(e, false)}
          className="px-5 py-2.5 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg text-sm shadow-xs transition-all flex items-center justify-center gap-2"
        >
          <Save className="w-4 h-4" />
          <span>Simpan Offline di Browser</span>
        </button>

        {isOnline && (
          <button
            type="button"
            onClick={(e) => handleSubmit(e, true)}
            className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg text-sm shadow-xs transition-all flex items-center justify-center gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Simpan & Langsung Sync ke Server</span>
          </button>
        )}
      </div>
    </div>
  );
}
