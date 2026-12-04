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

/**
 * Nilai resmi per 0.1 cm konsisten untuk setiap Palka (Palka 1-8):
 * Palka 1 = 66, Palka 2 = 66, Palka 3 = 66, Palka 4 = 66
 * Palka 5 = 67
 * Palka 6 = 66
 * Palka 7 = 68, Palka 8 = 66
 */
export const PALKA_RATE_PER_01_CM = {
  1: 66.0,
  2: 66.0,
  3: 66.0,
  4: 66.0,
  5: 67.0,
  6: 66.0,
  7: 68.0,
  8: 66.0,
};

export function getPalkaNumber(tank) {
  if (!tank) return null;
  const str = `${tank.code || ''} ${tank.name || ''}`.toUpperCase();
  const match = str.match(/PALKA[-_\s]*0?(\d+)/i);
  if (match) {
    return parseInt(match[1], 10);
  }
  return null;
}

export function getPalkaRatePer01Cm(tank) {
  if (tank?.rate_per_0_1_cm != null && !isNaN(parseFloat(tank.rate_per_0_1_cm))) {
    const val = parseFloat(tank.rate_per_0_1_cm);
    if (val > 0) return val;
  }
  const palkaNum = getPalkaNumber(tank);
  if (palkaNum && PALKA_RATE_PER_01_CM[palkaNum] != null) {
    return PALKA_RATE_PER_01_CM[palkaNum];
  }
  return 66.0;
}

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
   * Ketentuan Master Palka (TABLE):
   * 1. Jika cm bulat persis di master: ambil nilai volume dari tabel tera.
   * 2. Jika cm ada koma / desimal:
   *    Volume = V_master(Math.floor(cm)) + (fraksi_koma / 0.1) * rate_per_0_1_cm
   *    (Palka 1-4 = 66 L/0.1cm, Palka 5 = 67 L/0.1cm, Palka 6 = 66 L/0.1cm, Palka 7 = 68 L/0.1cm, Palka 8 = 66 L/0.1cm)
   * 3. Jika angka dasar cm tidak ada di tabel master palka: 0 Liter.
   */
  calculateTankVolume(tank, soundingCm) {
    const cm = parseFloat(soundingCm) || 0;
    if (cm <= 0) return 0;

    if (tank?.calibration_type === 'TABLE' && tank?.sounding_table) {
      const table = this.parseSoundingTable(tank.sounding_table);
      if (table.length === 0) return 0;

      // 1. Cek apakah ada kecocokan persis pada tabel kalibrasi (misal 10.0 cm)
      const exactMatch = table.find((p) => Math.abs(p.cm - cm) < 0.0001);
      if (exactMatch) {
        return exactMatch.volume;
      }

      // 2. Jika input memiliki angka koma / desimal:
      const baseCm = Math.floor(cm);
      const fractionCm = Math.round((cm - baseCm) * 1000) / 1000;

      // Cek apakah angka dasar (baseCm) ada di master data tabel palka
      const baseMatch = table.find((p) => Math.abs(p.cm - baseCm) < 0.0001);
      if (baseMatch && fractionCm > 0) {
        const ratePer01 = getPalkaRatePer01Cm(tank);
        const fractionUnits = Math.round((fractionCm / 0.1) * 100) / 100;
        const fractionVol = Math.round(fractionUnits * ratePer01 * 100) / 100;
        return Math.round((baseMatch.volume + fractionVol) * 100) / 100;
      }

      // Tidak ada angka dasar persis di tabel master palka -> 0 Liter (tidak halu)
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
        has_fraction: false,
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
        // 1. PENCARIAN TITIK TERA PERSIS (TANPA KOMA / DESIMAL .0)
        const exactIndex = table.findIndex((p) => Math.abs(p.cm - cm) < 0.0001);
        if (exactIndex !== -1) {
          const p = table[exactIndex];
          const ratePer01 = getPalkaRatePer01Cm(tank);
          const effectiveRate = ratePer01 * 10;
          return {
            cm,
            volume: p.volume,
            rate: effectiveRate,
            calibration_type: 'TABLE',
            is_exact: true,
            has_fraction: false,
            rate_per_0_1_cm: ratePer01,
            method_label: 'Titik Tera Master Persis',
            formula_name: 'Pencocokan Master Sounding Table (Sama Persis)',
            formula_math: 'Volume = V_master(h)',
            formula_substitution: `Nilai tera tepat sama persis pada master data: ${p.cm} cm = ${p.volume.toLocaleString('id-ID')} Liter`,
            formula_compact: `Titik tera master persis: ${p.cm} cm = ${p.volume.toLocaleString('id-ID')} L`,
            master_reference: `Titik master: ${p.cm} cm = ${p.volume.toLocaleString('id-ID')} L (Nilai fraksi = ${ratePer01} L per 0.1 cm)`,
            steps: [
              `Tinggi sounding ${cm} cm cocok persis dengan titik kalibrasi master palka.`,
              `Volume diambil langsung dari tabel kalibrasi resmi: ${p.volume.toLocaleString('id-ID')} Liter.`,
              `Standar nilai per 0.1 cm palka ini: ${ratePer01} Liter (${effectiveRate} L/cm).`,
            ],
          };
        }

        // 2. JIKA INPUT MENGGUNAKAN KOMA / DESIMAL (DENGAN NILAI KONSISTEN PER 0.1 CM)
        const baseCm = Math.floor(cm);
        const fractionCm = Math.round((cm - baseCm) * 1000) / 1000;
        const baseIndex = table.findIndex((p) => Math.abs(p.cm - baseCm) < 0.0001);

        if (baseIndex !== -1 && fractionCm > 0) {
          const basePoint = table[baseIndex];
          const ratePer01 = getPalkaRatePer01Cm(tank);
          const fractionUnits = Math.round((fractionCm / 0.1) * 100) / 100;
          const fractionVol = Math.round(fractionUnits * ratePer01 * 100) / 100;
          const totalVol = Math.round((basePoint.volume + fractionVol) * 100) / 100;
          const effectiveRate = ratePer01 * 10;

          return {
            cm,
            volume: totalVol,
            rate: effectiveRate,
            calibration_type: 'TABLE',
            is_exact: true,
            has_fraction: true,
            base_cm: baseCm,
            fraction_cm: fractionCm,
            rate_per_0_1_cm: ratePer01,
            method_label: `Titik Master + Fraksi Koma (${ratePer01} L/0.1cm)`,
            formula_name: 'Master Tabel + Nilai Resmi Fraksi Koma (0.1 cm)',
            formula_math: 'Volume = V_master(h_dasar) + [(fraksi_cm / 0.1) × Nilai_0.1cm]',
            formula_substitution: `V(${baseCm} cm) + [(${fractionCm} / 0.1) × ${ratePer01} L] = ${basePoint.volume.toLocaleString('id-ID')} + ${fractionVol.toLocaleString('id-ID')} = ${totalVol.toLocaleString('id-ID')} Liter`,
            formula_compact: `${basePoint.volume.toLocaleString('id-ID')} L + (${fractionCm} cm × ${effectiveRate} L/cm) = ${totalVol.toLocaleString('id-ID')} L`,
            master_reference: `Dasar: ${baseCm} cm = ${basePoint.volume.toLocaleString('id-ID')} L & Master per 0.1 cm = ${ratePer01} L`,
            steps: [
              `Tinggi sounding ${cm} cm dipecah menjadi tinggi dasar ${baseCm} cm dan fraksi koma ${fractionCm} cm.`,
              `Volume dasar ${baseCm} cm diambil dari tabel master: ${basePoint.volume.toLocaleString('id-ID')} Liter.`,
              `Fraksi koma ${fractionCm} cm dihitung dengan standar resmi palka: ${ratePer01} Liter per 0.1 cm (${fractionUnits} × ${ratePer01} L = ${fractionVol.toLocaleString('id-ID')} Liter).`,
              `Total Volume = ${basePoint.volume.toLocaleString('id-ID')} + ${fractionVol.toLocaleString('id-ID')} = ${totalVol.toLocaleString('id-ID')} Liter.`,
            ],
          };
        }

        // 3. JIKA ANGKA DASAR TIDAK ADA DI MASTER PALKA -> HASIL 0 LITER
        return {
          cm,
          volume: 0,
          rate: 0,
          calibration_type: 'TABLE',
          is_exact: false,
          has_fraction: false,
          method_label: 'Tidak Ditemukan di Master (0 L)',
          formula_name: 'Angka cm Tidak Persis di Master Palka',
          formula_math: 'Volume = 0 L (Di Luar Master Data)',
          formula_substitution: `Tinggi dasar ${baseCm} cm tidak ada pada data master palka -> Volume = 0.00 Liter`,
          formula_compact: `${cm} cm di luar rentang master palka -> 0 L`,
          master_reference: `Tidak ada titik master untuk tinggi dasar ${baseCm} cm pada tabel kalibrasi palka (${tank.name || tank.code})`,
          steps: [
            `Tinggi sounding ${cm} cm memiliki nilai dasar ${baseCm} cm yang tidak ditemukan pada tabel tera master storage palka (${tank.name || tank.code}).`,
            `Ketentuan: dilarang melakukan perkiraan di luar master data resmi.`,
            `Hasil kalkulasi volume ditetapkan 0 Liter.`,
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
      has_fraction: false,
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
      const ratePer01 = getPalkaRatePer01Cm(tank);
      return ratePer01 * 10;
    }

    return parseFloat(tank?.liter_per_cm) || 0;
  },

  // ==========================================
  // MASTER TANGKI (CRUD OFFLINE + SOFT DELETE)
  // ==========================================
  getAllTanks() {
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

      // Pastikan nilai resmi per 0.1 cm (rate_per_0_1_cm) terpasang pada seluruh palka
      let needsSave = false;
      const parsedWithRates = parsed.map((t) => {
        if (t.calibration_type === 'TABLE') {
          const expectedRate = getPalkaRatePer01Cm(t);
          if (t.rate_per_0_1_cm !== expectedRate) {
            needsSave = true;
            return {
              ...t,
              rate_per_0_1_cm: expectedRate,
            };
          }
        }
        return t;
      });

      if (needsSave) {
        try {
          localStorage.setItem(STORAGE_KEYS.TANKS, JSON.stringify(parsedWithRates));
        } catch (_) {}
      }

      return parsedWithRates.sort((a, b) => (a.display_order || 0) - (b.display_order || 0));
    } catch (e) {
      console.error('Error reading tanks from localStorage:', e);
      return [];
    }
  },

  getTanks() {
    return this.getAllTanks().filter((t) => !t.is_deleted);
  },

  getDeletedTanks() {
    return this.getAllTanks()
      .filter((t) => Boolean(t.is_deleted))
      .sort((a, b) => String(b.deleted_at || '').localeCompare(String(a.deleted_at || '')));
  },

  getPendingDeleteTanks() {
    return this.getAllTanks().filter(
      (t) => Boolean(t.is_deleted) && t.sync_status === 'pending_delete'
    );
  },

  getActiveTanks() {
    return this.getTanks().filter((t) => t.is_active);
  },

  saveTanks(tanks) {
    try {
      localStorage.setItem(STORAGE_KEYS.TANKS, JSON.stringify(tanks));
      window.dispatchEvent(new Event('vimcs:tanks-changed'));

      // Rekonsiliasi tank_id pada kalkulasi lokal yang masih memakai ID offline sementara ('tk_...')
      this.reconcileCalculationTankIds(tanks.filter((t) => !t.is_deleted));
    } catch (e) {
      console.error('Error saving tanks to localStorage:', e);
    }
  },

  /**
   * Merge master tangki dari server ke lokal tanpa membangkitkan tangki yang sedang pending_delete
   */
  mergeServerTanks(serverTanks = []) {
    if (!Array.isArray(serverTanks)) return [];
    const localAll = this.getAllTanks();
    const pendingDeletes = localAll.filter(
      (t) => Boolean(t.is_deleted) && t.sync_status === 'pending_delete'
    );
    const pendingDeleteIds = new Set();
    const pendingDeleteCodes = new Set();
    pendingDeletes.forEach((t) => {
      if (t.id != null) pendingDeleteIds.add(String(t.id));
      if (t.server_id != null) pendingDeleteIds.add(String(t.server_id));
      if (t.code) pendingDeleteCodes.add(t.code.toUpperCase());
    });

    const syncedDeletes = localAll.filter(
      (t) => Boolean(t.is_deleted) && t.sync_status !== 'pending_delete'
    );

    const activeFromServer = serverTanks
      .filter((srv) => {
        if (!srv || srv.is_deleted || srv.deleted_at) return false;
        const srvIdStr = srv.id != null ? String(srv.id) : '';
        const srvCode = (srv.code || '').toUpperCase();
        if (srvIdStr && pendingDeleteIds.has(srvIdStr)) return false;
        if (srvCode && pendingDeleteCodes.has(srvCode)) return false;
        return true;
      })
      .map((srv) => ({
        ...srv,
        server_id: srv.id,
        is_deleted: false,
        deleted_at: null,
        sync_status: 'synced',
      }));

    // Gabungkan tangki aktif server + catatan soft-delete lokal
    const merged = [...activeFromServer, ...pendingDeletes, ...syncedDeletes];
    this.saveTanks(merged);
    return activeFromServer;
  },

  reconcileCalculationTankIds(tanks) {
    if (!Array.isArray(tanks) || tanks.length === 0) return;
    const calculations = this.getAllCalculations();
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
    const tanks = this.getAllTanks();
    const cleanTank = {
      ...tank,
      calibration_type: tank.calibration_type || (tank.sounding_table?.length > 0 ? 'TABLE' : 'LINEAR'),
      liter_per_cm: parseFloat(tank.liter_per_cm) || 0,
      capacity_liters: parseFloat(tank.capacity_liters) || 0,
      display_order: parseInt(tank.display_order, 10) || 0,
      is_active: Boolean(tank.is_active),
      sounding_table: Array.isArray(tank.sounding_table) ? tank.sounding_table : [],
      is_deleted: false,
      deleted_at: null,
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
    const now = new Date().toISOString();
    const tanks = this.getAllTanks();
    let deletedTank = null;

    const updated = tanks.map((t) => {
      if (String(t.id) === targetId || String(t.server_id || '') === targetId) {
        const numericServerId =
          typeof t.server_id === 'number'
            ? t.server_id
            : typeof t.id === 'number'
            ? t.id
            : /^\d+$/.test(String(t.server_id || t.id || ''))
            ? parseInt(String(t.server_id || t.id), 10)
            : null;

        deletedTank = {
          ...t,
          server_id: numericServerId,
          is_deleted: true,
          deleted_at: now,
          updated_at: now,
          sync_status: numericServerId != null ? 'pending_delete' : 'deleted_local',
        };
        return deletedTank;
      }
      return t;
    });

    this.saveTanks(updated);
    return deletedTank;
  },

  restoreTank(id) {
    const targetId = String(id);
    const now = new Date().toISOString();
    const tanks = this.getAllTanks();
    let restoredTank = null;

    const updated = tanks.map((t) => {
      if (String(t.id) === targetId || String(t.server_id || '') === targetId) {
        restoredTank = {
          ...t,
          is_deleted: false,
          deleted_at: null,
          updated_at: now,
          // Pertahankan server_id agar backend Django memulihkan (restore) record soft-delete yang sama tanpa duplikasi
          sync_status: 'pending_sync',
        };
        return restoredTank;
      }
      return t;
    });

    this.saveTanks(updated);
    return restoredTank;
  },

  markTankDeletionSynced(idOrServerId) {
    const targetId = String(idOrServerId);
    const now = new Date().toISOString();
    const tanks = this.getAllTanks();
    let changed = false;

    const updated = tanks.map((t) => {
      if (
        Boolean(t.is_deleted) &&
        (String(t.id) === targetId || String(t.server_id || '') === targetId)
      ) {
        changed = true;
        return {
          ...t,
          sync_status: 'synced',
          synced_at: now,
        };
      }
      return t;
    });

    if (changed) {
      this.saveTanks(updated);
    }
  },

  // ==========================================
  // KALKULASI & RIWAYAT SOUNDING (CRUD OFFLINE + SOFT DELETE)
  // ==========================================
  getAllCalculations() {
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

  getCalculations() {
    return this.getAllCalculations().filter((c) => !c.is_deleted);
  },

  getDeletedCalculations() {
    return this.getAllCalculations()
      .filter((c) => Boolean(c.is_deleted))
      .sort((a, b) => String(b.deleted_at || b.updated_at || '').localeCompare(String(a.deleted_at || a.updated_at || '')));
  },

  getPendingDeleteCalculations() {
    return this.getAllCalculations().filter(
      (c) => Boolean(c.is_deleted) && c.sync_status === 'pending_delete'
    );
  },

  getPendingSyncCount() {
    const allCalcs = this.getAllCalculations();
    const pendingActiveCalcs = allCalcs.filter(
      (c) => !c.is_deleted && c.sync_status === 'pending_sync'
    ).length;
    const pendingDeleteCalcs = allCalcs.filter(
      (c) => Boolean(c.is_deleted) && c.sync_status === 'pending_delete'
    ).length;
    const pendingDeleteTanks = this.getPendingDeleteTanks().length;
    return pendingActiveCalcs + pendingDeleteCalcs + pendingDeleteTanks;
  },

  getCalculationById(id) {
    return this.getAllCalculations().find((c) => c.id === id);
  },

  saveCalculation(data) {
    const calculations = this.getAllCalculations();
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
      sounding_type: (data.sounding_type || 'START').toUpperCase() === 'END' ? 'END' : 'START',
      recorded_by: data.recorded_by || 'Operator',
      notes: data.notes || '',
      items: calculatedItems,
      total_sounding_cm: Math.round(totalCm * 100) / 100,
      total_liters: Math.round(totalLiters * 100) / 100,
      sounding_summary: summaries.join(' | '),
      sync_status: isUpdate && data.sync_status === 'synced' ? 'pending_sync' : (data.sync_status || 'pending_sync'),
      server_id: data.server_id || null,
      is_deleted: false,
      deleted_at: null,
      created_at: data.created_at || now.toISOString(),
      updated_at: now.toISOString(),
    };

    if (isUpdate) {
      const index = calculations.findIndex(
        (c) =>
          c.id === id ||
          (record.server_id != null &&
            c.server_id != null &&
            Number(c.server_id) === Number(record.server_id))
      );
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

  /**
   * Soft delete rekaman kalkulasi.
   * Menerima ID string/number maupun objek rekaman penuh (penting untuk data dari pagination server
   * yang belum tentu ada di localStorage).
   * - Jika memiliki server_id -> sync_status = 'pending_delete' (antre hapus ke server saat online).
   * - Jika hanya data offline (server_id null) -> sync_status = 'deleted_local'.
   */
  deleteCalculation(idOrRecord) {
    const isObj = idOrRecord && typeof idOrRecord === 'object';
    const targetId = isObj ? idOrRecord.id : idOrRecord;
    const rawServerId = isObj ? idOrRecord.server_id : null;
    const parsedTargetServerId =
      rawServerId != null && /^\d+$/.test(String(rawServerId).trim())
        ? parseInt(String(rawServerId).trim(), 10)
        : typeof targetId === 'string' && /^srv_(\d+)$/.test(targetId)
        ? parseInt(targetId.replace('srv_', ''), 10)
        : null;

    const now = new Date().toISOString();
    const calculations = this.getAllCalculations();
    let deletedRecord = null;
    let found = false;

    const updated = calculations.map((c) => {
      const matchById = targetId != null && String(c.id) === String(targetId);
      const matchByServerId =
        parsedTargetServerId != null &&
        c.server_id != null &&
        Number(c.server_id) === parsedTargetServerId;

      if (matchById || matchByServerId) {
        found = true;
        const effectiveServerId =
          c.server_id != null && /^\d+$/.test(String(c.server_id).trim())
            ? parseInt(String(c.server_id).trim(), 10)
            : parsedTargetServerId;

        deletedRecord = {
          ...c,
          server_id: effectiveServerId,
          is_deleted: true,
          deleted_at: now,
          updated_at: now,
          sync_status: effectiveServerId != null ? 'pending_delete' : 'deleted_local',
        };
        return deletedRecord;
      }
      return c;
    });

    // Jika rekaman berasal dari halaman pagination server dan belum ada di localStorage
    if (!found && isObj) {
      deletedRecord = {
        ...idOrRecord,
        id: idOrRecord.id || (parsedTargetServerId != null ? `srv_${parsedTargetServerId}` : 'off_' + Date.now()),
        server_id: parsedTargetServerId,
        is_deleted: true,
        deleted_at: now,
        updated_at: now,
        sync_status: parsedTargetServerId != null ? 'pending_delete' : 'deleted_local',
      };
      updated.unshift(deletedRecord);
    }

    try {
      localStorage.setItem(STORAGE_KEYS.CALCULATIONS, JSON.stringify(updated));
      window.dispatchEvent(new Event('vimcs:calculations-changed'));
    } catch (e) {
      console.error('Error soft-deleting calculation:', e);
    }

    return deletedRecord;
  },

  /**
   * Pulihkan rekaman kalkulasi yang telah di-soft-delete.
   */
  restoreCalculation(id) {
    const targetId = String(id);
    const now = new Date().toISOString();
    const calculations = this.getAllCalculations();
    let restoredRecord = null;

    const updated = calculations.map((c) => {
      if (String(c.id) === targetId) {
        restoredRecord = {
          ...c,
          is_deleted: false,
          deleted_at: null,
          updated_at: now,
          // Pertahankan server_id agar backend Django memulihkan record soft-delete yang sama (tidak duplikat)
          sync_status: 'pending_sync',
        };
        return restoredRecord;
      }
      return c;
    });

    try {
      localStorage.setItem(STORAGE_KEYS.CALCULATIONS, JSON.stringify(updated));
      window.dispatchEvent(new Event('vimcs:calculations-changed'));
    } catch (e) {
      console.error('Error restoring calculation:', e);
    }

    return restoredRecord;
  },

  markAsSynced(syncedResults) {
    if (!Array.isArray(syncedResults) || syncedResults.length === 0) return;
    const calculations = this.getAllCalculations();

    const mapping = {};
    syncedResults.forEach((res) => {
      if (res.offline_id) {
        mapping[res.offline_id] = res;
      }
    });

    const updated = calculations.map((calc) => {
      const match = mapping[calc.id];
      if (match && !calc.is_deleted) {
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

  /**
   * Tandai daftar rekaman soft-delete yang penghapusannya sudah berhasil disinkronkan ke server
   */
  markDeletionsAsSynced(deletedItems = []) {
    if (!Array.isArray(deletedItems) || deletedItems.length === 0) return;
    const calculations = this.getAllCalculations();
    const now = new Date().toISOString();

    const idSet = new Set();
    const serverIdSet = new Set();
    deletedItems.forEach((item) => {
      if (!item) return;
      if (typeof item === 'string' || typeof item === 'number') {
        idSet.add(String(item));
      } else {
        if (item.id != null) idSet.add(String(item.id));
        if (item.offline_id != null) idSet.add(String(item.offline_id));
        if (item.server_id != null) serverIdSet.add(Number(item.server_id));
      }
    });

    let changed = false;
    const updated = calculations.map((calc) => {
      const matchId = idSet.has(String(calc.id));
      const matchServerId =
        calc.server_id != null && serverIdSet.has(Number(calc.server_id));
      if (calc.is_deleted && (matchId || matchServerId)) {
        changed = true;
        return {
          ...calc,
          sync_status: 'synced',
          synced_at: now,
        };
      }
      return calc;
    });

    if (changed) {
      try {
        localStorage.setItem(STORAGE_KEYS.CALCULATIONS, JSON.stringify(updated));
        window.dispatchEvent(new Event('vimcs:calculations-changed'));
      } catch (e) {
        console.error('Error updating delete sync status:', e);
      }
    }
  },

  /**
   * Merge data transaksi kalkulasi yang ditarik dari Server ke LocalStorage (Sinkronisasi 2 Arah: Server -> Client).
   * - Record lokal yang berstatus 'pending_sync' atau 'pending_delete' (soft-deleted) TIDAK ditimpa agar perubahan offline aman.
   * - Record dari server yang belum ada di lokal akan ditambahkan dengan status 'synced'.
   * - Record yang sudah ada di lokal (status 'synced' aktif) akan diperbarui dari server.
   * - Record lokal yang sudah 'synced' namun tidak lagi ada di server akan di-soft-delete otomatis.
   */
  mergeServerCalculations(serverRecords = []) {
    if (!Array.isArray(serverRecords)) {
      return { added: 0, updated: 0, removed: 0, total: this.getCalculations().length };
    }

    const localCalcs = this.getAllCalculations();
    const localByServerId = new Map();
    localCalcs.forEach((c, idx) => {
      if (c.server_id !== null && c.server_id !== undefined) {
        localByServerId.set(Number(c.server_id), { record: c, index: idx });
      }
    });

    const merged = [...localCalcs];
    const activeServerIdSet = new Set();
    const now = new Date().toISOString();
    let added = 0;
    let updated = 0;
    let removed = 0;

    serverRecords.forEach((srv) => {
      if (!srv || srv.id === null || srv.id === undefined) return;
      const srvIdNum = Number(srv.id);
      const isServerDeleted = Boolean(srv.is_deleted || srv.deleted_at);
      const existing = localByServerId.get(srvIdNum);

      // Jika server menandai record sebagai soft-deleted
      if (isServerDeleted) {
        if (existing && existing.record.sync_status !== 'pending_sync' && !existing.record.is_deleted) {
          merged[existing.index] = {
            ...existing.record,
            is_deleted: true,
            deleted_at: srv.deleted_at || now,
            sync_status: 'synced',
            synced_at: now,
          };
          removed++;
        }
        return;
      }

      activeServerIdSet.add(srvIdNum);
      const normalizedType = (srv.sounding_type || 'START').toUpperCase() === 'END' ? 'END' : 'START';

      const normalizedItems = (srv.items || []).map((item) => ({
        id: item.id,
        tank_id: item.tank_id ?? item.tank ?? null,
        tank: item.tank ?? item.tank_id ?? null,
        tank_code: item.tank_code || '',
        tank_name: item.tank_name || '',
        sounding_cm: parseFloat(item.sounding_cm) || 0,
        liter_per_cm: parseFloat(item.liter_per_cm) || 0,
        rate_per_0_1_cm: item.rate_per_0_1_cm != null ? parseFloat(item.rate_per_0_1_cm) : undefined,
        volume_liters: parseFloat(item.volume_liters) || 0,
        notes: item.notes || '',
      }));

      if (existing) {
        // Jangan timpa record lokal yang masih pending_sync atau sudah di-soft-delete lokal (pending_delete)
        if (
          existing.record.sync_status === 'pending_sync' ||
          existing.record.sync_status === 'pending_delete' ||
          existing.record.is_deleted
        ) {
          return;
        }
        merged[existing.index] = {
          ...existing.record,
          calculation_date: srv.calculation_date || existing.record.calculation_date,
          calculation_time: srv.calculation_time || existing.record.calculation_time || '06:00',
          shift: parseInt(srv.shift, 10) || 1,
          sounding_type: normalizedType,
          recorded_by: srv.recorded_by || '',
          notes: srv.notes || '',
          items: normalizedItems,
          total_sounding_cm: parseFloat(srv.total_sounding_cm) || 0,
          total_liters: parseFloat(srv.total_liters) || 0,
          sounding_summary: srv.sounding_summary || '',
          sync_status: 'synced',
          server_id: srvIdNum,
          is_deleted: false,
          deleted_at: null,
          created_at: srv.created_at || existing.record.created_at,
          updated_at: srv.updated_at || now,
          synced_at: now,
        };
        updated++;
      } else {
        merged.push({
          id: `srv_${srvIdNum}`,
          server_id: srvIdNum,
          calculation_date: srv.calculation_date,
          calculation_time: srv.calculation_time || '06:00',
          shift: parseInt(srv.shift, 10) || 1,
          sounding_type: normalizedType,
          recorded_by: srv.recorded_by || '',
          notes: srv.notes || '',
          items: normalizedItems,
          total_sounding_cm: parseFloat(srv.total_sounding_cm) || 0,
          total_liters: parseFloat(srv.total_liters) || 0,
          sounding_summary: srv.sounding_summary || '',
          sync_status: 'synced',
          is_deleted: false,
          deleted_at: null,
          created_at: srv.created_at || now,
          updated_at: srv.updated_at || now,
          synced_at: now,
        });
        added++;
      }
    });

    // Propagasi penghapusan dari server: jika record lokal berstatus 'synced' aktif
    // namun sudah tidak ada di daftar aktif server, tandai sebagai soft-deleted.
    for (let i = 0; i < merged.length; i++) {
      const rec = merged[i];
      if (
        !rec.is_deleted &&
        rec.sync_status === 'synced' &&
        rec.server_id !== null &&
        rec.server_id !== undefined &&
        !activeServerIdSet.has(Number(rec.server_id))
      ) {
        merged[i] = {
          ...rec,
          is_deleted: true,
          deleted_at: now,
          updated_at: now,
          sync_status: 'synced',
        };
        removed++;
      }
    }

    // Urutkan terbaru di atas berdasarkan tanggal DESC, lalu waktu DESC, lalu created_at DESC
    merged.sort((a, b) => {
      const dateCmp = String(b.calculation_date || '').localeCompare(String(a.calculation_date || ''));
      if (dateCmp !== 0) return dateCmp;
      const timeCmp = String(b.calculation_time || '').localeCompare(String(a.calculation_time || ''));
      if (timeCmp !== 0) return timeCmp;
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });

    try {
      localStorage.setItem(STORAGE_KEYS.CALCULATIONS, JSON.stringify(merged));
      window.dispatchEvent(new Event('vimcs:calculations-changed'));
    } catch (e) {
      console.error('Error merging server calculations:', e);
    }

    return {
      added,
      updated,
      removed,
      total: merged.filter((c) => !c.is_deleted).length,
    };
  },

  /**
   * Menghitung tanggal kemarin (YYYY-MM-DD) secara aman tanpa pergeseran timezone
   */
  getPreviousDateString(dateStr) {
    if (!dateStr || typeof dateStr !== 'string') return null;
    const parts = dateStr.split('-').map((p) => parseInt(p, 10));
    if (parts.length !== 3 || parts.some(isNaN)) return null;
    const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] - 1));
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  },

  /**
   * Menghitung selisih (Variance) antara Sounding START hari ini dengan Sounding END dari tanggal kemarin.
   * Mengembalikan null jika record bukan START atau tidak ada record END di tanggal kemarin.
   */
  getCrossDayVariance(startCalc, allCalculations = []) {
    if (!startCalc) return null;
    const type = (startCalc.sounding_type || 'START').toUpperCase();
    if (type !== 'START') return null;

    const prevDate = this.getPreviousDateString(startCalc.calculation_date);
    if (!prevDate) return null;

    const list = Array.isArray(allCalculations) && allCalculations.length > 0
      ? allCalculations
      : this.getCalculations();

    // Cari seluruh record END aktif (tidak terhapus) pada tanggal kemarin
    const yesterdayEnds = list.filter(
      (c) =>
        !c.is_deleted &&
        c.id !== startCalc.id &&
        c.calculation_date === prevDate &&
        (c.sounding_type || 'START').toUpperCase() === 'END'
    );

    if (yesterdayEnds.length === 0) return null;

    // Jika ada lebih dari satu END kemarin, ambil yang paling akhir (waktu / shift / created_at terbaru)
    yesterdayEnds.sort((a, b) => {
      const timeCmp = String(b.calculation_time || '').localeCompare(String(a.calculation_time || ''));
      if (timeCmp !== 0) return timeCmp;
      if ((b.shift || 0) !== (a.shift || 0)) return (b.shift || 0) - (a.shift || 0);
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });

    const prevEnd = yesterdayEnds[0];
    const startTotalLiters = Number(startCalc.total_liters || 0);
    const prevEndTotalLiters = Number(prevEnd.total_liters || 0);
    const startTotalCm = Number(startCalc.total_sounding_cm || 0);
    const prevEndTotalCm = Number(prevEnd.total_sounding_cm || 0);

    const diffLiters = Math.round((startTotalLiters - prevEndTotalLiters) * 100) / 100;
    const diffCm = Math.round((startTotalCm - prevEndTotalCm) * 100) / 100;

    // Rincian selisih per tangki / palka
    const prevMap = new Map();
    (prevEnd.items || []).forEach((it) => {
      const key = (it.tank_code || String(it.tank_id || it.tank || '')).toUpperCase();
      if (key) prevMap.set(key, it);
    });

    const startMap = new Map();
    (startCalc.items || []).forEach((it) => {
      const key = (it.tank_code || String(it.tank_id || it.tank || '')).toUpperCase();
      if (key) startMap.set(key, it);
    });

    const allKeys = Array.from(new Set([...prevMap.keys(), ...startMap.keys()]));
    const itemVariances = allKeys.map((key) => {
      const pItem = prevMap.get(key);
      const sItem = startMap.get(key);
      const prevCm = Number(pItem?.sounding_cm || 0);
      const startCm = Number(sItem?.sounding_cm || 0);
      const prevVol = Number(pItem?.volume_liters || 0);
      const startVol = Number(sItem?.volume_liters || 0);
      const dCm = Math.round((startCm - prevCm) * 100) / 100;
      const dVol = Math.round((startVol - prevVol) * 100) / 100;
      return {
        tank_code: sItem?.tank_code || pItem?.tank_code || key,
        tank_name: sItem?.tank_name || pItem?.tank_name || key,
        prevCm,
        startCm,
        diffCm: dCm,
        prevVol,
        startVol,
        diffVol: dVol,
        isDifferent: Math.abs(dVol) > 0.01 || Math.abs(dCm) > 0.01,
      };
    });

    const hasDiscrepancy =
      Math.abs(diffLiters) > 0.01 ||
      Math.abs(diffCm) > 0.01 ||
      itemVariances.some((iv) => iv.isDifferent);

    return {
      prevDate,
      prevEnd,
      startCalc,
      prevEndTotalCm,
      startTotalCm,
      diffCm,
      prevEndTotalLiters,
      startTotalLiters,
      diffLiters,
      hasDiscrepancy,
      itemVariances,
    };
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
