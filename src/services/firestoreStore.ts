import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
  type WriteBatch,
} from 'firebase/firestore';
import { normalizeLanguageMode } from '../../shared/languages.ts';
import { createDefaultShopProfile, createSeedStoreState } from '../../shared/seedData.ts';
import type {
  AuthUser,
  BusinessType,
  CreditEntry,
  CustomerCredit,
  DashboardSnapshot,
  InventoryItem,
  ShopProfile,
  StoreDatabaseState,
  Transaction,
  TransactionItem,
} from '../../shared/types.ts';
import { db, handleFirestoreError, OperationType } from '../firebase.ts';

interface KnownShopDocIds {
  inventory: Set<string>;
  transactions: Set<string>;
  creditLedger: Set<string>;
}

const knownIdsByUid = new Map<string, KnownShopDocIds>();

function getOrCreateKnownIds(uid: string): KnownShopDocIds {
  let entry = knownIdsByUid.get(uid);
  if (!entry) {
    entry = {
      inventory: new Set<string>(),
      transactions: new Set<string>(),
      creditLedger: new Set<string>(),
    };
    knownIdsByUid.set(uid, entry);
  }
  return entry;
}

function setKnownIdsFromState(
  uid: string,
  state: Pick<StoreDatabaseState, 'inventory' | 'transactions' | 'creditLedger'>,
): void {
  knownIdsByUid.set(uid, {
    inventory: new Set(state.inventory.map((i) => i.id)),
    transactions: new Set(state.transactions.map((t) => t.id)),
    creditLedger: new Set(state.creditLedger.map((c) => c.id)),
  });
}

function nonEmptyString(val: unknown, fallback: string, maxLen: number): string {
  const trimmed = String(val ?? '').trim();
  return (trimmed || fallback).slice(0, maxLen);
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.trim().length >= 10) {
    return val.trim().slice(0, 40);
  }
  return new Date().toISOString();
}

function sanitizeInventoryMutableFields(item: InventoryItem) {
  return {
    sku: nonEmptyString(item.sku, 'SKU-001', 40),
    name: nonEmptyString(item.name, 'Store Item', 120),
    localNames: (Array.isArray(item.localNames) ? item.localNames : [])
      .map((s) => String(s ?? '').trim().slice(0, 80))
      .filter(Boolean)
      .slice(0, 20),
    category: nonEmptyString(item.category, 'General', 80),
    unit: nonEmptyString(item.unit, 'unit', 30),
    quantity: Math.max(0, Number(item.quantity) || 0),
    minStockLevel: Math.max(0, Number(item.minStockLevel) || 0),
    costPrice: Math.max(0, Number(item.costPrice) || 0),
    sellingPrice: Math.max(0, Number(item.sellingPrice) || 0),
  };
}

function sanitizeInventoryDoc(uid: string, item: InventoryItem) {
  return {
    ownerId: uid,
    id: item.id,
    ...sanitizeInventoryMutableFields(item),
  };
}

function sanitizeTxLineItem(item: TransactionItem): TransactionItem {
  return {
    itemId: nonEmptyString(item.itemId, 'item', 64),
    sku: nonEmptyString(item.sku, 'SKU', 40),
    name: nonEmptyString(item.name, 'Item', 120),
    quantity: Math.max(0, Number(item.quantity) || 0),
    unit: nonEmptyString(item.unit, 'unit', 30),
    unitPrice: Math.max(0, Number(item.unitPrice) || 0),
    costPrice: Math.max(0, Number(item.costPrice) || 0),
    total: Math.max(0, Number(item.total) || 0),
  };
}

