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

// Daftar 8 Palka standar untuk Sheet Agregasi Per Tanggal
const PALKA_COLUMNS = [
  { code: 'PALKA-01', label: 'Palka 01' },
  { code: 'PALKA-02', label: 'Palka 02' },
  { code: 'PALKA-03', label: 'Palka 03' },
  { code: 'PALKA-04', label: 'Palka 04' },
  { code: 'PALKA-05', label: 'Palka 05' },
  { code: 'PALKA-06', label: 'Palka 06' },
  { code: 'PALKA-07', label: 'Palka 07' },
  { code: 'PALKA-08', label: 'Palka 08' },
];

/**
 * Mengurutkan daftar kalkulasi secara kronologis untuk Excel:
 * 1. Tanggal (ASC: terlama -> terbaru)
 * 2. Tipe Sounding pada tanggal tersebut: START lebih dulu, lalu END
 * 3. Waktu (ASC), lalu Shift (ASC), lalu created_at (ASC)
 */
function sortCalculationsChronologically(calculations = []) {
  return [...(calculations || [])].sort((a, b) => {
    const dateCmp = String(a?.calculation_date || '').localeCompare(String(b?.calculation_date || ''));
    if (dateCmp !== 0) return dateCmp;

    const typeRank = (c) => ((c?.sounding_type || 'START').toUpperCase() === 'END' ? 1 : 0);
    const typeCmp = typeRank(a) - typeRank(b);
    if (typeCmp !== 0) return typeCmp;

    const timeCmp = String(a?.calculation_time || '').localeCompare(String(b?.calculation_time || ''));
    if (timeCmp !== 0) return timeCmp;

    const shiftCmp = (Number(a?.shift) || 0) - (Number(b?.shift) || 0);
    if (shiftCmp !== 0) return shiftCmp;

    return String(a?.created_at || '').localeCompare(String(b?.created_at || ''));
  });
}

function normalizePalkaCode(item, tanksList = []) {
  let code = String(item?.tank_code || '').toUpperCase().trim();
  if (!code && (item?.tank_id || item?.tank)) {
    const matched = tanksList.find((t) => String(t.id) === String(item.tank_id || item.tank));
    if (matched?.code) code = String(matched.code).toUpperCase().trim();
  }
  const match = code.match(/PALKA[-_\s]*0?([1-8])\b/i);
  if (match) {
    return `PALKA-0${match[1]}`;
  }
  const nameStr = String(item?.tank_name || '').toUpperCase();
  const nameMatch = nameStr.match(/PALKA[-_\s]*0?([1-8])\b/i);
  if (nameMatch) {
    return `PALKA-0${nameMatch[1]}`;
  }
  return null;
}

/**
 * Membangun Worksheet "Agregasi Per Tanggal" (1 Row = 1 Tanggal)
 * Kolom: PALKA-01 s/d PALKA-08 (Volume L), Akumulasi Total, Selisih Antar Tanggal,
 * Selisih START vs END Kemarin, serta tabel kedua untuk Tinggi Sounding (cm).
 */
