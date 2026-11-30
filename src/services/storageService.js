/**
 * VIMCS Offline Storage Service
 * Mengelola penyimpanan lokal di browser dengan persistensi LocalStorage.
 * Menyediakan data master tangki jetty dan palka kapal (dengan tabel kalibrasi bertingkat)
 * dan mendukung kalkulasi interpolasi sounding table serta sinkronisasi dua arah dengan Django backend.
 */

import { PALKA_DEFAULT_TANKS } from './palkaSeedData';

const STORAGE_KEYS = {
  TANKS: 'vimcs_jetty_tanks',
  CALCULATIONS: 'vimcs_jetty_calculations',
  SETTINGS: 'vimcs_settings',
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

const DEFAULT_SETTINGS = {
  api_base_url: import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000',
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
   * Mendukung mode TABLE (interpolasi linear antar titik tera) dan LINEAR (cm * liter_per_cm).
   */
  calculateTankVolume(tank, soundingCm) {
    const cm = parseFloat(soundingCm) || 0;
    if (cm <= 0) return 0;

    if (tank?.calibration_type === 'TABLE' && tank?.sounding_table) {
      const table = this.parseSoundingTable(tank.sounding_table);
      if (table.length > 0) {
        // 1. Di bawah batas minimal tabel (ekstrapolasi proporsional)
        if (cm <= table[0].cm) {
          const rate = table[0].cm > 0 ? table[0].volume / table[0].cm : 0;
          return Math.round(cm * rate * 100) / 100;
        }

        // 2. Di atas batas maksimal tabel (ekstrapolasi laju interval terakhir)
        if (cm >= table[table.length - 1].cm) {
          const last = table[table.length - 1];
          if (table.length >= 2) {
            const prev = table[table.length - 2];
            const rate = (last.volume - prev.volume) / (last.cm - prev.cm);
            return Math.round((last.volume + (cm - last.cm) * rate) * 100) / 100;
          }
          const rate = last.cm > 0 ? last.volume / last.cm : 0;
          return Math.round((last.volume + (cm - last.cm) * rate) * 100) / 100;
        }

        // 3. Interpolasi linear antara dua titik tera terdekat
        for (let i = 0; i < table.length - 1; i++) {
          const p1 = table[i];
          const p2 = table[i + 1];
          if (cm >= p1.cm && cm <= p2.cm) {
            if (p2.cm === p1.cm) return Math.round(p1.volume * 100) / 100;
            const fraction = (cm - p1.cm) / (p2.cm - p1.cm);
            const vol = p1.volume + fraction * (p2.volume - p1.volume);
            return Math.round(vol * 100) / 100;
          }
        }
      }
    }

    // Fallback mode linear (faktor tetap)
    const factor = parseFloat(tank?.liter_per_cm) || 0;
    return Math.round(cm * factor * 100) / 100;
  },

  /**
   * Menghitung nilai laju tera efektif per cm (Delta V / Delta h) pada titik sounding tertentu
   */
  getEffectiveLiterPerCm(tank, soundingCm) {
    const cm = parseFloat(soundingCm) || 0;
    if (tank?.calibration_type === 'TABLE' && tank?.sounding_table) {
      const table = this.parseSoundingTable(tank.sounding_table);
      if (table.length > 0) {
        if (cm <= table[0].cm) {
          return table[0].cm > 0 ? Math.round((table[0].volume / table[0].cm) * 100) / 100 : 0;
        }
        if (cm >= table[table.length - 1].cm) {
          if (table.length >= 2) {
            const last = table[table.length - 1];
            const prev = table[table.length - 2];
            return Math.round(((last.volume - prev.volume) / (last.cm - prev.cm)) * 100) / 100;
          }
          return Math.round((table[table.length - 1].volume / table[table.length - 1].cm) * 100) / 100;
        }
        for (let i = 0; i < table.length - 1; i++) {
          const p1 = table[i];
          const p2 = table[i + 1];
          if (cm >= p1.cm && cm <= p2.cm) {
            return p2.cm > p1.cm ? Math.round(((p2.volume - p1.volume) / (p2.cm - p1.cm)) * 100) / 100 : 0;
          }
        }
      }
    }

    return parseFloat(tank?.liter_per_cm) || 0;
  },

  // ==========================================
  // MASTER TANGKI (CRUD OFFLINE)
  // ==========================================
  getTanks() {
    try {
      const data = localStorage.getItem(STORAGE_KEYS.TANKS);
      if (!data) {
        this.saveTanks(DEFAULT_TANKS);
        return DEFAULT_TANKS;
      }
      let parsed = JSON.parse(data);
      if (!Array.isArray(parsed) || parsed.length === 0) {
        this.saveTanks(DEFAULT_TANKS);
        return DEFAULT_TANKS;
      }

      // Pastikan palka default otomatis tersedia jika belum ada di storage lokal
      const existingCodes = new Set(parsed.map((t) => (t.code || '').toUpperCase()));
      let needSave = false;
      DEFAULT_TANKS.forEach((defTank) => {
        if (!existingCodes.has(defTank.code.toUpperCase())) {
          parsed.push(defTank);
          needSave = true;
        }
      });
      if (needSave) {
        this.saveTanks(parsed);
      }

      return parsed.sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    } catch (e) {
      console.error('Error reading tanks from localStorage:', e);
      return DEFAULT_TANKS;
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
    const tanks = this.getTanks().filter((t) => t.id !== id);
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
      return data ? { ...DEFAULT_SETTINGS, ...JSON.parse(data) } : DEFAULT_SETTINGS;
    } catch (e) {
      return DEFAULT_SETTINGS;
    }
  },

  saveSettings(settings) {
    try {
      const current = this.getSettings();
      const updated = { ...current, ...settings };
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
    window.dispatchEvent(new Event('vimcs:tanks-changed'));
    window.dispatchEvent(new Event('vimcs:calculations-changed'));
  },
};
