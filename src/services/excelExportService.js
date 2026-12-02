/**
 * VIMCS Offline Excel Export Service
 * Menghasilkan file Excel (.xlsx) 1 sheet dengan format tabel per tanggal:
 * Tanggal | [Tiap Tangki: Sounding Awal (cm, qty (L)), Sounding Akhir (cm, qty (L)), Selisih (L)] | TOTAL (Sounding Awal, Sounding Akhir)
 */

import * as XLSXStyle from 'xlsx-js-style';
import { storageService } from './storageService.js';

const XLSX = XLSXStyle.default || XLSXStyle;

// ==========================================
// PALET WARNA & DEFINISI STYLE EXCEL
// ==========================================
const COLORS = {
  navyDark: '0F172A',
  navyMedium: '1E293B',
  skyPrimary: '0284C7',
  emeraldHeader: '047857',
  emeraldDark: '065F46',
  emeraldLight: 'ECFDF5',
  emeraldText: '047857',
  totalHeaderBg: 'E2EFDA',
  totalHeaderText: '14532D',
  dateHeaderBg: 'DC2626',
  redLight: 'FEF2F2',
  redText: 'DC2626',
  grayBorder: '94A3B8',
  grayBorderLight: 'CBD5E1',
  grayBg: 'F8FAFC',
  grayLabelBg: 'F1F5F9',
  textDark: '0F172A',
  textMuted: '64748B',
  white: 'FFFFFF',
};

// Warna pastel bergantian untuk setiap grup header tangki agar mudah dibedakan
const TANK_HEADER_PALETTE = [
  { bg: 'D9E1F2', subBg: 'EDF2FA', text: '1E3A8A' }, // Soft Blue
  { bg: 'FCE4D6', subBg: 'FEF3EC', text: '9A3412' }, // Soft Peach
  { bg: 'FFF2CC', subBg: 'FFFBEB', text: '854D0E' }, // Soft Yellow
  { bg: 'E9D5FF', subBg: 'F5F3FF', text: '581C87' }, // Soft Purple
  { bg: 'CFFAFE', subBg: 'ECFEFF', text: '155E75' }, // Soft Cyan
  { bg: 'FFE4E6', subBg: 'FFF1F2', text: '9F1239' }, // Soft Rose
  { bg: 'E0E7FF', subBg: 'EEF2FF', text: '3730A3' }, // Soft Indigo
  { bg: 'FEF3C7', subBg: 'FFFBEB', text: '92400E' }, // Soft Amber
];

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
    top: { style: 'thin', color: { rgb: COLORS.grayBorder } },
    bottom: { style: 'thin', color: { rgb: COLORS.grayBorder } },
    left: { style: 'thin', color: { rgb: COLORS.grayBorder } },
    right: { style: 'thin', color: { rgb: COLORS.grayBorder } },
  },
};

function setCell(ws, row, col, val, style = null) {
  const addr = XLSX.utils.encode_cell({ r: row, c: col });
  ws[addr] = {
    v: val,
    t: typeof val === 'number' ? 'n' : 's',
    ...(style ? { s: style } : {}),
  };
}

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

function formatDateDDMMYYYY(dateStr) {
  if (!dateStr) return '-';
  const match = String(dateStr).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return String(dateStr);
}

function round2(num) {
  return Math.round((Number(num) || 0) * 100) / 100;
}

function getQtyNumFmt(val) {
  return Number.isInteger(val) ? '#,##0' : '#,##0.00';
}

/**
 * Menentukan daftar tangki secara dinamis sesuai master data & data transaksi,
 * mempertahankan urutan display_order agar jumlah tangki selalu sama seperti di data.
 */
