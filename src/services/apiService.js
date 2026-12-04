/**
 * VIMCS Offline API Service
 * Menangani komunikasi dan sinkronisasi data dengan backend Django API.
 */

import { storageService, PRODUCTION_API_URL } from './storageService.js';

export const apiService = {
  getBaseUrl() {
    const settings = storageService.getSettings();
    let url = (settings.api_base_url || import.meta.env.VITE_API_BASE_URL || PRODUCTION_API_URL).trim();

    // Pastikan selalu menuju IP backend server 103.15.226.184, TIDAK localhost, 127.0.0.X, atau 0.0.0.0
    if (
      !url ||
      url.includes('127.0.0') ||
      url.includes('127.0.1') ||
      url.includes('localhost') ||
      url.includes('0.0.0.0')
    ) {
      url = PRODUCTION_API_URL;
    }

    return url.replace(/\/+$/, '');
  },

  /**
   * Cek apakah perlu melewati HTTPS Serverless Proxy (/api/proxy).
   * Diperlukan saat aplikasi dibuka lewat HTTPS (Vercel) sementara backend masih HTTP (103.15.226.184),
   * agar tidak diblokir Mixed Content di Edge, Mobile Chrome, Safari, dan browser lain.
   */
  shouldUseHttpsProxy(baseUrl) {
    const isPageHttps =
      typeof window !== 'undefined' && window.location?.protocol === 'https:';
    return isPageHttps && String(baseUrl || '').toLowerCase().startsWith('http://');
  },

  /**
   * Membangun URL endpoint yang otomatis aman dari Mixed Content di semua browser
   */
  buildUrl(endpointPath, queryParams = {}) {
    const baseUrl = this.getBaseUrl();
    let cleanPath = String(endpointPath || '')
      .replace(/^\/+/, '')
      .replace(/^api\/+/, '');
    if (cleanPath && !cleanPath.endsWith('/')) {
      cleanPath += '/';
    }

    const params = new URLSearchParams();
    Object.entries(queryParams || {}).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        params.append(k, String(v));
      }
    });

    if (this.shouldUseHttpsProxy(baseUrl)) {
      const proxyParams = new URLSearchParams();
      proxyParams.set('path', cleanPath);
      proxyParams.set('target', baseUrl);
      for (const [k, v] of params.entries()) {
        proxyParams.append(k, v);
      }
      return `/api/proxy?${proxyParams.toString()}`;
    }

    const qs = params.toString() ? `?${params.toString()}` : '';
    return `${baseUrl}/api/${cleanPath}${qs}`;
  },

  /**
   * Cek koneksi ke server backend
   */
  async checkHealth() {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);

      const targetUrl = this.buildUrl('jetty-tanks/');
      const response = await fetch(targetUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);
      return response.ok;
    } catch (e) {
      return false;
    }
  },

  /**
   * Pengujian diagnostik koneksi mendalam untuk halaman Settings
   */
  async testConnection() {
    const baseUrl = this.getBaseUrl();
    const useProxy = this.shouldUseHttpsProxy(baseUrl);
    const effectiveTarget = this.buildUrl('jetty-tanks/');
    const displayTarget = useProxy
      ? `HTTPS Proxy (/api/proxy) → ${baseUrl}/api/jetty-tanks/`
      : `${baseUrl}/api/jetty-tanks/`;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 8000);

      const response = await fetch(effectiveTarget, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (response.ok) {
        return {
          ok: true,
          status: response.status,
          message: useProxy
            ? `Berhasil terhubung via HTTPS Proxy ke ${baseUrl} (HTTP ${response.status})`
            : `Berhasil terhubung langsung ke backend server (HTTP ${response.status})`,
          endpoint: displayTarget,
        };
      }
      return {
        ok: false,
        status: response.status,
        message: `Server merespon dengan status error HTTP ${response.status}`,
        endpoint: displayTarget,
      };
    } catch (err) {
      let reason = err.message || 'Koneksi gagal';
      if (err.name === 'AbortError') {
        reason = 'Timeout: Server tidak merespon dalam 8 detik';
      }
      return {
        ok: false,
        status: null,
        message: reason,
        endpoint: displayTarget,
      };
    }
  },

  /**
   * Tarik daftar master tangki terbaru dari server
   */
  async pullMasterTanks() {
    try {
      const response = await fetch(this.buildUrl('jetty-tanks/'), {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      if (Array.isArray(data) && data.length > 0) {
        const mergedActive = storageService.mergeServerTanks(data);
        return { success: true, count: mergedActive.length, data: mergedActive };
      }
      return { success: false, message: 'Tidak ada data master di server' };
    } catch (e) {
      return { success: false, message: e.message || 'Gagal terhubung ke server' };
    }
  },

  /**
   * Hapus (soft/hard delete) satu rekaman kalkulasi di server berdasarkan server_id
   */
  async deleteCalculationFromServer(serverId) {
    try {
      const numericId =
        typeof serverId === 'number'
          ? serverId
          : /^\d+$/.test(String(serverId || '').trim())
          ? parseInt(String(serverId).trim(), 10)
          : NaN;

      if (isNaN(numericId)) {
        return { success: true, skipped: true, message: 'Tidak memiliki server_id' };
      }

      const url = this.buildUrl(`jetty-calculations/${numericId}/`);
      let response = await fetch(url, {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
      });

      // Fallback ke PATCH soft-delete jika backend menolak DELETE (HTTP 405)
      if (response.status === 405) {
        response = await fetch(url, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            is_deleted: true,
            deleted_at: new Date().toISOString(),
          }),
        });
      }

      // 200, 202, 204 = berhasil dihapus; 404 = sudah tidak ada di server
      if (response.ok || response.status === 404) {
        return {
          success: true,
          alreadyDeleted: response.status === 404,
        };
      }

      let errDetail = `HTTP ${response.status}: ${response.statusText}`;
      try {
        const errData = await response.json();
        if (errData?.detail || errData?.error || errData?.message) {
          errDetail = errData.detail || errData.error || errData.message;
        }
      } catch (_) {}

      return { success: false, message: errDetail };
    } catch (e) {
      return {
        success: false,
        message: e.message || 'Gagal menghapus data kalkulasi di server',
      };
    }
  },

  /**
   * Pulihkan rekaman kalkulasi yang di-soft-delete di server (POST /api/jetty-calculations/{id}/restore/)
   */
  async restoreCalculationOnServer(serverId) {
    try {
      const numericId =
        typeof serverId === 'number'
          ? serverId
          : /^\d+$/.test(String(serverId || '').trim())
          ? parseInt(String(serverId).trim(), 10)
          : NaN;
      if (isNaN(numericId)) return { success: false };

      const response = await fetch(this.buildUrl(`jetty-calculations/${numericId}/restore/`), {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) return { success: false, status: response.status };
      const data = await response.json();
      return { success: true, data };
    } catch (e) {
      return { success: false, message: e.message };
    }
  },

  /**
   * Pulihkan master tangki yang di-soft-delete di server (POST /api/jetty-tanks/{id}/restore/)
   */
  async restoreTankOnServer(serverId) {
    try {
      const numericId =
        typeof serverId === 'number'
          ? serverId
          : /^\d+$/.test(String(serverId || '').trim())
          ? parseInt(String(serverId).trim(), 10)
          : NaN;
      if (isNaN(numericId)) return null;

      const response = await fetch(this.buildUrl(`jetty-tanks/${numericId}/restore/`), {
        method: 'POST',
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) return null;
      return await response.json();
    } catch (e) {
      return null;
    }
  },

  /**
   * Sinkronkan seluruh antrean soft-delete kalkulasi lokal (pending_delete) ke server
   */
  async syncDeletedCalculations() {
    const pendingDeletes = storageService.getPendingDeleteCalculations();
    if (pendingDeletes.length === 0) {
      return { success: true, deleted_count: 0, failed_count: 0, message: '' };
    }

    let deletedCount = 0;
    let failedCount = 0;
    let lastError = '';

    for (const calc of pendingDeletes) {
      const res = await this.deleteCalculationFromServer(calc.server_id);
      if (res.success) {
        storageService.markDeletionsAsSynced([calc]);
        deletedCount++;
      } else {
        failedCount++;
        lastError = res.message || 'Gagal menghapus di server';
      }
    }

    return {
      success: failedCount === 0,
      deleted_count: deletedCount,
      failed_count: failedCount,
      message:
        failedCount > 0
          ? `${deletedCount} penghapusan tersinkron, ${failedCount} gagal: ${lastError}`
          : `${deletedCount} penghapusan berhasil disinkronkan ke server.`,
    };
  },

  /**
   * Sinkronkan seluruh antrean soft-delete master tangki lokal (pending_delete) ke server
   */
  async syncDeletedTanks() {
    const pendingDeletes = storageService.getPendingDeleteTanks();
    if (pendingDeletes.length === 0) {
      return { success: true, deleted_count: 0, failed_count: 0 };
    }

    let deletedCount = 0;
    let failedCount = 0;

    for (const tank of pendingDeletes) {
      const serverId = tank.server_id ?? tank.id;
      const ok = await this.deleteTankFromServer(serverId);
      if (ok) {
        storageService.markTankDeletionSynced(serverId);
        deletedCount++;
      } else {
        failedCount++;
      }
    }

    return {
      success: failedCount === 0,
      deleted_count: deletedCount,
      failed_count: failedCount,
    };
  },

  /**
   * Kirim antrean kalkulasi offline ke server melalui endpoint bulk-sync
   */
  async syncCalculations() {
    const allCalcs = storageService.getCalculations();
    const pendingCalcs = allCalcs.filter((c) => !c.is_deleted && c.sync_status === 'pending_sync');

    if (pendingCalcs.length === 0) {
      return { success: true, message: 'Semua data kalkulasi sudah tersinkronisasi.', synced_count: 0 };
    }

    try {
      const allTanks = storageService.getTanks();

      const payload = {
        records: pendingCalcs.map((calc) => {
          let serverId = calc.server_id;
          if (typeof serverId === 'string' && /^\d+$/.test(serverId.trim())) {
            serverId = parseInt(serverId.trim(), 10);
          } else if (typeof serverId !== 'number') {
            serverId = null;
          }

          return {
            offline_id: calc.id,
            server_id: serverId,
            calculation_date: calc.calculation_date,
            calculation_time: calc.calculation_time,
            shift: calc.shift,
            sounding_type: (calc.sounding_type || 'START').toUpperCase(),
            recorded_by: calc.recorded_by,
            notes: calc.notes,
            items: (calc.items || []).map((item) => {
              const rawTankId = item.tank_id || item.tank;
              let numericTankId = null;

              // 1. Cek apakah rawTankId sudah numerik
              if (typeof rawTankId === 'number') {
                numericTankId = rawTankId;
              } else if (typeof rawTankId === 'string' && /^\d+$/.test(rawTankId.trim())) {
                numericTankId = parseInt(rawTankId.trim(), 10);
              } else {
                // 2. Jika offline ID (misal: 'tk_...'), cari di master tangki lokal
                const matchedTank = allTanks.find(
                  (t) =>
                    t.id === rawTankId ||
                    (item.tank_code &&
                      t.code &&
                      t.code.toUpperCase() === item.tank_code.toUpperCase())
                );
                if (matchedTank) {
                  if (typeof matchedTank.id === 'number') {
                    numericTankId = matchedTank.id;
                  } else if (
                    matchedTank.server_id &&
                    (typeof matchedTank.server_id === 'number' ||
                      /^\d+$/.test(String(matchedTank.server_id).trim()))
                  ) {
                    numericTankId = parseInt(String(matchedTank.server_id).trim(), 10);
                  }
                }
              }

              return {
                tank_id: numericTankId, // Hanya kirim number atau null (jangan string 'tk_...')
                tank_code: item.tank_code,
                sounding_cm: item.sounding_cm,
                liter_per_cm: item.liter_per_cm,
                notes: item.notes,
              };
            }),
          };
        }),
      };

      const response = await fetch(this.buildUrl('jetty-calculations/bulk-sync/'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        let errDetail = `HTTP ${response.status}: ${response.statusText}`;
        try {
          const errData = await response.json();
          if (errData.detail || errData.error || errData.message) {
            errDetail = errData.detail || errData.error || errData.message;
          }
        } catch (_) {}
        throw new Error(errDetail);
      }

      const resData = await response.json();
      if (resData.status === 'success' && Array.isArray(resData.results)) {
        storageService.markAsSynced(resData.results);
        return {
          success: true,
          synced_count: resData.synced_count,
          message: `Berhasil menyinkronkan ${resData.synced_count} catatan ke server.`,
        };
      } else {
        throw new Error(resData.message || 'Format respon server tidak dikenali');
      }
    } catch (e) {
      return {
        success: false,
        message: e.message || 'Gagal mengirim data ke server',
        synced_count: 0,
      };
    }
  },

  /**
   * Normalisasi 1 record kalkulasi dari server agar seragam dengan format penyimpanan lokal
   */
  normalizeServerCalculation(srv) {
    if (!srv || typeof srv !== 'object') return null;
    if (srv.is_deleted || srv.deleted_at) return null;
    const srvIdNum = typeof srv.id === 'number' ? srv.id : parseInt(srv.id, 10);
    const normalizedType = String(srv.sounding_type || 'START').toUpperCase() === 'END' ? 'END' : 'START';
    const normalizedItems = (Array.isArray(srv.items) ? srv.items : []).map((it) => ({
      tank_id: it.tank ?? it.tank_id ?? null,
      tank_code: it.tank_code || '',
      tank_name: it.tank_name || '',
      sounding_cm: parseFloat(it.sounding_cm) || 0,
      liter_per_cm: parseFloat(it.liter_per_cm) || 0,
      volume_liters: parseFloat(it.volume_liters) || 0,
      notes: it.notes || '',
    }));

    return {
      id: !isNaN(srvIdNum) ? `srv_${srvIdNum}` : String(srv.id || ''),
      server_id: !isNaN(srvIdNum) ? srvIdNum : null,
      calculation_date: srv.calculation_date || '',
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
      created_at: srv.created_at || '',
      updated_at: srv.updated_at || '',
    };
  },

  /**
   * Ambil riwayat kalkulasi secara terpaginasi dari server (GET /api/jetty-calculations/?page=&page_size=)
   */
  async getCalculationsPaginated({
    page = 1,
    pageSize = 10,
    search = '',
    shift = 'ALL',
    soundingType = 'ALL',
    signal,
  } = {}) {
    try {
      const queryParams = {
        page,
        page_size: pageSize,
      };
      if (search && search.trim()) {
        queryParams.search = search.trim();
      }
      if (shift && String(shift).toUpperCase() !== 'ALL') {
        queryParams.shift = shift;
      }
      if (soundingType && String(soundingType).toUpperCase() !== 'ALL') {
        queryParams.sounding_type = soundingType;
      }

      const response = await fetch(this.buildUrl('jetty-calculations/', queryParams), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal,
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();

      // Kompatibel dengan response terpaginasi DRF maupun fallback array mentah
      if (Array.isArray(data)) {
        const normalized = data.map((r) => this.normalizeServerCalculation(r)).filter(Boolean);
        const total = normalized.length;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const safePage = Math.min(Math.max(1, page), totalPages);
        const startIdx = (safePage - 1) * pageSize;
        return {
          success: true,
          results: normalized.slice(startIdx, startIdx + pageSize),
          count: total,
          totalPages,
          currentPage: safePage,
          pageSize,
          hasNext: safePage < totalPages,
          hasPrevious: safePage > 1,
        };
      }

      const rawResults = Array.isArray(data?.results) ? data.results : [];
      const normalized = rawResults.map((r) => this.normalizeServerCalculation(r)).filter(Boolean);
      const count = typeof data?.count === 'number' ? data.count : normalized.length;
      const effectivePageSize = typeof data?.page_size === 'number' && data.page_size > 0 ? data.page_size : pageSize;
      const totalPages =
        typeof data?.total_pages === 'number'
          ? Math.max(1, data.total_pages)
          : Math.max(1, Math.ceil(count / effectivePageSize));
      const currentPage = typeof data?.current_page === 'number' ? data.current_page : page;

      return {
        success: true,
        results: normalized,
        count,
        totalPages,
        currentPage,
        pageSize: effectivePageSize,
        hasNext: Boolean(data?.next) || currentPage < totalPages,
        hasPrevious: Boolean(data?.previous) || currentPage > 1,
      };
    } catch (e) {
      if (e?.name === 'AbortError') {
        return { success: false, aborted: true, results: [], count: 0, totalPages: 1, currentPage: page, pageSize };
      }
      return {
        success: false,
        message: e.message || 'Gagal memuat riwayat kalkulasi dari server',
        results: [],
        count: 0,
        totalPages: 1,
        currentPage: page,
        pageSize,
      };
    }
  },

  /**
   * Tarik riwayat transaksi kalkulasi dari server ke lokal (Server -> Client)
   */
  async pullCalculations() {
    try {
      const response = await fetch(this.buildUrl('jetty-calculations/', { all: 'true' }), {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const data = await response.json();
      const records = Array.isArray(data)
        ? data
        : Array.isArray(data?.results)
        ? data.results
        : [];

      const mergeResult = storageService.mergeServerCalculations(records);
      return {
        success: true,
        total_server: records.length,
        added_count: mergeResult.added,
        updated_count: mergeResult.updated,
        removed_count: mergeResult.removed || 0,
        message: `Berhasil menarik ${records.length} data dari server (${mergeResult.added} baru, ${mergeResult.updated} diperbarui${mergeResult.removed ? `, ${mergeResult.removed} terhapus` : ''}).`,
      };
    } catch (e) {
      return {
        success: false,
        total_server: 0,
        added_count: 0,
        updated_count: 0,
        removed_count: 0,
        message: e.message || 'Gagal menarik riwayat transaksi dari server',
      };
    }
  },

  /**
   * Sinkronisasi 2 Arah penuh (Hapus Pending + Master + Push Client -> Server + Pull Server -> Client)
   */
  async syncTwoWay() {
    // 1. Sinkronkan antrean soft-delete master tangki sebelum tarik master
    let deletedTanksCount = 0;
    try {
      const delTankRes = await this.syncDeletedTanks();
      deletedTanksCount = delTankRes.deleted_count || 0;
    } catch (err) {
      console.warn('Gagal menyinkronkan penghapusan tangki:', err);
    }

    // 2. Tarik master tangki terbaru terlebih dahulu
    let masterCount = 0;
    try {
      const masterRes = await this.pullMasterTanks();
      if (masterRes.success) masterCount = masterRes.count || 0;
    } catch (err) {
      console.warn('Gagal menarik master tangki:', err);
    }

    // 3. Sinkronkan antrean soft-delete kalkulasi lokal ke server terlebih dahulu
    const delCalcRes = await this.syncDeletedCalculations();

    // 4. Push data offline lokal yang pending ke server (Client -> Server)
    const pushRes = await this.syncCalculations();
    if (!pushRes.success) {
      return {
        success: false,
        pushed_count: 0,
        deleted_count: delCalcRes.deleted_count || 0,
        deleted_tanks_count: deletedTanksCount,
        pulled_added: 0,
        pulled_updated: 0,
        pulled_removed: 0,
        message: pushRes.message || 'Gagal mengirim data lokal ke server',
      };
    }

    // 5. Pull riwayat transaksi terbaru dari server ke lokal (Server -> Client)
    const pullRes = await this.pullCalculations();
    if (!pullRes.success) {
      const totalChanges = (pushRes.synced_count || 0) + (delCalcRes.deleted_count || 0);
      return {
        success: totalChanges > 0,
        pushed_count: pushRes.synced_count || 0,
        deleted_count: delCalcRes.deleted_count || 0,
        deleted_tanks_count: deletedTanksCount,
        pulled_added: 0,
        pulled_updated: 0,
        pulled_removed: 0,
        message:
          totalChanges > 0
            ? `Berhasil sinkron ${totalChanges} perubahan lokal ke server, namun gagal tarik data server: ${pullRes.message}`
            : pullRes.message,
      };
    }

    const parts = [];
    if (pushRes.synced_count > 0) parts.push(`${pushRes.synced_count} terkirim ke server`);
    if (delCalcRes.deleted_count > 0) parts.push(`${delCalcRes.deleted_count} penghapusan disinkronkan`);
    if (deletedTanksCount > 0) parts.push(`${deletedTanksCount} tangki dihapus di server`);
    if (pullRes.added_count > 0) parts.push(`${pullRes.added_count} baru dari server`);
    if (pullRes.updated_count > 0) parts.push(`${pullRes.updated_count} diperbarui`);
    if (pullRes.removed_count > 0) parts.push(`${pullRes.removed_count} ditandai terhapus`);
    if (delCalcRes.failed_count > 0) parts.push(`${delCalcRes.failed_count} penghapusan gagal (akan dicoba lagi)`);

    const summaryMsg =
      parts.length > 0
        ? `Sync 2 Arah selesai: ${parts.join(', ')}.`
        : `Sync 2 Arah selesai: semua data lokal & server sudah sinkron (${pullRes.total_server} rekaman server).`;

    return {
      success: delCalcRes.failed_count === 0,
      master_count: masterCount,
      pushed_count: pushRes.synced_count || 0,
      deleted_count: delCalcRes.deleted_count || 0,
      deleted_tanks_count: deletedTanksCount,
      pulled_added: pullRes.added_count || 0,
      pulled_updated: pullRes.updated_count || 0,
      pulled_removed: pullRes.removed_count || 0,
      total_server: pullRes.total_server || 0,
      message: summaryMsg,
    };
  },

  /**
   * Kirim master tangki lokal ke server jika user membuat tangki baru secara offline
   */
  async pushTankToServer(tank) {
    try {
      const payload = {
        code: tank.code,
        name: tank.name,
        liter_per_cm: tank.liter_per_cm,
        capacity_liters: tank.capacity_liters || 0,
        is_active: tank.is_active,
        display_order: tank.display_order || 0,
        notes: tank.notes || '',
      };

      const serverId = tank.server_id || (typeof tank.id === 'number' ? tank.id : null);
      const isExistingOnServer = Boolean(serverId);

      const url = this.buildUrl(
        isExistingOnServer ? `jetty-tanks/${serverId}/` : 'jetty-tanks/'
      );

      const method = isExistingOnServer ? 'PUT' : 'POST';

      const response = await fetch(url, {
        method,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (e) {
      console.warn('Gagal push tank ke server, tetap disimpan offline:', e);
      return null;
    }
  },

  /**
   * Hapus master tangki di server jika terkoneksi
   */
  async deleteTankFromServer(id) {
    try {
      const serverId = typeof id === 'number' ? id : parseInt(id, 10);
      if (isNaN(serverId)) return true;

      const url = this.buildUrl(`jetty-tanks/${serverId}/`);
      let response = await fetch(url, {
        method: 'DELETE',
        headers: {
          'Accept': 'application/json',
        },
      });

      if (response.status === 405) {
        response = await fetch(url, {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
          },
          body: JSON.stringify({
            is_deleted: true,
            is_active: false,
            deleted_at: new Date().toISOString(),
          }),
        });
      }

      return response.ok || response.status === 404;
    } catch (e) {
      console.warn('Gagal hapus tank di server:', e);
      return false;
    }
  },
};
