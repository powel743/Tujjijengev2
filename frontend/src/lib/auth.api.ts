import { apiGet, apiPost } from '@/lib/api';
import type { User, LoginRequest, RegisterRequest, TenantConfig } from '@/types';

export interface LoginResponse {
  accessToken: string;
  user: User;
}

export interface RegisterResponse {
  accessToken: string;
  user: User;
}

/** POST /api/auth/login */
export const login = (data: LoginRequest) =>
  apiPost<LoginResponse>('/auth/login', data);

/** POST /api/auth/register */
export const register = (data: RegisterRequest) =>
  apiPost<RegisterResponse>('/auth/register', data);

/** POST /api/auth/refresh — cookie sent automatically */
export const refreshToken = () =>
  apiPost<{ accessToken: string }>('/auth/refresh');

/** POST /api/auth/logout */
export const logout = () =>
  apiPost<void>('/auth/logout');

/** POST /api/auth/logout-all — revoke all sessions */
export const logoutAll = () =>
  apiPost<void>('/auth/logout-all');

/** GET /api/auth/me — current user profile + memberships */
export const getMe = () =>
  apiGet<User>('/auth/me');

/** GET /api/admin/config — tenant branding + M-Pesa + Paystack config */
export const getTenantConfig = () =>
  apiGet<TenantConfig>('/admin/config');

/** POST /api/auth/notification-pref */
export const setNotificationPref = (enabled: boolean) =>
  apiPost<void>('/auth/notification-pref', { enabled });