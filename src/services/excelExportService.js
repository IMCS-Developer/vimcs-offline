/**
 * VIMCS Offline Excel Export Service
 * Menghasilkan file Excel (.xlsx) rapi, terstruktur dan profesional untuk:
 * 1. Laporan detail 1 sesi sounding beserta rumus perhitungan matematis per cm berdasarkan master data storage.
 * 2. Laporan rekapitulasi banyak sesi sounding dengan audit trail lengkap.
 */

import * as XLSX from 'xlsx';
import { storageService } from './storageService.js';

export const excelExportService = {
  /**
   * Export 1 sesi kalkulasi sounding dengan detail rumus perhitungan per tangki
   */
  exportSingleCalculation(calc, allTanks = []) {
    if (!calc) return;

    const tanksList = allTanks.length > 0 ? allTanks : storageService.getTanks();
    const wb = XLSX.utils.book_new();

    // ==========================================
    // SHEET 1: HASIL SOUNDING & RUMUS DETAIL
    // ==========================================
    const rows = [];

    // Header Laporan
    rows.push(['LAPORAN HASIL PERHITUNGAN SOUNDING TANGKI JETTY & PALKA KAPAL']);
    rows.push(['VIMCS (Vessel & Jetty Inventory Management & Calibration System)']);
    rows.push(['Sistem Offline-First Lapangan - Terintegrasi Master Data Storage']);
    rows.push([]); // Spasi kosong

    // Informasi Sesi Pengukuran
    rows.push(['INFORMASI SESI SOUNDING']);
    rows.push(['Tanggal Sounding', calc.calculation_date || '-']);
    rows.push(['Waktu Sounding', calc.calculation_time || '-']);
    rows.push(['Shift Kerja', `Shift ${calc.shift || 1}`]);
    rows.push(['Petugas / Checker', calc.recorded_by || '-']);
    rows.push(['ID Rekaman', calc.id || '-']);
    rows.push([
      'Status Sinkronisasi',
      calc.sync_status === 'synced'
        ? `Tersinkronisasi ke Server (ID Server: #${calc.server_id || '-'})`
        : 'Disimpan di Browser Lokal (Pending Sync)',
    ]);
    rows.push(['Catatan Operasional', calc.notes || '-']);
    rows.push([]);

    // Ringkasan Akumulasi
    rows.push(['RINGKASAN AKUMULASI PENGUKURAN']);
    rows.push(['Total Sounding (cm)', `${Number(calc.total_sounding_cm || 0).toLocaleString('id-ID')} cm`]);
    rows.push(['Total Akumulasi Volume (Liter)', `${Number(calc.total_liters || 0).toLocaleString('id-ID')} Liter`]);
    rows.push([]);

    // Tabel Rincian Perhitungan Per Tangki
    rows.push(['RINCIAN PENGUKURAN DAN RUMUS PERHITUNGAN BERDASARKAN MASTER DATA STORAGE']);
    
    // Header Kolom Tabel
    const tableHeader = [
      'No',
      'Kode Tangki',
      'Nama Tangki / Palka',
      'Metode Kalibrasi Master',
      'Tinggi Sounding (cm)',
      'Acuan Master Data Storage',
      'Laju Efektif (L/cm)',
      'Rumus Matematis',
      'Substitusi Rumus & Perhitungan Rinci Berdasarkan Master Data',
      'Hasil Volume (Liter)',
      'Catatan Lapangan',
    ];
    rows.push(tableHeader);

    // Isi Data Per Tangki
    const items = calc.items || [];
    items.forEach((item, index) => {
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
            volume: item.volume_liters || 0,
            rate: parseFloat(item.liter_per_cm) || 0,
            calibration_type: 'LINEAR',
            method_label: 'Faktor Konstan',
            formula_math: 'Volume = Sounding (cm) × Faktor Tera (L/cm)',
            formula_substitution: `${cmVal} cm × ${item.liter_per_cm || 0} L/cm = ${(item.volume_liters || 0).toLocaleString('id-ID')} L`,
            master_reference: `1 cm = ${item.liter_per_cm || 0} L`,
            steps: [`Perhitungan manual: ${cmVal} cm × ${item.liter_per_cm || 0} L/cm`],
          };

      const stepsText = (details.steps || []).join(' | ');

      rows.push([
        index + 1,
        item.tank_code || matchedTank?.code || `TK-${item.tank_id || 'X'}`,
        matchedTank?.name || 'Tangki Jetty / Palka',
        details.method_label,
        cmVal,
        details.master_reference,
        Number(details.rate || 0),
        details.formula_math,
        `${details.formula_substitution} [Langkah: ${stepsText}]`,
        Number(item.volume_liters || details.volume || 0),
        item.notes || '-',
      ]);
    });

    // Baris Total Akumulasi
    rows.push([
      'TOTAL',
      '',
      '',
      '',
      Number(calc.total_sounding_cm || 0),
      '',
      '',
      '',
      'Total Akumulasi Semua Tangki',
      Number(calc.total_liters || 0),
      '',
    ]);

    const wsDetails = XLSX.utils.aoa_to_sheet(rows);

    // Atur lebar kolom agar rapi dan mudah dibaca
    wsDetails['!cols'] = [
      { wch: 6 },   // No
      { wch: 15 },  // Kode Tangki
      { wch: 25 },  // Nama Tangki
      { wch: 28 },  // Metode Kalibrasi
      { wch: 20 },  // Sounding (cm)
      { wch: 42 },  // Acuan Master
      { wch: 18 },  // Laju Efektif
      { wch: 40 },  // Rumus Matematis
      { wch: 75 },  // Substitusi & Langkah Rinci
      { wch: 22 },  // Volume (Liter)
      { wch: 25 },  // Catatan
    ];

    XLSX.utils.book_append_sheet(wb, wsDetails, 'Hasil Sounding & Rumus');

    // ==========================================
    // SHEET 2: REFERENSI MASTER DATA STORAGE
    // ==========================================
    const masterRows = [];
    masterRows.push(['DATA REFERENSI MASTER STORAGE TANGKI & PALKA TERDAFTAR']);
    masterRows.push(['Digunakan sebagai basis kalkulasi sounding tera pada sistem']);
    masterRows.push([]);

    masterRows.push([
      'No',
      'Kode Tangki',
      'Nama Tangki / Palka',
      'Tipe Kalibrasi',
      'Faktor Tera Konstan (L/cm)',
      'Kapasitas (L)',
      'Status Aktif',
      'Jumlah Titik Tabel Tera',
      'Rentang Tabel Tera (cm s/d L)',
      'Catatan Spesifikasi',
    ]);

    tanksList.forEach((tank, idx) => {
      const isTable = tank.calibration_type === 'TABLE' && Array.isArray(tank.sounding_table) && tank.sounding_table.length > 0;
      let rangeTable = '-';
      if (isTable) {
        const sorted = storageService.parseSoundingTable(tank.sounding_table);
        const first = sorted[0];
        const last = sorted[sorted.length - 1];
        rangeTable = `${first.cm} cm (${first.volume.toLocaleString('id-ID')} L) s/d ${last.cm} cm (${last.volume.toLocaleString('id-ID')} L)`;
      }

      masterRows.push([
        idx + 1,
        tank.code || '-',
        tank.name || '-',
        tank.calibration_type || 'LINEAR',
        Number(tank.liter_per_cm || 0),
        Number(tank.capacity_liters || 0),
        tank.is_active ? 'Aktif' : 'Nonaktif',
        isTable ? tank.sounding_table.length : 0,
        rangeTable,
        tank.notes || '-',
      ]);
    });

    // Tambahkan tabel detail tera untuk tangki tipe TABLE jika ada
    const tableTanks = tanksList.filter(
      (t) => t.calibration_type === 'TABLE' && Array.isArray(t.sounding_table) && t.sounding_table.length > 0
    );

    if (tableTanks.length > 0) {
      masterRows.push([]);
      masterRows.push(['DETAIL TABEL TERA SOUNDING UNTUK TANGKI DENGAN METODE TABLE']);
      tableTanks.forEach((tt) => {
        masterRows.push([]);
        masterRows.push([`TABEL TERA: ${tt.code} - ${tt.name}`]);
        masterRows.push(['Tinggi (cm)', 'Volume (Liter)', 'Laju Interval (L/cm)']);
        const sorted = storageService.parseSoundingTable(tt.sounding_table);
        sorted.forEach((pt, pIdx) => {
          let deltaRate = '-';
          if (pIdx > 0) {
            const prev = sorted[pIdx - 1];
            const dH = pt.cm - prev.cm;
            const dV = pt.volume - prev.volume;
            deltaRate = dH > 0 ? (dV / dH).toFixed(2) : '-';
          }
          masterRows.push([pt.cm, pt.volume, deltaRate]);
        });
      });
    }

    const wsMaster = XLSX.utils.aoa_to_sheet(masterRows);
    wsMaster['!cols'] = [
      { wch: 6 },
      { wch: 16 },
      { wch: 25 },
      { wch: 18 },
      { wch: 24 },
      { wch: 18 },
      { wch: 14 },
      { wch: 22 },
      { wch: 45 },
      { wch: 35 },
    ];

    XLSX.utils.book_append_sheet(wb, wsMaster, 'Referensi Master Storage');

    // Trigger Download File Excel
    const safeDate = (calc.calculation_date || 'date').replace(/[^a-zA-Z0-9_-]/g, '-');
    const fileName = `VIMCS_Sounding_${safeDate}_Shift${calc.shift || 1}_${calc.id}.xlsx`;
    XLSX.writeFile(wb, fileName);
  },

  /**
   * Export banyak sesi kalkulasi (Rekapitulasi Riwayat) beserta rincian rumusnya
   */
  exportMultipleCalculations(calculations = [], allTanks = []) {
    if (!calculations || calculations.length === 0) return;

    const tanksList = allTanks.length > 0 ? allTanks : storageService.getTanks();
    const wb = XLSX.utils.book_new();

    // ==========================================
    // SHEET 1: REKAPITULASI SESI SOUNDING
    // ==========================================
    const summaryRows = [];
    summaryRows.push(['REKAPITULASI RIWAYAT KALKULASI SOUNDING TANGKI JETTY & PALKA']);
    summaryRows.push(['VIMCS (Vessel & Jetty Inventory Management & Calibration System)']);
    summaryRows.push([`Total Rekaman: ${calculations.length} sesi pengukuran | Dicetak: ${new Date().toLocaleString('id-ID')}`]);
    summaryRows.push([]);

    summaryRows.push([
      'No',
      'ID Rekaman',
      'Tanggal',
      'Waktu',
      'Shift',
      'Petugas / Checker',
      'Ringkasan Tangki (cm & L)',
      'Total Sounding (cm)',
      'Akumulasi Volume (Liter)',
      'Status Sinkronisasi',
      'Server ID',
      'Catatan',
    ]);

    let grandTotalLiters = 0;
    calculations.forEach((calc, idx) => {
      grandTotalLiters += Number(calc.total_liters || 0);
      summaryRows.push([
        idx + 1,
        calc.id,
        calc.calculation_date,
        calc.calculation_time || '-',
        `Shift ${calc.shift}`,
        calc.recorded_by || '-',
        calc.sounding_summary || '-',
        Number(calc.total_sounding_cm || 0),
        Number(calc.total_liters || 0),
        calc.sync_status === 'synced' ? 'Tersinkronisasi' : 'Pending Sync (Offline)',
        calc.server_id || '-',
        calc.notes || '-',
      ]);
    });

    summaryRows.push([
      'TOTAL',
      '',
      '',
      '',
      '',
      '',
      `Total ${calculations.length} Sesi`,
      '',
      grandTotalLiters,
      '',
      '',
      '',
    ]);

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    wsSummary['!cols'] = [
      { wch: 6 },
      { wch: 18 },
      { wch: 14 },
      { wch: 10 },
      { wch: 10 },
      { wch: 20 },
      { wch: 45 },
      { wch: 18 },
      { wch: 24 },
      { wch: 22 },
      { wch: 12 },
      { wch: 30 },
    ];
    XLSX.utils.book_append_sheet(wb, wsSummary, 'Rekap Riwayat Sounding');

    // ==========================================
    // SHEET 2: RINCIAN PENGUKURAN & RUMUS LENGKAP
    // ==========================================
    const detailRows = [];
    detailRows.push(['AUDIT DETAIL PENGUKURAN & RUMUS MATEMATIS TIAP TANGKI']);
    detailRows.push(['Memuat rincian perhitungan setiap nilai cm berdasarkan master data storage']);
    detailRows.push([]);

    detailRows.push([
      'No',
      'ID Sesi',
      'Tanggal',
      'Shift',
      'Checker',
      'Kode Tangki',
      'Nama Tangki',
      'Tipe Kalibrasi',
      'Tinggi (cm)',
      'Acuan Master Storage',
      'Laju Efektif (L/cm)',
      'Rumus Matematis',
      'Langkah Substitusi & Perhitungan Rinci',
      'Hasil Volume (Liter)',
      'Catatan Item',
    ]);

    let rowIdx = 1;
    calculations.forEach((calc) => {
      (calc.items || []).forEach((item) => {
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
              volume: item.volume_liters || 0,
              rate: parseFloat(item.liter_per_cm) || 0,
              calibration_type: 'LINEAR',
              method_label: 'Faktor Konstan',
              formula_math: 'Volume = Sounding (cm) × Faktor Tera (L/cm)',
              formula_substitution: `${cmVal} cm × ${item.liter_per_cm || 0} L/cm = ${(item.volume_liters || 0).toLocaleString('id-ID')} L`,
              master_reference: `1 cm = ${item.liter_per_cm || 0} L`,
              steps: [`${cmVal} cm × ${item.liter_per_cm || 0} L/cm`],
            };

        detailRows.push([
          rowIdx++,
          calc.id,
          calc.calculation_date,
          `Shift ${calc.shift}`,
          calc.recorded_by || '-',
          item.tank_code || matchedTank?.code || `TK-${item.tank_id || 'X'}`,
          matchedTank?.name || 'Tangki Jetty / Palka',
          details.method_label,
          cmVal,
          details.master_reference,
          Number(details.rate || 0),
          details.formula_math,
          `${details.formula_substitution} [${(details.steps || []).join('; ')}]`,
          Number(item.volume_liters || details.volume || 0),
          item.notes || '-',
        ]);
      });
    });

    const wsAllDetails = XLSX.utils.aoa_to_sheet(detailRows);
    wsAllDetails['!cols'] = [
      { wch: 6 },
      { wch: 18 },
      { wch: 13 },
      { wch: 10 },
      { wch: 18 },
      { wch: 15 },
      { wch: 22 },
      { wch: 26 },
      { wch: 14 },
      { wch: 40 },
      { wch: 18 },
      { wch: 38 },
      { wch: 70 },
      { wch: 20 },
      { wch: 22 },
    ];
    XLSX.utils.book_append_sheet(wb, wsAllDetails, 'Rincian Rumus Tiap Tangki');

    // ==========================================
    // SHEET 3: MASTER DATA STORAGE
    // ==========================================
    const masterRows = [];
    masterRows.push(['DATA MASTER STORAGE TANGKI & PALKA']);
    masterRows.push(['Basis nilai tera per cm pada perhitungan sistem']);
    masterRows.push([]);
    masterRows.push([
      'No',
      'Kode',
      'Nama',
      'Metode',
      'Faktor Tera (L/cm)',
      'Kapasitas (L)',
      'Status',
      'Titik Tera Tabel',
      'Catatan',
    ]);

    tanksList.forEach((t, i) => {
      masterRows.push([
        i + 1,
        t.code,
        t.name,
        t.calibration_type || 'LINEAR',
        Number(t.liter_per_cm || 0),
        Number(t.capacity_liters || 0),
        t.is_active ? 'Aktif' : 'Nonaktif',
        t.sounding_table?.length || 0,
        t.notes || '-',
      ]);
    });

    const wsMaster = XLSX.utils.aoa_to_sheet(masterRows);
    wsMaster['!cols'] = [
      { wch: 6 },
      { wch: 16 },
      { wch: 25 },
      { wch: 16 },
      { wch: 20 },
      { wch: 18 },
      { wch: 12 },
      { wch: 18 },
      { wch: 35 },
    ];
    XLSX.utils.book_append_sheet(wb, wsMaster, 'Master Storage Tangki');

    const fileName = `VIMCS_Rekap_Kalkulasi_Sounding_${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(wb, fileName);
  },

  /**
   * Export Master Data Tangki & Tabel Kalibrasi Sounding ke Excel (.xlsx)
   */
  exportMasterTanksToExcel(tanksList = []) {
    const tanks = tanksList.length > 0 ? tanksList : storageService.getTanks();
    const wb = XLSX.utils.book_new();

    const masterRows = [];
    masterRows.push(['MASTER DATA STORAGE TANGKI JETTY & PALKA KAPAL']);
    masterRows.push(['VIMCS - Tabel Kalibrasi & Nilai Tera Resmi']);
    masterRows.push([`Dicetak pada: ${new Date().toLocaleString('id-ID')} | Total: ${tanks.length} Tangki/Palka`]);
    masterRows.push([]);

    masterRows.push([
      'No',
      'Kode Identifikasi',
      'Nama Tangki / Palka',
      'Metode Kalibrasi',
      'Faktor Tera Konstan (L/cm)',
      'Kapasitas (L)',
      'Status Aktif',
      'Jumlah Titik Tabel Tera',
      'Rentang Tera (cm s/d L)',
      'Catatan Spesifikasi',
    ]);

    tanks.forEach((tank, idx) => {
      const isTable = tank.calibration_type === 'TABLE' && Array.isArray(tank.sounding_table) && tank.sounding_table.length > 0;
      let rangeTable = '-';
      if (isTable) {
        const sorted = storageService.parseSoundingTable(tank.sounding_table);
        const first = sorted[0];
        const last = sorted[sorted.length - 1];
        rangeTable = `${first.cm} cm (${first.volume.toLocaleString('id-ID')} L) s/d ${last.cm} cm (${last.volume.toLocaleString('id-ID')} L)`;
      }

      masterRows.push([
        idx + 1,
        tank.code || '-',
        tank.name || '-',
        tank.calibration_type === 'TABLE' ? 'Tabel Tera Bertingkat (Palka)' : 'Faktor Linear Konstan (Jetty)',
        Number(tank.liter_per_cm || 0),
        Number(tank.capacity_liters || 0),
        tank.is_active ? 'Aktif' : 'Nonaktif',
        isTable ? tank.sounding_table.length : 0,
        rangeTable,
        tank.notes || '-',
      ]);
    });

    const wsMaster = XLSX.utils.aoa_to_sheet(masterRows);
    wsMaster['!cols'] = [
      { wch: 6 },
      { wch: 18 },
      { wch: 28 },
      { wch: 30 },
      { wch: 24 },
      { wch: 18 },
      { wch: 14 },
      { wch: 22 },
      { wch: 45 },
      { wch: 35 },
    ];
    XLSX.utils.book_append_sheet(wb, wsMaster, 'Daftar Master Tangki');

    // Tambahkan sheet tersendiri untuk setiap tangki tipe TABLE
    const tableTanks = tanks.filter(
      (t) => t.calibration_type === 'TABLE' && Array.isArray(t.sounding_table) && t.sounding_table.length > 0
    );

    tableTanks.forEach((tt) => {
      const tableRows = [];
      tableRows.push([`TABEL KALIBRASI SOUNDING: ${tt.code} - ${tt.name}`]);
      tableRows.push([`Metode: Interpolasi Linear Antar Titik Tera | Total Titik: ${tt.sounding_table.length}`]);
      tableRows.push([]);
      tableRows.push(['No', 'Tinggi Sounding (cm)', 'Volume Tera (Liter)', 'Laju Delta Kenaikan (L/cm)']);

      const sorted = storageService.parseSoundingTable(tt.sounding_table);
      sorted.forEach((pt, pIdx) => {
        let deltaRate = '-';
        if (pIdx > 0) {
          const prev = sorted[pIdx - 1];
          const dH = pt.cm - prev.cm;
          const dV = pt.volume - prev.volume;
          deltaRate = dH > 0 ? (dV / dH).toFixed(2) : '-';
        }
        tableRows.push([pIdx + 1, pt.cm, pt.volume, deltaRate]);
      });

      const wsTable = XLSX.utils.aoa_to_sheet(tableRows);
      wsTable['!cols'] = [{ wch: 6 }, { wch: 22 }, { wch: 22 }, { wch: 26 }];
      const safeSheetName = (tt.code || 'TABLE').substring(0, 31).replace(/[\\/?*[\]]/g, '_');
      XLSX.utils.book_append_sheet(wb, wsTable, safeSheetName);
    });

    const fileName = `VIMCS_Master_Data_Storage_${new Date().toISOString().split('T')[0]}.xlsx`;
    XLSX.writeFile(wb, fileName);
  },
};
