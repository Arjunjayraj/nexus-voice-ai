import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AuthUser,
  BusinessType,
  DashboardSnapshot,
  PaymentMethod,
  ShopProfile,
} from '../../shared/types.ts';
import { auth } from '../firebase.ts';
import {
  loadOrSeedUserShop,
  replaceShopDatasetInFirestore,
  saveShopProfileToFirestore,
  syncSnapshotDiffToFirestore,
} from '../services/firestoreStore.ts';

interface UseStoreDashboardOptions {
  authUser: AuthUser | null;
  authToken: string | null;
  onUnauthorized: () => void;
}

export function useStoreDashboard({
  authUser,
  authToken,
  onUnauthorized,
}: UseStoreDashboardOptions) {
  const [snapshot, setSnapshotState] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const snapshotRef = useRef<DashboardSnapshot | null>(null);
  const syncedSnapshotRef = useRef<DashboardSnapshot | null>(null);
  const firestoreQueueRef = useRef<Promise<void>>(Promise.resolve());

  const getFreshToken = useCallback(async (): Promise<string | null> => {
    if (auth.currentUser) {
      try {
        return await auth.currentUser.getIdToken();
      } catch {
        return authToken;
      }
    }
    return authToken;
  }, [authToken]);

  const authHeaders = useCallback(
    async (extra: Record<string, string> = {}): Promise<Record<string, string>> => {
      const token = await getFreshToken();
      if (!token) return extra;
      return {
        ...extra,
        Authorization: `Bearer ${token}`,
      };
    },
    [getFreshToken],
  );

  const handleAuthResponse = useCallback(
    (res: Response) => {
      if (res.status === 401) {
        onUnauthorized();
        throw new Error('Firebase session expired. Please sign in again.');
      }
    },
    [onUnauthorized],
  );

  const enqueueFirestoreWrite = useCallback((task: () => Promise<void>) => {
    const run = firestoreQueueRef.current.then(task, task);
    firestoreQueueRef.current = run.catch(() => {});
    return run;
  }, []);

  const applySnapshotLocally = useCallback((nextSnapshot: DashboardSnapshot) => {
    snapshotRef.current = nextSnapshot;
    setSnapshotState(nextSnapshot);
  }, []);

  const applySnapshotAndSyncFirestore = useCallback(
    async (nextSnapshot: DashboardSnapshot) => {
      applySnapshotLocally(nextSnapshot);
      if (!authUser?.uid) return;
      const uid = authUser.uid;
      await enqueueFirestoreWrite(async () => {
        if (auth.currentUser?.uid !== uid) return;
        const prevSynced = syncedSnapshotRef.current;
        if (!prevSynced) return;
        await syncSnapshotDiffToFirestore(uid, prevSynced, nextSnapshot);
        syncedSnapshotRef.current = nextSnapshot;
      });
    },
    [applySnapshotLocally, authUser?.uid, enqueueFirestoreWrite],
  );

  const loadAndHydrate = useCallback(async (): Promise<boolean> => {
    if (!authUser || !authToken) return false;
    setLoading(true);
    try {
      const firestoreState = await loadOrSeedUserShop(authUser);
      const res = await fetch('/api/store/hydrate', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ state: firestoreState }),
      });
      handleAuthResponse(res);
      const data = (await res.json()) as { ok: boolean; snapshot?: DashboardSnapshot; error?: string };
      if (!res.ok || !data.ok || !data.snapshot) {
        throw new Error(data.error || 'Failed to initialize store workspace.');
      }
      syncedSnapshotRef.current = data.snapshot;
      applySnapshotLocally(data.snapshot);
      setError(null);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sync store database.');
      return false;
    } finally {
      setLoading(false);
    }
  }, [applySnapshotLocally, authHeaders, authToken, authUser, handleAuthResponse]);

  useEffect(() => {
    if (!authUser || !authToken) {
      snapshotRef.current = null;
      syncedSnapshotRef.current = null;
      setSnapshotState(null);
      return;
    }

    let cancelled = false;
    let ws: WebSocket | null = null;

    void (async () => {
      const hydrated = await loadAndHydrate();
      if (cancelled || !hydrated) return;

      const freshToken = (await getFreshToken()) || authToken;
      if (cancelled || !freshToken) return;

      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(
        `${protocol}//${window.location.host}/ws/state?token=${encodeURIComponent(freshToken)}`,
      );

      ws.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data as string) as {
            type?: string;
            snapshot?: DashboardSnapshot;
          };
          if (payload.type === 'snapshot' && payload.snapshot) {
            applySnapshotLocally(payload.snapshot);
          }
        } catch {
          // Ignore malformed message
        }
      };
    })();

    return () => {
      cancelled = true;
      if (ws) {
        ws.close();
      }
    };
  }, [applySnapshotLocally, authToken, authUser, getFreshToken, loadAndHydrate]);

  const recordManualSale = useCallback(
    async (payload: {
      items: Array<{ itemQuery: string; quantity: number }>;
      paymentMethod: PaymentMethod;
      customerName?: string;
      note?: string;
    }) => {
      const res = await fetch('/api/sales', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      handleAuthResponse(res);
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        snapshot?: DashboardSnapshot;
      };
      if (data.snapshot) {
        await applySnapshotAndSyncFirestore(data.snapshot);
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to record sale.');
      }
      return data;
    },
    [applySnapshotAndSyncFirestore, authHeaders, handleAuthResponse],
  );

  const recordManualPurchase = useCallback(
    async (payload: {
      items: Array<{ itemQuery: string; quantity: number; unitCost?: number }>;
      supplierName: string;
      paymentMethod: PaymentMethod;
      note?: string;
    }) => {
      const res = await fetch('/api/purchases', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      handleAuthResponse(res);
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        snapshot?: DashboardSnapshot;
      };
      if (data.snapshot) {
        await applySnapshotAndSyncFirestore(data.snapshot);
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to record purchase.');
      }
      return data;
    },
    [applySnapshotAndSyncFirestore, authHeaders, handleAuthResponse],
  );

  const updateInventory = useCallback(
    async (payload: {
      itemQuery: string;
      operation: 'add' | 'subtract' | 'set';
      quantity: number;
      sellingPrice?: number;
      costPrice?: number;
      minStockLevel?: number;
      unit?: string;
      category?: string;
      createIfMissing?: boolean;
    }) => {
      const res = await fetch('/api/inventory/update', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      handleAuthResponse(res);
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        snapshot?: DashboardSnapshot;
      };
      if (data.snapshot) {
        await applySnapshotAndSyncFirestore(data.snapshot);
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to update inventory.');
      }
      return data;
    },
    [applySnapshotAndSyncFirestore, authHeaders, handleAuthResponse],
  );

  const recordCreditPayment = useCallback(
    async (payload: {
      customerName: string;
      amount: number;
      paymentMethod: 'cash' | 'upi';
      note?: string;
    }) => {
      const res = await fetch('/api/ledger/payment', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      handleAuthResponse(res);
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        snapshot?: DashboardSnapshot;
      };
      if (data.snapshot) {
        await applySnapshotAndSyncFirestore(data.snapshot);
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to record credit payment.');
      }
      return data;
    },
    [applySnapshotAndSyncFirestore, authHeaders, handleAuthResponse],
  );

  const addCustomerCredit = useCallback(
    async (payload: {
      customerName: string;
      phone?: string;
      status: 'settled' | 'due' | 'overdue';
      totalCreditGiven: number;
      totalPaid: number;
      balanceDue: number;
      lastActivityAt?: string;
      note?: string;
    }) => {
      const res = await fetch('/api/ledger/customer', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      handleAuthResponse(res);
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        snapshot?: DashboardSnapshot;
      };
      if (data.snapshot) {
        await applySnapshotAndSyncFirestore(data.snapshot);
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to add customer.');
      }
      return data;
    },
    [applySnapshotAndSyncFirestore, authHeaders, handleAuthResponse],
  );

  const updateCustomerCredit = useCallback(
    async (
      customerId: string,
      payload: {
        customerName: string;
        phone?: string;
        status: 'settled' | 'due' | 'overdue';
        totalCreditGiven: number;
        totalPaid: number;
        balanceDue: number;
        lastActivityAt?: string;
        note?: string;
      },
    ) => {
      const res = await fetch(`/api/ledger/customer/${encodeURIComponent(customerId)}`, {
        method: 'PUT',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      handleAuthResponse(res);
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        snapshot?: DashboardSnapshot;
      };
      if (data.snapshot) {
        await applySnapshotAndSyncFirestore(data.snapshot);
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to update customer.');
      }
      return data;
    },
    [applySnapshotAndSyncFirestore, authHeaders, handleAuthResponse],
  );

  const deleteCustomerCredit = useCallback(
    async (customerId: string) => {
      const res = await fetch(`/api/ledger/customer/${encodeURIComponent(customerId)}`, {
        method: 'DELETE',
        headers: await authHeaders(),
      });
      handleAuthResponse(res);
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        snapshot?: DashboardSnapshot;
      };
      if (data.snapshot) {
        await applySnapshotAndSyncFirestore(data.snapshot);
      }
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to delete customer.');
      }
      return data;
    },
    [applySnapshotAndSyncFirestore, authHeaders, handleAuthResponse],
  );

  const updateProfile = useCallback(
    async (updates: Partial<ShopProfile>) => {
      const res = await fetch('/api/profile', {
        method: 'PUT',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(updates),
      });
      handleAuthResponse(res);
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        snapshot?: DashboardSnapshot;
      };
      if (!res.ok || !data.ok || !data.snapshot) {
        throw new Error(data.message || 'Failed to update shop profile.');
      }
      const nextSnapshot = data.snapshot;
      applySnapshotLocally(nextSnapshot);
      if (authUser?.uid) {
        const uid = authUser.uid;
        await enqueueFirestoreWrite(async () => {
          await saveShopProfileToFirestore(uid, nextSnapshot.shopProfile);
          syncedSnapshotRef.current = nextSnapshot;
        });
      }
    },
    [applySnapshotLocally, authHeaders, authUser?.uid, enqueueFirestoreWrite, handleAuthResponse],
  );

  const applyPreset = useCallback(
    async (payload: { shopName: string; businessType: BusinessType }) => {
      const res = await fetch('/api/profile/preset', {
        method: 'POST',
        headers: await authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      handleAuthResponse(res);
      const data = (await res.json()) as {
        ok: boolean;
        snapshot?: DashboardSnapshot;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.snapshot) {
        throw new Error(data.error || 'Failed to switch business template.');
      }
      const nextSnapshot = data.snapshot;
      applySnapshotLocally(nextSnapshot);
      if (authUser?.uid) {
        const uid = authUser.uid;
        await enqueueFirestoreWrite(async () => {
          const prevSynced = syncedSnapshotRef.current ?? snapshotRef.current;
          await replaceShopDatasetInFirestore(uid, prevSynced, nextSnapshot);
          syncedSnapshotRef.current = nextSnapshot;
        });
      }
    },
    [applySnapshotLocally, authHeaders, authUser?.uid, enqueueFirestoreWrite, handleAuthResponse],
  );

  const resetDemo = useCallback(async () => {
    const res = await fetch('/api/demo/reset', {
      method: 'POST',
      headers: await authHeaders(),
    });
    handleAuthResponse(res);
    const data = (await res.json()) as { ok: boolean; snapshot?: DashboardSnapshot };
    if (data.snapshot) {
      const nextSnapshot = data.snapshot;
      applySnapshotLocally(nextSnapshot);
      if (authUser?.uid) {
        const uid = authUser.uid;
        await enqueueFirestoreWrite(async () => {
          const prevSynced = syncedSnapshotRef.current ?? snapshotRef.current;
          await replaceShopDatasetInFirestore(uid, prevSynced, nextSnapshot);
          syncedSnapshotRef.current = nextSnapshot;
        });
      }
    }
  }, [applySnapshotLocally, authHeaders, authUser?.uid, enqueueFirestoreWrite, handleAuthResponse]);

  return {
    snapshot,
    setSnapshot: applySnapshotAndSyncFirestore,
    loading,
    error,
    refresh: loadAndHydrate,
    recordManualSale,
    recordManualPurchase,
    updateInventory,
    recordCreditPayment,
    addCustomerCredit,
    updateCustomerCredit,
    deleteCustomerCredit,
    updateProfile,
    applyPreset,
    resetDemo,
  };
}