function sanitizeTransactionDoc(uid: string, tx: Transaction) {
  const base: Record<string, unknown> = {
    ownerId: uid,
    id: tx.id,
    type: tx.type,
    items: (Array.isArray(tx.items) ? tx.items : []).slice(0, 50).map(sanitizeTxLineItem),
    totalAmount: Math.max(0, Number(tx.totalAmount) || 0),
    estimatedProfit: Math.max(0, Number(tx.estimatedProfit) || 0),
    paymentMethod: tx.paymentMethod,
    source: tx.source,
    occurredAt: toIsoString(tx.createdAt),
  };
  if (tx.partyName && tx.partyName.trim()) {
    base.partyName = tx.partyName.trim().slice(0, 120);
  }
  if (tx.note && tx.note.trim()) {
    base.note = tx.note.trim().slice(0, 300);
  }
  if (tx.language && tx.language.trim()) {
    base.language = tx.language.trim().slice(0, 40);
  }
  return base;
}

function sanitizeCreditEntry(entry: CreditEntry): Record<string, unknown> {
  const clean: Record<string, unknown> = {
    id: nonEmptyString(entry.id, `ce-${Date.now()}`, 64),
    type: entry.type,
    amount: Math.max(0.01, Number(entry.amount) || 1),
    description: nonEmptyString(entry.description, 'Khata entry', 240),
    createdAt: toIsoString(entry.createdAt),
  };
  if (entry.paymentMethod === 'cash' || entry.paymentMethod === 'upi') {
    clean.paymentMethod = entry.paymentMethod;
  }
  if (entry.transactionId && entry.transactionId.trim()) {
    clean.transactionId = entry.transactionId.trim().slice(0, 64);
  }
  return clean;
}

function sanitizeCustomerCreditMutableFields(customer: CustomerCredit) {
  const base: Record<string, unknown> = {
    customerName: nonEmptyString(customer.customerName, 'Customer', 120),
    balanceDue: Math.max(0, Number(customer.balanceDue) || 0),
    totalCreditGiven: Math.max(0, Number(customer.totalCreditGiven) || 0),
    totalPaid: Math.max(0, Number(customer.totalPaid) || 0),
    lastActivityAt: toIsoString(customer.lastActivityAt),
    status: customer.status,
    entries: (Array.isArray(customer.entries) ? customer.entries : [])
      .slice(0, 100)
      .map(sanitizeCreditEntry),
  };
  base.phone = String(customer.phone ?? '').trim().slice(0, 30);
  return base;
}

function sanitizeCustomerCreditDoc(uid: string, customer: CustomerCredit) {
  return {
    ownerId: uid,
    id: customer.id,
    ...sanitizeCustomerCreditMutableFields(customer),
  };
}

function buildShopWriteFields(profile: ShopProfile) {
  return {
    shopName: nonEmptyString(profile.shopName, 'Sri Sai Darshini Hotel', 120),
    businessType: profile.businessType,
    ownerName: nonEmptyString(profile.ownerName, 'Store Owner', 100),
    ownerAvatar: typeof profile.ownerAvatar === 'string' ? profile.ownerAvatar.trim().slice(0, 80000) : '',
    phone: String(profile.phone || '').trim().slice(0, 30),
    location: nonEmptyString(profile.location, 'Bengaluru', 200),
    gstin: String(profile.gstin || '').trim().slice(0, 30),
    upiId: String(profile.upiId || '').trim().slice(0, 80),
    defaultLanguage: normalizeLanguageMode(profile.defaultLanguage),
    lowStockAlertsEnabled: Boolean(profile.lowStockAlertsEnabled),
  };
}

