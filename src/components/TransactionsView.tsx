import { useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Mic, Plus, RefreshCw, Search } from 'lucide-react';
import type { Transaction, TransactionType } from '../../shared/types.ts';
import { formatDateTime, formatINR } from '../utils/formatters.ts';

interface TransactionsViewProps {
  transactions: Transaction[];
  onOpenNewSale: () => void;
}

const FILTER_TABS: Array<{ id: 'all' | TransactionType; label: string }> = [
  { id: 'all', label: 'All Activity' },
  { id: 'sale', label: 'Sales' },
  { id: 'purchase', label: 'Purchases' },
  { id: 'credit_payment', label: 'Credit Payments' },
  { id: 'stock_adjustment', label: 'Stock Updates' },
];

export function TransactionsView({ transactions, onOpenNewSale }: TransactionsViewProps) {
  const [filter, setFilter] = useState<'all' | TransactionType>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (filter !== 'all' && tx.type !== filter) return false;
      if (!q) return true;
      return (
        (tx.partyName && tx.partyName.toLowerCase().includes(q)) ||
        (tx.note && tx.note.toLowerCase().includes(q)) ||
        tx.items.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [filter, search, transactions]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#241D1A]">
            Transaction History
          </h1>
          <p className="mt-1 text-sm text-[#665B52]">
            Complete audit log of voice-confirmed and manual store operations
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNewSale}
          className="inline-flex min-h-[40px] items-center gap-2 whitespace-nowrap shrink-0 rounded-lg bg-[#D96B43] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#C25A34]"
        >
          <Plus className="h-4 w-4" />
          New Sale / Purchase
        </button>
      </div>

      {/* Filter Tabs + Search */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4DDD0] bg-white p-4">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#E4DDD0] bg-[#F1ECE1] p-1">
          {FILTER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === tab.id
                  ? 'bg-white text-[#241D1A] shadow-xs'
                  : 'text-[#665B52] hover:text-[#241D1A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[230px] flex-1 max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8E8276]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by customer, supplier, item..."
            className="min-h-[38px] w-full rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] pl-9 pr-3 text-sm text-[#241D1A] placeholder:text-[#8E8276] focus:border-[#2D4A3E] focus:bg-white focus:outline-none"
          />
        </div>
      </div>

      {/* Transactions Table */}
      <div className="overflow-hidden rounded-xl border border-[#E4DDD0] bg-white">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[#E4DDD0] bg-[#F1ECE1] text-xs font-medium text-[#665B52]">
                <th className="px-5 py-3.5">Type &amp; Party</th>
                <th className="px-4 py-3.5">Items / Details</th>
                <th className="px-4 py-3.5">Channel</th>
                <th className="px-4 py-3.5">Payment</th>
                <th className="px-4 py-3.5 text-right">Amount</th>
                <th className="px-5 py-3.5 text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4DDD0]/80">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-sm text-[#665B52]">
                    No transactions match your current filter.
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => {
                  const isInflow = tx.type === 'sale' || tx.type === 'credit_payment';
                  const typeLabel =
                    tx.type === 'sale'
                      ? 'Sale'
                      : tx.type === 'purchase'
                        ? 'Stock Purchase'
                        : tx.type === 'credit_payment'
                          ? 'Khata Payment'
                          : 'Stock Adjustment';

                  return (
                    <tr key={tx.id} className="transition-colors hover:bg-[#FAF8F5]">
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2 font-medium text-[#241D1A]">
                          {tx.type === 'stock_adjustment' ? (
                            <RefreshCw className="h-4 w-4 text-[#2D4A3E]" />
                          ) : isInflow ? (
                            <ArrowDownLeft className="h-4 w-4 text-[#2D4A3E]" />
                          ) : (
                            <ArrowUpRight className="h-4 w-4 text-[#D96B43]" />
                          )}
                          <span>{typeLabel}</span>
                        </div>
                        <div className="mt-0.5 text-xs text-[#665B52]">
                          {tx.partyName || 'Store Counter'}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 text-[#4C423B]">
                        {tx.items.length > 0 ? (
                          <div>
                            {tx.items.map((i) => `${i.name} (${i.quantity} ${i.unit})`).join(', ')}
                          </div>
                        ) : (
                          <div>{tx.note || 'Ledger update'}</div>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs text-[#665B52]">
                        {tx.source === 'voice' ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-[#D96B43]">
                            <Mic className="h-3.5 w-3.5" />
                            Voice{tx.language ? ` · ${tx.language}` : ''}
                          </span>
                        ) : (
                          <span className="text-[#665B52]">Dashboard Entry</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-xs uppercase text-[#665B52] font-mono">
                        {tx.paymentMethod}
                      </td>
                      <td
                        className={`px-4 py-3.5 text-right font-mono font-semibold tabular-nums ${
                          tx.type === 'purchase' || tx.type === 'stock_adjustment'
                            ? 'text-[#665B52]'
                            : 'text-[#2D4A3E]'
                        }`}
                      >
                        {tx.type === 'purchase' ? '-' : tx.type === 'stock_adjustment' ? '' : '+'}
                        {formatINR(tx.totalAmount)}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-xs text-[#665B52] tabular-nums">
                        {formatDateTime(tx.createdAt)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