function resolveTanksForExport(calculations = [], tanksList = []) {
  const sortedMaster = [...(tanksList || [])].sort(
    (a, b) => (Number(a?.display_order) || 0) - (Number(b?.display_order) || 0)
  );
  const activeMaster = sortedMaster.filter((t) => t?.is_active !== false);
  const baseTanks = activeMaster.length > 0 ? activeMaster : sortedMaster;

  const result = [];
  const seenKeys = new Set();

  const makeKey = (tank) => {
    if (tank?.code) return `CODE:${String(tank.code).toUpperCase().trim()}`;
    if (tank?.id != null) return `ID:${String(tank.id)}`;
    return `NAME:${String(tank?.name || '').toUpperCase().trim()}`;
  };

  baseTanks.forEach((tank) => {
    const key = makeKey(tank);
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      result.push(tank);
    }
  });

  // Pastikan tangki yang ada di transaksi juga ikut jika belum masuk daftar aktif
  (calculations || []).forEach((calc) => {
    (calc?.items || []).forEach((item) => {
      const matched = sortedMaster.find(
        (t) =>
          (item.tank_id != null && String(t.id) === String(item.tank_id)) ||
          (item.tank != null && String(t.id) === String(item.tank)) ||
          (item.tank_code && t.code && String(t.code).toUpperCase().trim() === String(item.tank_code).toUpperCase().trim())
      );

      const candidate = matched || {
        id: item.tank_id ?? item.tank ?? item.tank_code,
        code: item.tank_code || `TK-${item.tank_id ?? item.tank ?? 'X'}`,
        name: item.tank_name || item.tank_code || `Tangki ${item.tank_id ?? item.tank ?? ''}`.trim(),
      };

      const key = makeKey(candidate);
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        result.push(candidate);
      }
    });
  });

  return result;
}

function findTankItem(calc, tank) {
  if (!calc || !Array.isArray(calc.items)) return null;
  const tankCodeUpper = tank?.code ? String(tank.code).toUpperCase().trim() : '';
  const tankIdStr = tank?.id != null ? String(tank.id) : '';

  return (
    calc.items.find((item) => {
      const itemIdStr = item?.tank_id != null ? String(item.tank_id) : item?.tank != null ? String(item.tank) : '';
      const itemCodeUpper = item?.tank_code ? String(item.tank_code).toUpperCase().trim() : '';
      if (tankCodeUpper && itemCodeUpper && tankCodeUpper === itemCodeUpper) return true;
      if (tankIdStr && itemIdStr && tankIdStr === itemIdStr) return true;
      return false;
    }) || null
  );
}

function resolveItemCmAndQty(item, tank) {
  if (!item) return { cm: 0, qty: 0 };
  const cm = round2(parseFloat(item.sounding_cm) || 0);
  let qty = Number(item.volume_liters);
  if (isNaN(qty)) {
    qty = tank ? storageService.calculateTankVolume(tank, cm) : 0;
  }
  return { cm, qty: round2(qty) };
}

/**
 * Membangun 1 Worksheet tunggal sesuai format:
 * Judul di atas tabel, lalu tabel 3 baris header:
 * tanggal | Tangki X (sounding awal: cm, qty (L) | sounding akhir: cm, qty (L) | selisih (L)) ... | TOTAL (sounding awal, sounding akhir)
 */
