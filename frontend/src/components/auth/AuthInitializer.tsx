import { useEffect } from 'react';
import { useAuthStore } from '@/store/authStore';
import { getMe } from '@/lib/auth.api';
import api from '@/lib/api';

/**
 * Placed at the app root. On mount, attempts a silent token refresh so users
 * who were logged in don't get kicked out on page reload.
 *
 * Flow:
 * 1. Fetch public tenant config → inject brand colors (no auth required)
 * 2. POST /api/auth/refresh (cookie sent automatically)
 * 3. If success → store accessToken → GET /api/auth/me → set user
 * 4. On any failure → clearAuth (user goes to login)
 *
 * IMPORTANT: Tenant branding uses GET /api/tenant/public-config (no auth).
 * The old approach called GET /api/admin/config which is SACCO_ADMIN only
 * and caused a 403 for every MEMBER and ORGANIZER on page load.
 */
export function AuthInitializer({ children }: { children: React.ReactNode }) {
  const { setAuth, setTenant, clearAuth } = useAuthStore();

  useEffect(() => {
    let cancelled = false;

    const initialize = async () => {
      // ── Step 1: Public tenant config (no auth, safe for all roles) ──────
      // This must happen before anything renders so brand colours are applied.
      try {
        const tenantRes = await api.get<{
          status: 'success';
          data: {
            name: string;
            slug: string;
            primaryColor: string;
            secondaryColor: string;
            logoUrl?: string | null;
            whatsappNumber?: string | null;
          };
        }>('/tenant/public-config');

        if (!cancelled) {
          // setTenant injects CSS vars onto the document root
          setTenant({
            id: '',
            name: tenantRes.data.data.name,
            slug: tenantRes.data.data.slug,
            primaryColor: tenantRes.data.data.primaryColor,
            secondaryColor: tenantRes.data.data.secondaryColor,
            logoUrl: tenantRes.data.data.logoUrl ?? null,
          });
        }
      } catch {
        // Non-fatal — proceed with default brand colours from index.css
        // This will happen in local dev if the endpoint isn't built yet
      }

      // ── Step 2: Silent token refresh ────────────────────────────────────
      try {
        const refreshRes = await api.post<{
          status: 'success';
          data: { accessToken: string };
        }>('/auth/refresh');

        if (cancelled) return;

        const { accessToken } = refreshRes.data.data;

        // ── Step 3: Fetch current user profile ───────────────────────────
        const user = await getMe();
        if (cancelled) return;

        setAuth(user, accessToken);

        // ── Step 4: If SACCO_ADMIN, also fetch full config for config page ─
        // Non-blocking — failure doesn't break auth
        if (user.role === 'SACCO_ADMIN' || user.role === 'SUPER_ADMIN') {
          try {
            const configRes = await api.get<{
              status: 'success';
              data: {
                primaryColor: string;
                secondaryColor: string;
                logoUrl?: string | null;
                mpesaPaybill?: string | null;
                mpesaConsumerKey?: string | null;
                mpesaConsumerSecret?: string | null;
                mpesaPasskey?: string | null;
                mpesaInitiatorName?: string | null;
                mpesaInitiatorPassword?: string | null;
                mpesaB2CShortcode?: string | null;
                paystackPublicKey?: string | null;
                paystackSecretKey?: string | null;
              };
            }>('/admin/config');

            if (!cancelled) {
              // Merge full config into existing tenant state
              setTenant({
                id: '',
                name: '',
                slug: '',
                primaryColor: configRes.data.data.primaryColor,
                secondaryColor: configRes.data.data.secondaryColor,
                logoUrl: configRes.data.data.logoUrl ?? null,
                mpesaPaybill: configRes.data.data.mpesaPaybill ?? null,
                mpesaConsumerKey: configRes.data.data.mpesaConsumerKey ?? null,
                mpesaConsumerSecret: configRes.data.data.mpesaConsumerSecret ?? null,
                mpesaPasskey: configRes.data.data.mpesaPasskey ?? null,
                mpesaInitiatorName: configRes.data.data.mpesaInitiatorName ?? null,
                mpesaInitiatorPassword: configRes.data.data.mpesaInitiatorPassword ?? null,
                mpesaB2CShortcode: configRes.data.data.mpesaB2CShortcode ?? null,
                paystackPublicKey: configRes.data.data.paystackPublicKey ?? null,
                paystackSecretKey: configRes.data.data.paystackSecretKey ?? null,
              });
            }
          } catch {
            // Non-fatal
          }
        }
      } catch {
        // Refresh failed — user needs to log in
        if (!cancelled) clearAuth();
      }
    };

    initialize();

    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return <>{children}</>;
}