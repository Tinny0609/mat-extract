// server/src/services/auth.ts
// 账号与会话服务：密码哈希（scrypt）、会话管理、登录失败锁定、API Key 校验
// 零第三方依赖：仅使用 Node 内置 crypto，不引入 bcrypt / jwt / cookie 插件

import * as crypto from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { sql } from 'drizzle-orm';
import { db } from '../db';
import { logger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';

// ===== 参数 =====
const SCRYPT_N = 16384;
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const KEY_LEN = 64;
const MAXMEM = 64 * 1024 * 1024;

const SESSION_TTL_HOURS = Math.max(1, Number(process.env.SESSION_TTL_HOURS || 12));
const MAX_LOGIN_FAILS = 5;
const LOCK_MINUTES = 15;

export const SESSION_COOKIE = 'mx_session';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string | null;
  role: 'admin' | 'user' | 'service';
  status: number;
  mustChangePassword: number;
}

// ===== 密码哈希 =====
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const dk = crypto.scryptSync(password.normalize('NFKC'), salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: MAXMEM,
  });
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${salt.toString('hex')}$${dk.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, n, r, p, saltHex, hashHex] = parts;
    const expected = Buffer.from(hashHex, 'hex');
    const dk = crypto.scryptSync(password.normalize('NFKC'), Buffer.from(saltHex, 'hex'), expected.length, {
      N: Number(n),
      r: Number(r),
      p: Number(p),
      maxmem: MAXMEM,
    });
    return dk.length === expected.length && crypto.timingSafeEqual(dk, expected);
  } catch {
    return false;
  }
}

export function validatePasswordStrength(password: string): string | null {
  if (!password || password.length < 8) return '密码长度至少 8 位';
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) return '密码需同时包含字母和数字';
  return null;
}

// ===== 用户读取 =====
function toAuthUser(row: any): AuthUser {
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name ?? null,
    role: row.role,
    status: row.status,
    mustChangePassword: row.must_change_password ?? 0,
  };
}

export function findUserByUsername(username: string): any | null {
  const rows = db.all(sql`SELECT * FROM app_users WHERE lower(username) = lower(${username}) LIMIT 1`) as any[];
  return rows[0] || null;
}

export function findUserById(id: string): any | null {
  const rows = db.all(sql`SELECT * FROM app_users WHERE id = ${id} LIMIT 1`) as any[];
  return rows[0] || null;
}

export function listUsers(): Array<AuthUser & { lastLoginAt: string | null; createdAt: string | null }> {
  const rows = db.all(sql`SELECT * FROM app_users ORDER BY role DESC, created_at ASC`) as any[];
  return rows.map(toPublicUser);
}

/** 对外输出用：去掉 password_hash 等敏感字段 */
export function toPublicUser(row: any): AuthUser & { lastLoginAt: string | null; createdAt: string | null } {
  return {
    ...toAuthUser(row),
    lastLoginAt: row?.last_login_at ?? null,
    createdAt: row?.created_at ?? null,
  };
}

// ===== 会话 =====
function sha256(s: string): string {
  return crypto.createHash('sha256').update(s).digest('hex');
}

export function createSession(userId: string, ip?: string, userAgent?: string): { token: string; expiresAt: string; maxAge: number } {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  const expires = now + SESSION_TTL_HOURS * 3600 * 1000;
  const expiresAt = new Date(expires).toISOString().replace('T', ' ').slice(0, 19);
  db.run(sql`
    INSERT INTO sessions (id, user_id, token_hash, ip, user_agent, created_at, expires_at, last_seen_at)
    VALUES (${uuidv4()}, ${userId}, ${sha256(token)}, ${ip || ''}, ${String(userAgent || '').slice(0, 300)},
            datetime('now'), ${expiresAt}, datetime('now'))
  `);
  return { token, expiresAt, maxAge: SESSION_TTL_HOURS * 3600 };
}

export function getSessionUser(token: string): AuthUser | null {
  if (!token) return null;
  const rows = db.all(sql`
    SELECT s.id AS sid, s.expires_at, u.*
    FROM sessions s JOIN app_users u ON u.id = s.user_id
    WHERE s.token_hash = ${sha256(token)} LIMIT 1
  `) as any[];
  const row = rows[0];
  if (!row) return null;
  if (new Date(row.expires_at.replace(' ', 'T') + 'Z').getTime() < Date.now()) {
    db.run(sql`DELETE FROM sessions WHERE id = ${row.sid}`);
    return null;
  }
  if (row.status !== 1) return null;
  return toAuthUser(row);
}

export function touchSession(token: string) {
  if (!token) return;
  db.run(sql`UPDATE sessions SET last_seen_at = datetime('now') WHERE token_hash = ${sha256(token)}`);
}

export function destroySession(token: string) {
  if (!token) return;
  db.run(sql`DELETE FROM sessions WHERE token_hash = ${sha256(token)}`);
}

export function destroyUserSessions(userId: string) {
  db.run(sql`DELETE FROM sessions WHERE user_id = ${userId}`);
}

export function purgeExpiredSessions(): number {
  const before = db.all(sql`SELECT COUNT(*) AS n FROM sessions`)[0] as any;
  db.run(sql`DELETE FROM sessions WHERE expires_at < datetime('now')`);
  const after = db.all(sql`SELECT COUNT(*) AS n FROM sessions`)[0] as any;
  return (before?.n || 0) - (after?.n || 0);
}

// ===== 登录 =====
export type LoginResult =
  | { ok: true; user: AuthUser; token: string; maxAge: number }
  | { ok: false; code: 'BAD_CREDENTIALS' | 'DISABLED' | 'LOCKED'; message: string };

