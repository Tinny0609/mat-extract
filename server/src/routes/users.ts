// server/src/routes/users.ts
// 用户管理（仅管理员）

import { FastifyInstance } from 'fastify';
import * as crypto from 'crypto';
import { sql } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import { db } from '../db';
import { successResponse, errorResponse } from '../utils/apiResponse';
import {
  listUsers,
  findUserById,
  findUserByUsername,
  hashPassword,
  validatePasswordStrength,
  destroyUserSessions,
  toPublicUser,
} from '../services/auth';
import { logger } from '../utils/logger';

function requireAdmin(request: any, reply: any): boolean {
  const u = request.authUser;
  if (!u) {
    reply.code(401).send(errorResponse('UNAUTHENTICATED', '未登录'));
    return false;
  }
  if (u.role !== 'admin') {
    reply.code(403).send(errorResponse('FORBIDDEN', '仅管理员可执行此操作'));
    return false;
  }
  return true;
}

export async function usersRoutes(fastify: FastifyInstance) {
  // 用户列表
  fastify.get('/api/users', async (request, reply) => {
    if (!requireAdmin(request, reply)) return;
    return reply.send(successResponse({ users: listUsers() }));
  });

  // 新建用户
  fastify.post('/api/users', async (request, reply) => {
    if (!requireAdmin(request, reply)) return;
    const { username, password, displayName, role } = (request.body || {}) as any;
    const name = String(username || '').trim();
    if (!/^[A-Za-z0-9_.-]{3,32}$/.test(name)) {
      return reply.code(400).send(errorResponse('INVALID_USERNAME', '用户名需为 3-32 位字母、数字、下划线、点或短横线'));
    }
    const strength = validatePasswordStrength(password || '');
    if (strength) return reply.code(400).send(errorResponse('WEAK_PASSWORD', strength));
    if (findUserByUsername(name)) {
      return reply.code(409).send(errorResponse('DUPLICATE_USERNAME', '用户名已存在'));
    }
    const r = role === 'admin' ? 'admin' : 'user';
    const id = uuidv4();
    db.run(sql`
      INSERT INTO app_users (id, username, password_hash, display_name, role, status, must_change_password, created_at, updated_at)
      VALUES (${id}, ${name}, ${hashPassword(password)}, ${displayName || null}, ${r}, 1, 1, datetime('now'), datetime('now'))
    `);
    logger.info(`[auth] 管理员创建用户 ${name}（角色 ${r}）`);
    return reply.send(successResponse({ user: toPublicUser(findUserById(id)) }));
  });

  // 更新用户（显示名 / 角色 / 启用禁用）
  fastify.patch('/api/users/:id', async (request, reply) => {
    if (!requireAdmin(request, reply)) return;
    const { id } = request.params as { id: string };
    const body = (request.body || {}) as any;
    const row = findUserById(id);
    if (!row) return reply.code(404).send(errorResponse('NOT_FOUND', '用户不存在'));
    const me = (request as any).authUser;

    if (body.role && body.role !== row.role) {
      if (row.id === me.id) return reply.code(400).send(errorResponse('SELF_DEMOTE', '不能修改自己的角色'));
      if (row.role === 'admin' && body.role !== 'admin' && countAdmins() <= 1) {
        return reply.code(400).send(errorResponse('LAST_ADMIN', '至少需要保留一个管理员'));
      }
      db.run(sql`UPDATE app_users SET role = ${body.role === 'admin' ? 'admin' : 'user'}, updated_at = datetime('now') WHERE id = ${id}`);
    }
    if (typeof body.status !== 'undefined') {
      const status = Number(body.status) === 1 ? 1 : 0;
      if (row.id === me.id && status === 0) {
        return reply.code(400).send(errorResponse('SELF_DISABLE', '不能禁用自己'));
      }
      if (row.role === 'admin' && status === 0 && countAdmins() <= 1) {
        return reply.code(400).send(errorResponse('LAST_ADMIN', '至少需要保留一个可用管理员'));
      }
      db.run(sql`UPDATE app_users SET status = ${status}, updated_at = datetime('now') WHERE id = ${id}`);
      if (status === 0) destroyUserSessions(id);
    }
    if (typeof body.displayName !== 'undefined') {
      db.run(sql`UPDATE app_users SET display_name = ${body.displayName || null}, updated_at = datetime('now') WHERE id = ${id}`);
    }
    return reply.send(successResponse({ user: toPublicUser(findUserById(id)!) }));
  });

  // 重置密码（不传则生成随机密码，仅返回一次）
  fastify.post('/api/users/:id/reset-password', async (request, reply) => {
    if (!requireAdmin(request, reply)) return;
    const { id } = request.params as { id: string };
    const row = findUserById(id);
    if (!row) return reply.code(404).send(errorResponse('NOT_FOUND', '用户不存在'));

    const { password } = (request.body || {}) as any;
    const finalPwd = password || crypto.randomBytes(6).toString('base64url') + 'A1';
    const strength = validatePasswordStrength(finalPwd);
    if (strength) return reply.code(400).send(errorResponse('WEAK_PASSWORD', strength));

    db.run(sql`
      UPDATE app_users SET password_hash = ${hashPassword(finalPwd)}, must_change_password = 1,
        login_attempts = 0, locked_until = NULL, updated_at = datetime('now')
      WHERE id = ${id}
    `);
    destroyUserSessions(id);
    logger.info(`[auth] 管理员重置了用户 ${row.username} 的密码`);
    return reply.send(successResponse({ username: row.username, password: password ? undefined : finalPwd }));
  });

  // 删除用户（等价于禁用 + 清理会话，保留审计痕迹）
  fastify.delete('/api/users/:id', async (request, reply) => {
    if (!requireAdmin(request, reply)) return;
    const { id } = request.params as { id: string };
    const me = (request as any).authUser;
    const row = findUserById(id);
    if (!row) return reply.code(404).send(errorResponse('NOT_FOUND', '用户不存在'));
    if (row.id === me.id) return reply.code(400).send(errorResponse('SELF_DELETE', '不能删除自己'));
    if (row.role === 'admin' && countAdmins() <= 1) {
      return reply.code(400).send(errorResponse('LAST_ADMIN', '至少需要保留一个管理员'));
    }
    destroyUserSessions(id);
    db.run(sql`DELETE FROM app_users WHERE id = ${id}`);
    logger.info(`[auth] 管理员删除了用户 ${row.username}`);
    return reply.send(successResponse({ ok: true }));
  });
}

function countAdmins(): number {
  const rows = db.all(sql`SELECT COUNT(*) AS n FROM app_users WHERE role = 'admin' AND status = 1`) as any[];
  return rows[0]?.n || 0;
}

