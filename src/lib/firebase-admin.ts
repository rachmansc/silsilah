import fs from 'fs';
import path from 'path';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';

function resolveProjectId(): string {
  const fromEnv =
    process.env['FIREBASE_PROJECT_ID'] ||
    process.env['VITE_FIREBASE_PROJECT_ID'] ||
    process.env['GOOGLE_CLOUD_PROJECT'];
  if (fromEnv) return fromEnv;

  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
      if (parsed.projectId) return parsed.projectId;
    }
  } catch {
    // Fall through to default project ID
  }

  return 'alpine-burner-f3zd3';
}

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: resolveProjectId(),
    });

export const adminAuth = getAuth(adminApp);
