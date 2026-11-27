import { useCallback, useEffect, useState } from 'react';
import type { DashboardSnapshot, PaymentMethod } from '../../shared/types.ts';

export function useStoreDashboard() {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboard = useCallback(async () => {
    try {
      const res = await fetch('/api/dashboard');
      if (!res.ok) throw new Error('Failed to load store data.');
      const data = (await res.json()) as DashboardSnapshot;
      setSnapshot(data);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach store backend.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchDashboard();

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${protocol}//${window.location.host}/ws/state`);

    ws.onmessage = (event) => {
      try {
        const payload = JSON.parse(event.data as string) as {
          type?: string;
          snapshot?: DashboardSnapshot;
        };
        if (payload.type === 'snapshot' && payload.snapshot) {
          setSnapshot(payload.snapshot);
        }
      } catch {
        // Ignore malformed message
      }
    };

    return () => {
      ws.close();
    };
  }, [fetchDashboard]);

  const recordManualSale = useCallback(
    async (payload: {
      items: Array<{ itemQuery: string; quantity: number }>;
      paymentMethod: PaymentMethod;
      customerName?: string;
      note?: string;
    }) => {
      const res = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        snapshot?: DashboardSnapshot;
      };
      if (data.snapshot) setSnapshot(data.snapshot);
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to record sale.');
      }
      return data;
    },
    [],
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        snapshot?: DashboardSnapshot;
      };
      if (data.snapshot) setSnapshot(data.snapshot);
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to record purchase.');
      }
      return data;
    },
    [],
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        snapshot?: DashboardSnapshot;
      };
      if (data.snapshot) setSnapshot(data.snapshot);
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to update inventory.');
      }
      return data;
    },
    [],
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        ok: boolean;
        message?: string;
        snapshot?: DashboardSnapshot;
      };
      if (data.snapshot) setSnapshot(data.snapshot);
      if (!res.ok || !data.ok) {
        throw new Error(data.message || 'Failed to record credit payment.');
      }
      return data;
    },
    [],
  );

  const resetDemo = useCallback(async () => {
    const res = await fetch('/api/demo/reset', { method: 'POST' });
    const data = (await res.json()) as { ok: boolean; snapshot?: DashboardSnapshot };
    if (data.snapshot) setSnapshot(data.snapshot);
  }, []);

  return {
    snapshot,
    setSnapshot,
    loading,
    error,
    refresh: fetchDashboard,
    recordManualSale,
    recordManualPurchase,
    updateInventory,
    recordCreditPayment,
    resetDemo,
  };
}
