import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface ApkReleaseMeta {
  available: boolean;
  fileName: string;
  version: string;
  sizeBytes: number;
  sha256: string;
  releaseNotes: string;
  uploadedAt: string;
  uploadedBy: string;
}

const APK_DIR = path.resolve(process.cwd(), '.apk_storage');
const APK_FILE_PATH = path.join(APK_DIR, 'malamal365-release.apk');
const META_FILE_PATH = path.join(APK_DIR, 'meta.json');
const MAX_APK_BYTES = 80 * 1024 * 1024; // 80 MB

function ensureStorageDir() {
  if (!fs.existsSync(APK_DIR)) {
    fs.mkdirSync(APK_DIR, { recursive: true });
  }
}

export function isValidApkZipBuffer(buffer: Buffer): boolean {
  if (!Buffer.isBuffer(buffer) || buffer.byteLength < 64 || buffer.byteLength > MAX_APK_BYTES) {
    return false;
  }
  // Every Android .apk is a ZIP archive starting with PK\x03\x04
  return buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
}

export function sanitizeApkFileName(rawName: string): string {
  const base = path.basename(rawName || 'malamal365-release.apk').replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!base.toLowerCase().endsWith('.apk')) {
    return `${base}.apk`;
  }
  return base.slice(0, 96);
}

export function getApkStatus(): ApkReleaseMeta {
  try {
    if (!fs.existsSync(APK_FILE_PATH) || !fs.existsSync(META_FILE_PATH)) {
      return {
        available: false,
        fileName: '',
        version: '',
        sizeBytes: 0,
        sha256: '',
        releaseNotes: '',
        uploadedAt: '',
        uploadedBy: '',
      };
    }
    const raw = fs.readFileSync(META_FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as ApkReleaseMeta;
    const stats = fs.statSync(APK_FILE_PATH);
    return {
      ...parsed,
      available: true,
      sizeBytes: stats.size,
    };
  } catch {
    return {
      available: false,
      fileName: '',
      version: '',
      sizeBytes: 0,
      sha256: '',
      releaseNotes: '',
      uploadedAt: '',
      uploadedBy: '',
    };
  }
}

export function saveUploadedApk(params: {
  buffer: Buffer;
  fileName: string;
  version: string;
  releaseNotes: string;
  uploadedBy: string;
}): { ok: boolean; meta?: ApkReleaseMeta; error?: string } {
  const { buffer, fileName, version, releaseNotes, uploadedBy } = params;
  if (!buffer || buffer.byteLength === 0) {
    return { ok: false, error: 'Empty APK file received.' };
  }
  if (buffer.byteLength > MAX_APK_BYTES) {
    return { ok: false, error: 'APK file exceeds the 80 MB server upload limit.' };
  }
  if (!isValidApkZipBuffer(buffer)) {
    return {
      ok: false,
      error: 'Invalid APK binary. Upload a valid Android .apk package (ZIP/PK archive header required).',
    };
  }

  ensureStorageDir();
  const safeName = sanitizeApkFileName(fileName);
  const cleanVersion = (version || '1.0.0').replace(/[^a-zA-Z0-9._-]/g, '').slice(0, 24) || '1.0.0';
  const cleanNotes = (releaseNotes || 'Production Android APK build').trim().slice(0, 280);
  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');

  fs.writeFileSync(APK_FILE_PATH, buffer);
  const meta: ApkReleaseMeta = {
    available: true,
    fileName: safeName,
    version: cleanVersion,
    sizeBytes: buffer.byteLength,
    sha256,
    releaseNotes: cleanNotes,
    uploadedAt: new Date().toISOString(),
    uploadedBy: uploadedBy.slice(0, 80),
  };
  fs.writeFileSync(META_FILE_PATH, JSON.stringify(meta, null, 2));
  return { ok: true, meta };
}

export function getApkFilePath(): { path: string; meta: ApkReleaseMeta } | null {
  const meta = getApkStatus();
  if (!meta.available || !fs.existsSync(APK_FILE_PATH)) {
    return null;
  }
  return { path: APK_FILE_PATH, meta };
}

export function deleteUploadedApk(): void {
  if (fs.existsSync(APK_FILE_PATH)) fs.unlinkSync(APK_FILE_PATH);
  if (fs.existsSync(META_FILE_PATH)) fs.unlinkSync(META_FILE_PATH);
}
