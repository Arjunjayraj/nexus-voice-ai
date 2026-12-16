import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  IndianRupee,
  Mic,
  Plus,
  RotateCcw,
  Store,
  TrendingUp,
  User,
} from 'lucide-react';
import { onIdTokenChanged, signOut } from 'firebase/auth';
import type {
  AuthUser,
  LanguageMode,
  ShopProfile,
} from '../shared/types.ts';
import { AnalyticsChart } from './components/AnalyticsChart.tsx';
import { AuthGate } from './components/AuthGate.tsx';
import { CreditLedgerView } from './components/CreditLedgerView.tsx';
import { DailyReportView } from './components/DailyReportView.tsx';
import { InventoryView } from './components/InventoryView.tsx';
import { LiveTranscript } from './components/LiveTranscript.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { QuickSaleModal } from './components/QuickSaleModal.tsx';
import { TransactionsView } from './components/TransactionsView.tsx';
import { VoiceOrb } from './components/VoiceOrb.tsx';
import { auth } from './firebase.ts';
import { useLiveVoice } from './hooks/useLiveVoice.ts';
import { useStoreDashboard } from './hooks/useStoreDashboard.ts';
import { formatDateTime, formatINR } from './utils/formatters.ts';
import { getShopCategoryImage, resolveOwnerAvatar } from './utils/shopMedia.ts';

type ActiveView = 'overview' | 'inventory' | 'ledger' | 'reports' | 'profile';
type ReportsTab = 'daily' | 'transactions';

