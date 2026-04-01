/**
 * Tujijenge API Client
 *
 * Critical rules (from backend docs):
 * 1. axios.defaults.withCredentials = true — refresh token is HttpOnly cookie
 * 2. Access token stored in Zustand memory only
 * 3. On 401 AUTH_EXPIRED → silent refresh → retry original request
 * 4. On REFRESH_EXPIRED / REFRESH_REUSE → force logout
 * 5. Base URL is https://{sacco-slug}.tujijenge.app/api (per-tenant subdomain)
 */

import axios, {
  type AxiosInstance,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios';
import { useAuthStore } from '@/store/authStore';

// ─── Constants ────────────────────────────────────────────────────────────────

// Determine base URL from environment variable or current subdomain
const getBaseUrl = (): string => {
  if (import.meta.env.VITE_API_BASE_URL) {
    return import.meta.env.VITE_API_BASE_URL as string;
  }
  // In production, derive from current hostname: stima-sacco.tujijenge.app → /api
  const { hostname } = window.location;
  if (hostname.endsWith('.tujijenge.app') || hostname.includes('localhost')) {
    return `${window.location.protocol}//${hostname.replace(/:\d+$/, '')}:3000/api`;
  }
  return '/api';
};

// ─── Axios Instance ───────────────────────────────────────────────────────────

const api: AxiosInstance = axios.create({
  baseURL: getBaseUrl(),
  timeout: 30_000,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true,  // CRITICAL — sends HttpOnly refresh token cookie on every request
});

// ─── Request Interceptor — Attach Bearer Token ────────────────────────────────

api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const token = useAuthStore.getState().accessToken;
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// ─── Refresh Queue — Prevent Multiple Simultaneous Refreshes ──────────────────

let isRefreshing = false;
let refreshSubscribers: Array<(token: string) => void> = [];

const onTokenRefreshed = (newToken: string) => {
  refreshSubscribers.forEach((cb) => cb(newToken));
  refreshSubscribers = [];
};

const addRefreshSubscriber = (cb: (token: string) => void) => {
  refreshSubscribers.push(cb);
};

// ─── Response Interceptor — Silent Token Refresh ─────────────────────────────

api.interceptors.response.use(
  // Pass through successful responses unchanged
  (response) => response,

  async (error) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & {
      _retry?: boolean;
    };

    // Guard: only intercept 401s that haven't already been retried
    if (!error.response || error.response.status !== 401) {
      return Promise.reject(error);
    }

    const errorCode: string = error.response.data?.code ?? '';

    // ── Terminal errors — logout immediately ──────────────────────────────────
    if (
      errorCode === 'REFRESH_EXPIRED' ||
      errorCode === 'REFRESH_REUSE' ||   // Token theft detected — all sessions revoked
      errorCode === 'AUTH_INVALID'
    ) {
      useAuthStore.getState().clearAuth();
      // Hard redirect — clears all React state
      window.location.replace('/login?reason=' + errorCode.toLowerCase());
      return Promise.reject(error);
    }

    // ── AUTH_EXPIRED — attempt silent refresh ─────────────────────────────────
    if (errorCode !== 'AUTH_EXPIRED' || originalRequest._retry) {
      return Promise.reject(error);
    }

    // If a refresh is already in flight, queue this request
    if (isRefreshing) {
      return new Promise<string>((resolve) => {
        addRefreshSubscriber(resolve);
      }).then((newToken) => {
        originalRequest.headers!.Authorization = `Bearer ${newToken}`;
        return api(originalRequest);
      });
    }

    // Start the refresh
    originalRequest._retry = true;
    isRefreshing = true;

    try {
      // POST /api/auth/refresh — cookie is sent automatically (withCredentials)
      const { data } = await api.post<{
        status: 'success';
        data: { accessToken: string };
      }>('/auth/refresh');

      const newToken = data.data.accessToken;

      // Persist in Zustand memory store
      useAuthStore.getState().setToken(newToken);

      // Notify all queued requests
      onTokenRefreshed(newToken);

      // Retry the original failed request with the new token
      originalRequest.headers!.Authorization = `Bearer ${newToken}`;
      return api(originalRequest);
    } catch (refreshError) {
      // Refresh failed — could be REFRESH_EXPIRED or network issue
      // The response interceptor above will handle the error code on the next pass
      useAuthStore.getState().clearAuth();
      window.location.replace('/login?reason=session_expired');
      return Promise.reject(refreshError);
    } finally {
      isRefreshing = false;
    }
  },
);

// ─── Typed API helpers ────────────────────────────────────────────────────────

export interface ApiSuccessResponse<T> {
  status: 'success';
  data: T;
  message?: string;
}

/**
 * Extract the `data` field from a standard API response.
 * Usage: const user = await apiGet<User>('/auth/me');
 */
export async function apiGet<T>(
  url: string,
  config?: AxiosRequestConfig,
): Promise<T> {
  const res = await api.get<ApiSuccessResponse<T>>(url, config);
  return res.data.data;
}

export async function apiPost<T, D = unknown>(
  url: string,
  data?: D,
  config?: AxiosRequestConfig,
): Promise<T> {
  const res = await api.post<ApiSuccessResponse<T>>(url, data, config);
  return res.data.data;
}

export async function apiPatch<T, D = unknown>(
  url: string,
  data?: D,
  config?: AxiosRequestConfig,
): Promise<T> {
  const res = await api.patch<ApiSuccessResponse<T>>(url, data, config);
  return res.data.data;
}

export async function apiDelete<T>(
  url: string,
  config?: AxiosRequestConfig,
): Promise<T> {
  const res = await api.delete<ApiSuccessResponse<T>>(url, config);
  return res.data.data;
}

export default api;