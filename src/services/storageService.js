/**
 * VIMCS Offline Storage Service
 * Mengelola penyimpanan lokal di browser dengan persistensi LocalStorage.
 * Menyediakan data master tangki jetty dan palka kapal (dengan tabel kalibrasi bertingkat)
 * dan mendukung kalkulasi interpolasi sounding table serta sinkronisasi dua arah dengan Django backend.
 */

import { PALKA_DEFAULT_TANKS } from './palkaSeedData.js';

const STORAGE_KEYS = {
  TANKS: 'vimcs_jetty_tanks',
  CALCULATIONS: 'vimcs_jetty_calculations',
  SETTINGS: 'vimcs_settings',
  INITIALIZED: 'vimcs_tanks_initialized',
};

const JETTY_DEFAULT_TANKS = [
  {
    id: 1,
    code: 'TK-JETTY-01',
    name: 'Tangki 1 (Jetty)',
    calibration_type: 'LINEAR',
    liter_per_cm: 66.0,
    capacity_liters: 250000,
    is_active: true,
    display_order: 1,
    notes: 'Tangki Utama Jetty Bulk Terminal 01 (1 cm = 66 Liter)',
    updated_at: new Date().toISOString(),
    sounding_table: [],
  },
  {
    id: 2,
    code: 'TK-JETTY-02',
    name: 'Tangki 2 (Jetty)',
    calibration_type: 'LINEAR',
    liter_per_cm: 67.0,
    capacity_liters: 250000,
    is_active: true,
    display_order: 2,
    notes: 'Tangki Utama Jetty Bulk Terminal 02 (1 cm = 67 Liter)',
    updated_at: new Date().toISOString(),
    sounding_table: [],
  },
];

const DEFAULT_TANKS = [...JETTY_DEFAULT_TANKS, ...PALKA_DEFAULT_TANKS];

export const PRODUCTION_API_URL = 'http://103.15.226.184';

const isLocalOrInvalidEndpoint = (url) => {
  if (!url || typeof url !== 'string') return true;
  const s = url.toLowerCase().trim();
  return (
    s.includes('127.0.0') ||
    s.includes('127.0.1') ||
    s.includes('localhost') ||
    s.includes('0.0.0.0') ||
    s === 'http://' ||
    s === 'https://'
  );
};

const DEFAULT_SETTINGS = {
  api_base_url: (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL) || PRODUCTION_API_URL,
  auto_sync: true,
  inspector_name: '',
};

