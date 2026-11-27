import { useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  IndianRupee,
  Mic,
  Plus,
  RotateCcw,
  TrendingUp,
} from 'lucide-react';
import type { LanguageMode } from '../shared/types.ts';
import { AnalyticsChart } from './components/AnalyticsChart.tsx';
import { CreditLedgerView } from './components/CreditLedgerView.tsx';
import { DailyReportView } from './components/DailyReportView.tsx';
import { InventoryView } from './components/InventoryView.tsx';
import { LiveTranscript } from './components/LiveTranscript.tsx';
import { QuickSaleModal } from './components/QuickSaleModal.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import { VoiceOrb } from './components/VoiceOrb.tsx';
import { useLiveVoice } from './hooks/useLiveVoice.ts';
import { useStoreDashboard } from './hooks/useStoreDashboard.ts';
import { formatDateTime, formatINR } from './utils/formatters.ts';

type ActiveView = 'overview' | 'inventory' | 'ledger' | 'transactions' | 'reports';

const NAV_ITEMS: Array<{ id: ActiveView; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'ledger', label: 'Credit Ledger' },
  { id: 'transactions', label: 'Transactions' },
  { id: 'reports', label: 'Daily Report' },
];

export default function App() {
  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const [languageMode, setLanguageMode] = useState<LanguageMode>('auto');
  const [isQuickSaleOpen, setIsQuickSaleOpen] = useState(false);
  const [restockingSku, setRestockingSku] = useState<string | null>(null);

  const {
    snapshot,
    setSnapshot,
    loading,
    error,
    refresh,
    recordManualSale,
    recordManualPurchase,
    updateInventory,
    recordCreditPayment,
    resetDemo,
  } = useStoreDashboard();

  const {
    status: voiceStatus,
    isMuted,
    errorMessage: voiceError,
    transcript,
    connect,
    disconnect,
    toggleMute,
    sendLiveText,
    getFrequencyBands,
  } = useLiveVoice({
    languageMode,
    onSnapshotUpdate: setSnapshot,
  });

  const handleQuickRestock = async (sku: string) => {
    setRestockingSku(sku);
    try {
      await updateInventory({
        itemQuery: sku,
        operation: 'add',
        quantity: 10,
      });
    } finally {
      setRestockingSku(null);
    }
  };

  const totalPendingCredit =
    snapshot?.creditLedger.reduce((sum, c) => sum + c.balanceDue, 0) ?? 0;
  const activeCreditCustomers =
    snapshot?.creditLedger.filter((c) => c.balanceDue > 0).length ?? 0;

  return (
    <div className="min-h-screen bg-[#060B18] text-slate-100 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-white/[0.08] bg-[#060B18]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-5 py-3.5 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#overview"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('overview');
            }}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            nexus Voice AI
          </a>

          {/* Zone 2: 5 Single-Line Navigation Links */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-6 text-sm font-medium"
          >
            {NAV_ITEMS.map((item) => {
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-sky-400 ${
                    isActive
                      ? 'text-white'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-blue-500" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action Button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => setIsQuickSaleOpen(true)}
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 focus-visible:outline-2 focus-visible:outline-sky-400"
            >
              <Plus className="h-3.5 w-3.5" />
              Record Sale
            </button>
          </div>
        </div>

        {/* Mobile Navigation Strip (single compact row) */}
        <nav
          aria-label="Mobile navigation"
          className="flex md:hidden items-center gap-1 overflow-x-auto border-t border-white/[0.06] px-4 py-1.5"
        >
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeView === item.id
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Main Content Container */}
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-5 py-6 lg:px-8">
        {loading && !snapshot ? (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="h-[440px] animate-pulse rounded-xl border border-white/[0.06] bg-[#0B1224] lg:col-span-5" />
            <div className="h-[440px] animate-pulse rounded-xl border border-white/[0.06] bg-[#0B1224] lg:col-span-7" />
          </div>
        ) : error && !snapshot ? (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
            <p className="text-sm text-rose-200">{error}</p>
            <button
              type="button"
              onClick={() => void refresh()}
              className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-500"
            >
              Retry Connection
            </button>
          </div>
        ) : snapshot ? (
          <>
            {activeView === 'overview' && (
              <div className="space-y-6">
                {/* Hero Split: Voice Orb + Live Transcript */}
                <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
                  <div className="lg:col-span-5 flex flex-col">
                    <VoiceOrb
                      status={voiceStatus}
                      isMuted={isMuted}
                      languageMode={languageMode}
                      errorMessage={voiceError}
                      onLanguageChange={setLanguageMode}
                      onConnect={connect}
                      onDisconnect={disconnect}
                      onToggleMute={toggleMute}
                      getFrequencyBands={getFrequencyBands}
                    />
                  </div>
                  <div className="lg:col-span-7 flex flex-col">
                    <LiveTranscript
                      transcript={transcript}
                      status={voiceStatus}
                      languageMode={languageMode}
                      onSendCommand={sendLiveText}
                    />
                  </div>
                </section>

                {/* Full-Width 4-Column KPI Strip */}
                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Today&apos;s Revenue</span>
                      <IndianRupee className="h-4 w-4 text-sky-400" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-semibold text-slate-100 tabular-nums">
                      {formatINR(snapshot.dailyReport.totalRevenue)}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {snapshot.dailyReport.salesCount} sales · UPI{' '}
                      <span className="font-mono text-slate-300">
                        {formatINR(snapshot.dailyReport.upiTotal)}
                      </span>
                    </p>
                  </div>

                  <div className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5">
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Gross Profit</span>
                      <TrendingUp className="h-4 w-4 text-emerald-400" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-semibold text-emerald-300 tabular-nums">
                      {formatINR(snapshot.dailyReport.grossProfit)}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      Margin{' '}
                      <span className="font-mono text-slate-200">
                        {snapshot.dailyReport.profitMarginPct}%
                      </span>{' '}
                      across today&apos;s orders
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveView('ledger')}
                    className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5 text-left transition-colors hover:border-blue-500/40"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Pending Khata Credit</span>
                      <ChevronRight className="h-4 w-4 text-slate-400" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-semibold text-sky-300 tabular-nums">
                      {formatINR(totalPendingCredit)}
                    </p>
                    <p className="mt-1 text-xs text-slate-400">
                      {activeCreditCustomers} active customer account
                      {activeCreditCustomers === 1 ? '' : 's'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveView('inventory')}
                    className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5 text-left transition-colors hover:border-amber-500/40"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>Low-Stock Alerts</span>
                      <AlertTriangle
                        className={`h-4 w-4 ${
                          snapshot.lowStockAlerts.length > 0 ? 'text-amber-400' : 'text-emerald-400'
                        }`}
                      />
                    </div>
                    <p
                      className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
                        snapshot.lowStockAlerts.length > 0 ? 'text-amber-300' : 'text-emerald-300'
                      }`}
                    >
                      {snapshot.lowStockAlerts.length}
                    </p>
                    <p className="mt-1 truncate text-xs text-slate-400">
                      {snapshot.lowStockAlerts[0]
                        ? `Urgent: ${snapshot.lowStockAlerts[0].name}`
                        : 'All inventory above minimum'}
                    </p>
                  </button>
                </section>

                {/* Analytics Chart + Low-Stock & Recent Activity */}
                <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="lg:col-span-7 space-y-6">
                    <AnalyticsChart data={snapshot.analytics7d} />

                    {/* Recent Verified Transactions Preview */}
                    <div className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5">
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <h3 className="text-base font-semibold text-slate-100">
                            Recent Store Activity
                          </h3>
                          <p className="mt-0.5 text-xs text-slate-400">
                            Latest confirmed sales, purchases, and khata settlements
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveView('transactions')}
                          className="text-xs font-medium text-sky-400 hover:text-sky-300"
                        >
                          View all
                        </button>
                      </div>

                      <div className="divide-y divide-white/[0.06]">
                        {snapshot.transactions.slice(0, 5).map((tx) => {
                          const isInflow = tx.type === 'sale' || tx.type === 'credit_payment';
                          return (
                            <div
                              key={tx.id}
                              className="flex items-center justify-between gap-3 py-3 text-sm"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 font-medium text-slate-100">
                                  {isInflow ? (
                                    <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                                  ) : (
                                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                                  )}
                                  <span className="truncate">
                                    {tx.partyName || 'Walk-in Customer'}
                                  </span>
                                  {tx.source === 'voice' && (
                                    <Mic className="h-3 w-3 shrink-0 text-sky-400" aria-label="Voice initiated" />
                                  )}
                                </div>
                                <div className="mt-0.5 truncate text-xs text-slate-400">
                                  {tx.items.length > 0
                                    ? tx.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')
                                    : tx.note || tx.type}
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <div
                                  className={`font-mono font-semibold tabular-nums ${
                                    tx.type === 'purchase' ? 'text-amber-300' : 'text-emerald-300'
                                  }`}
                                >
                                  {tx.type === 'purchase' ? '-' : '+'}
                                  {formatINR(tx.totalAmount)}
                                </div>
                                <div className="font-mono text-[11px] uppercase text-slate-500">
                                  {tx.paymentMethod} · {formatDateTime(tx.createdAt)}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Low Stock Notification Queue */}
                  <div className="lg:col-span-5">
                    <div className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5 h-full flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between mb-4">
                          <div>
                            <h3 className="text-base font-semibold text-slate-100">
                              Low-Stock Notifications
                            </h3>
                            <p className="mt-0.5 text-xs text-slate-400">
                              Products at or below minimum reorder threshold
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveView('inventory')}
                            className="text-xs font-medium text-sky-400 hover:text-sky-300"
                          >
                            Manage all
                          </button>
                        </div>

                        {snapshot.lowStockAlerts.length === 0 ? (
                          <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-6 text-center text-sm text-emerald-300">
                            All inventory items are adequately stocked.
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {snapshot.lowStockAlerts.map((item) => (
                              <div
                                key={item.id}
                                className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/20 bg-[#101932] p-3.5"
                              >
                                <div className="min-w-0">
                                  <div className="truncate font-medium text-sm text-slate-100">
                                    {item.name}
                                  </div>
                                  <div className="mt-0.5 font-mono text-xs text-amber-300 tabular-nums">
                                    {item.quantity} {item.unit} left · Min {item.minStockLevel} {item.unit}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={restockingSku === item.sku}
                                  onClick={() => void handleQuickRestock(item.sku)}
                                  className="whitespace-nowrap shrink-0 rounded-md border border-blue-500/40 bg-blue-600/15 px-3 py-1.5 text-xs font-medium text-sky-200 transition-colors hover:bg-blue-600/30 disabled:opacity-50"
                                >
                                  {restockingSku === item.sku ? 'Adding...' : '+10 Restock'}
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Quick Credit Follow-Up */}
                      <div className="mt-6 border-t border-white/[0.06] pt-4">
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-sm font-semibold text-slate-200">
                            Top Pending Khata Balances
                          </h4>
                          <button
                            type="button"
                            onClick={() => setActiveView('ledger')}
                            className="text-xs font-medium text-sky-400 hover:text-sky-300"
                          >
                            Open ledger
                          </button>
                        </div>
                        <div className="space-y-2">
                          {snapshot.creditLedger
                            .filter((c) => c.balanceDue > 0)
                            .slice(0, 3)
                            .map((c) => (
                              <div
                                key={c.id}
                                className="flex items-center justify-between text-xs py-1.5"
                              >
                                <span className="text-slate-300">
                                  {c.customerName}
                                  {c.status === 'overdue' && (
                                    <span className="ml-1.5 text-rose-400">(Overdue)</span>
                                  )}
                                </span>
                                <span className="font-mono font-semibold text-slate-100 tabular-nums">
                                  {formatINR(c.balanceDue)}
                                </span>
                              </div>
                            ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {activeView === 'inventory' && (
              <InventoryView
                inventory={snapshot.inventory}
                onUpdateInventory={updateInventory}
              />
            )}

            {activeView === 'ledger' && (
              <CreditLedgerView
                ledger={snapshot.creditLedger}
                onRecordPayment={recordCreditPayment}
              />
            )}

            {activeView === 'transactions' && (
              <TransactionsView
                transactions={snapshot.transactions}
                onOpenNewSale={() => setIsQuickSaleOpen(true)}
              />
            )}

            {activeView === 'reports' && (
              <DailyReportView
                report={snapshot.dailyReport}
                storeName={snapshot.storeName}
              />
            )}
          </>
        ) : null}
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-white/[0.06] bg-[#060B18]">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-4 px-5 py-4 text-xs text-slate-500 lg:px-8">
          <div>
            {snapshot?.storeName || 'Sri Lakshmi Supermart & Kirana'} ·{' '}
            {snapshot?.storeLocation || 'Jayanagar 4th Block, Bengaluru'}
          </div>
          <button
            type="button"
            onClick={() => void resetDemo()}
            className="inline-flex items-center gap-1.5 text-slate-400 transition-colors hover:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Demo Dataset
          </button>
        </div>
      </footer>

      {snapshot && (
        <QuickSaleModal
          isOpen={isQuickSaleOpen}
          inventory={snapshot.inventory}
          onClose={() => setIsQuickSaleOpen(false)}
          onRecordSale={recordManualSale}
          onRecordPurchase={recordManualPurchase}
        />
      )}
    </div>
  );
}
