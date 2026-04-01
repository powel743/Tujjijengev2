import { create } from 'zustand';
import { devtools } from 'zustand/middleware';
import type { User, TenantConfig } from '@/types';

// ─── Types ────────────────────────────────────────────────────────────────────

interface AuthStore {
  // State
  user: User | null;
  accessToken: string | null;   // NEVER persisted — in memory only
  tenant: TenantConfig | null;
  isLoading: boolean;

  // Computed
  isAuthenticated: boolean;

  // Actions
  setAuth: (user: User, accessToken: string) => void;
  setToken: (accessToken: string) => void;
  setTenant: (tenant: TenantConfig) => void;
  clearAuth: () => void;
  setLoading: (loading: boolean) => void;
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useAuthStore = create<AuthStore>()(
  devtools(
    (set) => ({
      user: null,
      accessToken: null,
      tenant: null,
      isLoading: true,        // true on startup — we need to attempt a refresh
      isAuthenticated: false,

      setAuth: (user, accessToken) =>
        set(
          { user, accessToken, isAuthenticated: true, isLoading: false },
          false,
          'setAuth',
        ),

      setToken: (accessToken) =>
        set({ accessToken }, false, 'setToken'),

      setTenant: (tenant) => {
        // Apply white-label brand colors immediately to DOM
        document.documentElement.style.setProperty('--primary', tenant.primaryColor);
        document.documentElement.style.setProperty('--secondary', tenant.secondaryColor);
        set({ tenant }, false, 'setTenant');
      },

      clearAuth: () =>
        set(
          { user: null, accessToken: null, isAuthenticated: false, isLoading: false },
          false,
          'clearAuth',
        ),

      setLoading: (isLoading) =>
        set({ isLoading }, false, 'setLoading'),
    }),
    { name: 'TujijengeAuth' },
  ),
);

// ─── Selectors ────────────────────────────────────────────────────────────────

export const selectUser = (s: AuthStore) => s.user;
export const selectToken = (s: AuthStore) => s.accessToken;
export const selectTenant = (s: AuthStore) => s.tenant;
export const selectIsAuthenticated = (s: AuthStore) => s.isAuthenticated;
export const selectUserRole = (s: AuthStore) => s.user?.role ?? null;