export function login(username: string, password: string, ip?: string, ua?: string): LoginResult {
  const row = findUserByUsername(String(username || '').trim());
  if (!row) return { ok: false, code: 'BAD_CREDENTIALS', message: '用户名或密码错误' };

  if (row.locked_until && new Date(row.locked_until.replace(' ', 'T') + 'Z').getTime() > Date.now()) {
    return { ok: false, code: 'LOCKED', message: `账号已临时锁定，请 ${LOCK_MINUTES} 分钟后再试` };
  }
  if (row.status !== 1) return { ok: false, code: 'DISABLED', message: '账号已被禁用' };

  if (!verifyPassword(String(password || ''), row.password_hash)) {
    const fails = (row.login_attempts || 0) + 1;
    if (fails >= MAX_LOGIN_FAILS) {
      db.run(sql`
        UPDATE app_users SET login_attempts = 0, locked_until = datetime('now', '+${LOCK_MINUTES} minutes'),
          updated_at = datetime('now') WHERE id = ${row.id}
      `);
      logger.warn(`[auth] 账号 ${row.username} 连续登录失败 ${fails} 次，已锁定 ${LOCK_MINUTES} 分钟`);
      return { ok: false, code: 'LOCKED', message: `连续登录失败 ${fails} 次，账号已锁定 ${LOCK_MINUTES} 分钟` };
    }
    db.run(sql`UPDATE app_users SET login_attempts = ${fails}, updated_at = datetime('now') WHERE id = ${row.id}`);
    return { ok: false, code: 'BAD_CREDENTIALS', message: `用户名或密码错误（还可尝试 ${MAX_LOGIN_FAILS - fails} 次）` };
  }

  db.run(sql`
    UPDATE app_users SET login_attempts = 0, locked_until = NULL, last_login_at = datetime('now'), updated_at = datetime('now')
    WHERE id = ${row.id}
  `);
  const sess = createSession(row.id, ip, ua);
  return { ok: true, user: toAuthUser(row), token: sess.token, maxAge: sess.maxAge };
}

// ===== 管理员初始化 =====
function writeInitialPasswordFile(password: string) {
  try {
    const dataDir = path.join(__dirname, '..', '..', 'data');
    if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
    const p = path.join(dataDir, '.admin-initial.txt');
    const content = [
      'mat-extract 初始管理员账号（首次登录后请立即修改密码，本文件会自动删除）',
      `用户名: ${process.env.ADMIN_USERNAME || 'admin'}`,
      `密码:   ${password}`,
      `生成时间: ${new Date().toISOString()}`,
    ].join('\n');
    fs.writeFileSync(p, content, 'utf-8');
    logger.warn(`[auth] 初始管理员密码已写入 ${p}`);
  } catch (e: any) {
    logger.warn(`[auth] 写入初始密码文件失败：${e?.message || e}`);
  }
}

export function removeInitialPasswordFile(username?: string) {
  try {
    const p = path.join(__dirname, '..', '..', 'data', '.admin-initial.txt');
    if (!fs.existsSync(p)) return;
    // 只有「当前改密的账号」就是文件中记录的那个账号时才删除，避免其他用户改密误删
    if (username) {
      const content = fs.readFileSync(p, 'utf-8');
      if (!content.includes(`用户名: ${username}`)) return;
    }
    fs.unlinkSync(p);
  } catch {
    /* ignore */
  }
}

/** 若库中不存在任何管理员，则按 .env 或随机口令创建 */
export function ensureAdmin(): void {
  const row = db.all(sql`SELECT COUNT(*) AS n FROM app_users WHERE role = 'admin'`) as any[];
  if ((row[0]?.n || 0) > 0) return;

  const username = (process.env.ADMIN_USERNAME || 'admin').trim() || 'admin';
  let password = process.env.ADMIN_PASSWORD || '';
  const generated = !password;
  if (generated) password = crypto.randomBytes(12).toString('base64url');

  db.run(sql`
    INSERT INTO app_users (id, username, password_hash, display_name, role, status, must_change_password, created_at, updated_at)
    VALUES (${uuidv4()}, ${username}, ${hashPassword(password)}, '系统管理员', 'admin', 1, 1, datetime('now'), datetime('now'))
  `);

  if (generated) {
    logger.warn(`[auth] 已创建初始管理员账号 ${username}，密码：${password} （请首次登录后修改）`);
    writeInitialPasswordFile(password);
  } else {
    logger.warn(`[auth] 已按 .env 中的 ADMIN_USERNAME/ADMIN_PASSWORD 创建管理员 ${username}，首次登录后需修改密码`);
    writeInitialPasswordFile(password);
  }
}

// ===== API Key 机器通道 =====
const API_KEY_LIST: string[] = (() => {
  const raw = [process.env.API_KEYS, process.env.API_KEY].filter(Boolean).join(',');
  return raw.split(',').map(s => s.trim()).filter(Boolean);
})();

export function apiKeyEnabled(): boolean {
  return API_KEY_LIST.length > 0;
}

export function verifyApiKey(raw: string): boolean {
  if (!API_KEY_LIST.length || !raw) return false;
  const given = crypto.createHash('sha256').update(raw).digest();
  let matched = false;
  for (const k of API_KEY_LIST) {
    const known = crypto.createHash('sha256').update(k).digest();
    if (known.length === given.length && crypto.timingSafeEqual(known, given)) matched = true;
  }
  return matched;
}

// ===== Cookie =====
export function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const seg of header.split(';')) {
    const idx = seg.indexOf('=');
    if (idx < 0) continue;
    const k = seg.slice(0, idx).trim();
    const v = seg.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

export function buildSessionCookie(token: string, maxAge: number): string {
  const secure = process.env.COOKIE_SECURE === '1' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

export function buildClearCookie(): string {
  const secure = process.env.COOKIE_SECURE === '1' ? '; Secure' : '';
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`;
}

