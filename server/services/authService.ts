import fs from 'fs';
import path from 'path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { AuthUser } from '../../shared/types.ts';

interface FirebaseAppletConfig {
  projectId: string;
}

function loadProjectId(): string {
  const envProjectId = process.env.FIREBASE_PROJECT_ID?.trim() || process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const raw = fs.readFileSync(configPath, 'utf-8');
    const parsed = JSON.parse(raw) as FirebaseAppletConfig;
    if (parsed.projectId) {
      return parsed.projectId;
    }
  }
  if (envProjectId) {
    return envProjectId;
  }
  throw new Error('Missing Firebase projectId in firebase-applet-config.json or FIREBASE_PROJECT_ID');
}

const projectId = loadProjectId();
const adminApp = getApps().length ? getApp() : initializeApp({ projectId });
const adminAuth = getAuth(adminApp);

export interface AuthenticatedRequest extends Request {
  authUser?: AuthUser;
}

export async function verifyFirebaseToken(token: string): Promise<AuthUser | null> {
  if (!token || !token.trim()) return null;
  try {
    const decoded = await adminAuth.verifyIdToken(token.trim());
    if (!decoded.uid || !decoded.email_verified) return null;
    return {
      uid: decoded.uid,
      email: decoded.email || '',
      ownerName: decoded.name || decoded.email?.split('@')[0] || 'Store Owner',
      photoURL: typeof decoded.picture === 'string' ? decoded.picture : undefined,
      emailVerified: true,
      role: 'owner',
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const token = extractBearerToken(req);
  const user = token ? await verifyFirebaseToken(token) : null;
  if (!user) {
    res.status(401).json({ ok: false, error: 'Firebase authentication required.' });
    return;
  }
  req.authUser = user;
  next();
}
