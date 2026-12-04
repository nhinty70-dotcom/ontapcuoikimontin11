import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getTeacherCredential, saveTeacherCredential } from './storage.ts';

import type { StoredExamSession } from './storage.ts';

const FALLBACK_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  return (
    process.env.SESSION_SECRET?.trim() ||
    process.env.VERCEL_DEPLOYMENT_ID?.trim() ||
    process.env.VERCEL_URL?.trim() ||
    FALLBACK_SESSION_SECRET
  );
}

function getExamSealKey(): Buffer {
  const material =
    process.env.SESSION_SECRET?.trim() ||
    process.env.VERCEL_DEPLOYMENT_ID?.trim() ||
    process.env.VERCEL_URL?.trim() ||
    FALLBACK_SESSION_SECRET;
  return crypto.createHash('sha256').update(material).digest();
}

export function sealExamSession(session: StoredExamSession): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getExamSealKey(), iv);
  const plaintext = Buffer.from(JSON.stringify(session), 'utf8');
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64url')}.${tag.toString('base64url')}.${encrypted.toString('base64url')}`;
}

export function unsealExamSession(token: string): StoredExamSession | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const iv = Buffer.from(parts[0], 'base64url');
    const tag = Buffer.from(parts[1], 'base64url');
    const ciphertext = Buffer.from(parts[2], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getExamSealKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
    return JSON.parse(decrypted) as StoredExamSession;
  } catch {
    return null;
  }
}

export function isEnvPasscodeConfigured(): boolean {
  return Boolean(process.env.TEACHER_PASSCODE?.trim());
}

function hashPasswordWithSalt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function safeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function safeEqualStrings(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

export interface TeacherTokenPayload {
  role: 'teacher';
  name: string;
  email: string;
  exp: number;
}

export function signTeacherToken(payload: Omit<TeacherTokenPayload, 'exp'>): string {
  const fullPayload: TeacherTokenPayload = {
    ...payload,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifyTeacherToken(token: string): TeacherTokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(encoded)
    .digest('base64url');
  if (!safeEqualHex(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TeacherTokenPayload;
    if (parsed.role !== 'teacher' || typeof parsed.exp !== 'number' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface TeacherAuthStatus {
  needsSetup: boolean;
  envPasscodeConfigured: boolean;
  envEmailConfigured?: boolean;
  teacherName?: string;
  teacherEmail?: string;
}

export async function getTeacherAuthStatus(): Promise<TeacherAuthStatus> {
  if (isEnvPasscodeConfigured()) {
    const envEmail = process.env.TEACHER_EMAIL?.trim() || undefined;
    return {
      needsSetup: false,
      envPasscodeConfigured: true,
      envEmailConfigured: Boolean(envEmail),
      teacherName: 'Giáo viên Tin học 11',
      teacherEmail: envEmail,
    };
  }
  const existing = await getTeacherCredential();
  if (!existing) {
    return {
      needsSetup: true,
      envPasscodeConfigured: false,
      envEmailConfigured: false,
    };
  }
  return {
    needsSetup: false,
    envPasscodeConfigured: false,
    envEmailConfigured: false,
    teacherName: existing.name,
    teacherEmail: existing.email,
  };
}

export async function setupInitialTeacher(name: string, email: string, password: string): Promise<string> {
  if (isEnvPasscodeConfigured()) {
    throw new Error('Hệ thống đã cấu hình mã bảo mật giáo viên qua biến môi trường.');
  }
  const existing = await getTeacherCredential();
  if (existing) {
    throw new Error('Tài khoản giáo viên đã được thiết lập trước đó. Vui lòng đăng nhập.');
  }
  if (password.trim().length < 6) {
    throw new Error('Mật khẩu giáo viên cần có ít nhất 6 ký tự.');
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const passwordHash = hashPasswordWithSalt(password.trim(), salt);
  const cleanName = name.trim() || 'Giáo viên Tin học 11';
  const cleanEmail = email.trim() || 'giaovien@tinhoc11.edu.vn';
  await saveTeacherCredential({
    name: cleanName,
    email: cleanEmail,
    passwordHash,
    salt,
    createdAt: new Date().toISOString(),
  });
  return signTeacherToken({ role: 'teacher', name: cleanName, email: cleanEmail });
}

export async function loginTeacher(password: string, email?: string): Promise<{ token: string; name: string; email: string }> {
  const cleanPassword = password.trim();
  if (!cleanPassword) {
    throw new Error('Vui lòng nhập mật khẩu giáo viên.');
  }

  const envPasscode = process.env.TEACHER_PASSCODE?.trim();
  if (envPasscode) {
    const envEmail = process.env.TEACHER_EMAIL?.trim();
    if (envEmail) {
      const submittedEmail = (email ?? '').trim().toLowerCase();
      if (!submittedEmail || !safeEqualStrings(submittedEmail, envEmail.toLowerCase())) {
        throw new Error('Email hoặc mật khẩu giáo viên không chính xác.');
      }
    }
    if (!safeEqualStrings(cleanPassword, envPasscode)) {
      throw new Error('Email hoặc mật khẩu giáo viên không chính xác.');
    }
    const name = 'Giáo viên Tin học 11';
    const userEmail = email?.trim() || envEmail || 'giaovien@tinhoc11.edu.vn';
    return {
      token: signTeacherToken({ role: 'teacher', name, email: userEmail }),
      name,
      email: userEmail,
    };
  }

  const cred = await getTeacherCredential();
  if (!cred) {
    throw new Error('Chưa có tài khoản giáo viên. Vui lòng thiết lập mật khẩu lần đầu.');
  }
  if (email?.trim() && cred.email.toLowerCase() !== email.trim().toLowerCase()) {
    throw new Error('Email hoặc mật khẩu giáo viên không chính xác.');
  }
  const computed = hashPasswordWithSalt(cleanPassword, cred.salt);
  if (!safeEqualHex(computed, cred.passwordHash)) {
    throw new Error('Mật khẩu giáo viên không chính xác.');
  }
  return {
    token: signTeacherToken({ role: 'teacher', name: cred.name, email: cred.email }),
    name: cred.name,
    email: cred.email,
  };
}

export interface AuthenticatedTeacherRequest extends Request {
  teacher?: TeacherTokenPayload;
}

export function requireTeacherAuth(req: AuthenticatedTeacherRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Yêu cầu đăng nhập quyền giáo viên để thực hiện thao tác này.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  const verified = verifyTeacherToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Phiên đăng nhập giáo viên đã hết hạn hoặc không hợp lệ.' });
    return;
  }
  req.teacher = verified;
  next();
}
