import { handleResponse } from './index';

export interface AuthUser {
  id: string;
  username: string;
  displayName: string | null;
  role: 'admin' | 'user' | 'service';
  status: number;
  mustChangePassword: number;
  lastLoginAt?: string | null;
  createdAt?: string | null;
}

const BASE = '/api';

export async function apiLogin(username: string, password: string): Promise<{ user: AuthUser; mustChangePassword: boolean }> {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ username, password }),
  });
  return handleResponse<{ user: AuthUser; mustChangePassword: boolean }>(res);
}

export async function apiLogout(): Promise<void> {
  const res = await fetch(`${BASE}/auth/logout`, { method: 'POST', credentials: 'same-origin' });
  await handleResponse<{ ok: boolean }>(res).catch(() => ({ ok: true }));
}

export async function apiMe(): Promise<{ user: AuthUser; mustChangePassword: boolean }> {
  const res = await fetch(`${BASE}/auth/me`, { credentials: 'same-origin' });
  return handleResponse<{ user: AuthUser; mustChangePassword: boolean }>(res);
}

export async function apiChangePassword(oldPassword: string, newPassword: string): Promise<void> {
  const res = await fetch(`${BASE}/auth/change-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({ oldPassword, newPassword }),
  });
  await handleResponse<{ ok: boolean }>(res);
}

// ===== 用户管理 =====
export async function fetchUsers(): Promise<{ users: AuthUser[] }> {
  const res = await fetch(`${BASE}/users`, { credentials: 'same-origin' });
  return handleResponse<{ users: AuthUser[] }>(res);
}

export async function createUser(data: { username: string; password: string; displayName?: string; role?: string }): Promise<{ user: AuthUser }> {
  const res = await fetch(`${BASE}/users`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(data),
  });
  return handleResponse<{ user: AuthUser }>(res);
}

export async function updateUser(id: string, data: { displayName?: string; role?: string; status?: number }): Promise<{ user: AuthUser }> {
  const res = await fetch(`${BASE}/users/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(data),
  });
  return handleResponse<{ user: AuthUser }>(res);
}

export async function resetUserPassword(id: string): Promise<{ username: string; password?: string }> {
  const res = await fetch(`${BASE}/users/${id}/reset-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify({}),
  });
  return handleResponse<{ username: string; password?: string }>(res);
}

export async function deleteUser(id: string): Promise<void> {
  const res = await fetch(`${BASE}/users/${id}`, { method: 'DELETE', credentials: 'same-origin' });
  await handleResponse<{ ok: boolean }>(res);
}