function buildDailyPalkaAggregationSheet(calculations = [], tanksList = []) {
  const ws = {};
  const merges = [];
  let r = 0;
  const maxCols = 14; // Kolom A (0) s/d O (14)

  // Kelompokkan seluruh transaksi per tanggal (YYYY-MM-DD)
  const byDate = new Map();
  (calculations || []).forEach((calc) => {
    const d = calc?.calculation_date;
    if (!d) return;
    if (!byDate.has(d)) byDate.set(d, []);
    byDate.get(d).push(calc);
  });

  // Urutkan tanggal secara kronologis (terlama -> terbaru) agar selisih antar tanggal mengalir ke bawah
  const sortedDates = Array.from(byDate.keys()).sort((a, b) => String(a).localeCompare(String(b)));

  // Bangun data 1 baris per tanggal
  const dailyRows = sortedDates.map((dateStr) => {
    const recs = byDate.get(dateStr) || [];

    // Sortir terbaru di tanggal tersebut
    const sortDesc = (arr) =>
      [...arr].sort((a, b) => {
        const tCmp = String(b.calculation_time || '').localeCompare(String(a.calculation_time || ''));
        if (tCmp !== 0) return tCmp;
        if ((b.shift || 0) !== (a.shift || 0)) return (b.shift || 0) - (a.shift || 0);
        return String(b.created_at || '').localeCompare(String(a.created_at || ''));
      });

    const endRecs = sortDesc(recs.filter((c) => (c.sounding_type || 'START').toUpperCase() === 'END'));
    const startRecs = sortDesc(recs.filter((c) => (c.sounding_type || 'START').toUpperCase() === 'START'));

    // Acuan harian: utamakan END terbaru di tanggal tsb (posisi akhir hari), fallback ke START terbaru
    const primaryRec = endRecs[0] || startRecs[0] || sortDesc(recs)[0];
    const primaryType = (primaryRec?.sounding_type || 'START').toUpperCase() === 'END' ? 'END' : 'START';

    // Hitung volume & cm per palka (PALKA-01 .. PALKA-08)
    const palkaVolumes = {};
    const palkaCms = {};
    PALKA_COLUMNS.forEach((p) => {
      palkaVolumes[p.code] = 0;
      palkaCms[p.code] = 0;
    });

    (primaryRec?.items || []).forEach((item) => {
      const pCode = normalizePalkaCode(item, tanksList);
      if (pCode && pCode in palkaVolumes) {
        const cmVal = parseFloat(item.sounding_cm) || 0;
        let volVal = Number(item.volume_liters);
        if (isNaN(volVal)) {
          const matchedTank = tanksList.find((t) => String(t.code || '').toUpperCase() === pCode);
          volVal = matchedTank ? storageService.calculateTankVolume(matchedTank, cmVal) : 0;
        }
        palkaCms[pCode] = Math.round(cmVal * 100) / 100;
        palkaVolumes[pCode] = Math.round(volVal * 100) / 100;
      }
    });

    const totalPalkaLiters = Math.round(
      PALKA_COLUMNS.reduce((acc, p) => acc + (palkaVolumes[p.code] || 0), 0) * 100
    ) / 100;
    const totalPalkaCm = Math.round(
      PALKA_COLUMNS.reduce((acc, p) => acc + (palkaCms[p.code] || 0), 0) * 100
    ) / 100;

    // Cek selisih START hari ini vs END kemarin (jika ada START di tanggal ini)
    const startForCheck = startRecs[0] || null;
    const crossDayVar = startForCheck
      ? storageService.getCrossDayVariance(startForCheck, calculations)
      : null;

    const sesiLabel =
      endRecs.length > 0 && startRecs.length > 0
        ? `END ${primaryRec.calculation_time || '-'} (${recs.length} sesi)`
        : `${primaryType} ${primaryRec?.calculation_time || '-'}`;

    return {
      date: dateStr,
      sesiLabel,
      primaryType,
      palkaVolumes,
      palkaCms,
      totalPalkaLiters,
      totalPalkaCm,
      crossDayVar,
    };
  });

  // ==========================================
  // BANNER UTAMA
  // ==========================================
  setCell(ws, r, 0, 'TABEL AGREGASI SOUNDING PALKA PER TANGGAL (PALKA-01 S/D PALKA-08)', {
    fill: { fgColor: { rgb: COLORS.navyDark } },
    font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: COLORS.white } },
    alignment: { horizontal: 'center', vertical: 'center' },
  });
  merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
  formatMergeRange(ws, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.navyDark } }, border: BORDERS.thin });
  r++;

  setCell(
    ws,
    r,
    0,
    `1 Baris = 1 Tanggal • Total ${dailyRows.length} Tanggal Terdata • Akumulasi Volume (Liter) & Selisih Antar Tanggal • Dicetak: ${new Date().toLocaleString('id-ID')}`,
    {
      fill: { fgColor: { rgb: COLORS.navyMedium } },
      font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: COLORS.skyText } },
      alignment: { horizontal: 'center', vertical: 'center' },
    }
  );
  merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
  formatMergeRange(ws, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.navyMedium } }, border: BORDERS.thin });
  r += 2;

  // ==========================================
  // TABEL 1: AGREGASI VOLUME (LITER) PER TANGGAL
  // ==========================================
  setCell(ws, r, 0, '  1. TABEL AGREGASI VOLUME PER PALKA (LITER) & SELISIH ANTAR TANGGAL', {
    fill: { fgColor: { rgb: COLORS.blueHeader } },
    font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.white } },
    alignment: { horizontal: 'left', vertical: 'center' },
  });
  merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
  formatMergeRange(ws, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.blueHeader } }, border: BORDERS.thin });
  r++;

  // Header 2 baris: Baris 1 (Kode PALKA-01..08), Baris 2 (Nama Palka 01..08)
  const hRow1 = r;
  const hRow2 = r + 1;

  const fixedColsLeft = [
    { col: 0, text: 'No' },
    { col: 1, text: 'Tanggal' },
    { col: 2, text: 'Sesi Acuan' },
  ];
  fixedColsLeft.forEach((fc) => {
    setCell(ws, hRow1, fc.col, fc.text, {
      fill: { fgColor: { rgb: COLORS.navyMedium } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
      border: BORDERS.header,
    });
    merges.push({ s: { r: hRow1, c: fc.col }, e: { r: hRow2, c: fc.col } });
    formatMergeRange(ws, hRow1, fc.col, hRow2, fc.col, {
      fill: { fgColor: { rgb: COLORS.navyMedium } },
      border: BORDERS.header,
    });
  });

  PALKA_COLUMNS.forEach((p, idx) => {
    const c = 3 + idx;
    setCell(ws, hRow1, c, p.code, {
      fill: { fgColor: { rgb: COLORS.skyPrimary } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    setCell(ws, hRow2, c, `${p.label} (L)`, {
      fill: { fgColor: { rgb: COLORS.skyLight } },
      font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: COLORS.blueHeader } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.header,
    });
  });

  const fixedColsRight = [
    { col: 11, text: 'Akumulasi Total (L)', bg: COLORS.emeraldHeader },
    { col: 12, text: 'Selisih Antar Tanggal (L)', bg: '9A3412' },
    { col: 13, text: 'Selisih START vs END Kemarin (L)', bg: '991B1B' },
    { col: 14, text: 'Keterangan Perubahan', bg: COLORS.navyMedium },
  ];
  fixedColsRight.forEach((fc) => {
    setCell(ws, hRow1, fc.col, fc.text, {
      fill: { fgColor: { rgb: fc.bg } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
      border: BORDERS.header,
    });
    merges.push({ s: { r: hRow1, c: fc.col }, e: { r: hRow2, c: fc.col } });
    formatMergeRange(ws, hRow1, fc.col, hRow2, fc.col, {
      fill: { fgColor: { rgb: fc.bg } },
      border: BORDERS.header,
    });
  });
  r += 2;

  // Isi Data Volume Per Tanggal
  let prevTotalLiters = null;
  let totalDiffAllDates = 0;

  if (dailyRows.length === 0) {
    setCell(ws, r, 0, 'Belum ada data transaksi sounding untuk diagregasi.', {
      fill: { fgColor: { rgb: COLORS.grayBg } },
      font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: COLORS.textMuted } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.tableCell,
    });
    merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
    formatMergeRange(ws, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.grayBg } }, border: BORDERS.tableCell });
    r++;
  } else {
    dailyRows.forEach((row, idx) => {
      const isAlt = idx % 2 === 1;
      const baseBg = isAlt ? COLORS.grayBg : COLORS.white;

      const diffFromPrev =
        prevTotalLiters === null
          ? null
          : Math.round((row.totalPalkaLiters - prevTotalLiters) * 100) / 100;
      if (diffFromPrev !== null) {
        totalDiffAllDates = Math.round((totalDiffAllDates + diffFromPrev) * 100) / 100;
      }

      setCell(ws, r, 0, idx + 1, {
        fill: { fgColor: { rgb: baseBg } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(ws, r, 1, row.date, {
        fill: { fgColor: { rgb: baseBg } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(ws, r, 2, row.sesiLabel, {
        fill: { fgColor: { rgb: row.primaryType === 'END' ? 'FEF3C7' : COLORS.emeraldLight } },
        font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: row.primaryType === 'END' ? 'B45309' : COLORS.emeraldText } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      // Nilai per PALKA-01 .. PALKA-08
      PALKA_COLUMNS.forEach((p, pIdx) => {
        const val = row.palkaVolumes[p.code] || 0;
        setCell(ws, r, 3 + pIdx, val, {
          fill: { fgColor: { rgb: baseBg } },
          font: { name: 'Calibri', sz: 10, color: { rgb: val > 0 ? COLORS.textDark : COLORS.textMuted } },
          alignment: { horizontal: 'right', vertical: 'center' },
          border: BORDERS.tableCell,
          numFmt: '#,##0.00',
        });
      });

      // Akumulasi Total Palka
      setCell(ws, r, 11, row.totalPalkaLiters, {
        fill: { fgColor: { rgb: COLORS.emeraldLight } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.emeraldText } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
        numFmt: '#,##0.00',
      });

      // Selisih Antar Tanggal (Hari Ini - Tanggal Sebelumnya)
      if (diffFromPrev === null) {
        setCell(ws, r, 12, '-', {
          fill: { fgColor: { rgb: baseBg } },
          font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textMuted } },
          alignment: { horizontal: 'center', vertical: 'center' },
          border: BORDERS.tableCell,
        });
      } else {
        const isNeg = diffFromPrev < 0;
        const isPos = diffFromPrev > 0;
        setCell(ws, r, 12, diffFromPrev, {
          fill: { fgColor: { rgb: isNeg ? COLORS.redLight : isPos ? COLORS.skyLight : COLORS.emeraldLight } },
          font: {
            name: 'Calibri',
            sz: 10,
            bold: true,
            color: { rgb: isNeg ? COLORS.redText : isPos ? COLORS.skyPrimary : COLORS.emeraldText },
          },
          alignment: { horizontal: 'right', vertical: 'center' },
          border: BORDERS.tableCell,
          numFmt: '+#,##0.00;-#,##0.00;0.00',
        });
      }

      // Selisih START vs END Kemarin
      if (row.crossDayVar) {
        setCell(ws, r, 13, row.crossDayVar.diffLiters, {
          fill: { fgColor: { rgb: row.crossDayVar.hasDiscrepancy ? COLORS.redLight : COLORS.emeraldLight } },
          font: {
            name: 'Calibri',
            sz: 10,
            bold: true,
            color: { rgb: row.crossDayVar.hasDiscrepancy ? COLORS.redText : COLORS.emeraldText },
          },
          alignment: { horizontal: 'right', vertical: 'center' },
          border: BORDERS.tableCell,
          numFmt: '+#,##0.00;-#,##0.00;0.00',
        });
      } else {
        setCell(ws, r, 13, '-', {
          fill: { fgColor: { rgb: baseBg } },
          font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textMuted } },
          alignment: { horizontal: 'center', vertical: 'center' },
          border: BORDERS.tableCell,
        });
      }

      // Keterangan perubahan
      let statusDesc = 'Tanggal Awal (Baseline)';
      if (diffFromPrev !== null) {
        if (diffFromPrev < 0) {
          statusDesc = `Berkurang ${Math.abs(diffFromPrev).toLocaleString('id-ID')} L dari tanggal sebelumnya`;
        } else if (diffFromPrev > 0) {
          statusDesc = `Bertambah +${diffFromPrev.toLocaleString('id-ID')} L dari tanggal sebelumnya`;
        } else {
          statusDesc = 'Stabil / Tidak berubah (0 L)';
        }
      }
      setCell(ws, r, 14, statusDesc, {
        fill: { fgColor: { rgb: baseBg } },
        font: { name: 'Calibri', sz: 9, color: { rgb: COLORS.textMuted } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      prevTotalLiters = row.totalPalkaLiters;
      r++;
    });

    // Baris Ringkasan (Rata-rata Volume & Perubahan Netto)
    const countDays = dailyRows.length;
    setCell(ws, r, 0, `RINGKASAN (${countDays} TANGGAL) — RATA-RATA / NETTO`, {
      fill: { fgColor: { rgb: COLORS.emeraldHeader } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'right', vertical: 'center' },
      border: BORDERS.total,
    });
    merges.push({ s: { r, c: 0 }, e: { r, c: 2 } });
    formatMergeRange(ws, r, 0, r, 2, { fill: { fgColor: { rgb: COLORS.emeraldHeader } }, border: BORDERS.total });

    PALKA_COLUMNS.forEach((p, pIdx) => {
      const avgVol =
        Math.round(
          (dailyRows.reduce((acc, row) => acc + (row.palkaVolumes[p.code] || 0), 0) / countDays) * 100
        ) / 100;
      setCell(ws, r, 3 + pIdx, avgVol, {
        fill: { fgColor: { rgb: COLORS.emeraldDark } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.total,
        numFmt: '#,##0.00',
      });
    });

    const avgTotal =
      Math.round(
        (dailyRows.reduce((acc, row) => acc + row.totalPalkaLiters, 0) / countDays) * 100
      ) / 100;
    setCell(ws, r, 11, avgTotal, {
      fill: { fgColor: { rgb: COLORS.emeraldDark } },
      font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'right', vertical: 'center' },
      border: BORDERS.total,
      numFmt: '#,##0.00',
    });
    setCell(ws, r, 12, totalDiffAllDates, {
      fill: { fgColor: { rgb: '9A3412' } },
      font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'right', vertical: 'center' },
      border: BORDERS.total,
      numFmt: '+#,##0.00;-#,##0.00;0.00',
    });
    setCell(ws, r, 13, 'Netto Perubahan', {
      fill: { fgColor: { rgb: COLORS.emeraldHeader } },
      font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.total,
    });
    setCell(ws, r, 14, 'Kolom Palka & Akumulasi = Rata-rata; Selisih = Netto Total', {
      fill: { fgColor: { rgb: COLORS.emeraldHeader } },
      font: { name: 'Calibri', sz: 9, italic: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'left', vertical: 'center' },
      border: BORDERS.total,
    });
    r += 3;
  }

  // ==========================================
  // TABEL 2: AGREGASI TINGGI SOUNDING (CM) PER TANGGAL
  // ==========================================
  setCell(ws, r, 0, '  2. TABEL AGREGASI TINGGI SOUNDING PER PALKA (CM) & SELISIH ANTAR TANGGAL', {
    fill: { fgColor: { rgb: COLORS.tealHeader } },
    font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.white } },
    alignment: { horizontal: 'left', vertical: 'center' },
  });
  merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
  formatMergeRange(ws, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.tealHeader } }, border: BORDERS.thin });
  r++;

  const cmHeaders = [
    'No',
    'Tanggal',
    'Sesi Acuan',
    ...PALKA_COLUMNS.map((p) => `${p.code} (cm)`),
    'Total Tinggi (cm)',
    'Selisih Tinggi Antar Tanggal (cm)',
    'Selisih START vs END (cm)',
    'Keterangan (cm)',
  ];
  cmHeaders.forEach((txt, cIdx) => {
    setCell(ws, r, cIdx, txt, {
      fill: { fgColor: { rgb: COLORS.navyMedium } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
      border: BORDERS.header,
    });
  });
  r++;

  let prevTotalCm = null;
  dailyRows.forEach((row, idx) => {
    const baseBg = idx % 2 === 1 ? COLORS.grayBg : COLORS.white;
    const diffCm =
      prevTotalCm === null ? null : Math.round((row.totalPalkaCm - prevTotalCm) * 100) / 100;

    setCell(ws, r, 0, idx + 1, { fill: { fgColor: { rgb: baseBg } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
    setCell(ws, r, 1, row.date, { fill: { fgColor: { rgb: baseBg } }, font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
    setCell(ws, r, 2, row.sesiLabel, { fill: { fgColor: { rgb: baseBg } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });

    PALKA_COLUMNS.forEach((p, pIdx) => {
      setCell(ws, r, 3 + pIdx, row.palkaCms[p.code] || 0, {
        fill: { fgColor: { rgb: baseBg } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
        numFmt: '#,##0.0',
      });
    });

    setCell(ws, r, 11, row.totalPalkaCm, {
      fill: { fgColor: { rgb: COLORS.tealLight } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: '0F766E' } },
      alignment: { horizontal: 'right', vertical: 'center' },
      border: BORDERS.tableCell,
      numFmt: '#,##0.0',
    });

    if (diffCm === null) {
      setCell(ws, r, 12, '-', { fill: { fgColor: { rgb: baseBg } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
    } else {
      setCell(ws, r, 12, diffCm, {
        fill: { fgColor: { rgb: diffCm < 0 ? COLORS.redLight : diffCm > 0 ? COLORS.skyLight : COLORS.emeraldLight } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: diffCm < 0 ? COLORS.redText : diffCm > 0 ? COLORS.skyPrimary : COLORS.emeraldText } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
        numFmt: '+#,##0.0;-#,##0.0;0.0',
      });
    }

    if (row.crossDayVar) {
      setCell(ws, r, 13, row.crossDayVar.diffCm, {
        fill: { fgColor: { rgb: row.crossDayVar.hasDiscrepancy ? COLORS.redLight : COLORS.emeraldLight } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: row.crossDayVar.hasDiscrepancy ? COLORS.redText : COLORS.emeraldText } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
        numFmt: '+#,##0.0;-#,##0.0;0.0',
      });
    } else {
      setCell(ws, r, 13, '-', { fill: { fgColor: { rgb: baseBg } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
    }

    setCell(
      ws,
      r,
      14,
      diffCm === null ? 'Tanggal Awal' : diffCm === 0 ? 'Tetap (0 cm)' : `${diffCm > 0 ? '+' : ''}${diffCm} cm`,
      { fill: { fgColor: { rgb: baseBg } }, font: { name: 'Calibri', sz: 9, color: { rgb: COLORS.textMuted } }, alignment: { horizontal: 'left', vertical: 'center' }, border: BORDERS.tableCell }
    );

    prevTotalCm = row.totalPalkaCm;
    r++;
  });

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r, c: maxCols } });
  ws['!merges'] = merges;
  ws['!cols'] = [
    { wch: 6 },  // No
    { wch: 14 }, // Tanggal
    { wch: 18 }, // Sesi Acuan
    { wch: 14 }, // PALKA-01
    { wch: 14 }, // PALKA-02
    { wch: 14 }, // PALKA-03
    { wch: 14 }, // PALKA-04
    { wch: 14 }, // PALKA-05
    { wch: 14 }, // PALKA-06
    { wch: 14 }, // PALKA-07
    { wch: 14 }, // PALKA-08
    { wch: 20 }, // Akumulasi Total
    { wch: 22 }, // Selisih Antar Tanggal
    { wch: 24 }, // Selisih START vs END Kemarin
    { wch: 36 }, // Keterangan
  ];

  return ws;
}

/**
 * Membangun Worksheet "Rincian Rumus Tiap Tangki" (Detail nilai per palka/tangki untuk semua sesi)
 */
function buildAllTankDetailsSheet(calculations = [], tanksList = []) {
  const ws = {};
  const merges = [];
  let r = 0;
  const maxCols = 14;

  // Banner Judul
  setCell(ws, r, 0, 'RINCIAN DETAIL NILAI PER PALKA / TANGKI & RUMUS PERHITUNGAN', {
    fill: { fgColor: { rgb: COLORS.navyDark } },
    font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: COLORS.white } },
    alignment: { horizontal: 'center', vertical: 'center' },
  });
  merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
  formatMergeRange(ws, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.navyDark } }, border: BORDERS.thin });
  r++;

  setCell(
    ws,
    r,
    0,
    `Detail pengukuran setiap palka/tangki dari ${calculations.length} sesi sounding lengkap dengan acuan Master Storage & substitusi rumus`,
    {
      fill: { fgColor: { rgb: COLORS.navyMedium } },
      font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: COLORS.skyText } },
      alignment: { horizontal: 'center', vertical: 'center' },
    }
  );
  merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
  formatMergeRange(ws, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.navyMedium } }, border: BORDERS.thin });
  r += 2;

  const headers = [
    { text: 'No', width: 6 },
    { text: 'Tanggal', width: 13 },
    { text: 'Waktu', width: 9 },
    { text: 'Tipe', width: 12 },
    { text: 'Shift', width: 9 },
    { text: 'Checker', width: 18 },
    { text: 'Kode Tangki', width: 14 },
    { text: 'Nama Tangki / Palka', width: 22 },
    { text: 'Metode Master', width: 20 },
    { text: 'Sounding (cm)', width: 15 },
    { text: 'Data Acuan Master Storage', width: 34 },
    { text: 'Laju (L/cm)', width: 13 },
    { text: 'Status Kesesuaian Master', width: 24 },
    { text: 'Rumus & Substitusi Angka', width: 52 },
    { text: 'Volume (Liter)', width: 18 },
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

  let rowNo = 1;
  let grandTotalVol = 0;
  const sortedCalcs = sortCalculationsChronologically(calculations);

  sortedCalcs.forEach((calc) => {
    const calcType = (calc.sounding_type || 'START').toUpperCase() === 'END' ? 'END' : 'START';
    const isStart = calcType === 'START';

    (calc.items || []).forEach((item) => {
      const matchedTank = tanksList.find(
        (t) =>
          String(t.id) === String(item.tank_id || item.tank) ||
          (item.tank_code && t.code && t.code.toUpperCase() === item.tank_code.toUpperCase())
      );

      const details = matchedTank
        ? storageService.getCalculationDetails(matchedTank, item.sounding_cm)
        : {
            cm: parseFloat(item.sounding_cm) || 0,
            volume: parseFloat(item.volume_liters) || 0,
            rate: parseFloat(item.liter_per_cm) || 0,
            rate_per_0_1_cm: 66.0,
            is_exact_match: true,
            is_fractional: false,
            calibration_type: 'LINEAR',
            method_label: 'Faktor Linear Konstan',
            master_reference: `1 cm = ${item.liter_per_cm || 0} L`,
            formula_substitution: `${item.sounding_cm} cm × ${item.liter_per_cm || 0} L/cm = ${Number(item.volume_liters || 0).toLocaleString('id-ID')} L`,
          };

      const isTable = details.calibration_type === 'TABLE';
      const isNoMatch = isTable && details.cm > 0 && !details.is_exact_match && !details.is_fractional;
      const isFractional = isTable && details.is_fractional;

      let statusText = 'LINEAR KONSTAN';
      let statusBg = COLORS.grayBg;
      let statusColor = COLORS.textMuted;
      if (isTable) {
        if (details.cm <= 0) {
          statusText = 'KOSONG (0 cm)';
        } else if (details.is_exact_match) {
          statusText = 'COCOK PERSIS MASTER';
          statusBg = COLORS.emeraldLight;
          statusColor = COLORS.emeraldText;
        } else if (isFractional) {
          statusText = `MASTER + FRAKSI (${details.rate_per_0_1_cm || 66} L/0.1cm)`;
          statusBg = COLORS.skyLight;
          statusColor = COLORS.skyPrimary;
        } else {
          statusText = 'TIDAK ADA DI MASTER (0 L)';
          statusBg = COLORS.redLight;
          statusColor = COLORS.redText;
        }
      }

      const bg = isNoMatch ? COLORS.redLight : (rowNo % 2 === 0 ? COLORS.grayBg : COLORS.white);
      const volVal = Number(details.volume || 0);
      grandTotalVol += volVal;

      setCell(ws, r, 0, rowNo, { fill: { fgColor: { rgb: bg } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
      setCell(ws, r, 1, calc.calculation_date || '-', { fill: { fgColor: { rgb: bg } }, font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
      setCell(ws, r, 2, calc.calculation_time || '-', { fill: { fgColor: { rgb: bg } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
      setCell(ws, r, 3, isStart ? 'START' : 'END', {
        fill: { fgColor: { rgb: isStart ? COLORS.emeraldLight : 'FEF3C7' } },
        font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: isStart ? COLORS.emeraldText : 'B45309' } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(ws, r, 4, `Shift ${calc.shift || 1}`, { fill: { fgColor: { rgb: bg } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
      setCell(ws, r, 5, calc.recorded_by || '-', { fill: { fgColor: { rgb: bg } }, alignment: { horizontal: 'left', vertical: 'center' }, border: BORDERS.tableCell });
      setCell(ws, r, 6, item.tank_code || matchedTank?.code || '-', {
        fill: { fgColor: { rgb: bg } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.skyPrimary } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(ws, r, 7, matchedTank?.name || item.tank_name || item.tank_code || '-', {
        fill: { fgColor: { rgb: bg } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(ws, r, 8, details.method_label || '-', {
        fill: { fgColor: { rgb: bg } },
        font: { name: 'Calibri', sz: 9, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(ws, r, 9, Number(details.cm || 0), {
        fill: { fgColor: { rgb: bg } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
        numFmt: '#,##0.0',
      });
      setCell(ws, r, 10, details.master_reference || '-', {
        fill: { fgColor: { rgb: bg } },
        font: { name: 'Calibri', sz: 9, color: { rgb: COLORS.textMuted } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(ws, r, 11, Number(details.rate || 0), {
        fill: { fgColor: { rgb: bg } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
        numFmt: '#,##0.00',
      });
      setCell(ws, r, 12, statusText, {
        fill: { fgColor: { rgb: statusBg } },
        font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: statusColor } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(ws, r, 13, details.formula_substitution || '-', {
        fill: { fgColor: { rgb: bg } },
        font: { name: 'Calibri', sz: 9, color: { rgb: isNoMatch ? COLORS.redText : COLORS.textDark } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(ws, r, 14, volVal, {
        fill: { fgColor: { rgb: isNoMatch ? COLORS.redLight : COLORS.emeraldLight } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: isNoMatch ? COLORS.redText : COLORS.emeraldText } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
        numFmt: '#,##0.00',
      });

      rowNo++;
      r++;
    });
  });

  // Baris Total
  setCell(ws, r, 0, 'TOTAL AKUMULASI VOLUME SELURUH ITEM TANGKI / PALKA', {
    fill: { fgColor: { rgb: COLORS.emeraldHeader } },
    font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
    alignment: { horizontal: 'right', vertical: 'center' },
    border: BORDERS.total,
  });
  merges.push({ s: { r, c: 0 }, e: { r, c: 13 } });
  formatMergeRange(ws, r, 0, r, 13, { fill: { fgColor: { rgb: COLORS.emeraldHeader } }, border: BORDERS.total });
  setCell(ws, r, 14, Math.round(grandTotalVol * 100) / 100, {
    fill: { fgColor: { rgb: COLORS.emeraldDark } },
    font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.white } },
    alignment: { horizontal: 'right', vertical: 'center' },
    border: BORDERS.total,
    numFmt: '#,##0.00',
  });
  r++;

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r, c: maxCols } });
  ws['!merges'] = merges;
  ws['!cols'] = headers.map((h) => ({ wch: h.width }));
  return ws;
}

/**
 * Membangun Worksheet "Referensi Master Storage" (Daftar Master Tangki & Palka)
 */
function buildMasterReferenceSheet(tanksList = []) {
  const wsMaster = {};
  const mergesMaster = [];
  let mr = 0;

  setCell(wsMaster, mr, 0, 'REFERENSI MASTER DATA STORAGE & KALIBRASI TANGKI', {
    fill: { fgColor: { rgb: COLORS.navyDark } },
    font: { name: 'Calibri', sz: 13, bold: true, color: { rgb: COLORS.white } },
    alignment: { horizontal: 'center', vertical: 'center' },
  });
  mergesMaster.push({ s: { r: mr, c: 0 }, e: { r: mr, c: 8 } });
  formatMergeRange(wsMaster, mr, 0, mr, 8, { fill: { fgColor: { rgb: COLORS.navyDark } }, border: BORDERS.thin });
  mr += 2;

  const masterHeaders = [
    { text: 'No', width: 6 },
    { text: 'Kode Tangki', width: 16 },
    { text: 'Nama Tangki / Palka', width: 26 },
    { text: 'Metode Kalibrasi', width: 22 },
    { text: 'Faktor Tera / Rate 0.1cm', width: 24 },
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

    const rateDisplay = isTable
      ? `${tank.rate_per_0_1_cm || 66} L / 0.1 cm`
      : `${Number(tank.liter_per_cm || 0)} L / cm`;

    setCell(wsMaster, mr, 0, idx + 1, { fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
    setCell(wsMaster, mr, 1, tank.code || '-', { fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } }, font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.skyPrimary } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
    setCell(wsMaster, mr, 2, tank.name || '-', { fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } }, alignment: { horizontal: 'left', vertical: 'center' }, border: BORDERS.tableCell });
    setCell(wsMaster, mr, 3, isTable ? 'Tabel Tera (Palka Kapal)' : 'Faktor Linear (Jetty)', { fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } }, font: { name: 'Calibri', sz: 10, bold: isTable, color: { rgb: isTable ? '6B21A8' : COLORS.textDark } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
    setCell(wsMaster, mr, 4, rateDisplay, { fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
    setCell(wsMaster, mr, 5, Number(tank.capacity_liters || 0), { fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } }, alignment: { horizontal: 'right', vertical: 'center' }, border: BORDERS.tableCell, numFmt: '#,##0' });
    setCell(wsMaster, mr, 6, tank.is_active ? 'Aktif' : 'Nonaktif', { fill: { fgColor: { rgb: tank.is_active ? COLORS.emeraldLight : COLORS.grayLabelBg } }, font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: tank.is_active ? COLORS.emeraldText : COLORS.textMuted } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
    setCell(wsMaster, mr, 7, rangeText, { fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } }, font: { name: 'Calibri', sz: 9, color: { rgb: COLORS.textDark } }, alignment: { horizontal: 'left', vertical: 'center' }, border: BORDERS.tableCell });
    setCell(wsMaster, mr, 8, tank.notes || '-', { fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } }, font: { name: 'Calibri', sz: 9, italic: !tank.notes, color: { rgb: COLORS.textMuted } }, alignment: { horizontal: 'left', vertical: 'center' }, border: BORDERS.tableCell });
    mr++;
  });

  wsMaster['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: mr, c: 8 } });
  wsMaster['!merges'] = mergesMaster;
  wsMaster['!cols'] = masterHeaders.map((h) => ({ wch: h.width }));
  return wsMaster;
}

export const excelExportService = {
  /**
   * Export 1 Sesi Sounding dengan Border Warna Judul, Span, Tipe START/END, Selisih END Kemarin vs START Hari Ini,
   * dan Verifikasi Persis Master Storage
   */
  exportSingleCalculation(calc, allTanks = [], allCalculations = []) {
    if (!calc) return;

    const tanksList = allTanks.length > 0 ? allTanks : storageService.getTanks();
    const calcsList = allCalculations.length > 0 ? allCalculations : storageService.getCalculations();
    const calcType = (calc.sounding_type || 'START').toUpperCase() === 'END' ? 'END' : 'START';
    const variance = storageService.getCrossDayVariance(calc, calcsList);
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

    // Baris Info 2B: Tipe Sounding (START/END) & Selisih vs END Kemarin
    setCell(ws, r, 0, 'Tipe Sounding', {
      fill: { fgColor: { rgb: COLORS.grayLabelBg } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'left', vertical: 'center' },
      border: BORDERS.thin,
    });
    const isStart = calcType === 'START';
    setCell(ws, r, 1, isStart ? 'START (Sebelum Penggunaan)' : 'END (Setelah Penggunaan)', {
      fill: { fgColor: { rgb: isStart ? COLORS.emeraldLight : 'FEF3C7' } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: isStart ? COLORS.emeraldText : 'B45309' } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    merges.push({ s: { r, c: 1 }, e: { r, c: 4 } });
    formatMergeRange(ws, r, 1, r, 4, {
      fill: { fgColor: { rgb: isStart ? COLORS.emeraldLight : 'FEF3C7' } },
      border: BORDERS.thin,
    });

    setCell(ws, r, 5, 'Selisih vs END Kemarin', {
      fill: { fgColor: { rgb: COLORS.grayLabelBg } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    let varText = isStart ? 'Belum ada data END kemarin' : 'Tipe END (Acuan untuk START besok)';
    let varBg = COLORS.white;
    let varColor = COLORS.textMuted;
    if (variance) {
      if (variance.hasDiscrepancy) {
        varText = `ADA SELISIH vs END ${variance.prevDate}: ${variance.diffLiters > 0 ? '+' : ''}${variance.diffLiters.toLocaleString('id-ID')} L (${variance.diffCm > 0 ? '+' : ''}${variance.diffCm} cm)`;
        varBg = COLORS.redLight;
        varColor = COLORS.redText;
      } else {
        varText = `SESUAI PERSIS dengan END ${variance.prevDate} (Selisih 0 L)`;
        varBg = COLORS.emeraldLight;
        varColor = COLORS.emeraldText;
      }
    }
    setCell(ws, r, 6, varText, {
      fill: { fgColor: { rgb: varBg } },
      font: { name: 'Calibri', sz: 10, bold: Boolean(variance), color: { rgb: varColor } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.thin,
    });
    merges.push({ s: { r, c: 6 }, e: { r, c: maxCols } });
    formatMergeRange(ws, r, 6, r, maxCols, { fill: { fgColor: { rgb: varBg } }, border: BORDERS.thin });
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

    // ==========================================
    // SHEET TAMBAHAN: SELISIH END KEMARIN VS START HARI INI (JIKA ADA)
    // ==========================================
    if (variance) {
      const wsVar = {};
      const mergesVar = [];
      let vr = 0;
      const vMaxCols = 7;

      setCell(
        wsVar,
        vr,
        0,
        `ANALISA SELISIH SOUNDING: END KEMARIN (${variance.prevDate}) VS START HARI INI (${calc.calculation_date})`,
        {
          fill: { fgColor: { rgb: variance.hasDiscrepancy ? '991B1B' : COLORS.emeraldDark } },
          font: { name: 'Calibri', sz: 13, bold: true, color: { rgb: COLORS.white } },
          alignment: { horizontal: 'center', vertical: 'center' },
        }
      );
      mergesVar.push({ s: { r: vr, c: 0 }, e: { r: vr, c: vMaxCols } });
      formatMergeRange(wsVar, vr, 0, vr, vMaxCols, {
        fill: { fgColor: { rgb: variance.hasDiscrepancy ? '991B1B' : COLORS.emeraldDark } },
        border: BORDERS.thin,
      });
      vr++;

      setCell(
        wsVar,
        vr,
        0,
        `END Kemarin (${variance.prevEnd.calculation_time || '-'}): ${variance.prevEndTotalLiters.toLocaleString('id-ID')} L  |  START Hari Ini (${calc.calculation_time || '-'}): ${variance.startTotalLiters.toLocaleString('id-ID')} L  |  Selisih Total: ${variance.diffLiters > 0 ? '+' : ''}${variance.diffLiters.toLocaleString('id-ID')} L`,
        {
          fill: { fgColor: { rgb: variance.hasDiscrepancy ? COLORS.redLight : COLORS.emeraldLight } },
          font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: variance.hasDiscrepancy ? COLORS.redText : COLORS.emeraldText } },
          alignment: { horizontal: 'center', vertical: 'center' },
        }
      );
      mergesVar.push({ s: { r: vr, c: 0 }, e: { r: vr, c: vMaxCols } });
      formatMergeRange(wsVar, vr, 0, vr, vMaxCols, {
        fill: { fgColor: { rgb: variance.hasDiscrepancy ? COLORS.redLight : COLORS.emeraldLight } },
        border: BORDERS.thin,
      });
      vr += 2;

      const vHeaders = [
        { text: 'No', width: 6 },
        { text: 'Kode Tangki / Palka', width: 18 },
        { text: `END ${variance.prevDate} (cm)`, width: 18 },
        { text: `END ${variance.prevDate} (L)`, width: 18 },
        { text: `START ${calc.calculation_date} (cm)`, width: 20 },
        { text: `START ${calc.calculation_date} (L)`, width: 20 },
        { text: 'Selisih (cm)', width: 14 },
        { text: 'Selisih Volume (L)', width: 20 },
      ];

      vHeaders.forEach((h, cIdx) => {
        setCell(wsVar, vr, cIdx, h.text, {
          fill: { fgColor: { rgb: COLORS.navyMedium } },
          font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
          alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
          border: BORDERS.header,
        });
      });
      vr++;

      variance.itemVariances.forEach((iv, idx) => {
        const bg = iv.isDifferent ? COLORS.redLight : (idx % 2 === 1 ? COLORS.grayBg : COLORS.white);
        setCell(wsVar, vr, 0, idx + 1, { fill: { fgColor: { rgb: bg } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
        setCell(wsVar, vr, 1, iv.tank_code, { fill: { fgColor: { rgb: bg } }, font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
        setCell(wsVar, vr, 2, iv.prevCm, { fill: { fgColor: { rgb: bg } }, alignment: { horizontal: 'right', vertical: 'center' }, border: BORDERS.tableCell });
        setCell(wsVar, vr, 3, iv.prevVol, { fill: { fgColor: { rgb: bg } }, alignment: { horizontal: 'right', vertical: 'center' }, border: BORDERS.tableCell });
        setCell(wsVar, vr, 4, iv.startCm, { fill: { fgColor: { rgb: bg } }, alignment: { horizontal: 'right', vertical: 'center' }, border: BORDERS.tableCell });
        setCell(wsVar, vr, 5, iv.startVol, { fill: { fgColor: { rgb: bg } }, alignment: { horizontal: 'right', vertical: 'center' }, border: BORDERS.tableCell });
        setCell(wsVar, vr, 6, iv.diffCm, {
          fill: { fgColor: { rgb: bg } },
          font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: iv.isDifferent ? COLORS.redText : COLORS.emeraldText } },
          alignment: { horizontal: 'right', vertical: 'center' },
          border: BORDERS.tableCell,
        });
        setCell(wsVar, vr, 7, iv.diffVol, {
          fill: { fgColor: { rgb: bg } },
          font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: iv.isDifferent ? COLORS.redText : COLORS.emeraldText } },
          alignment: { horizontal: 'right', vertical: 'center' },
          border: BORDERS.tableCell,
        });
        vr++;
      });

      // Baris Total Selisih
      setCell(wsVar, vr, 0, 'TOTAL SELISIH KESELURUHAN', {
        fill: { fgColor: { rgb: variance.hasDiscrepancy ? '991B1B' : COLORS.emeraldHeader } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.total,
      });
      mergesVar.push({ s: { r: vr, c: 0 }, e: { r: vr, c: 5 } });
      formatMergeRange(wsVar, vr, 0, vr, 5, {
        fill: { fgColor: { rgb: variance.hasDiscrepancy ? '991B1B' : COLORS.emeraldHeader } },
        border: BORDERS.total,
      });
      setCell(wsVar, vr, 6, variance.diffCm, {
        fill: { fgColor: { rgb: variance.hasDiscrepancy ? '7F1D1D' : COLORS.emeraldDark } },
        font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.white } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.total,
      });
      setCell(wsVar, vr, 7, variance.diffLiters, {
        fill: { fgColor: { rgb: variance.hasDiscrepancy ? '7F1D1D' : COLORS.emeraldDark } },
        font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.white } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.total,
      });
      vr++;

      wsVar['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: vr, c: vMaxCols } });
      wsVar['!merges'] = mergesVar;
      wsVar['!cols'] = vHeaders.map((h) => ({ wch: h.width }));
      XLSX.utils.book_append_sheet(wb, wsVar, 'Selisih END vs START');
    }

    // SHEET AGREGASI PER TANGGAL (PALKA-01 s/d PALKA-08)
    const aggSource = calcsList.some((c) => c.id === calc.id) ? calcsList : [calc, ...calcsList];
    const wsAgg = buildDailyPalkaAggregationSheet(aggSource, tanksList);
    XLSX.utils.book_append_sheet(wb, wsAgg, 'Agregasi Per Tanggal');

    // Trigger Download File Excel
    const safeDate = (calc.calculation_date || 'date').replace(/[^a-zA-Z0-9_-]/g, '-');
    const fileName = `VIMCS_Sounding_${safeDate}_${calcType}_Shift${calc.shift || 1}_${calc.id}.xlsx`;
    XLSX.writeFile(wb, fileName);
  },

  /**
   * Export Rekapitulasi Banyak Sesi Sounding dengan Border Warna Judul dan Span Lengkap
   */
  exportMultipleCalculations(calculations = [], allTanks = []) {
    if (!calculations || calculations.length === 0) return;

    const sortedCalculations = sortCalculationsChronologically(calculations);
    const tanksList = allTanks.length > 0 ? allTanks : storageService.getTanks();
    const wb = XLSX.utils.book_new();

    // ==========================================
    // SHEET 1: REKAPITULASI SESI SOUNDING
    // ==========================================
    const wsSummary = {};
    const mergesSummary = [];
    let r = 0;
    const maxCols = 12;

    // Title
    setCell(wsSummary, r, 0, 'REKAPITULASI RIWAYAT KALKULASI SOUNDING TANGKI JETTY & PALKA', {
      fill: { fgColor: { rgb: COLORS.navyDark } },
      font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'center', vertical: 'center' },
    });
    mergesSummary.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
    formatMergeRange(wsSummary, r, 0, r, maxCols, { fill: { fgColor: { rgb: COLORS.navyDark } }, border: BORDERS.thin });
    r++;

    setCell(wsSummary, r, 0, `Total Rekaman: ${calculations.length} sesi sounding • Dicetak: ${new Date().toLocaleString('id-ID')} • Termasuk Audit START/END & Selisih END Kemarin vs START Hari Ini`, {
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
      { text: 'Tipe Sounding', width: 16 },
      { text: 'Shift', width: 10 },
      { text: 'Petugas / Checker', width: 22 },
      { text: 'Ringkasan Pengukuran (cm & L)', width: 45 },
      { text: 'Total Tinggi (cm)', width: 18 },
      { text: 'Akumulasi Volume (L)', width: 22 },
      { text: 'Selisih vs END Kemarin (L)', width: 24 },
      { text: 'Status Sinkronisasi', width: 20 },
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
    const varianceList = [];
    const allStoredCalcs = storageService.getCalculations();
    const lookupCalcs = allStoredCalcs.length >= sortedCalculations.length ? allStoredCalcs : sortedCalculations;

    sortedCalculations.forEach((calc, idx) => {
      const isAlt = idx % 2 === 1;
      const totLit = Number(calc.total_liters || 0);
      grandLiters += totLit;

      const calcType = (calc.sounding_type || 'START').toUpperCase() === 'END' ? 'END' : 'START';
      const isStart = calcType === 'START';
      const variance = storageService.getCrossDayVariance(calc, lookupCalcs);
      if (variance) {
        varianceList.push(variance);
      }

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
      setCell(wsSummary, r, 4, isStart ? 'START (Sebelum)' : 'END (Setelah)', {
        fill: { fgColor: { rgb: isStart ? COLORS.emeraldLight : 'FEF3C7' } },
        font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: isStart ? COLORS.emeraldText : 'B45309' } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 5, `Shift ${calc.shift}`, {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.skyPrimary } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 6, calc.recorded_by || '-', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 7, calc.sounding_summary || '-', {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 9, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'left', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 8, Number(calc.total_sounding_cm || 0), {
        fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 9, totLit, {
        fill: { fgColor: { rgb: COLORS.emeraldLight } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.emeraldText } },
        alignment: { horizontal: 'right', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      // Kolom Selisih vs END Kemarin
      if (variance) {
        setCell(wsSummary, r, 10, variance.diffLiters, {
          fill: { fgColor: { rgb: variance.hasDiscrepancy ? COLORS.redLight : COLORS.emeraldLight } },
          font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: variance.hasDiscrepancy ? COLORS.redText : COLORS.emeraldText } },
          alignment: { horizontal: 'right', vertical: 'center' },
          border: BORDERS.tableCell,
        });
      } else {
        setCell(wsSummary, r, 10, '-', {
          fill: { fgColor: { rgb: isAlt ? COLORS.grayBg : COLORS.white } },
          font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textMuted } },
          alignment: { horizontal: 'center', vertical: 'center' },
          border: BORDERS.tableCell,
        });
      }

      const isSyn = calc.sync_status === 'synced';
      setCell(wsSummary, r, 11, isSyn ? 'Tersinkron' : 'Pending Sync', {
        fill: { fgColor: { rgb: isSyn ? COLORS.emeraldLight : 'FEF3C7' } },
        font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: isSyn ? COLORS.emeraldText : 'B45309' } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      setCell(wsSummary, r, 12, calc.notes || '-', {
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
    mergesSummary.push({ s: { r, c: 0 }, e: { r, c: 8 } });
    formatMergeRange(wsSummary, r, 0, r, 8, { fill: { fgColor: { rgb: COLORS.emeraldHeader } }, border: BORDERS.total });

    setCell(wsSummary, r, 9, grandLiters, {
      fill: { fgColor: { rgb: COLORS.emeraldDark } },
      font: { name: 'Calibri', sz: 12, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'right', vertical: 'center' },
      border: BORDERS.total,
    });

    setCell(wsSummary, r, 10, '', { fill: { fgColor: { rgb: COLORS.emeraldHeader } }, border: BORDERS.total });
    mergesSummary.push({ s: { r, c: 10 }, e: { r, c: 12 } });
    formatMergeRange(wsSummary, r, 10, r, 12, { fill: { fgColor: { rgb: COLORS.emeraldHeader } }, border: BORDERS.total });
    r++;

    wsSummary['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r, c: maxCols } });
    wsSummary['!merges'] = mergesSummary;
    wsSummary['!cols'] = summaryHeaders.map((h) => ({ wch: h.width }));

    XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap Riwayat Sounding');

    // ==========================================
    // SHEET 2: ANALISA SELISIH (END KEMARIN VS START HARI INI)
    // ==========================================
    const wsDiff = {};
    const mergesDiff = [];
    let dr = 0;
    const dMaxCols = 8;

    setCell(wsDiff, dr, 0, 'LAPORAN SELISIH SOUNDING: END KEMARIN VS START HARI INI', {
      fill: { fgColor: { rgb: COLORS.navyDark } },
      font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: COLORS.white } },
      alignment: { horizontal: 'center', vertical: 'center' },
    });
    mergesDiff.push({ s: { r: dr, c: 0 }, e: { r: dr, c: dMaxCols } });
    formatMergeRange(wsDiff, dr, 0, dr, dMaxCols, { fill: { fgColor: { rgb: COLORS.navyDark } }, border: BORDERS.thin });
    dr++;

    setCell(
      wsDiff,
      dr,
      0,
      'Membandingkan hasil Sounding END tanggal kemarin (setelah penggunaan) dengan Sounding START hari ini (sebelum penggunaan)',
      {
        fill: { fgColor: { rgb: COLORS.navyMedium } },
        font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: COLORS.skyText } },
        alignment: { horizontal: 'center', vertical: 'center' },
      }
    );
    mergesDiff.push({ s: { r: dr, c: 0 }, e: { r: dr, c: dMaxCols } });
    formatMergeRange(wsDiff, dr, 0, dr, dMaxCols, { fill: { fgColor: { rgb: COLORS.navyMedium } }, border: BORDERS.thin });
    dr += 2;

    const diffHeaders = [
      { text: 'No', width: 6 },
      { text: 'Tanggal END Kemarin', width: 18 },
      { text: 'Volume END Kemarin (L)', width: 22 },
      { text: 'Tanggal START Hari Ini', width: 20 },
      { text: 'Volume START Hari Ini (L)', width: 22 },
      { text: 'Selisih Tinggi (cm)', width: 18 },
      { text: 'Selisih Volume (L)', width: 20 },
      { text: 'Status Audit', width: 18 },
      { text: 'Rincian Tangki yang Berbeda', width: 45 },
    ];

    diffHeaders.forEach((h, cIdx) => {
      setCell(wsDiff, dr, cIdx, h.text, {
        fill: { fgColor: { rgb: COLORS.navyMedium } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.white } },
        alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
        border: BORDERS.header,
      });
    });
    dr++;

    if (varianceList.length === 0) {
      setCell(wsDiff, dr, 0, 'Belum ditemukan pasangan data END kemarin dan START hari ini pada daftar rekaman yang diekspor.', {
        fill: { fgColor: { rgb: COLORS.grayBg } },
        font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: COLORS.textMuted } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });
      mergesDiff.push({ s: { r: dr, c: 0 }, e: { r: dr, c: dMaxCols } });
      formatMergeRange(wsDiff, dr, 0, dr, dMaxCols, { fill: { fgColor: { rgb: COLORS.grayBg } }, border: BORDERS.tableCell });
      dr++;
    } else {
      varianceList.forEach((v, idx) => {
        const bg = v.hasDiscrepancy ? COLORS.redLight : (idx % 2 === 1 ? COLORS.grayBg : COLORS.white);
        const diffTanksSummary = v.itemVariances
          .filter((iv) => iv.isDifferent)
          .map((iv) => `${iv.tank_code}: ${iv.diffCm > 0 ? '+' : ''}${iv.diffCm}cm (${iv.diffVol > 0 ? '+' : ''}${iv.diffVol.toLocaleString('id-ID')} L)`)
          .join(' | ');

        setCell(wsDiff, dr, 0, idx + 1, { fill: { fgColor: { rgb: bg } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
        setCell(wsDiff, dr, 1, `${v.prevDate} (${v.prevEnd.calculation_time || '-'})`, { fill: { fgColor: { rgb: bg } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
        setCell(wsDiff, dr, 2, v.prevEndTotalLiters, { fill: { fgColor: { rgb: bg } }, alignment: { horizontal: 'right', vertical: 'center' }, border: BORDERS.tableCell });
        setCell(wsDiff, dr, 3, `${v.startCalc.calculation_date} (${v.startCalc.calculation_time || '-'})`, { fill: { fgColor: { rgb: bg } }, font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } }, alignment: { horizontal: 'center', vertical: 'center' }, border: BORDERS.tableCell });
        setCell(wsDiff, dr, 4, v.startTotalLiters, { fill: { fgColor: { rgb: bg } }, alignment: { horizontal: 'right', vertical: 'center' }, border: BORDERS.tableCell });
        setCell(wsDiff, dr, 5, v.diffCm, {
          fill: { fgColor: { rgb: bg } },
          font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: v.hasDiscrepancy ? COLORS.redText : COLORS.emeraldText } },
          alignment: { horizontal: 'right', vertical: 'center' },
          border: BORDERS.tableCell,
        });
        setCell(wsDiff, dr, 6, v.diffLiters, {
          fill: { fgColor: { rgb: bg } },
          font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: v.hasDiscrepancy ? COLORS.redText : COLORS.emeraldText } },
          alignment: { horizontal: 'right', vertical: 'center' },
          border: BORDERS.tableCell,
        });
        setCell(wsDiff, dr, 7, v.hasDiscrepancy ? 'ADA SELISIH' : 'SESUAI (0 L)', {
          fill: { fgColor: { rgb: v.hasDiscrepancy ? COLORS.redLight : COLORS.emeraldLight } },
          font: { name: 'Calibri', sz: 9, bold: true, color: { rgb: v.hasDiscrepancy ? COLORS.redText : COLORS.emeraldText } },
          alignment: { horizontal: 'center', vertical: 'center' },
          border: BORDERS.tableCell,
        });
        setCell(wsDiff, dr, 8, diffTanksSummary || 'Semua tangki sesuai persis (0 L)', {
          fill: { fgColor: { rgb: bg } },
          font: { name: 'Calibri', sz: 9, color: { rgb: v.hasDiscrepancy ? COLORS.redText : COLORS.textMuted } },
          alignment: { horizontal: 'left', vertical: 'center' },
          border: BORDERS.tableCell,
        });
        dr++;
      });
    }

    wsDiff['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: dr, c: dMaxCols } });
    wsDiff['!merges'] = mergesDiff;
    wsDiff['!cols'] = diffHeaders.map((h) => ({ wch: h.width }));

    XLSX.utils.book_append_sheet(wb, wsDiff, 'Selisih END vs START');

    // ==========================================
    // SHEET 3: AGREGASI PER TANGGAL (PALKA-01 s/d PALKA-08)
    // ==========================================
    const wsAgg = buildDailyPalkaAggregationSheet(calculations, tanksList);
    XLSX.utils.book_append_sheet(wb, wsAgg, 'Agregasi Per Tanggal');

    // ==========================================
    // SHEET 4: RINCIAN RUMUS TIAP TANGKI / PALKA (DETAIL PER SESI)
    // ==========================================
    const wsAllDetails = buildAllTankDetailsSheet(calculations, tanksList);
    XLSX.utils.book_append_sheet(wb, wsAllDetails, 'Rincian Rumus Tiap Tangki');

    // ==========================================
    // SHEET 5: REFERENSI MASTER STORAGE
    // ==========================================
    const wsMasterRef = buildMasterReferenceSheet(tanksList);
    XLSX.utils.book_append_sheet(wb, wsMasterRef, 'Referensi Master Storage');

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
