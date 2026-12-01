// server/src/routes/auth.ts
// 登录 / 登出 / 当前用户 / 修改密码

import { FastifyInstance } from 'fastify';
import {
  login,
  buildSessionCookie,
  buildClearCookie,
  parseCookies,
  destroySession,
  getSessionUser,
  touchSession,
  findUserById,
  hashPassword,
  verifyPassword,
  validatePasswordStrength,
  removeInitialPasswordFile,
  SESSION_COOKIE,
} from '../services/auth';
import { db } from '../db';
import { sql } from 'drizzle-orm';
import { successResponse, errorResponse } from '../utils/apiResponse';
import { logger } from '../utils/logger';

export async function authRoutes(fastify: FastifyInstance) {
  // 登录
  fastify.post('/api/auth/login', async (request, reply) => {
    const { username, password } = (request.body || {}) as { username?: string; password?: string };
    if (!username || !password) {
      return reply.code(400).send(errorResponse('INVALID_PARAMS', '请输入用户名和密码'));
    }

    const ip = request.ip;
    const ua = request.headers['user-agent'] || '';
    const result = login(username, password, ip, ua);

    if (!result.ok) {
      return reply.code(result.code === 'LOCKED' ? 429 : 401).send(errorResponse(result.code, result.message));
    }

    reply.header('set-cookie', buildSessionCookie(result.token, result.maxAge));
    logger.info(`[auth] 用户 ${result.user.username} 登录成功（${ip}）`);
    return reply.send(successResponse({
      user: result.user,
      mustChangePassword: result.user.mustChangePassword === 1,
    }));
  });

  // 登出
  fastify.post('/api/auth/logout', async (request, reply) => {
    const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
    destroySession(token || '');
    reply.header('set-cookie', buildClearCookie());
    return reply.send(successResponse({ ok: true }));
  });

  // 当前登录用户
  fastify.get('/api/auth/me', async (request, reply) => {
    const token = parseCookies(request.headers.cookie)[SESSION_COOKIE];
    const user = token ? getSessionUser(token) : null;
    if (!user) {
      const apiUser = (request as any).authUser;
      if (apiUser) return reply.send(successResponse({ user: apiUser, mustChangePassword: false }));
      return reply.code(401).send(errorResponse('UNAUTHENTICATED', '未登录或会话已过期'));
    }
    touchSession(token);
    return reply.send(successResponse({ user, mustChangePassword: user.mustChangePassword === 1 }));
  });

  // 修改密码
  fastify.post('/api/auth/change-password', async (request, reply) => {
    const authUser = (request as any).authUser as { id: string } | undefined;
    if (!authUser) return reply.code(401).send(errorResponse('UNAUTHENTICATED', '未登录'));

    const { oldPassword, newPassword } = (request.body || {}) as { oldPassword?: string; newPassword?: string };
    const strength = validatePasswordStrength(newPassword || '');
    if (strength) return reply.code(400).send(errorResponse('WEAK_PASSWORD', strength));

    const row = findUserById(authUser.id);
    if (!row) return reply.code(404).send(errorResponse('NOT_FOUND', '用户不存在'));
    if (!verifyPassword(oldPassword || '', row.password_hash)) {
      return reply.code(400).send(errorResponse('BAD_OLD_PASSWORD', '原密码不正确'));
    }

    db.run(sql`
      UPDATE app_users SET password_hash = ${hashPassword(newPassword!)}, must_change_password = 0,
        login_attempts = 0, locked_until = NULL, updated_at = datetime('now')
      WHERE id = ${authUser.id}
    `);
    removeInitialPasswordFile(row.username);
    logger.info(`[auth] 用户 ${row.username} 已修改密码`);
    return reply.send(successResponse({ ok: true }));
  });
}