export const storageService = {
  // ==========================================
  // KALKULASI & INTERPOLASI SOUNDING TANK
  // ==========================================

  /**
   * Mengurai dan mengurutkan data tabel kalibrasi sounding
   */
  parseSoundingTable(soundingTable) {
    if (!Array.isArray(soundingTable) || soundingTable.length === 0) return [];
    const table = [];
    for (const item of soundingTable) {
      if (item && typeof item === 'object') {
        const cm = parseFloat(item.cm ?? item[0]);
        const vol = parseFloat(item.volume ?? item.liter ?? item[1]);
        if (!isNaN(cm) && !isNaN(vol)) {
          table.push({ cm, volume: vol });
        }
      }
    }
    return table.sort((a, b) => a.cm - b.cm);
  },

  /**
   * Menghitung volume liter dari tangki berdasarkan tinggi sounding (cm).
   * Ketentuan Master Palka (TABLE): Wajib sama persis dengan angka cm di master tabel tera.
   * Jika tidak ada angka persis cm nya di master, tidak boleh interpolasi (0 kan saja liternya).
   */
  calculateTankVolume(tank, soundingCm) {
    const cm = parseFloat(soundingCm) || 0;
    if (cm <= 0) return 0;

    if (tank?.calibration_type === 'TABLE' && tank?.sounding_table) {
      const table = this.parseSoundingTable(tank.sounding_table);
      if (table.length > 0) {
        // HANYA COCOK PERSIS: Jika tidak ada angka persis cm di tabel master palka, jangan kalkulasi (0 L)
        const exactMatch = table.find((p) => Math.abs(p.cm - cm) < 0.0001);
        if (exactMatch) {
          return exactMatch.volume;
        }
        // Tidak ada angka persis di tabel master palka -> 0 Liter (tidak halu / tanpa interpolasi)
        return 0;
      }
      return 0;
    }

    // Fallback mode linear untuk tangki Jetty darat (faktor tera konstan)
    const factor = parseFloat(tank?.liter_per_cm) || 0;
    return Math.round(cm * factor * 100) / 100;
  },

  /**
   * Menghitung dan menyusun rincian rumus matematis serta langkah perhitungan detail
   * berdasarkan master data storage untuk setiap nilai cm sounding tangki.
   */
  getCalculationDetails(tank, soundingCm) {
    const cm = parseFloat(soundingCm) || 0;
    const isTable = tank?.calibration_type === 'TABLE' && Array.isArray(tank?.sounding_table) && tank.sounding_table.length > 0;
    const factor = parseFloat(tank?.liter_per_cm) || 0;

    if (cm <= 0) {
      return {
        cm: 0,
        volume: 0,
        rate: isTable ? this.getEffectiveLiterPerCm(tank, 0) : factor,
        calibration_type: isTable ? 'TABLE' : 'LINEAR',
        is_exact: true,
        method_label: isTable ? 'Tabel Tera (Nol)' : 'Faktor Linear Konstan (Nol)',
        formula_name: 'Sounding Nol',
        formula_math: 'Volume = 0 L',
        formula_substitution: 'Tinggi sounding 0 cm = 0.00 Liter',
        formula_compact: '0 cm = 0 L',
        master_reference: isTable ? `Tabel tera (${tank.sounding_table.length} titik kalibrasi)` : `1 cm = ${factor} L`,
        steps: ['Tinggi sounding 0 cm. Volume tangki dihitung 0 Liter.'],
      };
    }

    if (isTable) {
      const table = this.parseSoundingTable(tank.sounding_table);
      if (table.length > 0) {
        // PENCARIAN TITIK TERA PERSIS (TANPA INTERPOLASI / TIDAK HALU)
        const exactIndex = table.findIndex((p) => Math.abs(p.cm - cm) < 0.0001);
        if (exactIndex !== -1) {
          const p = table[exactIndex];
          const effectiveRate = this.getEffectiveLiterPerCm(tank, cm);
          return {
            cm,
            volume: p.volume,
            rate: effectiveRate,
            calibration_type: 'TABLE',
            is_exact: true,
            method_label: 'Titik Tera Master Persis',
            formula_name: 'Pencocokan Master Sounding Table (Sama Persis)',
            formula_math: 'Volume = V_master(h)',
            formula_substitution: `Nilai tera tepat sama persis pada master data: ${p.cm} cm = ${p.volume.toLocaleString('id-ID')} Liter`,
            formula_compact: `Titik tera master persis: ${p.cm} cm = ${p.volume.toLocaleString('id-ID')} L`,
            master_reference: `Titik master: ${p.cm} cm = ${p.volume.toLocaleString('id-ID')} L (Laju interval lokal = ${effectiveRate.toFixed(2)} L/cm)`,
            steps: [
              `Tinggi sounding ${cm} cm cocok persis dengan data master storage palka.`,
              `Volume diambil langsung dari tabel kalibrasi resmi: ${p.volume.toLocaleString('id-ID')} Liter.`,
              `Laju kenaikan interval terdekat: ${effectiveRate.toFixed(2)} Liter per cm.`,
            ],
          };
        }

        // JIKA TIDAK ADA ANGKA PERSIS DI MASTER PALKA -> HASIL 0 LITER
        return {
          cm,
          volume: 0,
          rate: 0,
          calibration_type: 'TABLE',
          is_exact: false,
          method_label: 'Tidak Ditemukan di Master (0 L)',
          formula_name: 'Angka cm Tidak Persis di Master Palka',
          formula_math: 'Volume = 0 L (Wajib Sama Persis)',
          formula_substitution: `Tinggi ${cm} cm tidak ada pada data master palka -> Volume = 0.00 Liter (Tanpa Interpolasi)`,
          formula_compact: `${cm} cm tidak ada di master palka -> 0 L`,
          master_reference: `Tidak ada titik master persis untuk ${cm} cm pada tabel kalibrasi palka (${tank.name || tank.code})`,
          steps: [
            `Tinggi sounding ${cm} cm tidak ditemukan pada tabel tera master storage palka (${tank.name || tank.code}).`,
            `Ketentuan: dilarang melakukan perkiraan/interpolasi di luar master data resmi (tidak halu).`,
            `Hasil kalkulasi volume ditetapkan 0 Liter karena nilai cm harus sama persis dengan master.`,
          ],
        };
      }
    }

    // Default Linear Mode untuk tangki darat Jetty
    const vol = Math.round(cm * factor * 100) / 100;
    return {
      cm,
      volume: vol,
      rate: factor,
      calibration_type: 'LINEAR',
      is_exact: true,
      method_label: 'Faktor Linear Konstan',
      formula_name: 'Perkalian Faktor Tera Konstan',
      formula_math: 'Volume = Tinggi Sounding (cm) × Faktor Tera (L/cm)',
      formula_substitution: `${cm} cm × ${factor} L/cm = ${vol.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Liter`,
      formula_compact: `${cm} cm × ${factor} L/cm = ${vol.toLocaleString('id-ID')} L`,
      master_reference: `Master faktor konstan: 1 cm = ${factor} Liter`,
      steps: [
        `1. Master data storage menetapkan faktor tera konstan: 1 cm = ${factor} Liter.`,
        `2. Tinggi sounding terbaca: ${cm} cm.`,
        `3. Rumus: Volume = ${cm} cm × ${factor} L/cm.`,
        `4. Total Volume = ${vol.toLocaleString('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Liter.`,
      ],
    };
  },

  /**
   * Menghitung nilai laju tera efektif per cm (Delta V / Delta h) pada titik sounding tertentu
   */
  getEffectiveLiterPerCm(tank, soundingCm) {
    const cm = parseFloat(soundingCm) || 0;
    if (cm <= 0) return 0;

    if (tank?.calibration_type === 'TABLE' && tank?.sounding_table) {
      const table = this.parseSoundingTable(tank.sounding_table);
      const exactIndex = table.findIndex((p) => Math.abs(p.cm - cm) < 0.0001);
      if (exactIndex !== -1) {
        if (exactIndex < table.length - 1) {
          const p1 = table[exactIndex];
          const p2 = table[exactIndex + 1];
          return p2.cm > p1.cm ? Math.round(((p2.volume - p1.volume) / (p2.cm - p1.cm)) * 100) / 100 : 0;
        } else if (exactIndex > 0) {
          const p0 = table[exactIndex - 1];
          const p1 = table[exactIndex];
          return p1.cm > p0.cm ? Math.round(((p1.volume - p0.volume) / (p1.cm - p0.cm)) * 100) / 100 : 0;
        }
        return table[0].cm > 0 ? Math.round((table[0].volume / table[0].cm) * 100) / 100 : 0;
      }
      return 0;
    }

    return parseFloat(tank?.liter_per_cm) || 0;
  },

  // ==========================================
  // MASTER TANGKI (CRUD OFFLINE)
  // ==========================================
  getTanks() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.TANKS);
      const isInitialized = localStorage.getItem(STORAGE_KEYS.INITIALIZED);

      // Inisialisasi awal hanya jika belum pernah diinisialisasi sama sekali
      if (!data && !isInitialized) {
        this.saveTanks(DEFAULT_TANKS);
        localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
        return DEFAULT_TANKS;
      }

      if (!data) {
        return [];
      }

      let parsed = JSON.parse(data);
      if (!Array.isArray(parsed)) {
        return [];
      }

      if (!isInitialized) {
        localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
      }

      return parsed.sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    } catch (e) {
      console.error('Error reading tanks from localStorage:', e);
      return [];
    }
  },

  getActiveTanks() {
    return this.getTanks().filter((t) => t.is_active);
  },

  saveTanks(tanks) {
    try {
      localStorage.setItem(STORAGE_KEYS.TANKS, JSON.stringify(tanks));
      window.dispatchEvent(new Event('vimcs:tanks-changed'));

      // Rekonsiliasi tank_id pada kalkulasi lokal yang masih memakai ID offline sementara ('tk_...')
      this.reconcileCalculationTankIds(tanks);
    } catch (e) {
      console.error('Error saving tanks to localStorage:', e);
    }
  },

  reconcileCalculationTankIds(tanks) {
    if (!Array.isArray(tanks) || tanks.length === 0) return;
    const calculations = this.getCalculations();
    let hasChanges = false;

    const tankCodeMap = {};
    tanks.forEach((t) => {
      if (t.code) {
        tankCodeMap[t.code.toUpperCase()] = t.id;
      }
    });

    const updatedCalcs = calculations.map((calc) => {
      let calcUpdated = false;
      const newItems = (calc.items || []).map((item) => {
        const codeKey = (item.tank_code || '').toUpperCase();
        const serverId = tankCodeMap[codeKey];
        if (serverId && item.tank_id !== serverId) {
          calcUpdated = true;
          return { ...item, tank_id: serverId };
        }
        return item;
      });

      if (calcUpdated) {
        hasChanges = true;
        return { ...calc, items: newItems };
      }
      return calc;
    });

    if (hasChanges) {
      try {
        localStorage.setItem(STORAGE_KEYS.CALCULATIONS, JSON.stringify(updatedCalcs));
        window.dispatchEvent(new Event('vimcs:calculations-changed'));
      } catch (e) {
        console.error('Error reconciling calculations tank ids:', e);
      }
    }
  },

  saveTank(tank) {
    const tanks = this.getTanks();
    const cleanTank = {
      ...tank,
      calibration_type: tank.calibration_type || (tank.sounding_table?.length > 0 ? 'TABLE' : 'LINEAR'),
      liter_per_cm: parseFloat(tank.liter_per_cm) || 0,
      capacity_liters: parseFloat(tank.capacity_liters) || 0,
      display_order: parseInt(tank.display_order, 10) || 0,
      is_active: Boolean(tank.is_active),
      sounding_table: Array.isArray(tank.sounding_table) ? tank.sounding_table : [],
      updated_at: new Date().toISOString(),
    };

    if (cleanTank.id) {
      // Update existing by id atau by code (case-insensitive)
      const index = tanks.findIndex(
        (t) =>
          t.id === cleanTank.id ||
          (cleanTank.code && t.code && t.code.toUpperCase() === cleanTank.code.toUpperCase())
      );
      if (index !== -1) {
        tanks[index] = { ...tanks[index], ...cleanTank };
      } else {
        tanks.push(cleanTank);
      }
    } else {
      // Create new
      cleanTank.id = 'tk_' + Date.now();
      tanks.push(cleanTank);
    }

    this.saveTanks(tanks);
    return cleanTank;
  },

  deleteTank(id) {
    const targetId = String(id);
    const tanks = this.getTanks().filter(
      (t) => String(t.id) !== targetId && String(t.server_id || '') !== targetId
    );
    this.saveTanks(tanks);
  },

  // ==========================================
  // KALKULASI & RIWAYAT SOUNDING (CRUD OFFLINE)
  // ==========================================
  getCalculations() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.CALCULATIONS);
      if (!data) return [];
      const parsed = JSON.parse(data);
      return Array.isArray(parsed)
        ? parsed.sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        : [];
    } catch (e) {
      console.error('Error reading calculations from localStorage:', e);
      return [];
    }
  },

  getCalculationById(id) {
    return this.getCalculations().find((c) => c.id === id);
  },

  saveCalculation(data) {
    const calculations = this.getCalculations();
    const now = new Date();

    // Hitung ulang per item dan total akumulasi menggunakan kalibrasi tangki
    let totalCm = 0;
    let totalLiters = 0;
    const summaries = [];
    const allTanks = this.getTanks();

    const calculatedItems = (data.items || []).map((item) => {
      // Cari tangki terkait
      let matchedTank = allTanks.find(
        (t) =>
          t.id === (item.tank_id || item.tank) ||
          (item.tank_code && t.code && t.code.toUpperCase() === item.tank_code.toUpperCase())
      );

      const cm = parseFloat(item.sounding_cm) || 0;
      // Gunakan kalkulasi cerdas interpolasi jika mode TABLE
      const vol = matchedTank
        ? this.calculateTankVolume(matchedTank, cm)
        : Math.round(cm * (parseFloat(item.liter_per_cm) || 0) * 100) / 100;

      const factor = matchedTank
        ? this.getEffectiveLiterPerCm(matchedTank, cm)
        : (parseFloat(item.liter_per_cm) || 0);

      totalCm += cm;
      totalLiters += vol;

      // Pastikan tank_id mengutamakan ID numerik jika master tangki sudah memilikinya
      let tankId = item.tank_id;
      if (typeof tankId !== 'number') {
        if (matchedTank && typeof matchedTank.id === 'number') {
          tankId = matchedTank.id;
        } else if (matchedTank && typeof matchedTank.server_id === 'number') {
          tankId = matchedTank.server_id;
        }
      }

      const tankCode = item.tank_code || matchedTank?.code || `TK-${tankId || 'X'}`;
      const volFormatted = vol.toLocaleString('id-ID', { maximumFractionDigits: 0 });
      const cmFormatted = cm.toLocaleString('id-ID', { maximumFractionDigits: 1 });
      summaries.push(`${tankCode}: ${cmFormatted} cm (${volFormatted} L)`);

      return {
        ...item,
        tank_id: tankId,
        sounding_cm: cm,
        liter_per_cm: factor,
        volume_liters: vol,
      };
    });

    const isUpdate = Boolean(data.id);
    const id = data.id || 'off_' + Date.now();

    const record = {
      id,
      calculation_date: data.calculation_date || now.toISOString().split('T')[0],
      calculation_time:
        data.calculation_time ||
        now.toTimeString().split(' ')[0].substring(0, 5),
      shift: parseInt(data.shift, 10) || 1,
      recorded_by: data.recorded_by || 'Operator',
      notes: data.notes || '',
      items: calculatedItems,
      total_sounding_cm: Math.round(totalCm * 100) / 100,
      total_liters: Math.round(totalLiters * 100) / 100,
      sounding_summary: summaries.join(' | '),
      sync_status: isUpdate && data.sync_status === 'synced' ? 'pending_sync' : (data.sync_status || 'pending_sync'),
      server_id: data.server_id || null,
      created_at: data.created_at || now.toISOString(),
      updated_at: now.toISOString(),
    };

    if (isUpdate) {
      const index = calculations.findIndex((c) => c.id === id);
      if (index !== -1) {
        calculations[index] = record;
      } else {
        calculations.unshift(record);
      }
    } else {
      calculations.unshift(record);
    }

    try {
      localStorage.setItem(STORAGE_KEYS.CALCULATIONS, JSON.stringify(calculations));
      window.dispatchEvent(new Event('vimcs:calculations-changed'));
    } catch (e) {
      console.error('Error saving calculation to localStorage:', e);
    }

    return record;
  },

  deleteCalculation(id) {
    const calculations = this.getCalculations().filter((c) => c.id !== id);
    try {
      localStorage.setItem(STORAGE_KEYS.CALCULATIONS, JSON.stringify(calculations));
      window.dispatchEvent(new Event('vimcs:calculations-changed'));
    } catch (e) {
      console.error('Error deleting calculation:', e);
    }
  },

  markAsSynced(syncedResults) {
    if (!Array.isArray(syncedResults) || syncedResults.length === 0) return;
    const calculations = this.getCalculations();

    const mapping = {};
    syncedResults.forEach((res) => {
      if (res.offline_id) {
        mapping[res.offline_id] = res;
      }
    });

    const updated = calculations.map((calc) => {
      const match = mapping[calc.id];
      if (match) {
        return {
          ...calc,
          sync_status: 'synced',
          server_id: match.server_id,
          synced_at: new Date().toISOString(),
        };
      }
      return calc;
    });

    try {
      localStorage.setItem(STORAGE_KEYS.CALCULATIONS, JSON.stringify(updated));
      window.dispatchEvent(new Event('vimcs:calculations-changed'));
    } catch (e) {
      console.error('Error updating sync status:', e);
    }
  },

  // ==========================================
  // PENGATURAN APLIKASI
  // ==========================================
  getSettings() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.SETTINGS);
      if (data) {
        const parsed = JSON.parse(data);
        // Otomatis migrasi jika tersimpan localhost, 127.0.0.X, atau kosong
        if (isLocalOrInvalidEndpoint(parsed.api_base_url)) {
          parsed.api_base_url = PRODUCTION_API_URL;
          localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(parsed));
        }
        return { ...DEFAULT_SETTINGS, ...parsed };
      }
      return DEFAULT_SETTINGS;
    } catch (e) {
      return DEFAULT_SETTINGS;
    }
  },

  saveSettings(settings) {
    try {
      const current = this.getSettings();
      const sanitized = { ...settings };
      if (sanitized.api_base_url && isLocalOrInvalidEndpoint(sanitized.api_base_url)) {
        sanitized.api_base_url = PRODUCTION_API_URL;
      }
      const updated = { ...current, ...sanitized };
      localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(updated));
      window.dispatchEvent(new Event('vimcs:settings-changed'));
      return updated;
    } catch (e) {
      console.error('Error saving settings:', e);
      return DEFAULT_SETTINGS;
    }
  },

  // Reset database lokal kembali ke default
  resetAll() {
    localStorage.removeItem(STORAGE_KEYS.CALCULATIONS);
    localStorage.setItem(STORAGE_KEYS.TANKS, JSON.stringify(DEFAULT_TANKS));
    localStorage.setItem(STORAGE_KEYS.INITIALIZED, 'true');
    window.dispatchEvent(new Event('vimcs:tanks-changed'));
    window.dispatchEvent(new Event('vimcs:calculations-changed'));
  },
};