const NAV_ITEMS: Array<{ id: ActiveView; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'ledger', label: 'Credit Ledger' },
  { id: 'reports', label: 'Reports' },
  { id: 'profile', label: 'Profile' },
];

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);

  const [activeView, setActiveView] = useState<ActiveView>('overview');
  const [reportsTab, setReportsTab] = useState<ReportsTab>('daily');
  const [languageMode, setLanguageMode] = useState<LanguageMode>('auto');
  const [isQuickSaleOpen, setIsQuickSaleOpen] = useState(false);
  const [restockingSku, setRestockingSku] = useState<string | null>(null);
  const [thumbImgError, setThumbImgError] = useState(false);
  const [avatarImgError, setAvatarImgError] = useState(false);

  useEffect(() => {
    const unsubscribe = onIdTokenChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setAuthUser(null);
        setAuthToken(null);
        setAuthReady(true);
        return;
      }

      try {
        const token = await fbUser.getIdToken();
        setAuthUser({
          uid: fbUser.uid,
          email: fbUser.email || '',
          ownerName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Store Owner',
          photoURL: fbUser.photoURL || undefined,
          emailVerified: fbUser.emailVerified,
          role: 'owner',
        });
        setAuthToken(token);
      } catch {
        setAuthUser(null);
        setAuthToken(null);
      } finally {
        setAuthReady(true);
      }
    });

    return () => unsubscribe();
  }, []);

  const handleRefreshVerification = useCallback(async (): Promise<boolean> => {
    const fbUser = auth.currentUser;
    if (!fbUser) return false;
    await fbUser.reload();
    const freshToken = await fbUser.getIdToken(true);
    setAuthUser({
      uid: fbUser.uid,
      email: fbUser.email || '',
      ownerName: fbUser.displayName || fbUser.email?.split('@')[0] || 'Store Owner',
      photoURL: fbUser.photoURL || undefined,
      emailVerified: fbUser.emailVerified,
      role: 'owner',
    });
    setAuthToken(freshToken);
    return fbUser.emailVerified;
  }, []);

  const handleUnauthorized = useCallback(() => {
    void signOut(auth).catch(() => {});
    setAuthToken(null);
    setAuthUser(null);
  }, []);

  const verifiedAuthUser = authUser?.emailVerified ? authUser : null;
  const verifiedAuthToken = authUser?.emailVerified ? authToken : null;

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
    addCustomerCredit,
    updateCustomerCredit,
    deleteCustomerCredit,
    updateProfile,
    resetDemo,
  } = useStoreDashboard({
    authUser: verifiedAuthUser,
    authToken: verifiedAuthToken,
    onUnauthorized: handleUnauthorized,
  });

  useEffect(() => {
    if (snapshot?.shopProfile.defaultLanguage) {
      setLanguageMode(snapshot.shopProfile.defaultLanguage);
    }
  }, [snapshot?.shopProfile.defaultLanguage]);

  const {
    status: voiceStatus,
    isMuted,
    errorMessage: voiceError,
    liveCaption,
    transcript,
    connect,
    disconnect,
    interruptSpeech,
    toggleMute,
    sendLiveText,
    getFrequencyBands,
  } = useLiveVoice({
    authToken: verifiedAuthToken,
    languageMode,
    onSnapshotUpdate: (next) => {
      void setSnapshot(next);
    },
    onUnauthorized: handleUnauthorized,
  });

  useEffect(() => {
    if (!verifiedAuthToken) {
      disconnect();
    }
  }, [verifiedAuthToken, disconnect]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!verifiedAuthToken || isQuickSaleOpen || activeView !== 'overview') return;
      if (e.code !== 'Space' || e.repeat) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      e.preventDefault();
      if (voiceStatus === 'speaking') {
        interruptSpeech();
      } else if (voiceStatus === 'idle' || voiceStatus === 'error') {
        void connect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, connect, interruptSpeech, isQuickSaleOpen, verifiedAuthToken, voiceStatus]);

  const handleLogout = useCallback(async () => {
    disconnect();
    try {
      await signOut(auth);
    } catch {
      // Ignore sign-out errors
    }
    setAuthToken(null);
    setAuthUser(null);
    setActiveView('overview');
  }, [disconnect]);

  const handleUpdateProfile = useCallback(
    async (updates: Partial<ShopProfile>) => {
      await updateProfile(updates);
      if (updates.defaultLanguage) {
        setLanguageMode(updates.defaultLanguage);
      }
      setThumbImgError(false);
      setAvatarImgError(false);
    },
    [updateProfile],
  );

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

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF8F5] text-[#241D1A] flex items-center justify-center px-4">
        <div className="w-full max-w-sm rounded-2xl border border-[#E4DDD0] bg-white p-7 text-center shadow-xs">
          <p className="font-display text-lg font-bold text-[#241D1A]">nexus Voice AI</p>
          <p className="mt-2 text-xs text-[#665B52]">Connecting to Firebase Auth...</p>
        </div>
      </div>
    );
  }

  if (!authToken || !authUser) {
    return <AuthGate />;
  }

  if (!authUser.emailVerified) {
    return (
      <AuthGate
        pendingVerificationEmail={authUser.email}
        onVerificationRefresh={handleRefreshVerification}
      />
    );
  }

  const totalPendingCredit =
    snapshot?.creditLedger.reduce((sum, c) => sum + c.balanceDue, 0) ?? 0;
  const activeCreditCustomers =
    snapshot?.creditLedger.filter((c) => c.balanceDue > 0).length ?? 0;

  const shopThumbUrl = getShopCategoryImage(
    snapshot?.shopProfile.businessType ?? 'Hotel & Restaurant',
  );
  const avatarUrl = resolveOwnerAvatar(snapshot?.shopProfile.ownerAvatar, authUser.photoURL);

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#241D1A] flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-[#E4DDD0] bg-[#FAF8F5]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-5 py-3.5 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <a
            href="#overview"
            onClick={(e) => {
              e.preventDefault();
              setActiveView('overview');
            }}
            className="font-display text-lg font-bold tracking-tight text-[#2D4A3E] whitespace-nowrap shrink-0"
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
                  className={`relative py-1 whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#2D4A3E] ${
                    isActive
                      ? 'text-[#2D4A3E] font-semibold'
                      : 'text-[#665B52] hover:text-[#241D1A]'
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <span className="absolute inset-x-0 -bottom-[15px] h-[2px] bg-[#2D4A3E]" />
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
              className="inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap shrink-0 rounded-lg bg-[#D96B43] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#C25A34] focus-visible:outline-2 focus-visible:outline-[#D96B43]"
            >
              <Plus className="h-3.5 w-3.5" />
              Record Sale
            </button>
          </div>
        </div>

        {/* Mobile Navigation Strip */}
        <nav
          aria-label="Mobile navigation"
          className="flex md:hidden items-center gap-1 overflow-x-auto border-t border-[#E4DDD0] bg-[#F1ECE1]/70 px-4 py-1.5"
        >
          {NAV_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveView(item.id)}
              className={`whitespace-nowrap shrink-0 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                activeView === item.id
                  ? 'bg-[#2D4A3E] text-white'
                  : 'text-[#665B52] hover:text-[#241D1A]'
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
            <div className="h-[440px] animate-pulse rounded-xl border border-[#E4DDD0] bg-[#F1ECE1] lg:col-span-5" />
            <div className="h-[440px] animate-pulse rounded-xl border border-[#E4DDD0] bg-[#F1ECE1] lg:col-span-7" />
          </div>
        ) : error && !snapshot ? (
          <div className="rounded-xl border border-[#E4DDD0] bg-white p-6 text-center">
            <p className="text-sm text-[#241D1A]">{error}</p>
            <button
              type="button"
              onClick={() => void refresh()}
              className="mt-4 rounded-lg bg-[#D96B43] px-4 py-2 text-sm font-medium text-white hover:bg-[#C25A34]"
            >
              Retry Connection
            </button>
          </div>
        ) : snapshot ? (
          <>
            {activeView === 'overview' && (
              <div className="space-y-6">
                {/* Compact Shop Identity Strip with Small Picture */}
                <section className="rounded-xl border border-[#E4DDD0] bg-white px-4 py-3.5 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="h-12 w-16 shrink-0 overflow-hidden rounded-lg border border-[#E4DDD0] bg-[#F1ECE1]">
                        {!thumbImgError ? (
                          <img
                            src={shopThumbUrl}
                            alt={`${snapshot.shopProfile.shopName} interior`}
                            referrerPolicy="no-referrer"
                            onError={() => setThumbImgError(true)}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-[#2D4A3E]">
                            <Store className="h-5 w-5" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0">
                        <h1 className="font-display text-lg font-semibold tracking-tight text-[#241D1A] truncate">
                          {snapshot.shopProfile.shopName}
                        </h1>
                        <p className="mt-0.5 text-xs text-[#665B52] truncate">
                          {snapshot.shopProfile.businessType} · {snapshot.shopProfile.location}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3.5 shrink-0">
                      <div className="flex items-center gap-2.5">
                        <div className="h-9 w-9 overflow-hidden rounded-full border border-[#E4DDD0] bg-[#F1ECE1] shrink-0">
                          {avatarUrl && !avatarImgError ? (
                            <img
                              src={avatarUrl}
                              alt={snapshot.shopProfile.ownerName}
                              referrerPolicy="no-referrer"
                              onError={() => setAvatarImgError(true)}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-[#665B52]">
                              <User className="h-4 w-4" />
                            </div>
                          )}
                        </div>
                        <div className="text-left">
                          <div className="text-xs font-medium text-[#241D1A]">
                            {snapshot.shopProfile.ownerName}
                          </div>
                          <div className="text-[11px] text-[#665B52]">Owner</div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setActiveView('profile')}
                        className="whitespace-nowrap shrink-0 rounded-lg border border-[#D5CBB9] bg-[#FAF8F5] px-3 py-1.5 text-xs font-medium text-[#2D4A3E] transition-colors hover:border-[#2D4A3E] hover:bg-[#EDF3F0]"
                      >
                        Shop Profile
                      </button>
                    </div>
                  </div>
                </section>

                {/* Hero Split: Voice Orb + Live Transcript */}
                <section className="grid grid-cols-1 items-stretch gap-6 lg:grid-cols-12">
                  <div className="lg:col-span-5 flex flex-col">
                    <VoiceOrb
                      shopName={snapshot.shopProfile.shopName}
                      businessType={snapshot.shopProfile.businessType}
                      status={voiceStatus}
                      isMuted={isMuted}
                      languageMode={languageMode}
                      errorMessage={voiceError}
                      liveCaption={liveCaption}
                      onLanguageChange={setLanguageMode}
                      onConnect={connect}
                      onDisconnect={disconnect}
                      onInterrupt={interruptSpeech}
                      onToggleMute={toggleMute}
                      getFrequencyBands={getFrequencyBands}
                    />
                  </div>
                  <div className="lg:col-span-7 flex flex-col">
                    <LiveTranscript
                      transcript={transcript}
                      status={voiceStatus}
                      languageMode={languageMode}
                      businessType={snapshot.shopProfile.businessType}
                      onSendCommand={sendLiveText}
                    />
                  </div>
                </section>

                {/* Full-Width 4-Column KPI Strip */}
                <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-[#E4DDD0] bg-white p-5">
                    <div className="flex items-center justify-between text-xs text-[#665B52]">
                      <span>Today&apos;s Revenue</span>
                      <IndianRupee className="h-4 w-4 text-[#2D4A3E]" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-semibold text-[#241D1A] tabular-nums">
                      {formatINR(snapshot.dailyReport.totalRevenue)}
                    </p>
                    <p className="mt-1 text-xs text-[#665B52]">
                      {snapshot.dailyReport.salesCount} sales · UPI{' '}
                      <span className="font-mono text-[#241D1A]">
                        {formatINR(snapshot.dailyReport.upiTotal)}
                      </span>
                    </p>
                  </div>

                  <div className="rounded-xl border border-[#E4DDD0] bg-white p-5">
                    <div className="flex items-center justify-between text-xs text-[#665B52]">
                      <span>Gross Profit</span>
                      <TrendingUp className="h-4 w-4 text-[#2D4A3E]" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-semibold text-[#2D4A3E] tabular-nums">
                      {formatINR(snapshot.dailyReport.grossProfit)}
                    </p>
                    <p className="mt-1 text-xs text-[#665B52]">
                      Margin{' '}
                      <span className="font-mono text-[#241D1A]">
                        {snapshot.dailyReport.profitMarginPct}%
                      </span>{' '}
                      across today&apos;s orders
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveView('ledger')}
                    className="rounded-xl border border-[#E4DDD0] bg-white p-5 text-left transition-colors hover:border-[#2D4A3E]"
                  >
                    <div className="flex items-center justify-between text-xs text-[#665B52]">
                      <span>Pending Khata Credit</span>
                      <ChevronRight className="h-4 w-4 text-[#8E8276]" />
                    </div>
                    <p className="mt-2 font-mono text-2xl font-semibold text-[#241D1A] tabular-nums">
                      {formatINR(totalPendingCredit)}
                    </p>
                    <p className="mt-1 text-xs text-[#665B52]">
                      {activeCreditCustomers} active customer account
                      {activeCreditCustomers === 1 ? '' : 's'}
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveView('inventory')}
                    className="rounded-xl border border-[#E4DDD0] bg-white p-5 text-left transition-colors hover:border-[#D96B43]"
                  >
                    <div className="flex items-center justify-between text-xs text-[#665B52]">
                      <span>Low-Stock Alerts</span>
                      <AlertTriangle
                        className={`h-4 w-4 ${
                          snapshot.lowStockAlerts.length > 0 ? 'text-[#D96B43]' : 'text-[#8E8276]'
                        }`}
                      />
                    </div>
                    <p
                      className={`mt-2 font-mono text-2xl font-semibold tabular-nums ${
                        snapshot.lowStockAlerts.length > 0 ? 'text-[#D96B43]' : 'text-[#241D1A]'
                      }`}
                    >
                      {snapshot.lowStockAlerts.length}
                    </p>
                    <p className="mt-1 truncate text-xs text-[#665B52]">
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
                    <div className="rounded-xl border border-[#E4DDD0] bg-white p-5">
                      <div className="flex items-center justify-between mb-4">
                        <div>
                          <h3 className="text-base font-semibold text-[#241D1A]">
                            Recent Store Activity
                          </h3>
                          <p className="mt-0.5 text-xs text-[#665B52]">
                            Latest confirmed sales, purchases, and khata settlements
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setReportsTab('transactions');
                            setActiveView('reports');
                          }}
                          className="text-xs font-medium text-[#2D4A3E] hover:text-[#D96B43] transition-colors"
                        >
                          View all
                        </button>
                      </div>

                      <div className="divide-y divide-[#E4DDD0]/80">
                        {snapshot.transactions.slice(0, 5).map((tx) => {
                          const isInflow = tx.type === 'sale' || tx.type === 'credit_payment';
                          return (
                            <div
                              key={tx.id}
                              className="flex items-center justify-between gap-3 py-3 text-sm"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 font-medium text-[#241D1A]">
                                  {isInflow ? (
                                    <ArrowDownLeft className="h-3.5 w-3.5 shrink-0 text-[#2D4A3E]" />
                                  ) : (
                                    <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-[#665B52]" />
                                  )}
                                  <span className="truncate">
                                    {tx.partyName || 'Walk-in Customer'}
                                  </span>
                                  {tx.source === 'voice' && (
                                    <Mic className="h-3 w-3 shrink-0 text-[#D96B43]" aria-label="Voice initiated" />
                                  )}
                                </div>
                                <div className="mt-0.5 truncate text-xs text-[#665B52]">
                                  {tx.items.length > 0
                                    ? tx.items.map((i) => `${i.name} × ${i.quantity}`).join(', ')
                                    : tx.note || tx.type}
                                </div>
                              </div>

                              <div className="text-right shrink-0">
                                <div
                                  className={`font-mono font-semibold tabular-nums ${
                                    tx.type === 'purchase' ? 'text-[#665B52]' : 'text-[#2D4A3E]'
                                  }`}
                                >
                                  {tx.type === 'purchase' ? '-' : '+'}
                                  {formatINR(tx.totalAmount)}
                                </div>
                                <div className="font-mono text-[11px] uppercase text-[#665B52]">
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
                    <div className="rounded-xl border border-[#E4DDD0] bg-white p-5 h-full flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between mb-4">
                          <div>
                            <h3 className="text-base font-semibold text-[#241D1A]">
                              Low-Stock Notifications
                            </h3>
                            <p className="mt-0.5 text-xs text-[#665B52]">
                              Products at or below minimum reorder threshold
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveView('inventory')}
                            className="text-xs font-medium text-[#2D4A3E] hover:text-[#D96B43] transition-colors"
                          >
                            Manage all
                          </button>
                        </div>

                        {snapshot.lowStockAlerts.length === 0 ? (
                          <div className="rounded-lg border border-[#C5D5CD] bg-[#EDF3F0] p-6 text-center text-sm text-[#2D4A3E]">
                            All inventory items are adequately stocked.
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {snapshot.lowStockAlerts.map((item) => (
                              <div
                                key={item.id}
                                className="flex items-center justify-between gap-3 rounded-lg border border-[#F1C7B6] bg-[#FDF2ED] p-3.5"
                              >
                                <div className="min-w-0">
                                  <div className="truncate font-medium text-sm text-[#241D1A]">
                                    {item.name}
                                  </div>
                                  <div className="mt-0.5 font-mono text-xs text-[#A74A29] tabular-nums">
                                    {item.quantity} {item.unit} left · Min {item.minStockLevel} {item.unit}
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  disabled={restockingSku === item.sku}
                                  onClick={() => void handleQuickRestock(item.sku)}
                                  className="whitespace-nowrap shrink-0 rounded-md border border-[#E8BBA8] bg-white px-3 py-1.5 text-xs font-medium text-[#A74A29] transition-colors hover:bg-[#D96B43] hover:text-white hover:border-[#D96B43] disabled:opacity-50"
                                >
                                  {restockingSku === item.sku ? 'Adding...' : '+10 Restock'}
                                </button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {/* Quick Credit Follow-Up */}
                      <div className="mt-6 border-t border-[#E4DDD0] pt-4">
                        <div className="flex items-center justify-between mb-3">
                          <h4 className="text-sm font-semibold text-[#241D1A]">
                            Top Pending Khata Balances
                          </h4>
                          <button
                            type="button"
                            onClick={() => setActiveView('ledger')}
                            className="text-xs font-medium text-[#2D4A3E] hover:text-[#D96B43] transition-colors"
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
                                <span className="text-[#4C423B]">
                                  {c.customerName}
                                  {c.status === 'overdue' && (
                                    <span className="ml-1.5 font-medium text-[#D96B43]">(Overdue)</span>
                                  )}
                                </span>
                                <span className="font-mono font-semibold text-[#241D1A] tabular-nums">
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
                onAddCustomer={addCustomerCredit}
                onUpdateCustomer={updateCustomerCredit}
                onDeleteCustomer={deleteCustomerCredit}
              />
            )}

            {activeView === 'reports' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <div
                    role="tablist"
                    aria-label="Reports view mode"
                    className="inline-flex items-center gap-1 rounded-lg border border-[#E4DDD0] bg-[#F1ECE1] p-1"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={reportsTab === 'daily'}
                      onClick={() => setReportsTab('daily')}
                      className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                        reportsTab === 'daily'
                          ? 'bg-white text-[#241D1A] shadow-xs'
                          : 'text-[#665B52] hover:text-[#241D1A]'
                      }`}
                    >
                      Daily Report
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={reportsTab === 'transactions'}
                      onClick={() => setReportsTab('transactions')}
                      className={`whitespace-nowrap shrink-0 rounded-md px-3.5 py-1.5 text-xs font-medium transition-colors ${
                        reportsTab === 'transactions'
                          ? 'bg-white text-[#241D1A] shadow-xs'
                          : 'text-[#665B52] hover:text-[#241D1A]'
                      }`}
                    >
                      Transaction History
                    </button>
                  </div>
                </div>

                {reportsTab === 'daily' ? (
                  <DailyReportView
                    report={snapshot.dailyReport}
                    storeName={snapshot.shopProfile.shopName}
                  />
                ) : (
                  <TransactionsView
                    transactions={snapshot.transactions}
                    onOpenNewSale={() => setIsQuickSaleOpen(true)}
                  />
                )}
              </div>
            )}

            {activeView === 'profile' && authUser && (
              <ProfileView
                profile={snapshot.shopProfile}
                authUser={authUser}
                onUpdateProfile={handleUpdateProfile}
                onLogout={() => void handleLogout()}
              />
            )}
          </>
        ) : null}
      </main>

      {/* Minimal Footer */}
      <footer className="border-t border-[#E4DDD0] bg-[#F1ECE1]/50">
        <div className="mx-auto flex max-w-[1440px] items-center justify-end px-5 py-3.5 text-xs text-[#665B52] lg:px-8">
          <button
            type="button"
            onClick={() => void resetDemo()}
            className="inline-flex items-center gap-1.5 text-[#665B52] transition-colors hover:text-[#D96B43]"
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