function buildSingleSheetSoundingReport(calculations = [], tanksList = [], titleText = 'LAPORAN HASIL SOUNDING TANGKI') {
  const ws = {};
  const merges = [];
  const rowsMeta = [];

  const tanks = resolveTanksForExport(calculations, tanksList);
  const totalCol = 1 + tanks.length * 5;
  const maxCols = totalCol + 1;

  // ==========================================
  // BARIS 0: JUDUL DI ATAS TABEL
  // ==========================================
  let r = 0;
  setCell(ws, r, 0, titleText, {
    fill: { fgColor: { rgb: COLORS.navyDark } },
    font: { name: 'Calibri', sz: 14, bold: true, color: { rgb: COLORS.white } },
    alignment: { horizontal: 'center', vertical: 'center' },
  });
  merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
  formatMergeRange(ws, r, 0, r, maxCols, {
    fill: { fgColor: { rgb: COLORS.navyDark } },
    border: BORDERS.thin,
  });
  rowsMeta[r] = { hpt: 28 };
  r++;

  // Baris 1: Spasi kosong antara judul dan tabel
  rowsMeta[r] = { hpt: 10 };
  r++;

  // ==========================================
  // HEADER TABEL (3 BARIS)
  // ==========================================
  const hRow1 = r;
  const hRow2 = r + 1;
  const hRow3 = r + 2;
  rowsMeta[hRow1] = { hpt: 24 };
  rowsMeta[hRow2] = { hpt: 22 };
  rowsMeta[hRow3] = { hpt: 20 };

  // Kolom 0: tanggal (merge 3 baris)
  setCell(ws, hRow1, 0, 'tanggal', {
    fill: { fgColor: { rgb: COLORS.dateHeaderBg } },
    font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.white } },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: BORDERS.header,
  });
  merges.push({ s: { r: hRow1, c: 0 }, e: { r: hRow3, c: 0 } });
  formatMergeRange(ws, hRow1, 0, hRow3, 0, {
    fill: { fgColor: { rgb: COLORS.dateHeaderBg } },
    border: BORDERS.header,
  });

  // Grup Header Tiap Tangki (5 kolom per tangki)
  tanks.forEach((tank, idx) => {
    const baseCol = 1 + idx * 5;
    const palette = TANK_HEADER_PALETTE[idx % TANK_HEADER_PALETTE.length];
    const tankLabel = tank.name || tank.code || `Tangki ${idx + 1}`;

    // Baris 1: Nama Tangki (merge 5 kolom)
    setCell(ws, hRow1, baseCol, tankLabel, {
      fill: { fgColor: { rgb: palette.bg } },
      font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: palette.text } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.header,
    });
    merges.push({ s: { r: hRow1, c: baseCol }, e: { r: hRow1, c: baseCol + 4 } });
    formatMergeRange(ws, hRow1, baseCol, hRow1, baseCol + 4, {
      fill: { fgColor: { rgb: palette.bg } },
      border: BORDERS.header,
    });

    // Baris 2: sounding awal (merge 2 kolom)
    setCell(ws, hRow2, baseCol, 'sounding awal', {
      fill: { fgColor: { rgb: COLORS.white } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.header,
    });
    merges.push({ s: { r: hRow2, c: baseCol }, e: { r: hRow2, c: baseCol + 1 } });
    formatMergeRange(ws, hRow2, baseCol, hRow2, baseCol + 1, {
      fill: { fgColor: { rgb: COLORS.white } },
      border: BORDERS.header,
    });

    // Baris 2: sounding akhir (merge 2 kolom)
    setCell(ws, hRow2, baseCol + 2, 'sounding akhir', {
      fill: { fgColor: { rgb: COLORS.white } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.header,
    });
    merges.push({ s: { r: hRow2, c: baseCol + 2 }, e: { r: hRow2, c: baseCol + 3 } });
    formatMergeRange(ws, hRow2, baseCol + 2, hRow2, baseCol + 3, {
      fill: { fgColor: { rgb: COLORS.white } },
      border: BORDERS.header,
    });

    // Baris 2-3: selisih (L) (merge 2 baris)
    setCell(ws, hRow2, baseCol + 4, 'selisih (L)', {
      fill: { fgColor: { rgb: palette.subBg } },
      font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
      alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
      border: BORDERS.header,
    });
    merges.push({ s: { r: hRow2, c: baseCol + 4 }, e: { r: hRow3, c: baseCol + 4 } });
    formatMergeRange(ws, hRow2, baseCol + 4, hRow3, baseCol + 4, {
      fill: { fgColor: { rgb: palette.subBg } },
      border: BORDERS.header,
    });

    // Baris 3: cm & qty (L)
    const subCols = [
      { offset: 0, text: 'cm' },
      { offset: 1, text: 'qty (L)' },
      { offset: 2, text: 'cm' },
      { offset: 3, text: 'qty (L)' },
    ];
    subCols.forEach((sc) => {
      setCell(ws, hRow3, baseCol + sc.offset, sc.text, {
        fill: { fgColor: { rgb: COLORS.grayBg } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.header,
      });
    });
  });

  // Grup Header TOTAL (2 kolom terakhir)
  setCell(ws, hRow1, totalCol, 'TOTAL', {
    fill: { fgColor: { rgb: COLORS.totalHeaderBg } },
    font: { name: 'Calibri', sz: 11, bold: true, color: { rgb: COLORS.totalHeaderText } },
    alignment: { horizontal: 'center', vertical: 'center' },
    border: BORDERS.header,
  });
  merges.push({ s: { r: hRow1, c: totalCol }, e: { r: hRow1, c: totalCol + 1 } });
  formatMergeRange(ws, hRow1, totalCol, hRow1, totalCol + 1, {
    fill: { fgColor: { rgb: COLORS.totalHeaderBg } },
    border: BORDERS.header,
  });

  // TOTAL -> sounding awal (merge baris 2-3)
  setCell(ws, hRow2, totalCol, 'sounding awal', {
    fill: { fgColor: { rgb: COLORS.white } },
    font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.totalHeaderText } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border: BORDERS.header,
  });
  merges.push({ s: { r: hRow2, c: totalCol }, e: { r: hRow3, c: totalCol } });
  formatMergeRange(ws, hRow2, totalCol, hRow3, totalCol, {
    fill: { fgColor: { rgb: COLORS.white } },
    border: BORDERS.header,
  });

  // TOTAL -> sounding akhir (merge baris 2-3)
  setCell(ws, hRow2, totalCol + 1, 'sounding akhir', {
    fill: { fgColor: { rgb: COLORS.white } },
    font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.totalHeaderText } },
    alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
    border: BORDERS.header,
  });
  merges.push({ s: { r: hRow2, c: totalCol + 1 }, e: { r: hRow3, c: totalCol + 1 } });
  formatMergeRange(ws, hRow2, totalCol + 1, hRow3, totalCol + 1, {
    fill: { fgColor: { rgb: COLORS.white } },
    border: BORDERS.header,
  });

  r = hRow3 + 1;

  // ==========================================
  // KELOMPOKKAN DATA PER TANGGAL (1 BARIS = 1 TANGGAL)
  // ==========================================
  const byDate = new Map();
  (calculations || []).forEach((calc) => {
    const d = calc?.calculation_date || '-';
    if (!byDate.has(d)) byDate.set(d, []);
    byDate.get(d).push(calc);
  });

  const sortedDates = Array.from(byDate.keys()).sort((a, b) => String(a).localeCompare(String(b)));

  const sortAsc = (arr) =>
    [...arr].sort((a, b) => {
      const tCmp = String(a?.calculation_time || '').localeCompare(String(b?.calculation_time || ''));
      if (tCmp !== 0) return tCmp;
      if ((Number(a?.shift) || 0) !== (Number(b?.shift) || 0)) {
        return (Number(a?.shift) || 0) - (Number(b?.shift) || 0);
      }
      return String(a?.created_at || '').localeCompare(String(b?.created_at || ''));
    });

  const sortDesc = (arr) =>
    [...arr].sort((a, b) => {
      const tCmp = String(b?.calculation_time || '').localeCompare(String(a?.calculation_time || ''));
      if (tCmp !== 0) return tCmp;
      if ((Number(b?.shift) || 0) !== (Number(a?.shift) || 0)) {
        return (Number(b?.shift) || 0) - (Number(a?.shift) || 0);
      }
      return String(b?.created_at || '').localeCompare(String(a?.created_at || ''));
    });

  if (sortedDates.length === 0) {
    setCell(ws, r, 0, 'Belum ada data sounding.', {
      fill: { fgColor: { rgb: COLORS.grayBg } },
      font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: COLORS.textMuted } },
      alignment: { horizontal: 'center', vertical: 'center' },
      border: BORDERS.tableCell,
    });
    merges.push({ s: { r, c: 0 }, e: { r, c: maxCols } });
    formatMergeRange(ws, r, 0, r, maxCols, {
      fill: { fgColor: { rgb: COLORS.grayBg } },
      border: BORDERS.tableCell,
    });
    rowsMeta[r] = { hpt: 22 };
    r++;
  } else {
    sortedDates.forEach((dateStr, rowIdx) => {
      const recs = byDate.get(dateStr) || [];
      const startRecs = sortAsc(recs.filter((c) => (c?.sounding_type || 'START').toUpperCase() === 'START'));
      const endRecs = sortDesc(recs.filter((c) => (c?.sounding_type || 'START').toUpperCase() === 'END'));

      const startRec = startRecs[0] || null;
      const endRec = endRecs[0] || null;

      const rowBg = rowIdx % 2 === 1 ? COLORS.grayBg : COLORS.white;
      rowsMeta[r] = { hpt: 20 };

      // Kolom 0: Tanggal (DD/MM/YYYY)
      setCell(ws, r, 0, formatDateDDMMYYYY(dateStr), {
        fill: { fgColor: { rgb: rowBg } },
        font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.textDark } },
        alignment: { horizontal: 'center', vertical: 'center' },
        border: BORDERS.tableCell,
      });

      let totalAwalQty = 0;
      let totalAkhirQty = 0;

      tanks.forEach((tank, tIdx) => {
        const baseCol = 1 + tIdx * 5;
        const startItem = findTankItem(startRec, tank);
        const endItem = findTankItem(endRec, tank);

        const awal = startRec ? resolveItemCmAndQty(startItem, tank) : null;
        const akhir = endRec ? resolveItemCmAndQty(endItem, tank) : null;

        if (awal) totalAwalQty += awal.qty;
        if (akhir) totalAkhirQty += akhir.qty;

        // Sounding Awal: cm & qty (L)
        if (awal) {
          setCell(ws, r, baseCol, awal.cm, {
            fill: { fgColor: { rgb: rowBg } },
            font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textDark } },
            alignment: { horizontal: 'center', vertical: 'center' },
            border: BORDERS.tableCell,
            numFmt: '#,##0.0',
          });
          setCell(ws, r, baseCol + 1, awal.qty, {
            fill: { fgColor: { rgb: rowBg } },
            font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textDark } },
            alignment: { horizontal: 'right', vertical: 'center' },
            border: BORDERS.tableCell,
            numFmt: getQtyNumFmt(awal.qty),
          });
        } else {
          setCell(ws, r, baseCol, '-', {
            fill: { fgColor: { rgb: rowBg } },
            font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textMuted } },
            alignment: { horizontal: 'center', vertical: 'center' },
            border: BORDERS.tableCell,
          });
          setCell(ws, r, baseCol + 1, '-', {
            fill: { fgColor: { rgb: rowBg } },
            font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textMuted } },
            alignment: { horizontal: 'center', vertical: 'center' },
            border: BORDERS.tableCell,
          });
        }

        // Sounding Akhir: cm & qty (L)
        if (akhir) {
          setCell(ws, r, baseCol + 2, akhir.cm, {
            fill: { fgColor: { rgb: rowBg } },
            font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textDark } },
            alignment: { horizontal: 'center', vertical: 'center' },
            border: BORDERS.tableCell,
            numFmt: '#,##0.0',
          });
          setCell(ws, r, baseCol + 3, akhir.qty, {
            fill: { fgColor: { rgb: rowBg } },
            font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textDark } },
            alignment: { horizontal: 'right', vertical: 'center' },
            border: BORDERS.tableCell,
            numFmt: getQtyNumFmt(akhir.qty),
          });
        } else {
          setCell(ws, r, baseCol + 2, '-', {
            fill: { fgColor: { rgb: rowBg } },
            font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textMuted } },
            alignment: { horizontal: 'center', vertical: 'center' },
            border: BORDERS.tableCell,
          });
          setCell(ws, r, baseCol + 3, '-', {
            fill: { fgColor: { rgb: rowBg } },
            font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textMuted } },
            alignment: { horizontal: 'center', vertical: 'center' },
            border: BORDERS.tableCell,
          });
        }

        // Selisih (L) = sounding akhir qty - sounding awal qty
        if (awal && akhir) {
          const selisih = round2(akhir.qty - awal.qty);
          setCell(ws, r, baseCol + 4, selisih, {
            fill: { fgColor: { rgb: rowBg } },
            font: {
              name: 'Calibri',
              sz: 10,
              bold: true,
              color: { rgb: selisih < 0 ? COLORS.redText : COLORS.textDark },
            },
            alignment: { horizontal: 'right', vertical: 'center' },
            border: BORDERS.tableCell,
            numFmt: getQtyNumFmt(selisih),
          });
        } else {
          setCell(ws, r, baseCol + 4, '-', {
            fill: { fgColor: { rgb: rowBg } },
            font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textMuted } },
            alignment: { horizontal: 'center', vertical: 'center' },
            border: BORDERS.tableCell,
          });
        }
      });

      // TOTAL: sounding awal & sounding akhir
      totalAwalQty = round2(totalAwalQty);
      totalAkhirQty = round2(totalAkhirQty);

      if (startRec) {
        setCell(ws, r, totalCol, totalAwalQty, {
          fill: { fgColor: { rgb: COLORS.emeraldLight } },
          font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.totalHeaderText } },
          alignment: { horizontal: 'right', vertical: 'center' },
          border: BORDERS.tableCell,
          numFmt: getQtyNumFmt(totalAwalQty),
        });
      } else {
        setCell(ws, r, totalCol, '-', {
          fill: { fgColor: { rgb: COLORS.emeraldLight } },
          font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textMuted } },
          alignment: { horizontal: 'center', vertical: 'center' },
          border: BORDERS.tableCell,
        });
      }

      if (endRec) {
        setCell(ws, r, totalCol + 1, totalAkhirQty, {
          fill: { fgColor: { rgb: COLORS.emeraldLight } },
          font: { name: 'Calibri', sz: 10, bold: true, color: { rgb: COLORS.totalHeaderText } },
          alignment: { horizontal: 'right', vertical: 'center' },
          border: BORDERS.tableCell,
          numFmt: getQtyNumFmt(totalAkhirQty),
        });
      } else {
        setCell(ws, r, totalCol + 1, '-', {
          fill: { fgColor: { rgb: COLORS.emeraldLight } },
          font: { name: 'Calibri', sz: 10, color: { rgb: COLORS.textMuted } },
          alignment: { horizontal: 'center', vertical: 'center' },
          border: BORDERS.tableCell,
        });
      }

      r++;
    });
  }

  // Lebar kolom dinamis
  const cols = [{ wch: 14 }]; // tanggal
  tanks.forEach(() => {
    cols.push({ wch: 9 });  // cm
    cols.push({ wch: 13 }); // qty (L)
    cols.push({ wch: 9 });  // cm
    cols.push({ wch: 13 }); // qty (L)
    cols.push({ wch: 13 }); // selisih (L)
  });
  cols.push({ wch: 16 }); // TOTAL sounding awal
  cols.push({ wch: 16 }); // TOTAL sounding akhir

  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(r - 1, hRow3), c: maxCols } });
  ws['!merges'] = merges;
  ws['!cols'] = cols;
  ws['!rows'] = rowsMeta;

  return ws;
}

