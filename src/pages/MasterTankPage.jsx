import React, { useState } from 'react';
import {
  Database,
  Plus,
  Edit2,
  Trash2,
  RefreshCw,
  X,
  Save,
  Table,
  Eye,
  FileSpreadsheet,
  CheckCircle2,
  RotateCcw,
} from 'lucide-react';
import { storageService } from '../services/storageService';
import { excelExportService } from '../services/excelExportService';

export default function MasterTankPage({
  tanks,
  deletedTanks = [],
  onSaveTank,
  onDeleteTank,
  onRestoreTank,
  onPullMaster,
  isPulling,
}) {
  const [editingTank, setEditingTank] = useState(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [viewingTableTank, setViewingTableTank] = useState(null);

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [calibrationType, setCalibrationType] = useState('LINEAR');
  const [literPerCm, setLiterPerCm] = useState('');
  const [ratePer01Cm, setRatePer01Cm] = useState('66');
  const [capacity, setCapacity] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [displayOrder, setDisplayOrder] = useState(0);
  const [notes, setNotes] = useState('');
  const [tableInputText, setTableInputText] = useState('');
  const [parsedTablePreview, setParsedTablePreview] = useState([]);

  const handleOpenModal = (tank = null) => {
    if (tank) {
      setEditingTank(tank);
      setCode(tank.code || '');
      setName(tank.name || '');
      const calType = tank.calibration_type || (tank.sounding_table?.length > 0 ? 'TABLE' : 'LINEAR');
      setCalibrationType(calType);
      setLiterPerCm(tank.liter_per_cm || '');
      setRatePer01Cm(tank.rate_per_0_1_cm != null ? String(tank.rate_per_0_1_cm) : '66');
      setCapacity(tank.capacity_liters || '');
      setIsActive(tank.is_active ?? true);
      setDisplayOrder(tank.display_order ?? 0);
      setNotes(tank.notes || '');

      const existingTable = tank.sounding_table || [];
      setParsedTablePreview(existingTable);
      if (existingTable.length > 0) {
        setTableInputText(
          existingTable.map((p) => `${p.cm}\t${p.volume}`).join('\n')
        );
      } else {
        setTableInputText('');
      }
    } else {
      setEditingTank({});
      setCode('');
      setName('');
      setCalibrationType('LINEAR');
      setLiterPerCm('');
      setRatePer01Cm('66');
      setCapacity('');
      setIsActive(true);
      setDisplayOrder(tanks.length + 1);
      setNotes('');
      setParsedTablePreview([]);
      setTableInputText('');
    }
  };

  const handleCloseModal = () => {
    setEditingTank(null);
  };

  // Parser text input tabel kalibrasi dari copy-paste Excel (Tinggi [tab] Volume)
  const handleTableTextChange = (text) => {
    setTableInputText(text);
    const lines = text.trim().split('\n');
    const points = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      // Pisahkan berdasarkan tab, koma, spasi ganda, atau titik koma
      const parts = trimmed.split(/[\t,;]+|\s{2,}/);
      if (parts.length >= 2) {
        const cm = parseFloat(parts[0].replace(',', '.').trim());
        const vol = parseFloat(parts[1].replace(/\./g, '').replace(',', '.').trim());
        if (!isNaN(cm) && !isNaN(vol)) {
          points.push({ cm, volume: vol });
        }
      }
    }

    points.sort((a, b) => a.cm - b.cm);
    setParsedTablePreview(points);

    // Otomatis estimasi liter_per_cm rata-rata dan kapasitas dari tabel
    if (points.length >= 2) {
      const maxPt = points[points.length - 1];
      const avgFactor = Math.round((maxPt.volume / maxPt.cm) * 100) / 100;
      if (!literPerCm || parseFloat(literPerCm) === 0) {
        setLiterPerCm(avgFactor.toString());
      }
      if (!capacity || parseFloat(capacity) === 0) {
        setCapacity(Math.round(maxPt.volume * 1.2).toString());
      }
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!code.trim() || !name.trim()) return;

    let finalTable = [];
    if (calibrationType === 'TABLE') {
      finalTable = parsedTablePreview;
      if (finalTable.length === 0 && tableInputText.trim()) {
        handleTableTextChange(tableInputText);
        finalTable = parsedTablePreview;
      }
    }

    const payload = {
      ...(editingTank.id ? { id: editingTank.id, server_id: editingTank.server_id } : {}),
      code: code.trim(),
      name: name.trim(),
      calibration_type: calibrationType,
      liter_per_cm: parseFloat(literPerCm) || 0,
      rate_per_0_1_cm: parseFloat(ratePer01Cm) || 66.0,
      capacity_liters: parseFloat(capacity) || 0,
      is_active: Boolean(isActive),
      display_order: parseInt(displayOrder, 10) || 0,
      notes: notes.trim(),
      sounding_table: finalTable,
    };

    onSaveTank(payload);
    handleCloseModal();
  };

  return (
    <div className="space-y-5 max-w-5xl mx-auto w-full overflow-x-hidden">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-sky-100 text-sky-700 rounded-lg">
              <Database className="w-5 h-5" />
            </span>
            <h1 className="text-lg sm:text-xl font-bold text-slate-800">
              Master Tangki Jetty & Palka Kapal
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Kelola tangki darat (faktor tera konstan) maupun palka tongkang/kapal (tabel kalibrasi bertingkat).
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={onPullMaster}
            disabled={isPulling}
            className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold rounded-lg text-xs shadow-xs transition-all flex items-center gap-1.5 disabled:opacity-50"
            title="Ambil master terbaru dari server"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isPulling ? 'animate-spin' : ''}`} />
            <span>{isPulling ? 'Menarik...' : 'Tarik dari Server'}</span>
          </button>

          <button
            type="button"
            onClick={() => excelExportService.exportMasterTanksToExcel(tanks)}
            className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 font-semibold rounded-lg text-xs shadow-xs transition-all flex items-center gap-1.5"
            title="Export master data tangki dan tabel kalibrasi ke Excel (.xlsx)"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-700" />
            <span>Export Excel</span>
          </button>

          <button
            onClick={() => handleOpenModal(null)}
            className="px-3.5 py-2 bg-sky-600 hover:bg-sky-700 text-white font-semibold rounded-lg text-xs shadow-xs transition-all flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Tangki / Palka</span>
          </button>
        </div>
      </div>

      {/* TANK & PALKA LIST */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {tanks.length === 0 ? (
          <div className="col-span-full p-8 text-center text-xs text-slate-400 bg-white rounded-xl border border-slate-200">
            Belum ada master tangki/palka. Klik "Tambah Tangki / Palka" atau "Tarik dari Server".
          </div>
        ) : (
          tanks.map((tank) => {
            const isTable = tank.calibration_type === 'TABLE' && (tank.sounding_table?.length || 0) > 0;
            const pointsCount = tank.sounding_table?.length || 0;
            const minCm = isTable ? tank.sounding_table[0].cm : 0;
            const maxCm = isTable ? tank.sounding_table[pointsCount - 1].cm : 0;
            const minVol = isTable ? tank.sounding_table[0].volume : 0;
            const maxVol = isTable ? tank.sounding_table[pointsCount - 1].volume : 0;

            return (
              <div
                key={tank.id}
                className={`bg-white rounded-xl border p-4 shadow-xs transition-all ${
                  tank.is_active ? 'border-slate-200' : 'border-slate-200/60 opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-semibold text-sky-800 bg-sky-100 px-2 py-0.5 rounded border border-sky-200">
                        {tank.code}
                      </span>
                      {isTable ? (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-200 flex items-center gap-1">
                          <Table className="w-3 h-3" />
                          <span>Tabel Tera ({pointsCount} pts)</span>
                        </span>
                      ) : (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                          Faktor Linear
                        </span>
                      )}
                      <span
                        className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                          tank.is_active
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {tank.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                    <h3 className="font-semibold text-sm text-slate-800 mt-1 truncate">
                      {tank.name}
                    </h3>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {isTable && (
                      <button
                        onClick={() => setViewingTableTank(tank)}
                        className="p-1.5 text-purple-600 hover:text-purple-700 hover:bg-purple-50 rounded"
                        title="Lihat Tabel Tera"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      onClick={() => handleOpenModal(tank)}
                      className="p-1.5 text-slate-400 hover:text-sky-600 hover:bg-sky-50 rounded"
                      title="Edit Tangki"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => setDeleteConfirmId(tank.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded"
                      title="Hapus Tangki"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Nilai Tera Highlight */}
                {isTable ? (
                  <div className="mt-3 p-3 bg-gradient-to-r from-purple-50 to-indigo-50/50 rounded-lg border border-purple-100 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-medium text-purple-700 uppercase">
                        Tabel Kalibrasi Sounding
                      </div>
                      <div className="font-mono font-bold text-purple-900 text-xs sm:text-sm mt-0.5">
                        {minCm} cm ({minVol.toLocaleString('id-ID')} L) s/d {maxCm} cm ({maxVol.toLocaleString('id-ID')} L)
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>Laju rata-rata: {tank.liter_per_cm} L/cm</span>
                        <span>•</span>
                        <span className="font-semibold text-purple-800 bg-purple-100/80 px-1.5 py-0.5 rounded">
                          Nilai per 0.1 cm: {tank.rate_per_0_1_cm || 66} L
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setViewingTableTank(tank)}
                      className="px-2.5 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded text-[11px] font-semibold shrink-0"
                    >
                      Lihat Tabel
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 p-3 bg-gradient-to-r from-sky-50 to-indigo-50/50 rounded-lg border border-sky-100 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-xs font-medium text-slate-500 uppercase">
                        Faktor Konversi Tera
                      </div>
                      <div className="font-mono font-bold text-sky-800 text-base">
                        1 cm = {tank.liter_per_cm} Liter
                      </div>
                    </div>

                    {tank.capacity_liters > 0 && (
                      <div className="text-right">
                        <div className="text-xs font-medium text-slate-500 uppercase">
                          Kapasitas
                        </div>
                        <div className="font-mono font-semibold text-slate-700 text-xs">
                          {tank.capacity_liters.toLocaleString('id-ID')} L
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {tank.notes && (
                  <p className="mt-2 text-xs text-slate-500 italic bg-slate-50 p-2 rounded break-words">
                    "{tank.notes}"
                  </p>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* MODAL TAMBAH / EDIT TANGKI / PALKA */}
      {editingTank && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-xl max-w-lg w-full max-h-[90vh] overflow-y-auto shadow-xl p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-sm text-slate-900">
                {editingTank.id ? 'Edit Master Tangki / Palka' : 'Tambah Tangki / Palka Baru'}
              </h3>
              <button
                onClick={handleCloseModal}
                className="p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Kode Identifikasi
                  </label>
                  <input
                    type="text"
                    placeholder="Misal: PALKA-01 atau TK-01"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="w-full font-mono text-sm px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500/20"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Nama Tangki / Palka
                  </label>
                  <input
                    type="text"
                    placeholder="Misal: Palka 01 Tongkang"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full text-sm px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500/20"
                    required
                  />
                </div>
              </div>

              {/* Pilihan Metode Kalibrasi */}
              <div>
                <label className="block font-semibold text-slate-700 mb-1.5">
                  Metode Kalibrasi Sounding
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCalibrationType('LINEAR')}
                    className={`p-2.5 rounded-lg border text-left transition-all ${
                      calibrationType === 'LINEAR'
                        ? 'bg-sky-50 border-sky-300 text-sky-800 font-semibold shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-xs font-bold">Faktor Linear Konstan</div>
                    <div className="text-[10px] text-slate-500 mt-0.5">1 cm = konstan L (misal: Jetty)</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => setCalibrationType('TABLE')}
                    className={`p-2.5 rounded-lg border text-left transition-all ${
                      calibrationType === 'TABLE'
                        ? 'bg-purple-50 border-purple-300 text-purple-800 font-semibold shadow-xs'
                        : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <div className="text-xs font-bold flex items-center gap-1">
                      <Table className="w-3.5 h-3.5" />
                      <span>Tabel Kalibrasi Tera</span>
                    </div>
                    <div className="text-[10px] text-slate-500 mt-0.5">Interpolasi sounding bertingkat (Palka)</div>
                  </button>
                </div>
              </div>

              {/* Jika Mode TABLE: Input Data Tabel */}
              {calibrationType === 'TABLE' && (
                <div className="p-3 bg-purple-50/70 rounded-lg border border-purple-200 space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block font-semibold text-purple-900 text-xs">
                      Data Sounding Table (Tinggi [tab] Volume)
                    </label>
                    <span className="text-[10px] text-purple-700 font-medium">
                      {parsedTablePreview.length} baris tera terbaca
                    </span>
                  </div>
                  <textarea
                    rows="4"
                    placeholder={`10\t1789\n11\t1968\n12\t2147\n...`}
                    value={tableInputText}
                    onChange={(e) => handleTableTextChange(e.target.value)}
                    className="w-full font-mono text-xs p-2.5 border border-purple-200 rounded-lg bg-white focus:ring-2 focus:ring-purple-400/20"
                  />
                  <p className="text-[10px] text-purple-700">
                    💡 <em>Copy-paste langsung 2 kolom dari Excel: Kolom 1 (Tinggi cm) dan Kolom 2 (Volume Liter). Sistem otomatis menginterpolasi nilai desimal.</em>
                  </p>
                </div>
              )}

              {calibrationType === 'TABLE' ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block font-semibold text-purple-900 mb-1">
                      Nilai per 0.1 cm (Liter)
                    </label>
                    <input
                      type="number"
                      step="any"
                      placeholder="Misal: 66"
                      value={ratePer01Cm}
                      onChange={(e) => setRatePer01Cm(e.target.value)}
                      className="w-full font-mono text-sm px-3 py-2 border border-purple-200 rounded-lg focus:ring-2 focus:ring-purple-400/20 bg-purple-50/50 font-bold text-purple-900"
                      required
                    />
                    <span className="text-[10px] text-purple-700 mt-0.5 block">
                      Standar palka saat input koma
                    </span>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Faktor Rata-rata (L/cm)
                    </label>
                    <input
                      type="number"
                      step="any"
                      placeholder="Misal: 66.5"
                      value={literPerCm}
                      onChange={(e) => setLiterPerCm(e.target.value)}
                      className="w-full font-mono text-sm px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500/20"
                      required
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">
                      Rata-rata kenaikan per 1 cm
                    </span>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Kapasitas Maksimal (Liter)
                    </label>
                    <input
                      type="number"
                      placeholder="Misal: 250000"
                      value={capacity}
                      onChange={(e) => setCapacity(e.target.value)}
                      className="w-full font-mono text-sm px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500/20"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">
                      Kapasitas maksimum palka
                    </span>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Faktor Tera (1 cm = L)
                    </label>
                    <input
                      type="number"
                      step="any"
                      placeholder="Misal: 66.0"
                      value={literPerCm}
                      onChange={(e) => setLiterPerCm(e.target.value)}
                      className="w-full font-mono text-sm px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500/20"
                      required
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">
                      Liter per centimeter
                    </span>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Kapasitas Maksimal (Liter)
                    </label>
                    <input
                      type="number"
                      placeholder="Misal: 250000"
                      value={capacity}
                      onChange={(e) => setCapacity(e.target.value)}
                      className="w-full font-mono text-sm px-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500/20"
                    />
                    <span className="text-[10px] text-slate-400 mt-0.5 block">
                      Kapasitas maksimum tangki
                    </span>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Urutan Tampil
                  </label>
                  <input
                    type="number"
                    value={displayOrder}
                    onChange={(e) => setDisplayOrder(e.target.value)}
                    className="w-full text-sm px-3 py-2 border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="flex items-center pt-5">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isActive}
                      onChange={(e) => setIsActive(e.target.checked)}
                      className="w-4 h-4 rounded text-sky-600 focus:ring-sky-500"
                    />
                    <span className="font-medium text-slate-700 text-xs">
                      Status Aktif Pengukuran
                    </span>
                  </label>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Catatan Spesifikasi (Opsional)
                </label>
                <textarea
                  rows="2"
                  placeholder="Catatan teknis tangki / palka..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full text-sm px-3 py-2 border border-slate-200 rounded-lg"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={handleCloseModal}
                  className="px-4 py-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 font-semibold"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white rounded-lg font-semibold flex items-center gap-1.5 shadow-xs"
                >
                  <Save className="w-4 h-4" />
                  <span>Simpan Tangki</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL LIHAT TABEL TERA DETAIL */}
      {viewingTableTank && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-xl max-w-lg w-full max-h-[85vh] flex flex-col shadow-xl">
            <div className="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs font-bold px-2 py-0.5 bg-purple-100 text-purple-800 rounded">
                    {viewingTableTank.code}
                  </span>
                  <h3 className="font-bold text-sm text-slate-800">
                    {viewingTableTank.name}
                  </h3>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Tabel Sounding Kalibrasi Resmi ({viewingTableTank.sounding_table?.length || 0} Titik Tera)
                </p>
              </div>
              <button
                onClick={() => setViewingTableTank(null)}
                className="p-1 text-slate-400 hover:text-slate-600 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="overflow-y-auto flex-1 p-4">
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-slate-600 font-semibold sticky top-0 border-b border-slate-200">
                  <tr>
                    <th className="py-2 px-3 text-left">Tinggi (cm)</th>
                    <th className="py-2 px-3 text-right">Volume (Liter)</th>
                    <th className="py-2 px-3 text-right">Laju Delta (L/cm)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(viewingTableTank.sounding_table || []).map((pt, idx, arr) => {
                    let rate = '-';
                    if (idx > 0) {
                      const prev = arr[idx - 1];
                      rate = (pt.volume - prev.volume) / (pt.cm - prev.cm);
                      rate = rate.toFixed(1);
                    }
                    return (
                      <tr key={idx} className="hover:bg-purple-50/40">
                        <td className="py-1.5 px-3 font-mono font-medium text-slate-700">
                          {pt.cm.toFixed(1)} cm
                        </td>
                        <td className="py-1.5 px-3 font-mono font-bold text-slate-900 text-right">
                          {pt.volume.toLocaleString('id-ID')} L
                        </td>
                        <td className="py-1.5 px-3 font-mono text-xs text-purple-700 text-right">
                          {rate !== '-' ? `+${rate}` : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="p-3 border-t border-slate-100 bg-slate-50 rounded-b-xl flex justify-between items-center text-xs text-slate-500">
              <span>Sistem menginterpolasi otomatis untuk nilai cm pecahan.</span>
              <button
                onClick={() => setViewingTableTank(null)}
                className="px-3 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 font-semibold rounded-lg"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* TANGKI TERHAPUS (SOFT DELETE) */}
      {deletedTanks.length > 0 && (
        <div className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
              <Trash2 className="w-3.5 h-3.5 text-rose-500" />
              <span>Tangki / Palka Terhapus — Soft Delete ({deletedTanks.length})</span>
            </h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {deletedTanks.map((tank) => (
              <div
                key={tank.id}
                className="bg-white rounded-lg border border-slate-200/80 p-3 flex items-center justify-between gap-2 opacity-80"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-mono text-xs font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded line-through">
                      {tank.code}
                    </span>
                    <span
                      className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
                        tank.sync_status === 'pending_delete'
                          ? 'bg-amber-50 text-amber-700 border-amber-200'
                          : 'bg-rose-50 text-rose-700 border-rose-200'
                      }`}
                    >
                      {tank.sync_status === 'pending_delete' ? 'Antre Hapus Server' : 'Terhapus'}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-slate-600 mt-0.5 truncate">
                    {tank.name}
                  </div>
                </div>
                {onRestoreTank && (
                  <button
                    type="button"
                    onClick={() => onRestoreTank(tank.id)}
                    className="px-2.5 py-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg flex items-center gap-1 shrink-0"
                    title="Pulihkan master tangki ini"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Pulihkan</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MODAL KONFIRMASI HAPUS */}
      {deleteConfirmId && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <h3 className="font-bold text-slate-800 text-sm">Hapus Master Tangki / Palka?</h3>
            <p className="text-xs text-slate-500">
              Data tangki ini akan ditandai terhapus (soft delete) dan penghapusan akan disinkronkan ke server saat online. Riwayat kalkulasi terdahulu tetap disimpan dan tangki dapat dipulihkan kembali.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setDeleteConfirmId(null)}
                className="px-3.5 py-1.5 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                onClick={() => {
                  onDeleteTank(deleteConfirmId);
                  setDeleteConfirmId(null);
                }}
                className="px-3.5 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold"
              >
                Ya, Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
