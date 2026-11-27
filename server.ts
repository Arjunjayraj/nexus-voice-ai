import 'dotenv/config';
import http from 'http';
import path from 'path';
import fs from 'fs';
import express from 'express';
import { WebSocketServer } from 'ws';
import type { LanguageMode } from './shared/types.ts';
import { executeTextCommand } from './server/services/commandAssistant.ts';
import { handleLiveVoiceConnection } from './server/services/liveVoiceBridge.ts';
import {
  getDashboardSnapshot,
  recordCreditPayment,
  recordPurchase,
  recordSale,
  resetDemoDataset,
  subscribeStateChanges,
  updateInventoryStock,
} from './server/services/operationsService.ts';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Health & Dashboard snapshot
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/dashboard', (_req, res) => {
    res.json(getDashboardSnapshot());
  });

  // Inventory stock update / new SKU
  app.post('/api/inventory/update', (req, res) => {
    const body = req.body ?? {};
    const itemQuery = typeof body.itemQuery === 'string' ? body.itemQuery : '';
    const operation =
      body.operation === 'subtract' || body.operation === 'set' ? body.operation : 'add';
    const quantity = Number(body.quantity);

    if (!itemQuery.trim() || !Number.isFinite(quantity) || quantity < 0) {
      res.status(400).json({ ok: false, confirmed: false, message: 'Valid itemQuery and quantity are required.' });
      return;
    }

    const result = updateInventoryStock({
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
      snapshot: getDashboardSnapshot(),
    });
  });

  // Record a sale
  app.post('/api/sales', (req, res) => {
    const body = req.body ?? {};
    const paymentMethod =
      body.paymentMethod === 'upi' || body.paymentMethod === 'credit' ? body.paymentMethod : 'cash';
    const items = Array.isArray(body.items) ? body.items : [];

    const result = recordSale({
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
      snapshot: getDashboardSnapshot(),
    });
  });

  // Record a supplier purchase
  app.post('/api/purchases', (req, res) => {
    const body = req.body ?? {};
    const paymentMethod =
      body.paymentMethod === 'cash' || body.paymentMethod === 'credit' ? body.paymentMethod : 'upi';
    const items = Array.isArray(body.items) ? body.items : [];

    const result = recordPurchase({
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
      snapshot: getDashboardSnapshot(),
    });
  });

  // Record a customer credit payment
  app.post('/api/ledger/payment', (req, res) => {
    const body = req.body ?? {};
    const paymentMethod = body.paymentMethod === 'upi' ? 'upi' : 'cash';

    const result = recordCreditPayment({
      customerName: typeof body.customerName === 'string' ? body.customerName : '',
      amount: Number(body.amount),
      paymentMethod,
      note: typeof body.note === 'string' ? body.note : undefined,
      source: 'manual',
    });

    res.status(result.ok ? 200 : 400).json({
      ...result,
      snapshot: getDashboardSnapshot(),
    });
  });

  // Execute a text/quick command through Gemini function calling
  app.post('/api/assistant/execute', async (req, res) => {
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
      const outcome = await executeTextCommand(command, languageMode);
      res.json({ ok: true, ...outcome });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to execute Gemini command.';
      res.status(500).json({ ok: false, error: message });
    }
  });

  // Reset demo data
  app.post('/api/demo/reset', (_req, res) => {
    const snapshot = resetDemoDataset();
    res.json({ ok: true, snapshot });
  });

  const httpServer = http.createServer(app);

  // Serve Vite middleware in dev or built dist in prod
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

  // Broadcast store changes to all subscribed dashboard clients
  subscribeStateChanges((snapshot) => {
    const payload = JSON.stringify({ type: 'snapshot', snapshot });
    for (const client of stateWss.clients) {
      if (client.readyState === 1) {
        client.send(payload);
      }
    }
  });

  httpServer.on('upgrade', (request, socket, head) => {
    const protocol = request.headers['sec-websocket-protocol'];
    if (protocol === 'vite-hmr' || protocol === 'vite-ping') {
      // Handled by Vite's attached WebSocket listener
      return;
    }

    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname === '/ws/live') {
      const langParam = reqUrl.searchParams.get('lang');
      const languageMode: LanguageMode =
        langParam === 'kn' || langParam === 'hi' || langParam === 'hinglish' ? langParam : 'auto';
      liveWss.handleUpgrade(request, socket, head, (ws) => {
        void handleLiveVoiceConnection(ws, languageMode);
      });
    } else if (reqUrl.pathname === '/ws/state') {
      stateWss.handleUpgrade(request, socket, head, (ws) => {
        ws.send(JSON.stringify({ type: 'snapshot', snapshot: getDashboardSnapshot() }));
      });
    } else {
      socket.destroy();
    }
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`nexus Voice AI server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