export const excelExportService = {
  /**
   * Export 1 Tanggal / Sesi Sounding dalam format 1 sheet tunggal.
   * Jika ada pasangan START & END pada tanggal yang sama di allCalculations, keduanya digabungkan pada baris tanggal tersebut.
   */
  exportSingleCalculation(calc, allTanks = [], allCalculations = []) {
    if (!calc) return;

    const tanksList = allTanks.length > 0 ? allTanks : storageService.getTanks();
    const calcsList = allCalculations.length > 0 ? allCalculations : storageService.getCalculations();

    // Kumpulkan semua rekaman pada tanggal yang sama agar sounding awal & akhir tampil berpasangan
    const sameDateCalcs = calcsList.filter(
      (c) => c?.calculation_date === calc.calculation_date && c?.id !== calc.id
    );
    const exportSource = [...sameDateCalcs, calc];

    const wb = XLSX.utils.book_new();
    const title = `LAPORAN SOUNDING TANGKI (${formatDateDDMMYYYY(calc.calculation_date)})`;
    const ws = buildSingleSheetSoundingReport(exportSource, tanksList, title);
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Sounding');

    const safeDate = (calc.calculation_date || 'date').replace(/[^a-zA-Z0-9_-]/g, '-');
    const fileName = `VIMCS_Sounding_${safeDate}.xlsx`;
    XLSX.writeFile(wb, fileName);
  },

  /**
   * Export Rekapitulasi Banyak Sesi Sounding dalam format 1 sheet tunggal (1 baris per tanggal).
   */
  exportMultipleCalculations(calculations = [], allTanks = []) {
    if (!calculations || calculations.length === 0) return;

    const tanksList = allTanks.length > 0 ? allTanks : storageService.getTanks();
    const wb = XLSX.utils.book_new();
    const ws = buildSingleSheetSoundingReport(calculations, tanksList, 'LAPORAN REKAPITULASI SOUNDING TANGKI');
    XLSX.utils.book_append_sheet(wb, ws, 'Rekap Sounding');

    const fileName = `VIMCS_Rekap_Sounding_${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(wb, fileName);
  },

  /**
   * Export Master Data Storage ke Excel (1 sheet)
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
      font: { name: 'Calibri', sz: 10, italic: true, color: { rgb: '38BDF8' } },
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
