/**
 * VIMCS Offline Excel Export Service
 * Menghasilkan file Excel (.xlsx) rapi, elegan dan profesional dengan:
 * - Warna judul & banner tematik (Navy / Slate / Sky / Emerald)
 * - Border rapi pada setiap sel tabel (thin & medium borders)
 * - Penggabungan kolom (Span / Merges) pada judul, header seksi, metadata, dan baris total
 * - Alignment terstruktur (No/Kode/Status: center; Nilai cm/Laju/Volume: right; Nama/Rumus: left)
 * - Audit ketat master palka: Jika tidak ada angka persis di master palka, volume = 0 L (tidak halu)
 */

import * as XLSXStyle from 'xlsx-js-style';
import { storageService } from './storageService.js';

const XLSX = XLSXStyle.default || XLSXStyle;

// ==========================================
// PALET WARNA & DEFINISI STYLE EXCEL
// ==========================================
const COLORS = {
  navyDark: '0F172A',      // Slate 900
  navyMedium: '1E293B',    // Slate 800
  blueHeader: '1E3A8A',    // Blue 900
  skyPrimary: '0284C7',    // Sky 600
  skyLight: 'E0F2FE',      // Sky 100
  skyText: '38BDF8',       // Sky 400
  tealHeader: '0D9488',    // Teal 600
  tealLight: 'CCFBF1',     // Teal 100
  emeraldHeader: '047857', // Emerald 700
  emeraldDark: '065F46',   // Emerald 800
  emeraldLight: 'ECFDF5',  // Emerald 50
  emeraldText: '047857',   // Emerald 700
  redLight: 'FEF2F2',      // Red 50
  redText: 'DC2626',       // Red 600
  grayBorder: 'CBD5E1',    // Slate 300
  grayBorderLight: 'E2E8F0', // Slate 200
  grayBg: 'F8FAFC',        // Slate 50
  grayLabelBg: 'F1F5F9',   // Slate 100
  textDark: '0F172A',      // Slate 900
  textMuted: '475569',     // Slate 600
  white: 'FFFFFF',
};

const BORDERS = {
  thin: {
    top: { style: 'thin', color: { rgb: COLORS.grayBorder } },
    bottom: { style: 'thin', color: { rgb: COLORS.grayBorder } },
    left: { style: 'thin', color: { rgb: COLORS.grayBorder } },
    right: { style: 'thin', color: { rgb: COLORS.grayBorder } },
  },
  tableCell: {
    top: { style: 'thin', color: { rgb: COLORS.grayBorderLight } },
    bottom: { style: 'thin', color: { rgb: COLORS.grayBorderLight } },
    left: { style: 'thin', color: { rgb: COLORS.grayBorderLight } },
    right: { style: 'thin', color: { rgb: COLORS.grayBorderLight } },
  },
  header: {
    top: { style: 'thin', color: { rgb: '64748B' } },
    bottom: { style: 'medium', color: { rgb: COLORS.skyPrimary } },
    left: { style: 'thin', color: { rgb: '64748B' } },
    right: { style: 'thin', color: { rgb: '64748B' } },
  },
  total: {
    top: { style: 'medium', color: { rgb: COLORS.emeraldDark } },
    bottom: { style: 'double', color: { rgb: COLORS.emeraldDark } },
    left: { style: 'thin', color: { rgb: COLORS.emeraldDark } },
    right: { style: 'thin', color: { rgb: COLORS.emeraldDark } },
  },
};

// Helper untuk mengisi sel dan styling
function setCell(ws, row, col, val, style = null) {
  const addr = XLSX.utils.encode_cell({ r: row, c: col });
  ws[addr] = {
    v: val,
    t: typeof val === 'number' ? 'n' : 's',
    ...(style ? { s: style } : {}),
  };
}

// Helper untuk memastikan seluruh range merge memiliki border & background yang seragam
function formatMergeRange(ws, sRow, sCol, eRow, eCol, style) {
  for (let r = sRow; r <= eRow; r++) {
    for (let c = sCol; c <= eCol; c++) {
      const addr = XLSX.utils.encode_cell({ r, c });
      if (!ws[addr]) {
        ws[addr] = { v: '', t: 's' };
      }
      ws[addr].s = { ...(ws[addr].s || {}), ...style };
    }
  }
}