function addSeededDocsToBatch(
  batch: WriteBatch,
  uid: string,
  state: Pick<StoreDatabaseState, 'inventory' | 'transactions' | 'creditLedger'>,
): void {
  for (const item of state.inventory) {
    const ref = doc(db, 'shops', uid, 'inventory', item.id);
    batch.set(ref, {
      ...sanitizeInventoryDoc(uid, item),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  for (const tx of state.transactions) {
    const ref = doc(db, 'shops', uid, 'transactions', tx.id);
    batch.set(ref, {
      ...sanitizeTransactionDoc(uid, tx),
      createdAt: serverTimestamp(),
    });
  }
  for (const customer of state.creditLedger) {
    const ref = doc(db, 'shops', uid, 'creditLedger', customer.id);
    batch.set(ref, {
      ...sanitizeCustomerCreditDoc(uid, customer),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

export async function loadOrSeedUserShop(user: AuthUser): Promise<StoreDatabaseState> {
  const uid = user.uid;
  const shopPath = `shops/${uid}`;
  const shopRef = doc(db, 'shops', uid);

  let shopSnap;
  try {
    shopSnap = await getDoc(shopRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, shopPath);
  }

  if (!shopSnap.exists()) {
    const initialProfile = createDefaultShopProfile(
      'Sri Sai Darshini Hotel',
      'Hotel & Restaurant',
      user.ownerName || 'Arjun Rao',
    );
    const seedState = createSeedStoreState(initialProfile);

    try {
      const batch = writeBatch(db);
      batch.set(shopRef, {
        ownerId: uid,
        ...buildShopWriteFields(seedState.shopProfile),
        seeded: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      addSeededDocsToBatch(batch, uid, seedState);
      await batch.commit();
      setKnownIdsFromState(uid, seedState);
      return seedState;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, shopPath);
    }
  }

  const shopData = shopSnap.data();
  const shopProfile: ShopProfile = {
    shopName: String(shopData.shopName || 'Sri Sai Darshini Hotel'),
    businessType: (shopData.businessType as BusinessType) || 'Hotel & Restaurant',
    ownerName: String(shopData.ownerName || user.ownerName || 'Store Owner'),
    ownerAvatar:
      typeof shopData.ownerAvatar === 'string' && shopData.ownerAvatar.trim()
        ? shopData.ownerAvatar.trim()
        : undefined,
    phone: String(shopData.phone || ''),
    location: String(shopData.location || 'Jayanagar 4th Block, Bengaluru'),
    gstin: String(shopData.gstin || ''),
    upiId: String(shopData.upiId || ''),
    defaultLanguage: normalizeLanguageMode(shopData.defaultLanguage),
    lowStockAlertsEnabled: Boolean(shopData.lowStockAlertsEnabled ?? true),
    updatedAt: toIsoString(shopData.updatedAt),
  };

  const invPath = `shops/${uid}/inventory`;
  const txPath = `shops/${uid}/transactions`;
  const ledgerPath = `shops/${uid}/creditLedger`;

  let invSnap;
  try {
    invSnap = await getDocs(
      query(collection(db, 'shops', uid, 'inventory'), where('ownerId', '==', uid), limit(200)),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, invPath);
  }

  let txSnap;
  try {
    txSnap = await getDocs(
      query(collection(db, 'shops', uid, 'transactions'), where('ownerId', '==', uid), limit(200)),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, txPath);
  }

  let ledgerSnap;
  try {
    ledgerSnap = await getDocs(
      query(collection(db, 'shops', uid, 'creditLedger'), where('ownerId', '==', uid), limit(200)),
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, ledgerPath);
  }

  const inventory: InventoryItem[] = invSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: String(data.id || d.id),
      sku: String(data.sku || ''),
      name: String(data.name || ''),
      localNames: Array.isArray(data.localNames) ? data.localNames.map(String) : [],
      category: String(data.category || 'General'),
      unit: String(data.unit || 'unit'),
      quantity: Number(data.quantity ?? 0),
      minStockLevel: Number(data.minStockLevel ?? 0),
      costPrice: Number(data.costPrice ?? 0),
      sellingPrice: Number(data.sellingPrice ?? 0),
      updatedAt: toIsoString(data.updatedAt),
    };
  });

  const transactions: Transaction[] = txSnap.docs
    .map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        type: data.type as Transaction['type'],
        items: Array.isArray(data.items) ? (data.items as TransactionItem[]) : [],
        totalAmount: Number(data.totalAmount ?? 0),
        estimatedProfit: Number(data.estimatedProfit ?? 0),
        paymentMethod: data.paymentMethod as Transaction['paymentMethod'],
        partyName: typeof data.partyName === 'string' ? data.partyName : undefined,
        note: typeof data.note === 'string' ? data.note : undefined,
        source: (data.source as Transaction['source']) || 'manual',
        language: typeof data.language === 'string' ? data.language : undefined,
        createdAt: typeof data.occurredAt === 'string' ? data.occurredAt : toIsoString(data.createdAt),
      };
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const creditLedger: CustomerCredit[] = ledgerSnap.docs.map((d) => {
    const data = d.data();
    return {
      id: String(data.id || d.id),
      customerName: String(data.customerName || ''),
      phone: typeof data.phone === 'string' && data.phone.trim() ? data.phone : undefined,
      balanceDue: Number(data.balanceDue ?? 0),
      totalCreditGiven: Number(data.totalCreditGiven ?? 0),
      totalPaid: Number(data.totalPaid ?? 0),
      lastActivityAt: toIsoString(data.lastActivityAt),
      status: (data.status as CustomerCredit['status']) || 'due',
      entries: Array.isArray(data.entries) ? (data.entries as CreditEntry[]) : [],
    };
  });

  knownIdsByUid.set(uid, {
    inventory: new Set(invSnap.docs.map((d) => d.id)),
    transactions: new Set(txSnap.docs.map((d) => d.id)),
    creditLedger: new Set(ledgerSnap.docs.map((d) => d.id)),
  });

  return {
    shopProfile,
    inventory,
    transactions,
    creditLedger,
  };
}

export async function syncSnapshotDiffToFirestore(
  uid: string,
  prevSnapshot: DashboardSnapshot | null,
  nextSnapshot: DashboardSnapshot,
): Promise<void> {
  if (!uid || !prevSnapshot) return;

  const known = getOrCreateKnownIds(uid);
  const batch = writeBatch(db);
  let changeCount = 0;

  const addedInventoryIds: string[] = [];
  const addedTxIds: string[] = [];
  const addedLedgerIds: string[] = [];

  const prevInvMap = new Map(prevSnapshot.inventory.map((i) => [i.id, i]));
  for (const item of nextSnapshot.inventory) {
    const prev = prevInvMap.get(item.id);
    const existsInFirestore = known.inventory.has(item.id) || Boolean(prev);
    const ref = doc(db, 'shops', uid, 'inventory', item.id);

    if (!existsInFirestore) {
      batch.set(ref, {
        ...sanitizeInventoryDoc(uid, item),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      addedInventoryIds.push(item.id);
      changeCount++;
    } else if (
      !prev ||
      prev.quantity !== item.quantity ||
      prev.sellingPrice !== item.sellingPrice ||
      prev.costPrice !== item.costPrice ||
      prev.minStockLevel !== item.minStockLevel ||
      prev.name !== item.name ||
      prev.updatedAt !== item.updatedAt
    ) {
      batch.update(ref, {
        ...sanitizeInventoryMutableFields(item),
        updatedAt: serverTimestamp(),
      });
      changeCount++;
    }
  }

  const prevTxIds = new Set(prevSnapshot.transactions.map((t) => t.id));
  for (const tx of nextSnapshot.transactions) {
    if (!known.transactions.has(tx.id) && !prevTxIds.has(tx.id)) {
      const ref = doc(db, 'shops', uid, 'transactions', tx.id);
      batch.set(ref, {
        ...sanitizeTransactionDoc(uid, tx),
        createdAt: serverTimestamp(),
      });
      addedTxIds.push(tx.id);
      changeCount++;
    }
  }

  const prevLedgerMap = new Map(prevSnapshot.creditLedger.map((c) => [c.id, c]));
  const nextLedgerIds = new Set(nextSnapshot.creditLedger.map((c) => c.id));
  const deletedLedgerIds: string[] = [];

  for (const prevCustomer of prevSnapshot.creditLedger) {
    if (!nextLedgerIds.has(prevCustomer.id)) {
      batch.delete(doc(db, 'shops', uid, 'creditLedger', prevCustomer.id));
      deletedLedgerIds.push(prevCustomer.id);
      changeCount++;
    }
  }

  for (const customer of nextSnapshot.creditLedger) {
    const prev = prevLedgerMap.get(customer.id);
    const existsInFirestore = known.creditLedger.has(customer.id) || Boolean(prev);
    const ref = doc(db, 'shops', uid, 'creditLedger', customer.id);

    if (!existsInFirestore) {
      batch.set(ref, {
        ...sanitizeCustomerCreditDoc(uid, customer),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      addedLedgerIds.push(customer.id);
      changeCount++;
    } else if (
      !prev ||
      prev.customerName !== customer.customerName ||
      (prev.phone ?? '') !== (customer.phone ?? '') ||
      prev.balanceDue !== customer.balanceDue ||
      prev.totalCreditGiven !== customer.totalCreditGiven ||
      prev.totalPaid !== customer.totalPaid ||
      prev.entries.length !== customer.entries.length ||
      prev.entries[0]?.id !== customer.entries[0]?.id ||
      prev.lastActivityAt !== customer.lastActivityAt ||
      prev.status !== customer.status
    ) {
      batch.update(ref, {
        ...sanitizeCustomerCreditMutableFields(customer),
        updatedAt: serverTimestamp(),
      });
      changeCount++;
    }
  }

  if (changeCount === 0) return;

  try {
    await batch.commit();
    for (const id of addedInventoryIds) known.inventory.add(id);
    for (const id of addedTxIds) known.transactions.add(id);
    for (const id of addedLedgerIds) known.creditLedger.add(id);
    for (const id of deletedLedgerIds) known.creditLedger.delete(id);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `shops/${uid}`);
  }
}

export async function saveShopProfileToFirestore(uid: string, profile: ShopProfile): Promise<void> {
  const path = `shops/${uid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'shops', uid), {
      ...buildShopWriteFields(profile),
      seeded: true,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function replaceShopDatasetInFirestore(
  uid: string,
  prevSnapshot: DashboardSnapshot | null,
  nextSnapshot: DashboardSnapshot,
): Promise<void> {
  const path = `shops/${uid}`;
  const known = getOrCreateKnownIds(uid);

  try {
    const [invSnap, txSnap, ledgerSnap] = await Promise.all([
      getDocs(query(collection(db, 'shops', uid, 'inventory'), where('ownerId', '==', uid), limit(200))),
      getDocs(query(collection(db, 'shops', uid, 'transactions'), where('ownerId', '==', uid), limit(200))),
      getDocs(query(collection(db, 'shops', uid, 'creditLedger'), where('ownerId', '==', uid), limit(200))),
    ]);

    const invIdsToDelete = new Set<string>([
      ...invSnap.docs.map((d) => d.id),
      ...known.inventory,
      ...(prevSnapshot?.inventory.map((i) => i.id) ?? []),
    ]);
    const txIdsToDelete = new Set<string>([
      ...txSnap.docs.map((d) => d.id),
      ...known.transactions,
      ...(prevSnapshot?.transactions.map((t) => t.id) ?? []),
    ]);
    const ledgerIdsToDelete = new Set<string>([
      ...ledgerSnap.docs.map((d) => d.id),
      ...known.creditLedger,
      ...(prevSnapshot?.creditLedger.map((c) => c.id) ?? []),
    ]);

    const deleteBatch = writeBatch(db);
    let deleteCount = 0;

    for (const id of invIdsToDelete) {
      deleteBatch.delete(doc(db, 'shops', uid, 'inventory', id));
      deleteCount++;
    }
    for (const id of txIdsToDelete) {
      deleteBatch.delete(doc(db, 'shops', uid, 'transactions', id));
      deleteCount++;
    }
    for (const id of ledgerIdsToDelete) {
      deleteBatch.delete(doc(db, 'shops', uid, 'creditLedger', id));
      deleteCount++;
    }

    if (deleteCount > 0) {
      await deleteBatch.commit();
    }

    const writeFreshBatch = writeBatch(db);
    writeFreshBatch.update(doc(db, 'shops', uid), {
      ...buildShopWriteFields(nextSnapshot.shopProfile),
      seeded: true,
      updatedAt: serverTimestamp(),
    });

    addSeededDocsToBatch(writeFreshBatch, uid, nextSnapshot);

    await writeFreshBatch.commit();
    setKnownIdsFromState(uid, nextSnapshot);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}
