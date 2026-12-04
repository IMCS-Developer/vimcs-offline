import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  History,
  Search,
  CheckCircle2,
  AlertCircle,
  Eye,
  Edit2,
  Trash2,
  RefreshCw,
  X,
  Layers,
  FileSpreadsheet,
  Table,
  Calculator,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  Loader2,
  RotateCcw,
} from 'lucide-react';
import { storageService } from '../services/storageService';
import { apiService } from '../services/apiService';
import { excelExportService } from '../services/excelExportService';

const PAGE_SIZE_OPTIONS = [10, 20, 50];

function buildPageNumbers(current, total) {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages = [1];
  if (current > 3) {
    pages.push('...');
  }
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let p = start; p <= end; p++) {
    pages.push(p);
  }
  if (current < total - 2) {
    pages.push('...');
  }
  pages.push(total);
  return pages;
}

export default function CalculationHistoryPage({
  calculations = [],
  deletedCalculations = [],
  tanks = [],
  onEdit,
  onDelete,
  onRestore,
  onSyncAll,
  isSyncing,
  isServerReachable = false,
}) {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [shiftFilter, setShiftFilter] = useState('ALL');
  const [typeFilter, setTypeFilter] = useState('ALL');
  const [syncFilter, setSyncFilter] = useState('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedCalc, setSelectedCalc] = useState(null);
  const [deleteConfirmCalc, setDeleteConfirmCalc] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [expandedItems, setExpandedItems] = useState({});

  // State pagination server
  const [serverPageData, setServerPageData] = useState({
    results: [],
    count: 0,
    totalPages: 1,
    currentPage: 1,
  });
  const [isLoadingPage, setIsLoadingPage] = useState(false);
  const [isUsingServerPagination, setIsUsingServerPagination] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);
  const prevIsSyncingRef = useRef(isSyncing);

  // Debounce search agar tidak terlalu sering memanggil backend
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Reset halaman ke 1 setiap kali filter atau ukuran halaman berubah
  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, shiftFilter, typeFilter, syncFilter, pageSize]);

  // Refresh halaman server setelah proses sync selesai
  useEffect(() => {
    if (prevIsSyncingRef.current && !isSyncing) {
      setRefreshTick((t) => t + 1);
    }
    prevIsSyncingRef.current = isSyncing;
  }, [isSyncing]);

  // Ambil data terpaginasi dari backend saat online & bukan filter khusus offline / terhapus
  const isViewingDeleted = syncFilter === 'deleted';
  const shouldFetchServer =
    isServerReachable && syncFilter !== 'pending_sync' && !isViewingDeleted;

  useEffect(() => {
    if (!shouldFetchServer) {
      setIsUsingServerPagination(false);
      setIsLoadingPage(false);
      return;
    }

    const controller = new AbortController();
    setIsLoadingPage(true);

    apiService
      .getCalculationsPaginated({
        page: currentPage,
        pageSize,
        search: debouncedSearch,
        shift: shiftFilter,
        soundingType: typeFilter,
        signal: controller.signal,
      })
      .then((res) => {
        if (res.aborted) return;
        if (res.success) {
          setServerPageData({
            results: res.results,
            count: res.count,
            totalPages: res.totalPages,
            currentPage: res.currentPage,
          });
          setIsUsingServerPagination(true);
        } else {
          setIsUsingServerPagination(false);
        }
        setIsLoadingPage(false);
      });

    return () => controller.abort();
  }, [
    shouldFetchServer,
    currentPage,
    pageSize,
    debouncedSearch,
    shiftFilter,
    typeFilter,
    refreshTick,
  ]);

  // Toggle detail langkah rumus per item tangki
  const toggleItemSteps = (itemIdx) => {
    setExpandedItems((prev) => ({
      ...prev,
      [itemIdx]: !prev[itemIdx],
    }));
  };

  // Daftar server_id yang sudah di-soft-delete secara lokal agar tidak muncul lagi saat server pagination
  const deletedServerIds = useMemo(() => {
    const set = new Set();
    deletedCalculations.forEach((c) => {
      if (c.server_id !== null && c.server_id !== undefined) {
        set.add(Number(c.server_id));
      }
    });
    return set;
  }, [deletedCalculations]);

  // Filter logika lokal (untuk mode offline / pending_sync / terhapus / fallback)
  const filtered = useMemo(() => {
    const sourceList = isViewingDeleted ? deletedCalculations : calculations;
    return sourceList.filter((calc) => {
      if (shiftFilter !== 'ALL' && calc.shift.toString() !== shiftFilter) {
        return false;
      }
      const calcType = (calc.sounding_type || 'START').toUpperCase();
      if (typeFilter !== 'ALL' && calcType !== typeFilter) {
        return false;
      }
      if (!isViewingDeleted && syncFilter !== 'ALL' && calc.sync_status !== syncFilter) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const matchChecker = (calc.recorded_by || '').toLowerCase().includes(q);
        const matchNotes = (calc.notes || '').toLowerCase().includes(q);
        const matchSummary = (calc.sounding_summary || '').toLowerCase().includes(q);
        const matchDate = (calc.calculation_date || '').includes(q);
        const matchType = calcType.toLowerCase().includes(q);
        if (!matchChecker && !matchNotes && !matchSummary && !matchDate && !matchType) {
          return false;
        }
      }
      return true;
    });
  }, [isViewingDeleted, deletedCalculations, calculations, shiftFilter, typeFilter, syncFilter, search]);

  // Hasil halaman server yang sudah disaring dari rekaman soft-delete lokal
  const visibleServerResults = useMemo(() => {
    if (!isUsingServerPagination) return [];
    return serverPageData.results.filter(
      (c) => c.server_id == null || !deletedServerIds.has(Number(c.server_id))
    );
  }, [isUsingServerPagination, serverPageData.results, deletedServerIds]);

  // Data pending_sync lokal yang cocok dengan filter (ditampilkan di halaman 1 saat mode server + ALL)
  const matchingPendingLocal = useMemo(() => {
    if (!isUsingServerPagination || syncFilter !== 'ALL') return [];
    return filtered.filter((c) => c.sync_status === 'pending_sync');
  }, [isUsingServerPagination, syncFilter, filtered]);

  // Hitung metadata pagination aktif (Server vs Lokal)
  const totalItems = isUsingServerPagination ? serverPageData.count : filtered.length;
  const totalPages = isUsingServerPagination
    ? Math.max(1, serverPageData.totalPages)
    : Math.max(1, Math.ceil(filtered.length / pageSize));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const paginatedItems = useMemo(() => {
    if (isUsingServerPagination) {
      if (safeCurrentPage === 1 && matchingPendingLocal.length > 0) {
        return [...matchingPendingLocal, ...visibleServerResults];
      }
      return visibleServerResults;
    }
    const startIdx = (safeCurrentPage - 1) * pageSize;
    return filtered.slice(startIdx, startIdx + pageSize);
  }, [
    isUsingServerPagination,
    safeCurrentPage,
    matchingPendingLocal,
    visibleServerResults,
    filtered,
    pageSize,
  ]);

  // Pool referensi untuk menghitung Cross-Day Variance secara akurat
  const variancePool = useMemo(() => {
    if (!isUsingServerPagination) return calculations;
    const map = new Map();
    calculations.forEach((c) => map.set(c.server_id ? `srv_${c.server_id}` : c.id, c));
    visibleServerResults.forEach((c) => {
      const key = c.server_id ? `srv_${c.server_id}` : c.id;
      if (!map.has(key)) map.set(key, c);
    });
    return Array.from(map.values());
  }, [isUsingServerPagination, calculations, visibleServerResults]);

  const startItemNumber = totalItems === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1;
  const endItemNumber = Math.min(safeCurrentPage * pageSize, totalItems);
  const pageNumbers = useMemo(
    () => buildPageNumbers(safeCurrentPage, totalPages),
    [safeCurrentPage, totalPages]
  );

  const pendingList = calculations.filter((c) => c.sync_status === 'pending_sync');
  const pendingDeleteList = deletedCalculations.filter(
    (c) => c.sync_status === 'pending_delete'
  );
  const totalPendingCount = pendingList.length + pendingDeleteList.length;

  // Hitung variance untuk modal detail yang sedang dibuka
  const selectedVariance = selectedCalc
    ? storageService.getCrossDayVariance(selectedCalc, variancePool)
    : null;

  const exportList = isUsingServerPagination && paginatedItems.length > 0 && filtered.length === 0
    ? paginatedItems
    : filtered;

  return (
    <div className="space-y-5 max-w-6xl mx-auto w-full overflow-x-hidden">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-emerald-100 text-emerald-700 rounded-lg">
              <History className="w-5 h-5" />
            </span>
            <h1 className="text-lg sm:text-xl font-bold text-slate-800">
              Riwayat Kalkulasi & Sounding Tera
            </h1>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Daftar sesi sounding ({totalItems} rekaman{' '}
            {isUsingServerPagination ? 'dari server' : 'tersimpan di browser'}) lengkap dengan audit rumus per cm.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Tombol Export Semua ke Excel */}
          {!isViewingDeleted && exportList.length > 0 && (
            <button
              onClick={() => excelExportService.exportMultipleCalculations(exportList, tanks)}
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-lg text-xs shadow-xs transition-all flex items-center gap-1.5"
              title="Download rekapitulasi data dan rumus lengkap ke file Excel (.xlsx)"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel ({exportList.length})</span>
            </button>
          )}

          <button
            onClick={onSyncAll}
            disabled={isSyncing}
            className={`px-3.5 py-2 text-white font-semibold rounded-lg text-xs shadow-xs transition-all flex items-center gap-1.5 disabled:opacity-50 ${
              totalPendingCount > 0
                ? 'bg-amber-500 hover:bg-amber-600'
                : 'bg-sky-600 hover:bg-sky-700'
            }`}
            title="Sinkronisasi 2 arah: kirim data & penghapusan offline ke server dan tarik data terbaru dari server"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            <span>
              {totalPendingCount > 0
                ? `Sync 2 Arah (${totalPendingCount} Pending)`
                : 'Sync 2 Arah (Server ↔ Client)'}
            </span>
          </button>
        </div>
      </div>

      {/* FILTER & SEARCH CONTROLS */}
      <div className="bg-white p-3.5 sm:p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col md:flex-row items-center gap-3">
        <div className="relative flex-1 w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Cari tanggal, START/END, checker, catatan, atau tangki..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full text-xs sm:text-sm pl-9 pr-3 py-2 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-sky-500/20 bg-slate-50/50"
          />
        </div>

        <div className="flex items-center gap-2 w-full md:w-auto flex-wrap sm:flex-nowrap">
          {/* Filter Tipe Sounding */}
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="text-xs sm:text-sm px-3 py-2 border border-slate-200 rounded-lg bg-slate-50/50 font-medium flex-1 md:flex-initial"
          >
            <option value="ALL">Semua Tipe</option>
            <option value="START">START (Sebelum)</option>
            <option value="END">END (Setelah)</option>
          </select>

          {/* Filter Shift */}
          <select
            value={shiftFilter}
            onChange={(e) => setShiftFilter(e.target.value)}
            className="text-xs sm:text-sm px-3 py-2 border border-slate-200 rounded-lg bg-slate-50/50 font-medium flex-1 md:flex-initial"
          >
            <option value="ALL">Semua Shift</option>
            <option value="1">Shift 1</option>
            <option value="2">Shift 2</option>
          </select>

          {/* Filter Status Sync */}
          <select
            value={syncFilter}
            onChange={(e) => setSyncFilter(e.target.value)}
            className="text-xs sm:text-sm px-3 py-2 border border-slate-200 rounded-lg bg-slate-50/50 font-medium flex-1 md:flex-initial"
          >
            <option value="ALL">Semua Status</option>
            <option value="pending_sync">Belum Disinkron (Offline)</option>
            <option value="synced">Tersinkronisasi</option>
            <option value="deleted">
              Terhapus / Sampah ({deletedCalculations.length})
            </option>
          </select>
        </div>
      </div>

      {/* TABLE DATA LIST (DESKTOP) */}
      <div className="hidden md:block bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="overflow-x-auto w-full">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase tracking-wider text-xs">
              <tr>
                <th className="py-3 px-4">Tanggal & Waktu</th>
                <th className="py-3 px-3">Tipe & Shift</th>
                <th className="py-3 px-3">Checker</th>
                <th className="py-3 px-3">Ringkasan Sounding & Selisih</th>
                <th className="py-3 px-3 text-right">Total (cm)</th>
                <th className="py-3 px-3 text-right">Akumulasi Liter</th>
                <th className="py-3 px-3 text-center">Status Sync</th>
                <th className="py-3 px-4 text-center">Aksi & Export</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {isLoadingPage ? (
                <tr>
                  <td colSpan="8" className="py-10 text-center text-slate-400 text-xs">
                    <div className="inline-flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
                      <span>Memuat riwayat kalkulasi halaman {safeCurrentPage}...</span>
                    </div>
                  </td>
                </tr>
              ) : paginatedItems.length === 0 ? (
                <tr>
                  <td colSpan="8" className="py-10 text-center text-slate-400 text-xs">
                    Tidak ada rekaman sounding yang cocok.
                  </td>
                </tr>
              ) : (
                paginatedItems.map((calc) => {
                  const calcType = (calc.sounding_type || 'START').toUpperCase();
                  const variance = storageService.getCrossDayVariance(calc, variancePool);
                  return (
                  <tr key={calc.id} className="hover:bg-slate-50/60 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800 text-xs">
                        {calc.calculation_date}
                      </div>
                      <div className="text-xs text-slate-400">
                        {calc.calculation_time || '-'}
                      </div>
                    </td>

                    <td className="py-3 px-3">
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={`font-bold text-[11px] px-2 py-0.5 rounded-full ${
                            calcType === 'START'
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-800'
                          }`}
                        >
                          {calcType === 'START' ? 'START (Awal)' : 'END (Akhir)'}
                        </span>
                        <span
                          className={`font-semibold text-[11px] px-2 py-0.5 rounded-full ${
                            calc.shift === 1
                              ? 'bg-sky-100 text-sky-800'
                              : 'bg-purple-100 text-purple-800'
                          }`}
                        >
                          Shift {calc.shift}
                        </span>
                      </div>
                    </td>

                    <td className="py-3 px-3 font-medium text-slate-700">
                      {calc.recorded_by || '-'}
                    </td>

                    <td className="py-3 px-3 max-w-xs">
                      <div
                        className="font-mono text-xs text-slate-600 truncate"
                        title={calc.sounding_summary}
                      >
                        {calc.sounding_summary || '-'}
                      </div>
                      {variance && (
                        <div className="mt-1">
                          {variance.hasDiscrepancy ? (
                            <span
                              className="inline-flex items-center gap-1 text-[11px] font-bold text-red-700 bg-red-50 px-2 py-0.5 rounded border border-red-200"
                              title={`END Kemarin (${variance.prevDate}): ${variance.prevEndTotalLiters.toLocaleString('id-ID')} L vs START Hari Ini: ${variance.startTotalLiters.toLocaleString('id-ID')} L`}
                            >
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>
                                Selisih vs END {variance.prevDate}:{' '}
                                {variance.diffLiters > 0 ? '+' : ''}
                                {variance.diffLiters.toLocaleString('id-ID')} L
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>Sesuai END {variance.prevDate} (0 L)</span>
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-3 font-mono text-right font-medium text-slate-700">
                      {calc.total_sounding_cm} cm
                    </td>

                    <td className="py-3 px-3 font-mono text-right font-bold text-emerald-600 text-sm">
                      {calc.total_liters.toLocaleString('id-ID')} L
                    </td>

                    <td className="py-3 px-3 text-center">
                      {calc.is_deleted ? (
                        calc.sync_status === 'pending_delete' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                            <AlertCircle className="w-3 h-3" />
                            <span>Antre Hapus</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                            <Trash2 className="w-3 h-3" />
                            <span>{calc.sync_status === 'synced' ? 'Terhapus' : 'Terhapus Lokal'}</span>
                          </span>
                        )
                      ) : calc.sync_status === 'synced' ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Tersinkron</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          <AlertCircle className="w-3 h-3" />
                          <span>Offline</span>
                        </span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1">
                        {/* Tombol Lihat Rincian & Rumus */}
                        <button
                          onClick={() => {
                            setSelectedCalc(calc);
                            setExpandedItems({});
                          }}
                          className="p-1.5 text-slate-500 hover:text-sky-600 hover:bg-sky-50 rounded"
                          title="Lihat Rincian & Rumus Perhitungan"
                        >
                          <Eye className="w-4 h-4" />
                        </button>

                        {calc.is_deleted ? (
                          <button
                            onClick={() => onRestore && onRestore(calc.id)}
                            className="px-2 py-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded flex items-center gap-1"
                            title="Pulihkan rekaman yang dihapus"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Pulihkan</span>
                          </button>
                        ) : (
                          <>
                            {/* Tombol Export Excel */}
                            <button
                              onClick={() => excelExportService.exportSingleCalculation(calc, tanks, variancePool)}
                              className="p-1.5 text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 rounded"
                              title="Export Sesi Ini ke Excel (.xlsx)"
                            >
                              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                            </button>

                            {/* Tombol Edit */}
                            <button
                              onClick={() => onEdit(calc)}
                              className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded"
                              title="Edit Kalkulasi"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>

                            {/* Tombol Hapus */}
                            <button
                              onClick={() => setDeleteConfirmCalc(calc)}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded"
                              title="Hapus (Soft Delete)"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MOBILE CARD LIST */}
      <div className="md:hidden space-y-3">
        {isLoadingPage ? (
          <div className="p-8 text-center text-slate-400 text-xs bg-white rounded-xl border border-slate-200 flex items-center justify-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
            <span>Memuat halaman {safeCurrentPage}...</span>
          </div>
        ) : paginatedItems.length === 0 ? (
          <div className="p-8 text-center text-slate-400 text-xs bg-white rounded-xl border border-slate-200">
            Tidak ada rekaman sounding yang cocok.
          </div>
        ) : (
          paginatedItems.map((calc) => {
            const calcType = (calc.sounding_type || 'START').toUpperCase();
            const variance = storageService.getCrossDayVariance(calc, variancePool);
            return (
            <div
              key={calc.id}
              className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-xs text-slate-900">
                      {calc.calculation_date}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                        calcType === 'START'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {calcType === 'START' ? 'START' : 'END'}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                        calc.shift === 1
                          ? 'bg-sky-100 text-sky-800'
                          : 'bg-purple-100 text-purple-800'
                      }`}
                    >
                      Shift {calc.shift}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {calc.calculation_time || '-'} • Oleh: {calc.recorded_by || '-'}
                  </div>
                </div>

                <div>
                  {calc.is_deleted ? (
                    calc.sync_status === 'pending_delete' ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                        <AlertCircle className="w-3 h-3" />
                        <span>Antre Hapus</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                        <Trash2 className="w-3 h-3" />
                        <span>Terhapus</span>
                      </span>
                    )
                  ) : calc.sync_status === 'synced' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>Sync</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                      <AlertCircle className="w-3 h-3" />
                      <span>Offline</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Badge Selisih END Kemarin vs START Hari Ini (Mobile) */}
              {variance && (
                <div
                  className={`p-2 rounded-lg text-xs border flex items-center justify-between gap-2 ${
                    variance.hasDiscrepancy
                      ? 'bg-red-50 border-red-200 text-red-800'
                      : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {variance.hasDiscrepancy ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-red-600 shrink-0" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    )}
                    <span>
                      {variance.hasDiscrepancy
                        ? `Selisih vs END ${variance.prevDate}`
                        : `Sesuai END ${variance.prevDate}`}
                    </span>
                  </div>
                  <span className="font-mono font-bold">
                    {variance.diffLiters > 0 ? '+' : ''}
                    {variance.diffLiters.toLocaleString('id-ID')} L
                  </span>
                </div>
              )}

              {/* Rincian Ringkasan */}
              <div className="p-2.5 bg-slate-50 rounded-lg text-xs font-mono text-slate-700 border border-slate-100 break-words">
                {calc.sounding_summary || '-'}
              </div>

              {/* Total akumulasi */}
              <div className="flex items-center justify-between border-t border-slate-100 pt-2.5">
                <div>
                  <span className="text-xs text-slate-400 font-medium uppercase">
                    Total Sounding
                  </span>
                  <div className="text-xs font-mono font-semibold text-slate-700">
                    {calc.total_sounding_cm} cm
                  </div>
                </div>

                <div className="text-right">
                  <span className="text-xs text-emerald-600 font-semibold uppercase">
                    Akumulasi Total
                  </span>
                  <div className="text-base font-mono font-bold text-emerald-600">
                    {calc.total_liters.toLocaleString('id-ID')} Liter
                  </div>
                </div>
              </div>

              {/* Action Buttons Mobile */}
              <div className="flex items-center justify-end gap-1.5 border-t border-slate-100 pt-2 flex-wrap">
                <button
                  onClick={() => {
                    setSelectedCalc(calc);
                    setExpandedItems({});
                  }}
                  className="px-2.5 py-1 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded flex items-center gap-1"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>Detail & Rumus</span>
                </button>

                {calc.is_deleted ? (
                  <button
                    onClick={() => onRestore && onRestore(calc.id)}
                    className="px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded flex items-center gap-1"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Pulihkan</span>
                  </button>
                ) : (
                  <>
                    <button
                      onClick={() => excelExportService.exportSingleCalculation(calc, tanks, variancePool)}
                      className="px-2.5 py-1 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded flex items-center gap-1"
                      title="Export Excel"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Excel</span>
                    </button>

                    <button
                      onClick={() => onEdit(calc)}
                      className="px-2.5 py-1 text-xs font-medium text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded flex items-center gap-1"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>

                    <button
                      onClick={() => setDeleteConfirmCalc(calc)}
                      className="px-2.5 py-1 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded flex items-center gap-1"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Hapus</span>
                    </button>
                  </>
                )}
              </div>
            </div>
            );
          })
        )}
      </div>

      {/* PAGINATION CONTROLS */}
      {totalItems > 0 && (
        <div className="bg-white p-3.5 sm:px-4 sm:py-3 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row items-center justify-between gap-3">
          {/* Info jumlah & pilihan jumlah per halaman */}
          <div className="flex items-center gap-2.5 flex-wrap justify-center sm:justify-start text-xs text-slate-600">
            <span>
              Menampilkan{' '}
              <strong className="text-slate-800">
                {startItemNumber}–{endItemNumber}
              </strong>{' '}
              dari <strong className="text-slate-800">{totalItems}</strong> rekaman
            </span>
            <span
              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                isUsingServerPagination
                  ? 'bg-sky-50 text-sky-700 border-sky-200'
                  : 'bg-slate-100 text-slate-600 border-slate-200'
              }`}
            >
              {isUsingServerPagination ? 'Server' : 'Lokal'}
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">|</span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                aria-label="Jumlah data per halaman"
                className="text-xs px-2 py-1 border border-slate-200 rounded-lg bg-slate-50 font-medium text-slate-700 focus:outline-hidden focus:ring-2 focus:ring-sky-500/20"
              >
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <option key={size} value={size}>
                    {size} / halaman
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Tombol navigasi halaman */}
          <div className="flex items-center gap-1 flex-wrap justify-center">
            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
              disabled={safeCurrentPage <= 1 || isLoadingPage}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sebelumnya</span>
            </button>

            {pageNumbers.map((pageNum, idx) =>
              pageNum === '...' ? (
                <span
                  key={`ellipsis-${idx}`}
                  className="px-2 py-1 text-xs text-slate-400 select-none"
                >
                  ...
                </span>
              ) : (
                <button
                  key={pageNum}
                  type="button"
                  onClick={() => setCurrentPage(pageNum)}
                  disabled={isLoadingPage}
                  className={`min-w-[32px] h-8 px-2 text-xs font-semibold rounded-lg border transition-colors ${
                    pageNum === safeCurrentPage
                      ? 'bg-sky-600 text-white border-sky-600 shadow-2xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {pageNum}
                </button>
              )
            )}

            <button
              type="button"
              onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
              disabled={safeCurrentPage >= totalPages || isLoadingPage}
              className="px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 transition-colors"
            >
              <span className="hidden sm:inline">Berikutnya</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* DETAIL MODAL DENGAN RINCIAN RUMUS MATEMATIS & EXCEL EXPORT */}
      {selectedCalc && (
        <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-3 sm:p-4 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden border border-slate-200">
            {/* Modal Header */}
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
              <div className="flex items-center gap-3">
                <span className="p-2.5 bg-emerald-100 text-emerald-700 rounded-xl">
                  <Calculator className="w-5 h-5" />
                </span>
                <div>
                  <h3 className="font-bold text-base text-slate-800">
                    Rincian & Audit Rumus Sounding Tera
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    ID Rekaman: <span className="font-mono font-semibold">{selectedCalc.id}</span>
                    {selectedCalc.server_id && ` • Server ID: #${selectedCalc.server_id}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {/* Tombol Export Excel di Header Modal */}
                <button
                  onClick={() => excelExportService.exportSingleCalculation(selectedCalc, tanks, variancePool)}
                  className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold shadow-xs transition-all"
                  title="Unduh laporan ini dalam format Excel (.xlsx)"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Export Excel</span>
                </button>

                <button
                  onClick={() => setSelectedCalc(null)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200/60"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body (Scrollable) */}
            <div className="overflow-y-auto flex-1 p-4 sm:p-6 space-y-4">
              {/* Sesi info */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs bg-slate-50 p-3 sm:p-3.5 rounded-xl border border-slate-200/70">
                <div>
                  <span className="text-slate-400 block text-[11px]">Tanggal Sounding:</span>
                  <strong className="text-slate-800 font-medium">{selectedCalc.calculation_date}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Waktu:</span>
                  <strong className="text-slate-800 font-medium">{selectedCalc.calculation_time || '-'}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Tipe Sounding:</span>
                  <strong
                    className={`font-bold ${
                      (selectedCalc.sounding_type || 'START').toUpperCase() === 'START'
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                    }`}
                  >
                    {(selectedCalc.sounding_type || 'START').toUpperCase() === 'START'
                      ? 'START (Sebelum)'
                      : 'END (Setelah)'}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Shift Kerja:</span>
                  <strong className="text-slate-800 font-medium">Shift {selectedCalc.shift}</strong>
                </div>
                <div>
                  <span className="text-slate-400 block text-[11px]">Checker / Petugas:</span>
                  <strong className="text-slate-800 font-medium">{selectedCalc.recorded_by || '-'}</strong>
                </div>
              </div>

              {/* Panel Analisa Selisih END Kemarin vs START Hari Ini */}
              {selectedVariance && (
                <div
                  className={`rounded-xl border p-3.5 space-y-2.5 ${
                    selectedVariance.hasDiscrepancy
                      ? 'bg-red-50/80 border-red-200'
                      : 'bg-emerald-50/80 border-emerald-200'
                  }`}
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-start gap-2">
                      {selectedVariance.hasDiscrepancy ? (
                        <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <h4
                          className={`text-xs font-bold uppercase tracking-wider ${
                            selectedVariance.hasDiscrepancy ? 'text-red-800' : 'text-emerald-800'
                          }`}
                        >
                          {selectedVariance.hasDiscrepancy
                            ? `Perbedaan Terdeteksi: END Kemarin (${selectedVariance.prevDate}) vs START Hari Ini`
                            : `Sesuai Persis: END Kemarin (${selectedVariance.prevDate}) vs START Hari Ini`}
                        </h4>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          END Kemarin ({selectedVariance.prevEnd.calculation_time || '-'}):{' '}
                          <strong>{selectedVariance.prevEndTotalLiters.toLocaleString('id-ID')} L</strong>{' '}
                          ({selectedVariance.prevEndTotalCm} cm) → START Hari Ini:{' '}
                          <strong>{selectedVariance.startTotalLiters.toLocaleString('id-ID')} L</strong>{' '}
                          ({selectedVariance.startTotalCm} cm)
                        </p>
                      </div>
                    </div>
                    <span
                      className={`px-3 py-1 rounded-lg font-mono font-bold text-xs shrink-0 self-start sm:self-center ${
                        selectedVariance.hasDiscrepancy
                          ? 'bg-red-600 text-white'
                          : 'bg-emerald-600 text-white'
                      }`}
                    >
                      Selisih: {selectedVariance.diffLiters > 0 ? '+' : ''}
                      {selectedVariance.diffLiters.toLocaleString('id-ID')} L
                    </span>
                  </div>

                  {/* Tabel rincian selisih per tangki */}
                  {selectedVariance.itemVariances.length > 0 && (
                    <div className="overflow-x-auto bg-white rounded-lg border border-slate-200">
                      <table className="w-full text-[11px] text-left">
                        <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <tr>
                            <th className="py-1.5 px-2.5">Tangki / Palka</th>
                            <th className="py-1.5 px-2 text-right">END Kemarin</th>
                            <th className="py-1.5 px-2 text-right">START Hari Ini</th>
                            <th className="py-1.5 px-2.5 text-right">Selisih (cm / L)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {selectedVariance.itemVariances.map((iv) => (
                            <tr
                              key={iv.tank_code}
                              className={iv.isDifferent ? 'bg-red-50/50' : ''}
                            >
                              <td className="py-1.5 px-2.5 font-semibold text-slate-800">
                                {iv.tank_code}
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono text-slate-600">
                                {iv.prevCm} cm ({iv.prevVol.toLocaleString('id-ID')} L)
                              </td>
                              <td className="py-1.5 px-2 text-right font-mono text-slate-800 font-medium">
                                {iv.startCm} cm ({iv.startVol.toLocaleString('id-ID')} L)
                              </td>
                              <td
                                className={`py-1.5 px-2.5 text-right font-mono font-bold ${
                                  iv.isDifferent ? 'text-red-600' : 'text-emerald-600'
                                }`}
                              >
                                {iv.diffCm > 0 ? '+' : ''}
                                {iv.diffCm} cm ({iv.diffVol > 0 ? '+' : ''}
                                {iv.diffVol.toLocaleString('id-ID')} L)
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* Total Highlight Bar */}
              <div className="p-4 bg-gradient-to-r from-emerald-500 to-teal-600 text-white rounded-xl shadow-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <span className="text-xs uppercase tracking-wider text-emerald-100 font-semibold">
                    Akumulasi Hasil Sounding
                  </span>
                  <div className="text-xs text-white/90 mt-0.5">
                    Hasil kalkulasi akumulasi seluruh tangki aktif
                  </div>
                </div>

                <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-end">
                  <div className="bg-white/15 px-3 py-1.5 rounded-lg border border-white/20 text-right">
                    <div className="text-[10px] text-white/80 uppercase">Total Tinggi</div>
                    <div className="font-mono font-bold text-sm sm:text-base">
                      {selectedCalc.total_sounding_cm} cm
                    </div>
                  </div>
                  <div className="bg-white px-3.5 py-1.5 rounded-lg text-right shadow-xs">
                    <div className="text-[10px] text-emerald-800 font-semibold uppercase">Total Volume</div>
                    <div className="font-mono font-extrabold text-base sm:text-lg text-emerald-700">
                      {selectedCalc.total_liters.toLocaleString('id-ID')} L
                    </div>
                  </div>
                </div>
              </div>

              {/* Section: Rincian Tiap Tangki dan Rumus Perhitungannya */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-sky-600" />
                    <span>Rincian & Rumus Perhitungan Berdasarkan Master Storage</span>
                  </h4>
                  <span className="text-[11px] text-slate-500">
                    {(selectedCalc.items || []).length} tangki diukur
                  </span>
                </div>

                <div className="space-y-3">
                  {(selectedCalc.items || []).map((item, idx) => {
                    const matchedTank = tanks.find(
                      (t) =>
                        String(t.id) === String(item.tank_id || item.tank) ||
                        (item.tank_code && t.code && t.code.toUpperCase() === item.tank_code.toUpperCase())
                    );

                    const details = matchedTank
                      ? storageService.getCalculationDetails(matchedTank, item.sounding_cm)
                      : {
                          cm: parseFloat(item.sounding_cm) || 0,
                          volume: item.volume_liters || 0,
                          rate: parseFloat(item.liter_per_cm) || 0,
                          calibration_type: 'LINEAR',
                          method_label: 'Faktor Linear Konstan',
                          formula_name: 'Faktor Konstan',
                          formula_math: 'Volume = Sounding (cm) × Faktor Tera (L/cm)',
                          formula_substitution: `${item.sounding_cm} cm × ${item.liter_per_cm || 0} L/cm = ${(item.volume_liters || 0).toLocaleString('id-ID')} Liter`,
                          master_reference: `1 cm = ${item.liter_per_cm || 0} Liter`,
                          steps: [`Substitusi: ${item.sounding_cm} cm × ${item.liter_per_cm || 0} L/cm`],
                        };

                    const isExpanded = expandedItems[idx];
                    const isTable = details.calibration_type === 'TABLE';

                    return (
                      <div
                        key={idx}
                        className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs space-y-3 hover:border-slate-300 transition-colors"
                      >
                        {/* Tank Title & Badges */}
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-xs text-sky-800 bg-sky-50 border border-sky-200 px-2 py-0.5 rounded">
                              {item.tank_code || matchedTank?.code || `TK-${item.tank_id || 'X'}`}
                            </span>
                            <span className="font-semibold text-xs text-slate-800">
                              {matchedTank?.name || 'Tangki Jetty / Palka'}
                            </span>
                            {isTable ? (
                              details.is_exact ? (
                                details.has_fraction ? (
                                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200 flex items-center gap-1">
                                    <Table className="w-3 h-3" />
                                    <span>Titik Master + Fraksi ({details.rate_per_0_1_cm} L/0.1cm)</span>
                                  </span>
                                ) : (
                                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                                    <Table className="w-3 h-3" />
                                    <span>Cocok Persis Master (Valid)</span>
                                  </span>
                                )
                              ) : (
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 flex items-center gap-1">
                                  <AlertCircle className="w-3 h-3" />
                                  <span>Tidak Ada di Master (Volume 0 L)</span>
                                </span>
                              )
                            ) : (
                              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-200">
                                {details.method_label}
                              </span>
                            )}
                          </div>

                          <div className="text-right shrink-0">
                            <div className="text-[10px] text-slate-400 font-medium uppercase">Volume Dihitung</div>
                            <div className={`font-mono font-bold text-sm sm:text-base ${
                              (item.volume_liters || details.volume) > 0 ? 'text-emerald-600' : 'text-rose-600'
                            }`}>
                              {(item.volume_liters || details.volume || 0).toLocaleString('id-ID')} Liter
                            </div>
                          </div>
                        </div>

                        {/* Parameter Grid */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                          {/* Tinggi Sounding */}
                          <div className="p-2.5 bg-slate-50 rounded-lg border border-slate-100">
                            <span className="text-[10px] text-slate-400 block font-medium uppercase">
                              Tinggi Sounding
                            </span>
                            <span className="font-mono font-bold text-slate-800 text-sm">
                              {item.sounding_cm} cm
                            </span>
                          </div>

                          {/* Acuan Master Data Storage */}
                          <div className={`p-2.5 rounded-lg border sm:col-span-2 ${
                            isTable ? 'bg-purple-50/60 border-purple-100' : 'bg-sky-50/60 border-sky-100'
                          }`}>
                            <span className="text-[10px] text-slate-500 block font-medium uppercase">
                              Data Acuan Master Storage
                            </span>
                            <span className={`font-mono text-xs font-semibold ${
                              isTable ? 'text-purple-900' : 'text-sky-900'
                            }`}>
                              {details.master_reference}
                            </span>
                          </div>
                        </div>

                        {/* Rumus Matematis Box */}
                        <div className="p-3 bg-slate-900 text-slate-100 rounded-lg space-y-1 font-mono text-xs">
                          <div className="flex items-center justify-between text-[11px] text-slate-400 border-b border-slate-800 pb-1">
                            <span className="font-sans font-semibold text-sky-300">Rumus: {details.formula_name}</span>
                            <span className="text-emerald-400 font-mono">1 cm ≈ {Number(details.rate || 0).toFixed(2)} L</span>
                          </div>
                          <div className="text-sky-200 text-xs sm:text-sm pt-0.5">
                            {details.formula_math}
                          </div>
                          <div className="text-emerald-300 text-xs">
                            ↳ Substitusi: {details.formula_substitution}
                          </div>
                        </div>

                        {/* Tombol Toggle Langkah Rinci */}
                        <div>
                          <button
                            type="button"
                            onClick={() => toggleItemSteps(idx)}
                            className="text-[11px] font-semibold text-slate-600 hover:text-sky-600 flex items-center gap-1 transition-colors"
                          >
                            {isExpanded ? (
                              <>
                                <ChevronUp className="w-3.5 h-3.5" />
                                <span>Sembunyikan Tahapan Perhitungan</span>
                              </>
                            ) : (
                              <>
                                <ChevronDown className="w-3.5 h-3.5" />
                                <span>Tampilkan Tahapan Perhitungan Rinci ({details.steps?.length || 0} Langkah)</span>
                              </>
                            )}
                          </button>

                          {isExpanded && (
                            <div className="mt-2 p-3 bg-slate-50 rounded-lg border border-slate-200/80 text-xs space-y-1.5 animate-fadeIn">
                              <div className="text-[11px] font-bold text-slate-700 uppercase">
                                Langkah Perhitungan Matematis Terinci:
                              </div>
                              {(details.steps || []).map((step, sIdx) => (
                                <div key={sIdx} className="text-slate-600 text-xs flex items-start gap-2">
                                  <span className="font-bold text-sky-600 shrink-0">•</span>
                                  <span>{step}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {item.notes && (
                          <div className="text-xs text-slate-500 italic bg-slate-50/50 p-2 rounded">
                            Catatan tangki: {item.notes}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {selectedCalc.notes && (
                <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-xl border border-slate-200/70 break-words">
                  <span className="font-semibold text-slate-700">Catatan Operasional:</span> {selectedCalc.notes}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3.5 sm:p-4 border-t border-slate-100 bg-slate-50/80 rounded-b-2xl flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
              <span className="text-[11px] text-slate-500">
                Nilai dan rumus diverifikasi terhadap master data storage lokal.
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => excelExportService.exportSingleCalculation(selectedCalc, tanks, variancePool)}
                  className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-xs flex items-center justify-center gap-1.5 transition-colors"
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  <span>Download Excel (.xlsx)</span>
                </button>

                <button
                  type="button"
                  onClick={() => setSelectedCalc(null)}
                  className="px-4 py-2 bg-slate-200 hover:bg-slate-300 text-slate-700 text-xs font-semibold rounded-lg transition-colors"
                >
                  Tutup
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM DELETE MODAL */}
      {deleteConfirmCalc && (
        <div className="fixed inset-0 bg-slate-900/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs">
          <div className="bg-white rounded-xl max-w-sm w-full p-5 space-y-4 shadow-xl">
            <h3 className="font-bold text-sm text-slate-900">Konfirmasi Hapus (Soft Delete)</h3>
            <p className="text-xs text-slate-600">
              Data rekaman tanggal <strong>{deleteConfirmCalc.calculation_date}</strong> akan ditandai sebagai terhapus (soft delete) dan dapat dipulihkan dari filter <em>Terhapus / Sampah</em>.
              {deleteConfirmCalc.server_id != null && (
                <span className="block mt-1 text-slate-500">
                  Penghapusan juga akan disinkronkan ke server {isServerReachable ? 'sekarang' : 'secara otomatis saat online'}.
                </span>
              )}
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                disabled={isDeleting}
                onClick={() => setDeleteConfirmCalc(null)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg disabled:opacity-50"
              >
                Batal
              </button>
              <button
                disabled={isDeleting}
                onClick={async () => {
                  setIsDeleting(true);
                  try {
                    await onDelete(deleteConfirmCalc);
                  } finally {
                    setIsDeleting(false);
                    setDeleteConfirmCalc(null);
                    setRefreshTick((t) => t + 1);
                  }
                }}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-xs disabled:opacity-50 flex items-center gap-1.5"
              >
                {isDeleting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{isDeleting ? 'Menghapus...' : 'Ya, Hapus'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