export const excelExportService = {
  /**
   * Export 1 Sesi Sounding dengan Border Warna Judul, Span, dan Verifikasi Persis Master Storage
   */
  exportSingleCalculation(calc, allTanks = []) {
    if (!calc) return;

    const tanksList = allTanks.length > 0 ? allTanks : storageService.getTanks();
    const wb = XLSX.utils.book_new();

    // ==========================================
    // SHEET 1: HASIL SOUNDING & RUMUS DETAIL
    // ==========================================
    const ws = {};
    const merges = [];
    let r = 0;
    const maxCols = 10; // Kolom A s/d K (0 sampai 10)

    // 1. BANNER UTAMA (Judul Laporan)
    setCell(ws, r, 0, 'LAPORAN HASIL PERHITUNGAN SOUNDING TANGKI JETTY & PALKA KAPAL', {
      fill: { fgColor: { rgb: COLORS.navyDark } },
      font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'center', vertical: 'center' },
    });
    merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
    formatMergeRange(ws, r, 0, r, maxCols, {
      fill: { fgColor: { rgb: COLORS.navyDark } },
      border: BORDERS.thin,
    });
    r++;

    // Subtitle
    setCell(ws, r, 0, 'VIMCS (Vessel & Jetty Inventory Management & Calibration System) • Terintegrasi Master Storage Resmi', {
      fill: { fgColor: { rgb: COLORS.navyMedium } },
      font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: COLORS.skyText } },
      alignment: { horizontal: 'center', vertical: 'center' },
    });
    merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
    formatMergeRange(ws, r, 0, r, maxCols, {
      fill: { fgColor: { rgb: COLORS.navyMedium } },
      border: BORDERS.thin,
    });
    r += 2; // Lewati 1 baris kosong

    // 2. SEKSI INFORMASI SESI
    setCell(ws, r, 0, '  INFORMASI SESI SOUNDING', {
      fill: { fgColor: { rgb: COLORS.skyPrimary } },
      font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'left', vertical: 'center' },
    });
    merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
    formatMergeRange(ws, r, 0, r, maxCols, {
      fill: { fgColor: { rgb: COLORS.skyPrimary } },
      border: BORDERS.thin,
    });
    r++;

    // Baris Info 1: Tanggal & Waktu & Shift
    // Tanggal
    setCell(ws, r, 0, 'Tanggal Sounding', {
      fill: { fgColor: { rgb: COLORS.grayLabelBg } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'left', vertical: 'center' },
      border: BORDERS.thin,
    });
    setCell(ws, r, 1, calc.calculation_date || '-', {
      fill: { fgColor: { rgb: COLORS.white } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    merges.push({ s: { r, c: 1 }, e: { r, c: 2 } });
    formatMergeRange(ws, r, 1, r, 2, { fill: { fgColor: { rgb: COLORS.white } }, border: BORDERS.thin });

    // Waktu
    setCell(ws, r, 3, 'Waktu', {
      fill: { fgColor: { rgb: COLORS.grayLabelBg } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    setCell(ws, r, 4, calc.calculation_time || '-', {
      fill: { fgColor: { rgb: COLORS.white } },
      font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });

    // Shift
    setCell(ws, r, 5, 'Shift Kerja', {
      fill: { fgColor: { rgb: COLORS.grayLabelBg } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    setCell(ws, r, 6, `Shift ${calc.shift || 1}`, {
      fill: { fgColor: { rgb: COLORS.skyLight } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.skyPrimary } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    merges.push({ s: { r, c: 6 }, e: { r, c: 7 } });
    formatMergeRange(ws, r, 6, r, 7, { fill: { fgColor: { rgb: COLORS.skyLight } }, border: BORDERS.thin });

    // Checker
    setCell(ws, r, 8, 'Checker', {
      fill: { fgColor: { rgb: COLORS.grayLabelBg } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    setCell(ws, r, 9, calc.recorded_by || '-', {
      fill: { fgColor: { rgb: COLORS.white } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'left', vertical: 'center' },
      border: BORDERS.thin,
    });
    merges.push({ s: { r, c: 9 }, e: { r, c: maxCols } });
    formatMergeRange(ws, r, 9, r, maxCols, { fill: { fgColor: { rgb: COLORS.white } }, border: BORDERS.thin });
    r++;

    // Baris Info 2: ID Rekaman & Status Sinkronisasi
    setCell(ws, r, 0, 'ID Rekaman', {
      fill: { fgColor: { rgb: COLORS.grayLabelBg } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'left', vertical: 'center' },
      border: BORDERS.thin,
    });
    setCell(ws, r, 1, calc.id || '-', {
      fill: { fgColor: { rgb: COLORS.white } },
      font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textMuted } },
      alignment: { horizontal: 'left', vertical: 'center' },
      border: BORDERS.thin,
    });
    merges.push({ s: { r, c: 1 }, e: { r, c: 4 } });
    formatMergeRange(ws, r, 1, r, 4, { fill: { fgColor: { rgb: COLORS.white } }, border: BORDERS.thin });

    setCell(ws, r, 5, 'Status Sync', {
      fill: { fgColor: { rgb: COLORS.grayLabelBg } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    const isSynced = calc.sync_status === 'synced';
    setCell(
      ws,
      r,
      6,
      isSynced ? `Tersinkronisasi (ID Server: #${calc.server_id || '-'})` : 'Penyimpanan Offline (Pending Sync)',
      {
        fill: { fgColor: { rgb: isSynced ? COLORS.emeraldLight : 'FEF3C7' } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: isSynced ? COLORS.emeraldText : 'B45309' } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.thin,
      }
    );
    merges.push({ s: { r, c: 6 }, e: { r, c: maxCols } });
    formatMergeRange(ws, r, 6, r, maxCols, {
      fill: { fgColor: { rgb: isSynced ? COLORS.emeraldLight : 'FEF3C7' } },
      border: BORDERS.thin,
    });
    r++;

    // Baris Info 3: Catatan Operasional
    setCell(ws, r, 0, 'Catatan Operasional', {
      fill: { fgColor: { rgb: COLORS.grayLabelBg } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'left', vertical: 'center' },
      border: BORDERS.thin,
    });
    setCell(ws, r, 1, calc.notes || 'Tidak ada catatan operasional.', {
      fill: { fgColor: { rgb: COLORS.white } },
      font: { name: 'Calibri', sz: 10, italic: !calc.notes, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'left', vertical: 'center' },
      border: BORDERS.thin,
    });
    merges.push({ s: { r, c: 1 }, e: { r, c: maxCols } });
    formatMergeRange(ws, r, 1, r, maxCols, { fill: { fgColor: { rgb: COLORS.white } }, border: BORDERS.thin });
    r += 2; // Spasi sebelum ringkasan

    // 3. SEKSI RINGKASAN AKUMULASI
    setCell(ws, r, 0, '  RINGKASAN TOTAL AKUMULASI PENGUKURAN', {
      fill: { fgColor: { rgb: COLORS.tealHeader } },
      font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'left', vertical: 'center' },
    });
    merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
    formatMergeRange(ws, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.tealHeader } }, border: BORDERS.thin });
    r++;

    // Box Total Sounding
    setCell(ws, r, 0, 'TOTAL TINGGI SOUNDING (CM)', {
      fill: { fgColor: { rgb: 'F0FDFA' } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '0F766E' } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    merges.push({ s: { r, c: 0 }, e: { r, c: 4 } });
    formatMergeRange(ws, r, 0, r, 4, { fill: { fgColor: { rgb: 'F0FDFA' } }, border: BORDERS.thin });

    // Box Total Liter
    setCell(ws, r, 5, 'TOTAL AKUMULASI VOLUME (LITER)', {
      fill: { fgColor: { rgb: COLORS.tealLight } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '115E59' } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    merges.push({ s: { r, c: 5 }, e: { r, c: maxCols } });
    formatMergeRange(ws, r, 5, r, maxCols, { fill: { fgColor: { rgb: COLORS.tealLight } }, border: BORDERS.thin });
    r++;

    // Nilai Angka Ringkasan
    setCell(ws, r, 0, `${Number(calc.total_sounding_cm || 0).toLocaleString('id-ID', { maximumFractionDigits: 1 })} cm`, {
      fill: { fgColor: { rgb: 'F0FDFA' } },
      font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: '0F766E' } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    merges.push({ s: { r, c: 0 }, e: { r, c: 4 } });
    formatMergeRange(ws, r, 0, r, 4, { fill: { fgColor: { rgb: 'F0FDFA' } }, border: BORDERS.thin });

    setCell(ws, r, 5, `${Number(calc.total_liters || 0).toLocaleString('id-ID')} Liter`, {
      fill: { fgColor: { rgb: COLORS.tealLight } },
      font: { name: 'Calibri', sz: 15, bold: true, color: { rgb: '0F766E' } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    merges.push({ s: { r, c: 5 }, e: { r, c: maxCols } });
    formatMergeRange(ws, r, 5, r, maxCols, { fill: { fgColor: { rgb: COLORS.tealLight } }, border: BORDERS.thin });
    r += 2; // Spasi sebelum tabel rincian

    // 4. SEKSI TABEL RINCIAN PENGUKURAN & RUMUS MASTER
    setCell(ws, r, 0, '  RINCIAN PERHITUNGAN DAN VERIFIKASI MASTER DATA STORAGE (WAJIB COCOK PERSIS)', {
      fill: { fgColor: { rgb: COLORS.blueHeader } },
      font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'left', vertical: 'center' },
    });
    merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
    formatMergeRange(ws, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.blueHeader } }, border: BORDERS.thin });
    r++;

    // Table Column Headers
    const headers = [
      { text: 'No', width: 6 },
      { text: 'Kode Tangki', width: 15 },
      { text: 'Nama Tangki / Palka', width: 24 },
      { text: 'Metode Master', width: 22 },
      { text: 'Tinggi Sounding (cm)', width: 20 },
      { text: 'Data Acuan Master Storage', width: 36 },
      { text: 'Laju (L/cm)', width: 14 },
      { text: 'Status Kesesuaian Master', width: 24 },
      { text: 'Rumus & Substitusi Angka Berdasarkan Master Data', width: 55 },
      { text: 'Hasil Volume (Liter)', width: 20 },
      { text: 'Catatan Lapangan', width: 22 },
    ];

    headers.forEach((h, cIdx) => {
      setCell(ws, r, cIdx, h.text, {
        fill: { fgColor: { rgb: COLORS.navyMedium } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: BORDERS.header,
      });
    });
    r++;

    // Baris Data Per Tangki
    const items = calc.items || [];
    let sumCheckedLiters = 0;

    items.forEach((item, idx) => {
      const isAlt = idx % 2 === 1;
      const matchedTank = tanksList.find(
        (t) =>
          String(t.id) === String(item.tank_id || item.tank) ||
          (item.tank_code && t.code && t.code.toUpperCase() === item.tank_code.toUpperCase())
      );

      const cmVal = parseFloat(item.sounding_cm) || 0;
      const details = matchedTank
        ? storageService.getCalculationDetails(matchedTank, cmVal)
        : {
            cm: cmVal,
            volume: 0,
            rate: 0,
            calibration_type: 'LINEAR',
            is_exact: false,
            method_label: 'Master Tidak Ditemukan',
            formula_name: 'Tanpa Master',
            formula_math: 'Volume = 0 L',
            formula_substitution: 'Tangki tidak terdaftar di master data -> Volume 0 L',
            master_reference: 'Master tidak ditemukan',
          };

      const finalVol = Number(details.volume || 0);
      sumCheckedLiters += finalVol;

      // Status kesesuaian master
      const isTable = details.calibration_type === 'TABLE';
      const isExactMatch = Boolean(details.is_exact);

      // No
      setCell(ws, r, 0, idx + 1, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      // Kode Tangki
      setCell(ws, r, 1, item.tank_code || matchedTank?.code || `TK-${item.tank_id || 'X'}`, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.skyPrimary } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      // Nama Tangki
      setCell(ws, r, 2, matchedTank?.name || 'Tangki Jetty / Palka', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      // Metode Master
      setCell(ws, r, 3, isTable ? 'Tabel Tera (Palka)' : 'Faktor Linear (Jetty)', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textMuted } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      // Tinggi Sounding cm
      setCell(ws, r, 4, cmVal, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      // Acuan Master Data Storage
      setCell(ws, r, 5, details.master_reference, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 9, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      // Laju Efektif (L/cm)
      setCell(ws, r, 6, Number(details.rate || 0), {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      // Status Kesesuaian Master (SAMA PERSIS vs FRAKSI KOMA vs TIDAK DITEMUKAN 0 L)
      let statusLabel = 'FAKTOR LINEAR VALID';
      let statusBg = COLORS.emeraldLight;
      let statusTextColor = COLORS.emeraldText;

      if (isTable) {
        if (isExactMatch && details.has_fraction) {
          statusLabel = `MASTER + FRAKSI (${details.rate_per_0_1_cm} L/0.1cm)`;
          statusBg = 'E0F2FE'; // Sky light
          statusTextColor = '0369A1'; // Sky text
        } else if (isExactMatch) {
          statusLabel = 'SAMA PERSIS (VALID)';
          statusBg = COLORS.emeraldLight;
          statusTextColor = COLORS.emeraldText;
        } else {
          statusLabel = 'TIDAK DITEMUKAN (0 L)';
          statusBg = COLORS.redLight;
          statusTextColor = COLORS.redText;
        }
      }

      setCell(ws, r, 7, statusLabel, {
        fill: { fgColor: { rgb: statusBg } },
        font: {
          name: 'Calibri',
          sz: 9,
          bold: true,
          color: { rgb: statusTextColor },
        },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      // Rumus & Substitusi Angka
      const formulaDetail = `${details.formula_math} | Substitusi: ${details.formula_substitution}`;
      setCell(ws, r, 8, formulaDetail, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 9, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'left', vertical: 'center', wrapText: true },
        border: BORDERS.tableCell,
      });

      // Hasil Volume (Liter)
      setCell(ws, r, 9, finalVol, {
        fill: { fgColor: { rgb: finalVol > 0 ? COLORS.emeraldLight : COLORS.redLight } },
        font: {
          name: 'Calibri',
          sz: 10,
          bold: true,
          color: { rgb: finalVol > 0 ? COLORS.emeraldText : COLORS.redText },
        },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      // Catatan
      setCell(ws, r, 10, item.notes || '-', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 9, italic: !item.notes, color: { rgb: COLORS.textMuted } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      r++;
    });

    // BARIS TOTAL AKUMULASI (DENGAN BORDER DOUBLE & BACKGROUND EMERALD)
    setCell(ws, r, 0, 'TOTAL AKUMULASI PENGUKURAN', {
      fill: { fgColor: { rgb: COLORS.emeraldHeader } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'right', vertical: 'center' },
      border: BORDERS.total,
    });
    merges.push({ s: { r, c: 0 }, e: { r, c: 3 } });
    formatMergeRange(ws, r, 0, r, 3, {
      fill: { fgColor: { rgb: COLORS.emeraldHeader } },
      border: BORDERS.total,
    });

    // Total cm
    setCell(ws, r, 4, Number(calc.total_sounding_cm || 0), {
      fill: { fgColor: { rgb: COLORS.emeraldDark } },
      font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'right', vertical: 'center' },
      border: BORDERS.total,
    });

    // Span keterangan tengah
    setCell(ws, r, 5, 'Total Volume Terverifikasi Terhadap Master Storage (Wajib Cocok Persis)', {
      fill: { fgColor: { rgb: COLORS.emeraldHeader } },
      font: { name: 'Calibri', sz: 9, italic: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.total,
    });
    merges.push({ s: { r, c: 5 }, e: { r, c: 8 } });
    formatMergeRange(ws, r, 5, r, 8, {
      fill: { fgColor: { rgb: COLORS.emeraldHeader } },
      border: BORDERS.total,
    });

    // Total Volume Liter
    setCell(ws, r, 9, sumCheckedLiters, {
      fill: { fgColor: { rgb: COLORS.emeraldDark } },
      font: { name: 'Calibri', sz: 12, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'right', vertical: 'center' },
      border: BORDERS.total,
    });

    // Kolom catatan kosong
    setCell(ws, r, 10, '', {
      fill: { fgColor: { rgb: COLORS.emeraldHeader } },
      border: BORDERS.total,
    });
    r++;

    // Tentukan jangkauan ref worksheet
    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r, c: maxCols } });
    ws['!merges'] = merges;
    ws['!cols'] = headers.map((h) => ({ wch: h.width }));

    XLSX.utils.book_append_sheet(wb, ws, 'Hasil Sounding & Rumus');

    // ==========================================
    // SHEET 2: REFERENSI MASTER STORAGE RESMI
    // ==========================================
    const wsMaster = {};
    const mergesMaster = [];
    let mr = 0;

    // Header Sheet 2
    setCell(wsMaster, mr, 0, 'DATA REFERENSI MASTER STORAGE TANGKI JETTY & PALKA KAPAL', {
      fill: { fgColor: { rgb: COLORS.navyDark } },
      font: { name: 'Calibri', sz: 13, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'center', vertical: 'center' },
    });
    mergesMaster.push({ s: { r: mr, c: 0 }, e: { r: mr, c: 8 } });
    formatMergeRange(wsMaster, mr, 0, mr, 8, { fill: { fgColor: { rgb: COLORS.navyDark } }, border: BORDERS.thin });
    mr++;

    setCell(wsMaster, mr, 0, 'Acuan Resmi Verifikasi Nilai Sounding • Palka Wajib Sama Persis (Tanpa Interpolasi)', {
      fill: { fgColor: { rgb: COLORS.navyMedium } },
      font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: COLORS.skyText } },
      alignment: { horizontal: 'center', vertical: 'center' },
    });
    mergesMaster.push({ s: { r: mr, c: 0 }, e: { r: mr, c: 8 } });
    formatMergeRange(wsMaster, mr, 0, mr, 8, { fill: { fgColor: { rgb: COLORS.navyMedium } }, border: BORDERS.thin });
    mr += 2;

    const masterHeaders = [
      { text: 'No', width: 6 },
      { text: 'Kode Tangki', width: 16 },
      { text: 'Nama Tangki / Palka', width: 26 },
      { text: 'Metode Kalibrasi', width: 22 },
      { text: 'Faktor Tera Konstan (L/cm)', width: 24 },
      { text: 'Kapasitas (Liter)', width: 18 },
      { text: 'Status', width: 12 },
      { text: 'Rentang Titik Tera Master (cm s/d Liter)', width: 38 },
      { text: 'Spesifikasi & Catatan', width: 32 },
    ];

    masterHeaders.forEach((h, cIdx) => {
      setCell(wsMaster, mr, cIdx, h.text, {
        fill: { fgColor: { rgb: COLORS.navyMedium } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: BORDERS.header,
      });
    });
    mr++;

    tanksList.forEach((tank, idx) => {
      const isAlt = idx % 2 === 1;
      const isTable = tank.calibration_type === 'TABLE' && Array.isArray(tank.sounding_table) && tank.sounding_table.length > 0;
      let rangeText = 'Faktor Tetap (Seluruh Tinggi)';
      if (isTable) {
        const sorted = storageService.parseSoundingTable(tank.sounding_table);
        const pFirst = sorted[0];
        const pLast = sorted[sorted.length - 1];
        rangeText = `${pFirst.cm} cm (${pFirst.volume.toLocaleString('id-ID')} L) s/d ${pLast.cm} cm (${pLast.volume.toLocaleString('id-ID')} L) [${sorted.length} Titik Persis]`;
      }

      setCell(wsMaster, mr, 0, idx + 1, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, mr, 1, tank.code || '-', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.skyPrimary } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, mr, 2, tank.name || '-', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, mr, 3, isTable ? 'Tabel Tera (Palka Kapal)' : 'Faktor Linear (Jetty)', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, bold: isTable, color: { rgb: isTable ? '6B21A8' : COLORS.textDark } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, mr, 4, Number(tank.liter_per_cm || 0), {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, mr, 5, Number(tank.capacity_liters || 0), {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, mr, 6, tank.is_active ? 'Aktif' : 'Nonaktif', {
        fill: { fgColor: { rgb: tank.is_active ? COLORS.emeraldLight : COLORS.grayLabelBg } },
        font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: tank.is_active ? COLORS.emeraldText : COLORS.textMuted } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, mr, 7, rangeText, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 9, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, mr, 8, tank.notes || '-', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 9, italic: !tank.notes, color: { rgb: COLORS.textMuted } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      mr++;
    });

    wsMaster['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: mr, c: 8 } });
    wsMaster['!merges'] = mergesMaster;
    wsMaster['!cols'] = masterHeaders.map((h) => ({ wch: h.width }));

    XLSX.utils.book_append_sheet(wb, wsMaster, 'Referensi Master Storage');

    // Trigger Download File Excel
    const safeDate = (calc.calculation_date || 'date').replace(/[^a-zA-Z0-9_-]/g, '-');
    const fileName = `VIMCS_Sounding_${safeDate}_Shift${calc.shift || 1}_${calc.id}.xlsx`;
    XLSX.writeFile(wb, fileName);
  },

  /**
   * Export Rekapitulasi Banyak Sesi Sounding dengan Border Warna Judul dan Span Lengkap
   */
  exportMultipleCalculations(calculations = [], allTanks = []) {
    if (!calculations || calculations.length === 0) return;

    const tanksList = allTanks.length > 0 ? allTanks : storageService.getTanks();
    const wb = XLSX.utils.book_new();

    // ==========================================
    // SHEET 1: REKAPITULASI SESI SOUNDING
    // ==========================================
    const wsSummary = {};
    const mergesSummary = [];
    let r = 0;
    const maxCols = 10;

    // Title
    setCell(wsSummary, r, 0, 'REKAPITULASI RIWAYAT KALKULASI SOUNDING TANGKI JETTY & PALKA', {
      fill: { fgColor: { rgb: COLORS.navyDark } },
      font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'center', vertical: 'center' },
    });
    mergesSummary.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
    formatMergeRange(wsSummary, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.navyDark } }, border: BORDERS.thin });
    r++;

    setCell(wsSummary, r, 0, `Total Rekaman: ${calculations.length} sesi sounding • Dicetak: ${new Date().toLocaleString('id-ID')} • Master Palka Wajib Sama Persis`, {
      fill: { fgColor: { rgb: COLORS.navyMedium } },
      font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: COLORS.skyText } },
      alignment: { horizontal: 'center', vertical: 'center' },
    });
    mergesSummary.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
    formatMergeRange(wsSummary, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.navyMedium } }, border: BORDERS.thin });
    r += 2;

    const summaryHeaders = [
      { text: 'No', width: 6 },
      { text: 'ID Rekaman', width: 16 },
      { text: 'Tanggal', width: 14 },
      { text: 'Waktu', width: 10 },
      { text: 'Shift', width: 10 },
      { text: 'Petugas / Checker', width: 22 },
      { text: 'Ringkasan Pengukuran (cm & L)', width: 45 },
      { text: 'Total Tinggi (cm)', width: 18 },
      { text: 'Akumulasi Volume (L)', width: 22 },
      { text: 'Status Sinkronisasi', width: 22 },
      { text: 'Catatan Operasional', width: 28 },
    ];

    summaryHeaders.forEach((h, cIdx) => {
      setCell(wsSummary, r, cIdx, h.text, {
        fill: { fgColor: { rgb: COLORS.navyMedium } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: BORDERS.header,
      });
    });
    r++;

    let grandLiters = 0;
    calculations.forEach((calc, idx) => {
      const isAlt = idx % 2 === 1;
      const totLit = Number(calc.total_liters || 0);
      grandLiters += totLit;

      setCell(wsSummary, r, 0, idx + 1, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 1, calc.id, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textMuted } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 2, calc.calculation_date, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 3, calc.calculation_time || '-', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 4, `Shift ${calc.shift}`, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.skyPrimary } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 5, calc.recorded_by || '-', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 6, calc.sounding_summary || '-', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 9, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 7, Number(calc.total_sounding_cm || 0), {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 8, totLit, {
        fill: { fgColor: { rgb: COLORS.emeraldLight } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.emeraldText } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      const isSyn = calc.sync_status === 'synced';
      setCell(wsSummary, r, 9, isSyn ? 'Tersinkron' : 'Pending Sync', {
        fill: { fgColor: { rgb: isSyn ? COLORS.emeraldLight : 'FEF3C7' } },
        font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: isSyn ? COLORS.emeraldText : 'B45309' } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 10, calc.notes || '-', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 9, italic: !calc.notes, color: { rgb: COLORS.textMuted } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      r++;
    });

    // Baris Total Rekapitulasi
    setCell(wsSummary, r, 0, 'TOTAL AKUMULASI KESELURUHAN', {
      fill: { fgColor: { rgb: COLORS.emeraldHeader } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'right', vertical: 'center' },
      border: BORDERS.total,
    });
    mergesSummary.push({ s: { r, c: 0 }, e: { r, c: 7 } });
    formatMergeRange(wsSummary, r, 0, r, 7, { fill: { fgColor: { rgb: COLORS.emeraldHeader } }, border: BORDERS.total });

    setCell(wsSummary, r, 8, grandLiters, {
      fill: { fgColor: { rgb: COLORS.emeraldDark } },
      font: { name: 'Calibri', sz: 12, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'right', vertical: 'center' },
      border: BORDERS.total,
    });

    setCell(wsSummary, r, 9, '', { fill: { fgColor: { rgb: COLORS.emeraldHeader } }, border: BORDERS.total });
    setCell(wsSummary, r, 10, '', { fill: { fgColor: { rgb: COLORS.emeraldHeader } }, border: BORDERS.total });
    mergesSummary.push({ s: { r, c: 9 }, e: { r, c: 10 } });
    formatMergeRange(wsSummary, r, 9, r, 10, { fill: { fgColor: { rgb: COLORS.emeraldHeader } }, border: BORDERS.total });
    r++;

    wsSummary['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r, c: maxCols } });
    wsSummary['!merges'] = mergesSummary;
    wsSummary['!cols'] = summaryHeaders.map((h) => ({ wch: h.width }));

    XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap Riwayat Sounding');

    // Trigger Download
    const fileName = `VIMCS_Rekap_Kalkulasi_Sounding_${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(wb, fileName);
  },

  /**
   * Export Master Data Storage ke Excel dengan Border Warna Judul
   */
  exportMasterTanksToExcel(tanksList = []) {
    const tanks = tanksList.length > 0 ? tanksList : storageService.getTanks();
    const wb = XLSX.utils.book_new();

    const wsMaster = {};
    const merges = [];
    let r = 0;
    const maxCols = 8;

    setCell(wsMaster, r, 0, 'MASTER DATA STORAGE TANGKI JETTY & PALKA KAPAL', {
      fill: { fgColor: { rgb: COLORS.navyDark } },
      font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'center', vertical: 'center' },
    });
    merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
    formatMergeRange(wsMaster, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.navyDark } }, border: BORDERS.thin });
    r++;

    setCell(wsMaster, r, 0, 'Tabel Kalibrasi & Nilai Tera Resmi VIMCS • Palka Wajib Sama Persis (Tanpa Interpolasi)', {
      fill: { fgColor: { rgb: COLORS.navyMedium } },
      font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: COLORS.skyText } },
      alignment: { horizontal: 'center', vertical: 'center' },
    });
    merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
    formatMergeRange(wsMaster, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.navyMedium } }, border: BORDERS.thin });
    r += 2;

    const headers = [
      { text: 'No', width: 6 },
      { text: 'Kode Tangki', width: 16 },
      { text: 'Nama Tangki / Palka', width: 26 },
      { text: 'Metode Master', width: 22 },
      { text: 'Faktor Tera (L/cm)', width: 20 },
      { text: 'Kapasitas (L)', width: 18 },
      { text: 'Status', width: 12 },
      { text: 'Rentang Titik Tera Master (cm s/d Liter)', width: 38 },
      { text: 'Catatan Spesifikasi', width: 32 },
    ];

    headers.forEach((h, cIdx) => {
      setCell(wsMaster, r, cIdx, h.text, {
        fill: { fgColor: { rgb: COLORS.navyMedium } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.header,
      });
    });
    r++;

    tanks.forEach((tank, idx) => {
      const isAlt = idx % 2 === 1;
      const isTable = tank.calibration_type === 'TABLE' && Array.isArray(tank.sounding_table) && tank.sounding_table.length > 0;
      let rangeText = 'Faktor Konstan Seluruh Tinggi';
      if (isTable) {
        const sorted = storageService.parseSoundingTable(tank.sounding_table);
        const p1 = sorted[0];
        const pN = sorted[sorted.length - 1];
        rangeText = `${p1.cm} cm (${p1.volume.toLocaleString('id-ID')} L) s/d ${pN.cm} cm (${pN.volume.toLocaleString('id-ID')} L) [${sorted.length} Titik Persis]`;
      }

      setCell(wsMaster, r, 0, idx + 1, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, r, 1, tank.code, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.skyPrimary } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, r, 2, tank.name, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, r, 3, isTable ? 'Tabel Tera (Palka Kapal)' : 'Faktor Linear (Jetty)', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, bold: isTable, color: { rgb: isTable ? '6B21A8' : COLORS.textDark } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, r, 4, Number(tank.liter_per_cm || 0), {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, r, 5, Number(tank.capacity_liters || 0), {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, r, 6, tank.is_active ? 'Aktif' : 'Nonaktif', {
        fill: { fgColor: { rgb: tank.is_active ? COLORS.emeraldLight : COLORS.grayLabelBg } },
        font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: tank.is_active ? COLORS.emeraldText : COLORS.textMuted } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, r, 7, rangeText, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 9, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsMaster, r, 8, tank.notes || '-', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 9, italic: !tank.notes, color: { rgb: COLORS.textMuted } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      r++;
    });

    wsMaster['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r, c: maxCols } });
    wsMaster['!merges'] = merges;
    wsMaster['!cols'] = headers.map((h) => ({ wch: h.width }));

    XLSX.utils.book_append_sheet(wb, wsMaster, 'Daftar Master Tangki');

    const fileName = `VIMCS_Master_Data_Storage_${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(wb, fileName);
  },
};
