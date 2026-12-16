import 'dotenv/config';
import http from 'http';
import path from 'path';
import fs from 'fs';
import express from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import type { BusinessType, LanguageMode, StoreDatabaseState } from './shared/types.ts';
import {
  requireAuth,
  verifyFirebaseToken,
  type AuthenticatedRequest,
} from './server/services/authService.ts';
import { executeTextCommand } from './server/services/commandAssistant.ts';
import { handleLiveVoiceConnection } from './server/services/liveVoiceBridge.ts';
import {
  applyBusinessPreset,
  deleteCustomerCredit,
  getDashboardSnapshot,
  getShopProfile,
  hydrateUserStore,
  recordCreditPayment,
  recordPurchase,
  recordSale,
  resetDemoDataset,
  subscribeStateChanges,
  updateInventoryStock,
  updateShopProfile,
  upsertCustomerCredit,
} from './server/services/operationsService.ts';

const PORT = Number(process.env.PORT) || 3000;

const VALID_BUSINESS_TYPES: BusinessType[] = [
  'Hotel & Restaurant',
  'Kirana & Grocery',
  'Bakery & Cafe',
  'Medical & Pharmacy',
  'Hardware & Electronics',
  'General Retail',
];

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/auth/session', requireAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.authUser!.uid;
    res.json({
      ok: true,
      user: req.authUser,
      shopProfile: getShopProfile(uid),
    });
  });

  // Hydrate server runtime cache from Firestore after client loads user's shop
  app.post('/api/store/hydrate', requireAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.authUser!.uid;
    const body = req.body as { state?: StoreDatabaseState } | undefined;
    if (!body?.state || !body.state.shopProfile || !Array.isArray(body.state.inventory)) {
      res.status(400).json({ ok: false, error: 'Valid store state is required.' });
      return;
    }
    const snapshot = hydrateUserStore(uid, body.state);
    res.json({ ok: true, snapshot });
  });

  app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json(getDashboardSnapshot(req.authUser!.uid));
  });

  app.get('/api/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ ok: true, shopProfile: getShopProfile(req.authUser!.uid) });
  });

  app.put('/api/profile', requireAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.authUser!.uid;
    const body = req.body ?? {};
    const businessType = VALID_BUSINESS_TYPES.includes(body.businessType)
      ? (body.businessType as BusinessType)
      : undefined;
    const defaultLanguage: LanguageMode | undefined =
      body.defaultLanguage === 'kn' ||
      body.defaultLanguage === 'hi' ||
      body.defaultLanguage === 'hinglish' ||
      body.defaultLanguage === 'auto'
        ? body.defaultLanguage
        : undefined;

    const result = updateShopProfile(uid, {
      shopName: typeof body.shopName === 'string' ? body.shopName : undefined,
      businessType,
      ownerName: typeof body.ownerName === 'string' ? body.ownerName : undefined,
      ownerAvatar: typeof body.ownerAvatar === 'string' ? body.ownerAvatar : undefined,
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      location: typeof body.location === 'string' ? body.location : undefined,
      gstin: typeof body.gstin === 'string' ? body.gstin : undefined,
      upiId: typeof body.upiId === 'string' ? body.upiId : undefined,
      defaultLanguage,
      lowStockAlertsEnabled:
        typeof body.lowStockAlertsEnabled === 'boolean' ? body.lowStockAlertsEnabled : undefined,
    });

    res.status(result.ok ? 200 : 400).json({
      ...result,
      snapshot: getDashboardSnapshot(uid),
    });
  });

  app.post('/api/profile/preset', requireAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.authUser!.uid;
    const body = req.body ?? {};
    const businessType = VALID_BUSINESS_TYPES.includes(body.businessType)
      ? (body.businessType as BusinessType)
      : 'Hotel & Restaurant';
    const shopName = typeof body.shopName === 'string' ? body.shopName : 'Sri Sai Darshini Hotel';

    const snapshot = applyBusinessPreset(uid, { shopName, businessType });
    res.json({ ok: true, snapshot });
  });

  app.post('/api/inventory/update', requireAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.authUser!.uid;
    const body = req.body ?? {};
    const itemQuery = typeof body.itemQuery === 'string' ? body.itemQuery : '';
    const operation =
      body.operation === 'subtract' || body.operation === 'set' ? body.operation : 'add';
    const quantity = Number(body.quantity);

    if (!itemQuery.trim() || !Number.isFinite(quantity) || quantity < 0) {
      res.status(400).json({ ok: false, confirmed: false, message: 'Valid itemQuery and quantity are required.' });
      return;
    }

    const result = updateInventoryStock(uid, {
      itemQuery,
      operation,
      quantity,
      sellingPrice: body.sellingPrice !== undefined ? Number(body.sellingPrice) : undefined,
      costPrice: body.costPrice !== undefined ? Number(body.costPrice) : undefined,
      minStockLevel: body.minStockLevel !== undefined ? Number(body.minStockLevel) : undefined,
      unit: typeof body.unit === 'string' ? body.unit : undefined,
      category: typeof body.category === 'string' ? body.category : undefined,
      createIfMissing: Boolean(body.createIfMissing),
      source: 'manual',
    });

    res.status(result.ok ? 200 : 400).json({
      ...result,
      snapshot: getDashboardSnapshot(uid),
    });
  });

  app.post('/api/sales', requireAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.authUser!.uid;
    const body = req.body ?? {};
    const paymentMethod =
      body.paymentMethod === 'upi' || body.paymentMethod === 'credit' ? body.paymentMethod : 'cash';
    const items = Array.isArray(body.items) ? body.items : [];

    const result = recordSale(uid, {
      items: items.map((i: Record<string, unknown>) => ({
        itemQuery: String(i.itemQuery || ''),
        quantity: Number(i.quantity),
      })),
      paymentMethod,
      customerName: typeof body.customerName === 'string' ? body.customerName : undefined,
      note: typeof body.note === 'string' ? body.note : undefined,
      source: 'manual',
    });

    res.status(result.ok ? 200 : 400).json({
      ...result,
      snapshot: getDashboardSnapshot(uid),
    });
  });

  app.post('/api/purchases', requireAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.authUser!.uid;
    const body = req.body ?? {};
    const paymentMethod =
      body.paymentMethod === 'cash' || body.paymentMethod === 'credit' ? body.paymentMethod : 'upi';
    const items = Array.isArray(body.items) ? body.items : [];

    const result = recordPurchase(uid, {
      items: items.map((i: Record<string, unknown>) => ({
        itemQuery: String(i.itemQuery || ''),
        quantity: Number(i.quantity),
        unitCost: i.unitCost !== undefined ? Number(i.unitCost) : undefined,
      })),
      supplierName: typeof body.supplierName === 'string' ? body.supplierName : 'Wholesale Supplier',
      paymentMethod,
      note: typeof body.note === 'string' ? body.note : undefined,
      source: 'manual',
    });

    res.status(result.ok ? 200 : 400).json({
      ...result,
      snapshot: getDashboardSnapshot(uid),
    });
  });

  app.post('/api/ledger/payment', requireAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.authUser!.uid;
    const body = req.body ?? {};
    const paymentMethod = body.paymentMethod === 'upi' ? 'upi' : 'cash';

    const result = recordCreditPayment(uid, {
      customerName: typeof body.customerName === 'string' ? body.customerName : '',
      amount: Number(body.amount),
      paymentMethod,
      note: typeof body.note === 'string' ? body.note : undefined,
      source: 'manual',
    });

    res.status(result.ok ? 200 : 400).json({
      ...result,
      snapshot: getDashboardSnapshot(uid),
    });
  });

  app.post('/api/ledger/customer', requireAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.authUser!.uid;
    const body = req.body ?? {};
    const result = upsertCustomerCredit(uid, {
      customerName: typeof body.customerName === 'string' ? body.customerName : '',
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      status:
        body.status === 'settled' || body.status === 'due' || body.status === 'overdue'
          ? body.status
          : undefined,
      totalCreditGiven: Number(body.totalCreditGiven ?? 0),
      totalPaid: Number(body.totalPaid ?? 0),
      balanceDue: Number(body.balanceDue ?? 0),
      lastActivityAt: typeof body.lastActivityAt === 'string' ? body.lastActivityAt : undefined,
      note: typeof body.note === 'string' ? body.note : undefined,
    });

    res.status(result.ok ? 200 : 400).json({
      ...result,
      snapshot: getDashboardSnapshot(uid),
    });
  });

  app.put('/api/ledger/customer/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.authUser!.uid;
    const body = req.body ?? {};
    const customerId = String(req.params.id || '');
    const result = upsertCustomerCredit(uid, {
      customerId,
      customerName: typeof body.customerName === 'string' ? body.customerName : '',
      phone: typeof body.phone === 'string' ? body.phone : undefined,
      status:
        body.status === 'settled' || body.status === 'due' || body.status === 'overdue'
          ? body.status
          : undefined,
      totalCreditGiven: Number(body.totalCreditGiven ?? 0),
      totalPaid: Number(body.totalPaid ?? 0),
      balanceDue: Number(body.balanceDue ?? 0),
      lastActivityAt: typeof body.lastActivityAt === 'string' ? body.lastActivityAt : undefined,
      note: typeof body.note === 'string' ? body.note : undefined,
    });

    res.status(result.ok ? 200 : 400).json({
      ...result,
      snapshot: getDashboardSnapshot(uid),
    });
  });

  app.delete('/api/ledger/customer/:id', requireAuth, (req: AuthenticatedRequest, res) => {
    const uid = req.authUser!.uid;
    const customerId = String(req.params.id || '');
    const result = deleteCustomerCredit(uid, customerId);

    res.status(result.ok ? 200 : 400).json({
      ...result,
      snapshot: getDashboardSnapshot(uid),
    });
  });

  app.post('/api/assistant/execute', requireAuth, async (req: AuthenticatedRequest, res) => {
    const uid = req.authUser!.uid;
    const body = req.body ?? {};
    const command = typeof body.command === 'string' ? body.command.trim() : '';
    const languageMode: LanguageMode =
      body.languageMode === 'kn' || body.languageMode === 'hi' || body.languageMode === 'hinglish'
        ? body.languageMode
        : 'auto';

    if (!command) {
      res.status(400).json({ ok: false, error: 'Command text is required.' });
      return;
    }

    try {
      const outcome = await executeTextCommand(uid, command, languageMode);
      res.json({ ok: true, ...outcome });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to execute Gemini command.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  app.post('/api/demo/reset', requireAuth, (req: AuthenticatedRequest, res) => {
    const snapshot = resetDemoDataset(req.authUser!.uid);
    res.json({ ok: true, snapshot });
  });

  const httpServer = http.createServer(app);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
        ws: { server: httpServer },
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build artifacts not found.');
      }
    });
  }

  const liveWss = new WebSocketServer({ noServer: true });
  const stateWss = new WebSocketServer({ noServer: true });
  const stateSocketUids = new WeakMap<WebSocket, string>();

  subscribeStateChanges(({ uid, snapshot }) => {
    const payload = JSON.stringify({ type: 'snapshot', snapshot });
    for (const client of stateWss.clients) {
      if (client.readyState === 1 && stateSocketUids.get(client) === uid) {
        client.send(payload);
      }
    }
  });

  httpServer.on('upgrade', (request, socket, head) => {
    const protocol = request.headers['sec-websocket-protocol'];
    if (protocol === 'vite-hmr' || protocol === 'vite-ping') {
      return;
    }

    void (async () => {
      const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
      if (reqUrl.pathname !== '/ws/live' && reqUrl.pathname !== '/ws/state') {
        socket.destroy();
        return;
      }

      const token = reqUrl.searchParams.get('token') || '';
      const user = await verifyFirebaseToken(token);
      if (!user) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      if (reqUrl.pathname === '/ws/live') {
        const langParam = reqUrl.searchParams.get('lang');
        const languageMode: LanguageMode =
          langParam === 'kn' || langParam === 'hi' || langParam === 'hinglish' ? langParam : 'auto';
        liveWss.handleUpgrade(request, socket, head, (ws) => {
          void handleLiveVoiceConnection(ws, user.uid, languageMode);
        });
      } else if (reqUrl.pathname === '/ws/state') {
        stateWss.handleUpgrade(request, socket, head, (ws) => {
          stateSocketUids.set(ws, user.uid);
          ws.send(JSON.stringify({ type: 'snapshot', snapshot: getDashboardSnapshot(user.uid) }));
        });
      }
    })();
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`nexus Voice AI server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
