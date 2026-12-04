import React, { useState, useEffect, useCallback } from 'react';
import Header from './components/Header';
import Sidebar from './components/Sidebar';
import BottomNav from './components/BottomNav';
import Toast from './components/Toast';

import DashboardPage from './pages/DashboardPage';
import SoundingFormPage from './pages/SoundingFormPage';
import CalculationHistoryPage from './pages/CalculationHistoryPage';
import MasterTankPage from './pages/MasterTankPage';
import SyncSettingsPage from './pages/SyncSettingsPage';

import { storageService } from './services/storageService';
import { apiService } from './services/apiService';

export default function App() {
  const [activeTab, setActiveTab] = useState('dashboard');
  const [tanks, setTanks] = useState(() => storageService.getTanks());
  const [deletedTanks, setDeletedTanks] = useState(() => storageService.getDeletedTanks());
  const [calculations, setCalculations] = useState(() => storageService.getCalculations());
  const [deletedCalculations, setDeletedCalculations] = useState(() =>
    storageService.getDeletedCalculations()
  );
  const [settings, setSettings] = useState(() => storageService.getSettings());

  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [isServerReachable, setIsServerReachable] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isPulling, setIsPulling] = useState(false);

  const [editRecord, setEditRecord] = useState(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4000);
  }, []);

  // Refresh local data from storage
  const reloadData = useCallback(() => {
    setTanks(storageService.getTanks());
    setDeletedTanks(storageService.getDeletedTanks());
    setCalculations(storageService.getCalculations());
    setDeletedCalculations(storageService.getDeletedCalculations());
    setSettings(storageService.getSettings());
  }, []);

  // Cek konektivitas ke Django server
  const checkConnection = useCallback(async () => {
    if (!navigator.onLine) {
      setIsServerReachable(false);
      return false;
    }
    const reachable = await apiService.checkHealth();
    setIsServerReachable(reachable);
    return reachable;
  }, []);

  // Sinkronisasi 2 arah penuh (Client <-> Server)
  const handleSyncAll = useCallback(async () => {
    setIsSyncing(true);
    try {
      const res = await apiService.syncTwoWay();
      if (res.success) {
        const hasChanges =
          (res.pushed_count || 0) > 0 ||
          (res.deleted_count || 0) > 0 ||
          (res.deleted_tanks_count || 0) > 0 ||
          (res.pulled_added || 0) > 0 ||
          (res.pulled_removed || 0) > 0;
        showToast(res.message, hasChanges ? 'success' : 'info');
        reloadData();
      } else {
        showToast(res.message || 'Gagal menyinkronkan data dengan server', 'error');
        reloadData();
      }
    } catch (e) {
      showToast('Koneksi gagal atau server tidak merespon', 'error');
    } finally {
      setIsSyncing(false);
    }
  }, [reloadData, showToast]);

  // Tarik master tangki terbaru dari server
  const handlePullMaster = useCallback(async () => {
    setIsPulling(true);
    try {
      const res = await apiService.pullMasterTanks();
      if (res.success) {
        showToast(`Berhasil memperbarui ${res.count} master tangki dari server`, 'success');
        reloadData();
      } else {
        showToast(res.message || 'Gagal menarik master tangki dari server', 'error');
      }
    } catch (e) {
      showToast('Gagal menarik master tangki dari server', 'error');
    } finally {
      setIsPulling(false);
    }
  }, [reloadData, showToast]);

  // Efek inisialisasi & listener status jaringan
  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      checkConnection().then((reachable) => {
        if (reachable && settings.auto_sync && storageService.getPendingSyncCount() > 0) {
          handleSyncAll();
        }
      });
    };
    const handleOffline = () => {
      setIsOnline(false);
      setIsServerReachable(false);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    window.addEventListener('vimcs:tanks-changed', reloadData);
    window.addEventListener('vimcs:calculations-changed', reloadData);
    window.addEventListener('vimcs:settings-changed', reloadData);

    // Initial check
    checkConnection().then((reachable) => {
      if (reachable && settings.auto_sync) {
        handleSyncAll();
      }
    });

    // Interval ping berkala tiap 20 detik
    const interval = setInterval(checkConnection, 20000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('vimcs:tanks-changed', reloadData);
      window.removeEventListener('vimcs:calculations-changed', reloadData);
      window.removeEventListener('vimcs:settings-changed', reloadData);
      clearInterval(interval);
    };
  }, [checkConnection, handleSyncAll, reloadData, settings.auto_sync]);

  // Handlers
  const handleSaveCalculation = (data, autoSyncDirect = false) => {
    const saved = storageService.saveCalculation(data);
    showToast(
      editRecord ? 'Riwayat kalkulasi berhasil diperbarui' : 'Kalkulasi sounding berhasil disimpan di browser',
      'success'
    );
    setEditRecord(null);
    reloadData();

    if (autoSyncDirect && isOnline && isServerReachable) {
      handleSyncAll();
    }
    return saved;
  };

  const handleEditCalculation = (calc) => {
    setEditRecord(calc);
    setActiveTab('sounding-new');
  };

  const handleDeleteCalculation = async (calcOrId) => {
    const deleted = storageService.deleteCalculation(calcOrId);
    reloadData();

    if (deleted?.server_id != null && isOnline && isServerReachable) {
      try {
        const res = await apiService.deleteCalculationFromServer(deleted.server_id);
        if (res.success) {
          storageService.markDeletionsAsSynced([deleted]);
          showToast('Rekaman kalkulasi berhasil dihapus & disinkronkan ke server', 'success');
        } else {
          showToast(
            'Rekaman dihapus secara lokal (antre sync hapus ke server saat koneksi stabil)',
            'info'
          );
        }
      } catch (err) {
        console.warn('Gagal menghapus kalkulasi di server:', err);
        showToast(
          'Rekaman dihapus secara lokal (antre sync hapus ke server saat koneksi stabil)',
          'info'
        );
      }
      reloadData();
    } else if (deleted?.server_id != null) {
      showToast(
        'Rekaman dihapus offline (soft delete — akan disinkronkan ke server saat online)',
        'info'
      );
    } else {
      showToast('Rekaman offline berhasil dihapus (soft delete)', 'info');
    }

    return deleted;
  };

  const handleRestoreCalculation = async (id) => {
    const restored = storageService.restoreCalculation(id);
    if (!restored) return;
    reloadData();
    showToast('Rekaman kalkulasi berhasil dipulihkan', 'success');

    if (isOnline && isServerReachable) {
      if (restored.server_id != null) {
        const res = await apiService.restoreCalculationOnServer(restored.server_id);
        if (res.success) {
          storageService.markAsSynced([{ offline_id: restored.id, server_id: restored.server_id }]);
          reloadData();
          return;
        }
      }
      if (settings.auto_sync) {
        handleSyncAll();
      }
    }
  };

  const handleSaveTank = async (tankData) => {
    const saved = storageService.saveTank(tankData);
    showToast(`Master tangki ${saved.code} berhasil disimpan`, 'success');
    reloadData();

    // Push jika online
    if (isOnline && isServerReachable) {
      try {
        const serverTank = await apiService.pushTankToServer(saved);
        if (serverTank && serverTank.id) {
          storageService.saveTank({ ...saved, id: serverTank.id, server_id: serverTank.id });
          reloadData();
        }
      } catch (err) {
        console.warn('Gagal push tangki ke server secara langsung:', err);
      }
    }
  };

  const handleDeleteTank = async (id) => {
    const deleted = storageService.deleteTank(id);
    reloadData();

    // Hapus di server jika online & memiliki server_id
    if (deleted?.server_id != null && isOnline && isServerReachable) {
      try {
        const ok = await apiService.deleteTankFromServer(deleted.server_id);
        if (ok) {
          storageService.markTankDeletionSynced(deleted.server_id);
          showToast('Master tangki berhasil dihapus & disinkronkan ke server', 'success');
        } else {
          showToast('Master tangki dihapus lokal (antre sync hapus ke server)', 'info');
        }
      } catch (err) {
        console.warn('Gagal menghapus tangki di server:', err);
        showToast('Master tangki dihapus lokal (antre sync hapus ke server)', 'info');
      }
      reloadData();
    } else if (deleted?.server_id != null) {
      showToast('Master tangki dihapus offline (akan disinkronkan saat online)', 'info');
    } else {
      showToast('Master tangki berhasil dihapus (soft delete)', 'info');
    }
  };

  const handleRestoreTank = async (id) => {
    const restored = storageService.restoreTank(id);
    if (!restored) return;
    reloadData();
    showToast(`Master tangki ${restored.code || ''} berhasil dipulihkan`, 'success');

    if (isOnline && isServerReachable) {
      try {
        let serverTank = null;
        if (restored.server_id != null) {
          serverTank = await apiService.restoreTankOnServer(restored.server_id);
        }
        if (!serverTank) {
          serverTank = await apiService.pushTankToServer(restored);
        }
        if (serverTank && serverTank.id) {
          storageService.saveTank({
            ...restored,
            id: serverTank.id,
            server_id: serverTank.id,
            sync_status: 'synced',
          });
          reloadData();
        }
      } catch (err) {
        console.warn('Gagal memulihkan tangki ke server:', err);
      }
    }
  };

  const handleResetAll = () => {
    storageService.resetAll();
    showToast('Penyimpanan lokal berhasil direset ke setelan awal', 'info');
    reloadData();
  };

  const pendingDeleteCalcCount = deletedCalculations.filter(
    (c) => c.sync_status === 'pending_delete'
  ).length;
  const pendingDeleteTankCount = deletedTanks.filter(
    (t) => t.sync_status === 'pending_delete'
  ).length;
  const pendingDeleteCount = pendingDeleteCalcCount + pendingDeleteTankCount;
  const pendingCount =
    calculations.filter((c) => c.sync_status === 'pending_sync').length + pendingDeleteCount;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans">
      {/* Toast Alert */}
      <Toast toast={toast} onClose={() => setToast(null)} />

      {/* Top Header */}
      <Header
        isOnline={isOnline}
        isServerReachable={isServerReachable}
        pendingCount={pendingCount}
        onSync={handleSyncAll}
        isSyncing={isSyncing}
        onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
      />

      <div className="flex-1 flex max-w-7xl w-full mx-auto">
        {/* Sidebar */}
        <Sidebar
          activeTab={activeTab}
          onSelectTab={(tab) => {
            if (tab === 'sounding-new' && activeTab !== 'sounding-new') {
              setEditRecord(null);
            }
            setActiveTab(tab);
          }}
          isOpen={isSidebarOpen}
          onClose={() => setIsSidebarOpen(false)}
          pendingCount={pendingCount}
          tankCount={tanks.length}
        />

        {/* Main Content Area */}
        <main className="flex-1 p-3.5 sm:p-6 pb-24 md:pb-10 overflow-y-auto max-w-full">
          {activeTab === 'dashboard' && (
            <DashboardPage
              tanks={tanks}
              calculations={calculations}
              pendingCount={pendingCount}
              onNavigate={(tab) => {
                if (tab === 'sounding-new') setEditRecord(null);
                setActiveTab(tab);
              }}
              onSync={handleSyncAll}
              isSyncing={isSyncing}
            />
          )}

          {activeTab === 'sounding-new' && (
            <SoundingFormPage
              tanks={tanks}
              calculations={calculations}
              editRecord={editRecord}
              onSave={handleSaveCalculation}
              onCancelEdit={() => {
                setEditRecord(null);
                setActiveTab('history');
              }}
              showToast={showToast}
              isOnline={isOnline && isServerReachable}
              onSyncDirect={handleSyncAll}
            />
          )}

          {activeTab === 'history' && (
            <CalculationHistoryPage
              calculations={calculations}
              deletedCalculations={deletedCalculations}
              tanks={tanks}
              onEdit={handleEditCalculation}
              onDelete={handleDeleteCalculation}
              onRestore={handleRestoreCalculation}
              onSyncAll={handleSyncAll}
              isSyncing={isSyncing}
              isServerReachable={isOnline && isServerReachable}
            />
          )}

          {activeTab === 'master-tanks' && (
            <MasterTankPage
              tanks={tanks}
              deletedTanks={deletedTanks}
              onSaveTank={handleSaveTank}
              onDeleteTank={handleDeleteTank}
              onRestoreTank={handleRestoreTank}
              onPullMaster={handlePullMaster}
              isPulling={isPulling}
            />
          )}

          {activeTab === 'sync-settings' && (
            <SyncSettingsPage
              settings={settings}
              onSaveSettings={(s) => {
                storageService.saveSettings(s);
                reloadData();
                checkConnection();
              }}
              isOnline={isOnline}
              isServerReachable={isServerReachable}
              pendingCount={pendingCount}
              pendingDeleteCount={pendingDeleteCount}
              onSyncAll={handleSyncAll}
              onPullMaster={handlePullMaster}
              onResetAll={handleResetAll}
              isSyncing={isSyncing}
              calculations={calculations}
              tanks={tanks}
              showToast={showToast}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <BottomNav
        activeTab={activeTab}
        onSelectTab={(tab) => {
          if (tab === 'sounding-new' && activeTab !== 'sounding-new') {
            setEditRecord(null);
          }
          setActiveTab(tab);
        }}
        pendingCount={pendingCount}
      />
    </div>
  );
}
