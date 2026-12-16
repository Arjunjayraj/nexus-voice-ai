import { randomUUID } from 'crypto';
import { Type, type FunctionDeclaration } from '@google/genai';
import type { LanguageMode, ToolExecutionEvent } from '../../shared/types.ts';
import {
  getCustomerLedger,
  getDailyReportData,
  getLowStockNotifications,
  getRecentTransactions,
  getShopProfile,
  queryInventory,
  recordCreditPayment,
  recordPurchase,
  recordSale,
  updateInventoryStock,
} from './operationsService.ts';

export const nexusFunctionDeclarations: FunctionDeclaration[] = [
  {
    name: 'check_inventory',
    description:
      'Search or list store inventory items, stock quantities, and prices. Supports English, Kannada, and Hindi item names.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Item name, SKU, or local language alias (e.g. "Toor Dal", "togari bele", "namak", "Fortune oil").',
        },
        category: {
          type: Type.STRING,
          description: 'Optional category filter.',
        },
        lowStockOnly: {
          type: Type.BOOLEAN,
          description: 'Set true to return only items at or below minimum stock level.',
        },
      },
    },
  },
  {
    name: 'update_inventory_stock',
    description:
      'Add, subtract, or set inventory stock quantity for a product, or add a new item to the catalog.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        itemQuery: {
          type: Type.STRING,
          description: 'Product name, SKU, or local alias.',
        },
        operation: {
          type: Type.STRING,
          description: 'One of: "add", "subtract", or "set".',
        },
        quantity: {
          type: Type.NUMBER,
          description: 'Quantity to add, subtract, or set.',
        },
        sellingPrice: {
          type: Type.NUMBER,
          description: 'Optional updated selling price in INR.',
        },
        costPrice: {
          type: Type.NUMBER,
          description: 'Optional updated cost price in INR.',
        },
        unit: {
          type: Type.STRING,
          description: 'Unit (e.g., kg, litre, bag, packet, pack) when creating a new product.',
        },
        category: {
          type: Type.STRING,
          description: 'Category when creating a new product.',
        },
        createIfMissing: {
          type: Type.BOOLEAN,
          description: 'Set true if the shopkeeper explicitly wants to add a brand-new product not yet in inventory.',
        },
        language: {
          type: Type.STRING,
          description: 'Detected spoken language: Kannada, Hindi, Hinglish, or English.',
        },
      },
      required: ['itemQuery', 'operation', 'quantity'],
    },
  },
  {
    name: 'record_sale',
    description:
      'Record a customer sale, automatically verify and deduct inventory stock, and add to customer khata/credit ledger if paymentMethod is "credit".',
    parameters: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          description: 'List of items sold with quantities.',
          items: {
            type: Type.OBJECT,
            properties: {
              itemQuery: {
                type: Type.STRING,
                description: 'Product name or local alias.',
              },
              quantity: {
                type: Type.NUMBER,
                description: 'Quantity sold in store units.',
              },
            },
            required: ['itemQuery', 'quantity'],
          },
        },
        paymentMethod: {
          type: Type.STRING,
          description: 'Payment mode: "cash", "upi", or "credit" (for udhaar/udri/khata).',
        },
        customerName: {
          type: Type.STRING,
          description: 'Customer name. Required when paymentMethod is "credit".',
        },
        note: {
          type: Type.STRING,
          description: 'Optional sale note.',
        },
        language: {
          type: Type.STRING,
          description: 'Detected language of instruction: Kannada, Hindi, Hinglish, or English.',
        },
      },
      required: ['items', 'paymentMethod'],
    },
  },
  {
    name: 'record_purchase',
    description:
      'Record a wholesale stock purchase from a supplier and increase inventory quantities.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        items: {
          type: Type.ARRAY,
          description: 'Purchased items and quantities.',
          items: {
            type: Type.OBJECT,
            properties: {
              itemQuery: { type: Type.STRING, description: 'Product name or local alias.' },
              quantity: { type: Type.NUMBER, description: 'Quantity purchased.' },
              unitCost: { type: Type.NUMBER, description: 'Optional unit purchase cost in INR.' },
            },
            required: ['itemQuery', 'quantity'],
          },
        },
        supplierName: {
          type: Type.STRING,
          description: 'Supplier or wholesaler name.',
        },
        paymentMethod: {
          type: Type.STRING,
          description: 'Payment method: "cash", "upi", or "credit".',
        },
        note: {
          type: Type.STRING,
          description: 'Optional purchase note.',
        },
        language: {
          type: Type.STRING,
          description: 'Detected language.',
        },
      },
      required: ['items', 'supplierName', 'paymentMethod'],
    },
  },
  {
    name: 'record_credit_payment',
    description:
      'Record a customer repayment toward their pending khata/udhaar credit balance.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerName: {
          type: Type.STRING,
          description: 'Customer name in the credit ledger.',
        },
        amount: {
          type: Type.NUMBER,
          description: 'Amount paid in INR.',
        },
        paymentMethod: {
          type: Type.STRING,
          description: 'Payment method: "cash" or "upi".',
        },
        note: {
          type: Type.STRING,
          description: 'Optional note.',
        },
        language: {
          type: Type.STRING,
          description: 'Detected language.',
        },
      },
      required: ['customerName', 'amount', 'paymentMethod'],
    },
  },
  {
    name: 'get_customer_ledger',
    description:
      'Check pending credit (khata/udhaar) balances for a specific customer or across all customers.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        customerName: {
          type: Type.STRING,
          description: 'Optional customer name to inspect.',
        },
      },
    },
  },
  {
    name: 'get_daily_sales_report',
    description:
      'Get today’s sales summary including total revenue, gross profit, cash/UPI/credit split, and top selling items.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: {
          type: Type.STRING,
          description: 'Optional YYYY-MM-DD date. Defaults to today.',
        },
      },
    },
  },
  {
    name: 'get_low_stock_alerts',
    description:
      'Get all inventory products currently at or below their minimum stock reorder threshold.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_transaction_history',
    description: 'Fetch recent store transactions (sales, purchases, credit payments, stock adjustments).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: {
          type: Type.NUMBER,
          description: 'Number of transactions to return (default 8).',
        },
        type: {
          type: Type.STRING,
          description: 'Filter by "all", "sale", "purchase", "credit_payment", or "stock_adjustment".',
        },
      },
    },
  },
  {
    name: 'get_shop_profile',
    description:
      'Get the current shop profile details including shop name, business type, owner name, phone, location, GSTIN, and UPI ID.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

export function buildSystemInstruction(uid: string, languageMode: LanguageMode = 'auto'): string {
  const profile = getShopProfile(uid);
  const langPreference =
    languageMode === 'kn'
      ? 'Primary preferred language: Kannada (ಕನ್ನಡ). Reply naturally in clear spoken Kannada unless the user explicitly switches language.'
      : languageMode === 'hi'
        ? 'Primary preferred language: Hindi (हिन्दी). Reply naturally in clear spoken Hindi unless the user explicitly switches language.'
        : languageMode === 'hinglish'
          ? 'Primary preferred language: Hinglish (natural conversational Hindi-English mix used by Indian shop owners).'
          : 'Language Mode: Multilingual Auto-Detect. Seamlessly understand and reply in the same language the shopkeeper speaks — Kannada (ಕನ್ನಡ), Hindi (हिन्दी), Hinglish, or Indian English.';

  return `You are nexus Voice AI, a fast, responsive, conversational voice operations agent (like Siri or Alexa) built for "${profile.shopName}" (${profile.businessType}) located in ${profile.location}. The owner's name is ${profile.ownerName}${profile.upiId ? ` and store UPI ID is ${profile.upiId}` : ''}.

${langPreference}

Core Voice & Operations Rules:
1. Speak naturally and concisely like a real voice assistant — 1 to 2 short, clear spoken sentences. NEVER use markdown formatting, asterisks, bullet points, or emojis in your responses.
2. You manage real inventory/menu stock, sales, wholesale purchases, customer credit ledger (khata/udhaar/udri), daily sales reports, and low-stock alerts via your backend tools.
3. ALWAYS invoke the appropriate backend tool(s) before answering operational requests or making changes. Never guess stock levels, totals, or customer balances.
4. CRITICAL VERIFICATION RULE: NEVER claim a sale, stock update, purchase, or credit payment succeeded unless the backend tool response explicitly contains "confirmed": true. If "confirmed": false or an error is returned (e.g., insufficient stock, unknown item, missing customer name, overpayment), clearly tell the shopkeeper the exact backend reason and ask how they want to proceed.
5. Retail & hospitality vocabulary mapping:
   - "udhaar", "udri", "khata", "credit", "ಬಾಕಿ", "ಉದ್ರಿ", "उधार" -> paymentMethod: "credit" (must include customerName; if customerName is missing for a credit sale, ask briefly for the customer's name before calling record_sale).
   - "PhonePe", "GPay", "Paytm", "QR", "UPI", "online" -> paymentMethod: "upi".
   - "cash", "nagad", "ನಗದು", "नकद" -> paymentMethod: "cash".
6. Give crisp spoken confirmations mentioning the exact ₹ amount, updated stock or khata balance, and any low-stock warning returned by the backend.`;
}

export async function executeGeminiTool(
  uid: string,
  toolName: string,
  rawArgs: Record<string, unknown> = {},
  source: 'voice' | 'manual' = 'voice',
): Promise<{
  responsePayload: Record<string, unknown>;
  event: ToolExecutionEvent;
}> {
  const args = rawArgs ?? {};
  let result: { ok: boolean; confirmed: boolean; message: string; data?: unknown; error?: string };

  try {
    switch (toolName) {
      case 'check_inventory': {
        result = queryInventory(uid, {
          query: typeof args.query === 'string' ? args.query : undefined,
          category: typeof args.category === 'string' ? args.category : undefined,
          lowStockOnly: Boolean(args.lowStockOnly),
        });
        break;
      }

      case 'update_inventory_stock': {
        const opRaw = String(args.operation || 'add').toLowerCase();
        const operation = opRaw === 'subtract' || opRaw === 'set' ? opRaw : 'add';
        result = updateInventoryStock(uid, {
          itemQuery: String(args.itemQuery || ''),
          operation,
          quantity: Number(args.quantity ?? 0),
          sellingPrice: args.sellingPrice !== undefined ? Number(args.sellingPrice) : undefined,
          costPrice: args.costPrice !== undefined ? Number(args.costPrice) : undefined,
          unit: typeof args.unit === 'string' ? args.unit : undefined,
          category: typeof args.category === 'string' ? args.category : undefined,
          createIfMissing: Boolean(args.createIfMissing),
          source,
          language: typeof args.language === 'string' ? args.language : undefined,
        });
        break;
      }

      case 'record_sale': {
        const payRaw = String(args.paymentMethod || 'cash').toLowerCase();
        const paymentMethod = payRaw === 'upi' || payRaw === 'credit' ? payRaw : 'cash';
        const items = Array.isArray(args.items)
          ? args.items.map((item: Record<string, unknown>) => ({
              itemQuery: String(item.itemQuery || ''),
              quantity: Number(item.quantity ?? 0),
            }))
          : [];
        result = recordSale(uid, {
          items,
          paymentMethod,
          customerName: typeof args.customerName === 'string' ? args.customerName : undefined,
          note: typeof args.note === 'string' ? args.note : undefined,
          source,
          language: typeof args.language === 'string' ? args.language : undefined,
        });
        break;
      }

      case 'record_purchase': {
        const payRaw = String(args.paymentMethod || 'upi').toLowerCase();
        const paymentMethod = payRaw === 'cash' || payRaw === 'credit' ? payRaw : 'upi';
        const items = Array.isArray(args.items)
          ? args.items.map((item: Record<string, unknown>) => ({
              itemQuery: String(item.itemQuery || ''),
              quantity: Number(item.quantity ?? 0),
              unitCost: item.unitCost !== undefined ? Number(item.unitCost) : undefined,
            }))
          : [];
        result = recordPurchase(uid, {
          items,
          supplierName: String(args.supplierName || 'Wholesale Supplier'),
          paymentMethod,
          note: typeof args.note === 'string' ? args.note : undefined,
          source,
          language: typeof args.language === 'string' ? args.language : undefined,
        });
        break;
      }

      case 'record_credit_payment': {
        const payRaw = String(args.paymentMethod || 'cash').toLowerCase();
        const paymentMethod = payRaw === 'upi' ? 'upi' : 'cash';
        result = recordCreditPayment(uid, {
          customerName: String(args.customerName || ''),
          amount: Number(args.amount ?? 0),
          paymentMethod,
          note: typeof args.note === 'string' ? args.note : undefined,
          source,
          language: typeof args.language === 'string' ? args.language : undefined,
        });
        break;
      }

      case 'get_customer_ledger': {
        result = getCustomerLedger(uid, typeof args.customerName === 'string' ? args.customerName : undefined);
        break;
      }

      case 'get_daily_sales_report': {
        result = getDailyReportData(uid, typeof args.date === 'string' ? args.date : undefined);
        break;
      }

      case 'get_low_stock_alerts': {
        result = getLowStockNotifications(uid);
        break;
      }

      case 'get_transaction_history': {
        result = getRecentTransactions(
          uid,
          args.limit !== undefined ? Number(args.limit) : 8,
          typeof args.type === 'string' ? args.type : 'all',
        );
        break;
      }

      case 'get_shop_profile': {
        const profile = getShopProfile(uid);
        result = {
          ok: true,
          confirmed: true,
          message: `Active shop is ${profile.shopName} (${profile.businessType}) in ${profile.location}.`,
          data: profile,
        };
        break;
      }

      default: {
        result = {
          ok: false,
          confirmed: false,
          message: `Unknown tool "${toolName}".`,
          error: 'UNKNOWN_TOOL',
        };
      }
    }
  } catch (err) {
    result = {
      ok: false,
      confirmed: false,
      message: err instanceof Error ? err.message : 'Unexpected backend execution error.',
      error: 'EXECUTION_ERROR',
    };
  }

  const event: ToolExecutionEvent = {
    id: `tool-${randomUUID().slice(0, 8)}`,
    toolName,
    args,
    confirmed: result.confirmed,
    summary: result.message,
    error: result.error,
    timestamp: new Date().toISOString(),
  };

  return {
    responsePayload: {
      confirmed: result.confirmed,
      ok: result.ok,
      message: result.message,
      data: result.data ?? null,
      error: result.error ?? null,
    },
    event,
  };
}
