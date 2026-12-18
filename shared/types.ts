export type PaymentMethod = 'cash' | 'upi' | 'credit';

export type TransactionType = 'sale' | 'purchase' | 'credit_payment' | 'stock_adjustment';

export type LanguageMode =
  | 'auto'
  | 'kn'
  | 'hi'
  | 'hinglish'
  | 'ta'
  | 'te'
  | 'ml'
  | 'mr'
  | 'gu'
  | 'bn'
  | 'pa'
  | 'or'
  | 'en-in';

export type BusinessType =
  | 'Hotel & Restaurant'
  | 'Kirana & Grocery'
  | 'Bakery & Cafe'
  | 'Medical & Pharmacy'
  | 'Hardware & Electronics'
  | 'General Retail';

export interface ShopProfile {
  shopName: string;
  businessType: BusinessType;
  ownerName: string;
  ownerAvatar?: string;
  phone: string;
  location: string;
  gstin?: string;
  upiId?: string;
  defaultLanguage: LanguageMode;
  lowStockAlertsEnabled: boolean;
  updatedAt: string;
}

export interface AuthUser {
  uid: string;
  email: string;
  ownerName: string;
  photoURL?: string;
  emailVerified: boolean;
  role: 'owner';
}

export interface InventoryItem {
  id: string;
  sku: string;
  name: string;
  localNames: string[];
  category: string;
  unit: string;
  quantity: number;
  minStockLevel: number;
  costPrice: number;
  sellingPrice: number;
  updatedAt: string;
}

export interface TransactionItem {
  itemId: string;
  sku: string;
  name: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  costPrice: number;
  total: number;
}

export interface Transaction {
  id: string;
  type: TransactionType;
  items: TransactionItem[];
  totalAmount: number;
  estimatedProfit: number;
  paymentMethod: PaymentMethod;
  partyName?: string;
  note?: string;
  source: 'voice' | 'manual';
  language?: string;
  createdAt: string;
}

export interface CreditEntry {
  id: string;
  type: 'debit' | 'payment';
  amount: number;
  paymentMethod?: 'cash' | 'upi';
  description: string;
  transactionId?: string;
  createdAt: string;
}

export interface CustomerCredit {
  id: string;
  customerName: string;
  phone?: string;
  balanceDue: number;
  totalCreditGiven: number;
  totalPaid: number;
  lastActivityAt: string;
  status: 'settled' | 'due' | 'overdue';
  entries: CreditEntry[];
}

export interface DailySalesReport {
  date: string;
  salesCount: number;
  totalRevenue: number;
  totalCost: number;
  grossProfit: number;
  profitMarginPct: number;
  cashTotal: number;
  upiTotal: number;
  creditTotal: number;
  purchasesTotal: number;
  creditCollected: number;
  topSellingItems: Array<{
    name: string;
    sku: string;
    quantity: number;
    unit: string;
    revenue: number;
  }>;
  lowStockItems: InventoryItem[];
}

export interface AnalyticsSeriesPoint {
  date: string;
  label: string;
  revenue: number;
  purchases: number;
  profit: number;
  transactions: number;
}

export interface DashboardSnapshot {
  shopProfile: ShopProfile;
  storeName: string;
  storeLocation: string;
  inventory: InventoryItem[];
  transactions: Transaction[];
  creditLedger: CustomerCredit[];
  lowStockAlerts: InventoryItem[];
  dailyReport: DailySalesReport;
  analytics7d: AnalyticsSeriesPoint[];
  serverTime: string;
}

export interface ToolExecutionEvent {
  id: string;
  toolName: string;
  args: Record<string, unknown>;
  confirmed: boolean;
  summary: string;
  error?: string;
  timestamp: string;
}

export interface StoreDatabaseState {
  shopProfile: ShopProfile;
  inventory: InventoryItem[];
  transactions: Transaction[];
  creditLedger: CustomerCredit[];
}
