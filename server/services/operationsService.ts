import { randomUUID } from 'crypto';
import { createSeedStoreState } from '../../shared/seedData.ts';
import type {
  AnalyticsSeriesPoint,
  BusinessType,
  CustomerCredit,
  DailySalesReport,
  DashboardSnapshot,
  InventoryItem,
  LanguageMode,
  PaymentMethod,
  ShopProfile,
  StoreDatabaseState,
  Transaction,
  TransactionItem,
} from '../../shared/types.ts';
import { storeRepository } from '../repository/storeRepository.ts';

export interface OperationResult<T = unknown> {
  ok: boolean;
  confirmed: boolean;
  message: string;
  data?: T;
  error?: string;
}

type StateListener = (payload: { uid: string; snapshot: DashboardSnapshot }) => void;
const listeners = new Set<StateListener>();

export function subscribeStateChanges(listener: StateListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notifyStateChange(uid: string): void {
  const snapshot = getDashboardSnapshot(uid);
  for (const listener of listeners) {
    try {
      listener({ uid, snapshot });
    } catch {
      // Ignore closed/stale listener
    }
  }
}

function normalize(str: string): string {
  return str.trim().toLowerCase().replace(/\s+/g, ' ');
}

function findInventoryItem(inventory: InventoryItem[], query: string): InventoryItem | undefined {
  const q = normalize(query);
  if (!q) return undefined;

  const exact = inventory.find(
    (item) =>
      normalize(item.sku) === q ||
      normalize(item.name) === q ||
      item.localNames.some((alias) => normalize(alias) === q),
  );
  if (exact) return exact;

  const substring = inventory.find(
    (item) =>
      normalize(item.name).includes(q) ||
      q.includes(normalize(item.name)) ||
      item.localNames.some((alias) => {
        const a = normalize(alias);
        return a.includes(q) || q.includes(a);
      }),
  );
  if (substring) return substring;

  const qTokens = q.split(' ').filter((t) => t.length >= 2);
  let bestItem: InventoryItem | undefined;
  let bestScore = 0;

  for (const item of inventory) {
    const haystack = [item.name, item.sku, ...item.localNames].map(normalize).join(' ');
    let score = 0;
    for (const token of qTokens) {
      if (haystack.includes(token)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestItem = item;
    }
  }

  return bestScore > 0 ? bestItem : undefined;
}

function findCustomer(ledger: CustomerCredit[], query: string): CustomerCredit | undefined {
  const q = normalize(query);
  if (!q) return undefined;

  const exact = ledger.find((c) => normalize(c.customerName) === q);
  if (exact) return exact;

  return ledger.find(
    (c) => normalize(c.customerName).includes(q) || q.includes(normalize(c.customerName)),
  );
}

function computeDateKey(isoString: string): string {
  return isoString.slice(0, 10);
}

function formatDayLabel(dateStr: string): string {
  const date = new Date(`${dateStr}T00:00:00`);
  return date.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric' });
}

export function buildDailyReport(state: StoreDatabaseState, targetDate?: string): DailySalesReport {
  const dateKey = targetDate || new Date().toISOString().slice(0, 10);

  const dayTxs = state.transactions.filter((tx) => computeDateKey(tx.createdAt) === dateKey);
  const sales = dayTxs.filter((tx) => tx.type === 'sale');
  const purchases = dayTxs.filter((tx) => tx.type === 'purchase');
  const creditPayments = dayTxs.filter((tx) => tx.type === 'credit_payment');

  let totalRevenue = 0;
  let totalCost = 0;
  let cashTotal = 0;
  let upiTotal = 0;
  let creditTotal = 0;

  const itemAgg = new Map<string, { name: string; sku: string; quantity: number; unit: string; revenue: number }>();

  for (const sale of sales) {
    totalRevenue += sale.totalAmount;
    if (sale.paymentMethod === 'cash') cashTotal += sale.totalAmount;
    else if (sale.paymentMethod === 'upi') upiTotal += sale.totalAmount;
    else if (sale.paymentMethod === 'credit') creditTotal += sale.totalAmount;

    for (const item of sale.items) {
      totalCost += item.costPrice * item.quantity;
      const existing = itemAgg.get(item.sku);
      if (existing) {
        existing.quantity += item.quantity;
        existing.revenue += item.total;
      } else {
        itemAgg.set(item.sku, {
          name: item.name,
          sku: item.sku,
          quantity: item.quantity,
          unit: item.unit,
          revenue: item.total,
        });
      }
    }
  }

  const grossProfit = Math.max(0, totalRevenue - totalCost);
  const profitMarginPct = totalRevenue > 0 ? Number(((grossProfit / totalRevenue) * 100).toFixed(1)) : 0;
  const purchasesTotal = purchases.reduce((sum, tx) => sum + tx.totalAmount, 0);
  const creditCollected = creditPayments.reduce((sum, tx) => sum + tx.totalAmount, 0);

  const topSellingItems = Array.from(itemAgg.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 6);

  const lowStockItems = state.inventory.filter((item) => item.quantity <= item.minStockLevel);

  return {
    date: dateKey,
    salesCount: sales.length,
    totalRevenue,
    totalCost,
    grossProfit,
    profitMarginPct,
    cashTotal,
    upiTotal,
    creditTotal,
    purchasesTotal,
    creditCollected,
    topSellingItems,
    lowStockItems,
  };
}

export function build7DayAnalytics(state: StoreDatabaseState): AnalyticsSeriesPoint[] {
  const points: AnalyticsSeriesPoint[] = [];
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    const dateKey = d.toISOString().slice(0, 10);
    const report = buildDailyReport(state, dateKey);
    const txCount = state.transactions.filter((tx) => computeDateKey(tx.createdAt) === dateKey).length;
    points.push({
      date: dateKey,
      label: offset === 0 ? 'Today' : formatDayLabel(dateKey),
      revenue: report.totalRevenue,
      purchases: report.purchasesTotal,
      profit: report.grossProfit,
      transactions: txCount,
    });
  }
  return points;
}

export function hydrateUserStore(uid: string, nextState: StoreDatabaseState): DashboardSnapshot {
  storeRepository.hydrateState(uid, nextState);
  const snapshot = getDashboardSnapshot(uid);
  notifyStateChange(uid);
  return snapshot;
}

export function getDashboardSnapshot(uid: string): DashboardSnapshot {
  const state = storeRepository.getState(uid);
  const lowStockAlerts = state.inventory
    .filter((item) => item.quantity <= item.minStockLevel)
    .sort((a, b) => a.quantity - a.minStockLevel - (b.quantity - b.minStockLevel));

  const sortedTransactions = [...state.transactions].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  const sortedLedger = [...state.creditLedger].sort((a, b) => b.balanceDue - a.balanceDue);

  return {
    shopProfile: state.shopProfile,
    storeName: state.shopProfile.shopName,
    storeLocation: state.shopProfile.location,
    inventory: state.inventory,
    transactions: sortedTransactions,
    creditLedger: sortedLedger,
    lowStockAlerts,
    dailyReport: buildDailyReport(state),
    analytics7d: build7DayAnalytics(state),
    serverTime: new Date().toISOString(),
  };
}

export function getShopProfile(uid: string): ShopProfile {
  return storeRepository.getState(uid).shopProfile;
}

export function updateShopProfile(
  uid: string,
  updates: {
    shopName?: string;
    businessType?: BusinessType;
    ownerName?: string;
    ownerAvatar?: string;
    phone?: string;
    location?: string;
    gstin?: string;
    upiId?: string;
    defaultLanguage?: LanguageMode;
    lowStockAlertsEnabled?: boolean;
  },
): OperationResult<ShopProfile> {
  const state = storeRepository.getState(uid);
  const current = state.shopProfile;

  const nextName = updates.shopName !== undefined ? updates.shopName.trim() : current.shopName;
  if (!nextName) {
    return {
      ok: false,
      confirmed: false,
      message: 'Shop name cannot be empty.',
      error: 'INVALID_SHOP_NAME',
    };
  }

  let nextAvatar = current.ownerAvatar;
  if (updates.ownerAvatar !== undefined) {
    const trimmedAvatar = updates.ownerAvatar.trim();
    if (trimmedAvatar.length > 80000) {
      return {
        ok: false,
        confirmed: false,
        message: 'Profile photo is too large. Please choose a smaller image.',
        error: 'AVATAR_TOO_LARGE',
      };
    }
    if (
      trimmedAvatar === '' ||
      trimmedAvatar === 'none' ||
      trimmedAvatar.startsWith('data:image/') ||
      trimmedAvatar.startsWith('https://')
    ) {
      nextAvatar = trimmedAvatar || undefined;
    } else {
      return {
        ok: false,
        confirmed: false,
        message: 'Unsupported profile photo format.',
        error: 'INVALID_AVATAR',
      };
    }
  }

  const nextProfile: ShopProfile = {
    shopName: nextName,
    businessType: updates.businessType ?? current.businessType,
    ownerName: updates.ownerName !== undefined ? updates.ownerName.trim() || current.ownerName : current.ownerName,
    ownerAvatar: nextAvatar,
    phone: updates.phone !== undefined ? updates.phone.trim() : current.phone,
    location: updates.location !== undefined ? updates.location.trim() || current.location : current.location,
    gstin: updates.gstin !== undefined ? updates.gstin.trim() : current.gstin,
    upiId: updates.upiId !== undefined ? updates.upiId.trim() : current.upiId,
    defaultLanguage: updates.defaultLanguage ?? current.defaultLanguage,
    lowStockAlertsEnabled:
      updates.lowStockAlertsEnabled !== undefined
        ? Boolean(updates.lowStockAlertsEnabled)
        : current.lowStockAlertsEnabled,
    updatedAt: new Date().toISOString(),
  };

  state.shopProfile = nextProfile;
  storeRepository.saveState(uid, state);
  notifyStateChange(uid);

  return {
    ok: true,
    confirmed: true,
    message: `Shop profile updated for ${nextProfile.shopName}.`,
    data: nextProfile,
  };
}

export function applyBusinessPreset(
  uid: string,
  params: {
    shopName: string;
    businessType: BusinessType;
  },
): DashboardSnapshot {
  const current = storeRepository.getState(uid);
  const nextProfile: ShopProfile = {
    ...current.shopProfile,
    shopName: params.shopName.trim() || current.shopProfile.shopName,
    businessType: params.businessType,
    updatedAt: new Date().toISOString(),
  };
  const seeded = createSeedStoreState(nextProfile);
  storeRepository.saveState(uid, seeded);
  const snapshot = getDashboardSnapshot(uid);
  notifyStateChange(uid);
  return snapshot;
}

export function queryInventory(
  uid: string,
  params: {
    query?: string;
    category?: string;
    lowStockOnly?: boolean;
  },
): OperationResult<InventoryItem[]> {
  const state = storeRepository.getState(uid);
  let items = state.inventory;

  if (params.category) {
    const cat = normalize(params.category);
    items = items.filter((item) => normalize(item.category).includes(cat));
  }

  if (params.lowStockOnly) {
    items = items.filter((item) => item.quantity <= item.minStockLevel);
  }

  if (params.query) {
    const matched = findInventoryItem(items, params.query);
    if (matched) {
      items = [matched];
    } else {
      const q = normalize(params.query);
      items = items.filter(
        (item) =>
          normalize(item.name).includes(q) ||
          normalize(item.sku).includes(q) ||
          item.localNames.some((a) => normalize(a).includes(q)),
      );
    }
  }

  return {
    ok: true,
    confirmed: true,
    message: `Found ${items.length} inventory item(s).`,
    data: items,
  };
}

export function updateInventoryStock(
  uid: string,
  params: {
    itemQuery: string;
    operation: 'add' | 'subtract' | 'set';
    quantity: number;
    sellingPrice?: number;
    costPrice?: number;
    minStockLevel?: number;
    unit?: string;
    category?: string;
    createIfMissing?: boolean;
    source?: 'voice' | 'manual';
    language?: string;
  },
): OperationResult<{ item: InventoryItem; transaction?: Transaction }> {
  const quantity = Number(params.quantity);
  if (!Number.isFinite(quantity) || quantity < 0) {
    return {
      ok: false,
      confirmed: false,
      message: 'Quantity must be a valid non-negative number.',
      error: 'INVALID_QUANTITY',
    };
  }

  const state = storeRepository.getState(uid);
  let item = findInventoryItem(state.inventory, params.itemQuery);
  const now = new Date().toISOString();

  if (!item) {
    if (!params.createIfMissing) {
      return {
        ok: false,
        confirmed: false,
        message: `Item "${params.itemQuery}" was not found in inventory.`,
        error: 'ITEM_NOT_FOUND',
      };
    }

    const sellingPrice = Number(params.sellingPrice ?? 100);
    const costPrice = Number(params.costPrice ?? Math.round(sellingPrice * 0.85));
    const newItem: InventoryItem = {
      id: `inv-${randomUUID().slice(0, 8)}`,
      sku: `CUS-${String(state.inventory.length + 1).padStart(3, '0')}`,
      name: params.itemQuery.trim(),
      localNames: [normalize(params.itemQuery)],
      category: params.category?.trim() || 'General Groceries',
      unit: params.unit?.trim() || 'unit',
      quantity,
      minStockLevel: Number(params.minStockLevel ?? 10),
      costPrice,
      sellingPrice,
      updatedAt: now,
    };
    state.inventory.push(newItem);
    item = newItem;
  } else {
    let nextQty = item.quantity;
    if (params.operation === 'add') {
      nextQty = item.quantity + quantity;
    } else if (params.operation === 'subtract') {
      if (item.quantity < quantity) {
        return {
          ok: false,
          confirmed: false,
          message: `Insufficient stock for ${item.name}. Available: ${item.quantity} ${item.unit}, requested reduction: ${quantity} ${item.unit}.`,
          error: 'INSUFFICIENT_STOCK',
        };
      }
      nextQty = item.quantity - quantity;
    } else {
      nextQty = quantity;
    }

    item.quantity = Number(nextQty.toFixed(2));
    if (params.sellingPrice !== undefined && params.sellingPrice > 0) {
      item.sellingPrice = Number(params.sellingPrice);
    }
    if (params.costPrice !== undefined && params.costPrice > 0) {
      item.costPrice = Number(params.costPrice);
    }
    if (params.minStockLevel !== undefined && params.minStockLevel >= 0) {
      item.minStockLevel = Number(params.minStockLevel);
    }
    item.updatedAt = now;
  }

  const tx: Transaction = {
    id: `tx-${randomUUID().slice(0, 8)}`,
    type: 'stock_adjustment',
    items: [
      {
        itemId: item.id,
        sku: item.sku,
        name: item.name,
        quantity,
        unit: item.unit,
        unitPrice: item.costPrice,
        costPrice: item.costPrice,
        total: Number((quantity * item.costPrice).toFixed(2)),
      },
    ],
    totalAmount: Number((quantity * item.costPrice).toFixed(2)),
    estimatedProfit: 0,
    paymentMethod: 'cash',
    note: `Stock ${params.operation} (${quantity} ${item.unit}) -> New balance: ${item.quantity} ${item.unit}`,
    source: params.source ?? 'voice',
    language: params.language,
    createdAt: now,
  };

  state.transactions.unshift(tx);
  storeRepository.saveState(uid, state);
  notifyStateChange(uid);

  return {
    ok: true,
    confirmed: true,
    message: `Updated ${item.name} stock to ${item.quantity} ${item.unit}.`,
    data: { item, transaction: tx },
  };
}

export function recordSale(
  uid: string,
  params: {
    items: Array<{ itemQuery: string; quantity: number }>;
    paymentMethod: PaymentMethod;
    customerName?: string;
    note?: string;
    source?: 'voice' | 'manual';
    language?: string;
  },
): OperationResult<{ transaction: Transaction; updatedCustomer?: CustomerCredit; lowStockWarnings: string[] }> {
  if (!Array.isArray(params.items) || params.items.length === 0) {
    return {
      ok: false,
      confirmed: false,
      message: 'At least one item and quantity is required to record a sale.',
      error: 'NO_ITEMS',
    };
  }

  if (params.paymentMethod === 'credit' && (!params.customerName || !params.customerName.trim())) {
    return {
      ok: false,
      confirmed: false,
      message: 'Customer name is required when recording a credit (khata/udhaar) sale.',
      error: 'CUSTOMER_NAME_REQUIRED',
    };
  }

  const state = storeRepository.getState(uid);
  const txItems: TransactionItem[] = [];
  const deductions: Array<{ item: InventoryItem; qty: number }> = [];

  for (const line of params.items) {
    const qty = Number(line.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return {
        ok: false,
        confirmed: false,
        message: `Invalid quantity for "${line.itemQuery}". Quantity must be greater than zero.`,
        error: 'INVALID_QUANTITY',
      };
    }

    const invItem = findInventoryItem(state.inventory, line.itemQuery);
    if (!invItem) {
      return {
        ok: false,
        confirmed: false,
        message: `Product "${line.itemQuery}" was not found in store inventory.`,
        error: 'ITEM_NOT_FOUND',
      };
    }

    if (invItem.quantity < qty) {
      return {
        ok: false,
        confirmed: false,
        message: `Insufficient stock for ${invItem.name}. Available: ${invItem.quantity} ${invItem.unit}, requested: ${qty} ${invItem.unit}.`,
        error: 'INSUFFICIENT_STOCK',
      };
    }

    const lineTotal = Number((invItem.sellingPrice * qty).toFixed(2));
    txItems.push({
      itemId: invItem.id,
      sku: invItem.sku,
      name: invItem.name,
      quantity: qty,
      unit: invItem.unit,
      unitPrice: invItem.sellingPrice,
      costPrice: invItem.costPrice,
      total: lineTotal,
    });
    deductions.push({ item: invItem, qty });
  }

  const now = new Date().toISOString();
  const lowStockWarnings: string[] = [];

  for (const { item, qty } of deductions) {
    item.quantity = Number((item.quantity - qty).toFixed(2));
    item.updatedAt = now;
    if (item.quantity <= item.minStockLevel) {
      lowStockWarnings.push(`${item.name} (${item.quantity} ${item.unit} left)`);
    }
  }

  const totalAmount = Number(txItems.reduce((sum, i) => sum + i.total, 0).toFixed(2));
  const totalCost = Number(txItems.reduce((sum, i) => sum + i.costPrice * i.quantity, 0).toFixed(2));
  const estimatedProfit = Number(Math.max(0, totalAmount - totalCost).toFixed(2));

  const tx: Transaction = {
    id: `tx-${randomUUID().slice(0, 8)}`,
    type: 'sale',
    items: txItems,
    totalAmount,
    estimatedProfit,
    paymentMethod: params.paymentMethod,
    partyName: params.customerName?.trim() || 'Walk-in Customer',
    note: params.note?.trim(),
    source: params.source ?? 'voice',
    language: params.language,
    createdAt: now,
  };

  state.transactions.unshift(tx);

  let updatedCustomer: CustomerCredit | undefined;
  if (params.paymentMethod === 'credit' && params.customerName) {
    const cleanName = params.customerName.trim();
    let customer = findCustomer(state.creditLedger, cleanName);
    const summaryDesc = txItems.map((i) => `${i.name} (${i.quantity} ${i.unit})`).join(', ');

    if (!customer) {
      customer = {
        id: `cust-${randomUUID().slice(0, 8)}`,
        customerName: cleanName,
        balanceDue: 0,
        totalCreditGiven: 0,
        totalPaid: 0,
        lastActivityAt: now,
        status: 'due',
        entries: [],
      };
      state.creditLedger.push(customer);
    }

    customer.balanceDue = Number((customer.balanceDue + totalAmount).toFixed(2));
    customer.totalCreditGiven = Number((customer.totalCreditGiven + totalAmount).toFixed(2));
    customer.lastActivityAt = now;
    customer.status = customer.balanceDue > 0 ? 'due' : 'settled';
    customer.entries.unshift({
      id: `ce-${randomUUID().slice(0, 8)}`,
      type: 'debit',
      amount: totalAmount,
      description: summaryDesc,
      transactionId: tx.id,
      createdAt: now,
    });
    updatedCustomer = customer;
  }

  storeRepository.saveState(uid, state);
  notifyStateChange(uid);

  return {
    ok: true,
    confirmed: true,
    message: `Sale recorded for ₹${totalAmount} (${params.paymentMethod.toUpperCase()}).`,
    data: { transaction: tx, updatedCustomer, lowStockWarnings },
  };
}

export function recordPurchase(
  uid: string,
  params: {
    items: Array<{ itemQuery: string; quantity: number; unitCost?: number }>;
    supplierName: string;
    paymentMethod: 'cash' | 'upi' | 'credit';
    note?: string;
    source?: 'voice' | 'manual';
    language?: string;
  },
): OperationResult<{ transaction: Transaction }> {
  if (!Array.isArray(params.items) || params.items.length === 0) {
    return {
      ok: false,
      confirmed: false,
      message: 'At least one item is required to record a stock purchase.',
      error: 'NO_ITEMS',
    };
  }

  const state = storeRepository.getState(uid);
  const txItems: TransactionItem[] = [];
  const additions: Array<{ item: InventoryItem; qty: number; unitCost: number }> = [];

  for (const line of params.items) {
    const qty = Number(line.quantity);
    if (!Number.isFinite(qty) || qty <= 0) {
      return {
        ok: false,
        confirmed: false,
        message: `Invalid quantity for "${line.itemQuery}".`,
        error: 'INVALID_QUANTITY',
      };
    }

    const invItem = findInventoryItem(state.inventory, line.itemQuery);
    if (!invItem) {
      return {
        ok: false,
        confirmed: false,
        message: `Product "${line.itemQuery}" was not found in inventory. Add it first before recording a purchase.`,
        error: 'ITEM_NOT_FOUND',
      };
    }

    const unitCost = line.unitCost !== undefined && line.unitCost > 0 ? Number(line.unitCost) : invItem.costPrice;
    txItems.push({
      itemId: invItem.id,
      sku: invItem.sku,
      name: invItem.name,
      quantity: qty,
      unit: invItem.unit,
      unitPrice: unitCost,
      costPrice: unitCost,
      total: Number((unitCost * qty).toFixed(2)),
    });
    additions.push({ item: invItem, qty, unitCost });
  }

  const now = new Date().toISOString();
  for (const { item, qty, unitCost } of additions) {
    item.quantity = Number((item.quantity + qty).toFixed(2));
    item.costPrice = unitCost;
    item.updatedAt = now;
  }

  const totalAmount = Number(txItems.reduce((sum, i) => sum + i.total, 0).toFixed(2));
  const tx: Transaction = {
    id: `tx-${randomUUID().slice(0, 8)}`,
    type: 'purchase',
    items: txItems,
    totalAmount,
    estimatedProfit: 0,
    paymentMethod: params.paymentMethod,
    partyName: params.supplierName?.trim() || 'Wholesale Supplier',
    note: params.note?.trim(),
    source: params.source ?? 'voice',
    language: params.language,
    createdAt: now,
  };

  state.transactions.unshift(tx);
  storeRepository.saveState(uid, state);
  notifyStateChange(uid);

  return {
    ok: true,
    confirmed: true,
    message: `Purchase of ₹${totalAmount} from ${tx.partyName} confirmed and inventory restocked.`,
    data: { transaction: tx },
  };
}

export function recordCreditPayment(
  uid: string,
  params: {
    customerName: string;
    amount: number;
    paymentMethod: 'cash' | 'upi';
    note?: string;
    source?: 'voice' | 'manual';
    language?: string;
  },
): OperationResult<{ customer: CustomerCredit; transaction: Transaction }> {
  const amount = Number(params.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return {
      ok: false,
      confirmed: false,
      message: 'Payment amount must be greater than zero.',
      error: 'INVALID_AMOUNT',
    };
  }

  const state = storeRepository.getState(uid);
  const customer = findCustomer(state.creditLedger, params.customerName);
  if (!customer) {
    return {
      ok: false,
      confirmed: false,
      message: `Customer "${params.customerName}" was not found in the credit ledger.`,
      error: 'CUSTOMER_NOT_FOUND',
    };
  }

  if (customer.balanceDue <= 0) {
    return {
      ok: false,
      confirmed: false,
      message: `${customer.customerName} has no pending credit balance (current balance is ₹0).`,
      error: 'NO_BALANCE_DUE',
    };
  }

  if (amount > customer.balanceDue) {
    return {
      ok: false,
      confirmed: false,
      message: `${customer.customerName} only owes ₹${customer.balanceDue}. Cannot record a payment of ₹${amount}.`,
      error: 'AMOUNT_EXCEEDS_BALANCE',
    };
  }

  const now = new Date().toISOString();
  const tx: Transaction = {
    id: `tx-${randomUUID().slice(0, 8)}`,
    type: 'credit_payment',
    items: [],
    totalAmount: amount,
    estimatedProfit: 0,
    paymentMethod: params.paymentMethod,
    partyName: customer.customerName,
    note: params.note?.trim() || `Khata payment via ${params.paymentMethod.toUpperCase()}`,
    source: params.source ?? 'voice',
    language: params.language,
    createdAt: now,
  };

  customer.balanceDue = Number((customer.balanceDue - amount).toFixed(2));
  customer.totalPaid = Number((customer.totalPaid + amount).toFixed(2));
  customer.lastActivityAt = now;
  customer.status = customer.balanceDue === 0 ? 'settled' : 'due';
  customer.entries.unshift({
    id: `ce-${randomUUID().slice(0, 8)}`,
    type: 'payment',
    amount,
    paymentMethod: params.paymentMethod,
    description: tx.note || 'Credit payment received',
    transactionId: tx.id,
    createdAt: now,
  });

  state.transactions.unshift(tx);
  storeRepository.saveState(uid, state);
  notifyStateChange(uid);

  return {
    ok: true,
    confirmed: true,
    message: `Recorded ₹${amount} payment from ${customer.customerName}. Remaining balance: ₹${customer.balanceDue}.`,
    data: { customer, transaction: tx },
  };
}

export function upsertCustomerCredit(
  uid: string,
  params: {
    customerId?: string;
    customerName: string;
    phone?: string;
    status?: 'settled' | 'due' | 'overdue';
    totalCreditGiven: number;
    totalPaid: number;
    balanceDue: number;
    lastActivityAt?: string;
    note?: string;
  },
): OperationResult<CustomerCredit> {
  const cleanName = params.customerName.trim();
  if (!cleanName) {
    return {
      ok: false,
      confirmed: false,
      message: 'Customer name is required.',
      error: 'CUSTOMER_NAME_REQUIRED',
    };
  }

  const totalCreditGiven = Number(params.totalCreditGiven);
  const totalPaid = Number(params.totalPaid);
  const balanceDue = Number(params.balanceDue);

  if (
    !Number.isFinite(totalCreditGiven) ||
    totalCreditGiven < 0 ||
    !Number.isFinite(totalPaid) ||
    totalPaid < 0 ||
    !Number.isFinite(balanceDue) ||
    balanceDue < 0
  ) {
    return {
      ok: false,
      confirmed: false,
      message: 'Credit, repaid, and balance due amounts must be non-negative numbers.',
      error: 'INVALID_AMOUNT',
    };
  }

  const parsedActivity = params.lastActivityAt ? new Date(params.lastActivityAt) : new Date();
  const activityIso = Number.isNaN(parsedActivity.getTime())
    ? new Date().toISOString()
    : parsedActivity.toISOString();

  const status: CustomerCredit['status'] =
    params.status === 'settled' || params.status === 'due' || params.status === 'overdue'
      ? params.status
      : balanceDue === 0
        ? 'settled'
        : 'due';

  const cleanPhone = params.phone !== undefined ? params.phone.trim() : '';
  const state = storeRepository.getState(uid);

  if (params.customerId) {
    const existing = state.creditLedger.find((c) => c.id === params.customerId);
    if (!existing) {
      return {
        ok: false,
        confirmed: false,
        message: 'Customer account was not found in the credit ledger.',
        error: 'CUSTOMER_NOT_FOUND',
      };
    }

    const duplicate = state.creditLedger.find(
      (c) => c.id !== existing.id && normalize(c.customerName) === normalize(cleanName),
    );
    if (duplicate) {
      return {
        ok: false,
        confirmed: false,
        message: `Another customer named "${duplicate.customerName}" already exists in the ledger.`,
        error: 'DUPLICATE_CUSTOMER',
      };
    }

    const roundedCredit = Number(totalCreditGiven.toFixed(2));
    const roundedPaid = Number(totalPaid.toFixed(2));
    const roundedBalance = Number(balanceDue.toFixed(2));

    const creditDiff = Number((roundedCredit - existing.totalCreditGiven).toFixed(2));
    const paidDiff = Number((roundedPaid - existing.totalPaid).toFixed(2));

    existing.customerName = cleanName;
    existing.phone = cleanPhone || undefined;
    existing.totalCreditGiven = roundedCredit;
    existing.totalPaid = roundedPaid;
    existing.balanceDue = roundedBalance;
    existing.status = status;
    existing.lastActivityAt = activityIso;

    if (paidDiff > 0) {
      existing.entries.unshift({
        id: `ce-${randomUUID().slice(0, 8)}`,
        type: 'payment',
        amount: paidDiff,
        description: params.note?.trim() || 'Manual repayment adjustment',
        createdAt: activityIso,
      });
    } else if (creditDiff > 0) {
      existing.entries.unshift({
        id: `ce-${randomUUID().slice(0, 8)}`,
        type: 'debit',
        amount: creditDiff,
        description: params.note?.trim() || 'Manual credit adjustment',
        createdAt: activityIso,
      });
    } else if (params.note?.trim() && roundedBalance > 0) {
      existing.entries.unshift({
        id: `ce-${randomUUID().slice(0, 8)}`,
        type: 'debit',
        amount: roundedBalance,
        description: params.note.trim(),
        createdAt: activityIso,
      });
    }

    storeRepository.saveState(uid, state);
    notifyStateChange(uid);

    return {
      ok: true,
      confirmed: true,
      message: `Updated ${existing.customerName} in the credit ledger.`,
      data: existing,
    };
  }

  const duplicate = findCustomer(state.creditLedger, cleanName);
  if (duplicate && normalize(duplicate.customerName) === normalize(cleanName)) {
    return {
      ok: false,
      confirmed: false,
      message: `Customer "${duplicate.customerName}" already exists in the credit ledger.`,
      error: 'DUPLICATE_CUSTOMER',
    };
  }

  const roundedCredit = Number(totalCreditGiven.toFixed(2));
  const roundedPaid = Number(totalPaid.toFixed(2));
  const roundedBalance = Number(balanceDue.toFixed(2));
  const entries: CustomerCredit['entries'] = [];

  if (roundedCredit > 0) {
    entries.push({
      id: `ce-${randomUUID().slice(0, 8)}`,
      type: 'debit',
      amount: roundedCredit,
      description: params.note?.trim() || 'Manual khata credit entry',
      createdAt: activityIso,
    });
  } else if (roundedBalance > 0) {
    entries.push({
      id: `ce-${randomUUID().slice(0, 8)}`,
      type: 'debit',
      amount: roundedBalance,
      description: params.note?.trim() || 'Opening balance due',
      createdAt: activityIso,
    });
  }

  if (roundedPaid > 0) {
    entries.unshift({
      id: `ce-${randomUUID().slice(0, 8)}`,
      type: 'payment',
      amount: roundedPaid,
      description: 'Manual repayment recorded',
      createdAt: activityIso,
    });
  }

  const newCustomer: CustomerCredit = {
    id: `cust-${randomUUID().slice(0, 8)}`,
    customerName: cleanName,
    phone: cleanPhone || undefined,
    totalCreditGiven: roundedCredit,
    totalPaid: roundedPaid,
    balanceDue: roundedBalance,
    lastActivityAt: activityIso,
    status,
    entries,
  };

  state.creditLedger.unshift(newCustomer);
  storeRepository.saveState(uid, state);
  notifyStateChange(uid);

  return {
    ok: true,
    confirmed: true,
    message: `Added ${newCustomer.customerName} to the credit ledger.`,
    data: newCustomer,
  };
}

export function deleteCustomerCredit(
  uid: string,
  customerId: string,
): OperationResult<{ deletedId: string }> {
  const cleanId = customerId.trim();
  if (!cleanId) {
    return {
      ok: false,
      confirmed: false,
      message: 'Customer ID is required.',
      error: 'INVALID_ID',
    };
  }

  const state = storeRepository.getState(uid);
  const index = state.creditLedger.findIndex((c) => c.id === cleanId);
  if (index === -1) {
    return {
      ok: false,
      confirmed: false,
      message: 'Customer was not found in the credit ledger.',
      error: 'CUSTOMER_NOT_FOUND',
    };
  }

  const [removed] = state.creditLedger.splice(index, 1);
  storeRepository.saveState(uid, state);
  notifyStateChange(uid);

  return {
    ok: true,
    confirmed: true,
    message: `Deleted ${removed.customerName} from the credit ledger.`,
    data: { deletedId: cleanId },
  };
}

export function getCustomerLedger(uid: string, customerName?: string): OperationResult<CustomerCredit[]> {
  const state = storeRepository.getState(uid);
  if (customerName && customerName.trim()) {
    const matched = findCustomer(state.creditLedger, customerName);
    if (!matched) {
      return {
        ok: false,
        confirmed: false,
        message: `Customer "${customerName}" not found in credit ledger.`,
        error: 'CUSTOMER_NOT_FOUND',
      };
    }
    return {
      ok: true,
      confirmed: true,
      message: `${matched.customerName} has a pending balance of ₹${matched.balanceDue}.`,
      data: [matched],
    };
  }

  const pending = state.creditLedger.filter((c) => c.balanceDue > 0);
  const totalDue = pending.reduce((sum, c) => sum + c.balanceDue, 0);
  return {
    ok: true,
    confirmed: true,
    message: `${pending.length} customer(s) have pending credit totaling ₹${totalDue}.`,
    data: state.creditLedger,
  };
}

export function getDailyReportData(uid: string, date?: string): OperationResult<DailySalesReport> {
  const state = storeRepository.getState(uid);
  const report = buildDailyReport(state, date);
  return {
    ok: true,
    confirmed: true,
    message: `Daily report for ${report.date}: ${report.salesCount} sales totaling ₹${report.totalRevenue}, gross profit ₹${report.grossProfit}.`,
    data: report,
  };
}

export function getLowStockNotifications(uid: string): OperationResult<InventoryItem[]> {
  const state = storeRepository.getState(uid);
  const lowStock = state.inventory.filter((item) => item.quantity <= item.minStockLevel);
  return {
    ok: true,
    confirmed: true,
    message:
      lowStock.length > 0
        ? `${lowStock.length} item(s) are running low on stock.`
        : 'All inventory items are adequately stocked.',
    data: lowStock,
  };
}

export function getRecentTransactions(uid: string, limit = 10, type?: string): OperationResult<Transaction[]> {
  const state = storeRepository.getState(uid);
  let txs = [...state.transactions].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
  if (type && type !== 'all') {
    txs = txs.filter((tx) => tx.type === type);
  }
  const sliced = txs.slice(0, Math.max(1, Math.min(50, limit)));
  return {
    ok: true,
    confirmed: true,
    message: `Returned ${sliced.length} recent transaction(s).`,
    data: sliced,
  };
}

export function resetDemoDataset(uid: string): DashboardSnapshot {
  storeRepository.resetDemoState(uid);
  const snapshot = getDashboardSnapshot(uid);
  notifyStateChange(uid);
  return snapshot;
}
