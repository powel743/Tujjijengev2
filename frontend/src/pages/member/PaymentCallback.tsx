import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import { apiGet } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { formatMoney } from '@/lib/money';

type VerifyState = 'loading' | 'success' | 'failed';

interface VerifyResult {
  status: string;
  amount: string;
  reference: string;
  paidAt: string;
}

export default function PaymentCallbackPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const user = useAuthStore((s) => s.user);

  const [state, setState] = useState<VerifyState>('loading');
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reference = searchParams.get('reference') ?? searchParams.get('trxref');

  useEffect(() => {
    if (!reference) {
      setError('No payment reference found in the URL.');
      setState('failed');
      return;
    }

    apiGet<VerifyResult>(`/payments/card/verify/${reference}`)
      .then((data) => {
        setResult(data);
        setState('success');
        // Refresh wallet balance and transactions
        queryClient.invalidateQueries({ queryKey: ['member', user?.id] });
        queryClient.invalidateQueries({ queryKey: ['transactions'] });
      })
      .catch((err) => {
        setError(err?.response?.data?.message ?? 'Could not verify payment. Contact support with your reference.');
        setState('failed');
      });
  }, [reference]);

  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-8 max-w-sm w-full text-center">
        {state === 'loading' && (
          <>
            <Loader2 className="h-10 w-10 animate-spin mx-auto mb-4" style={{ color: 'var(--primary)' }} />
            <h2 className="font-display text-lg font-bold text-gray-900">Verifying payment…</h2>
            <p className="text-sm text-gray-500 mt-1">Please wait while we confirm with Paystack.</p>
          </>
        )}

        {state === 'success' && result && (
          <>
            <div className="w-16 h-16 rounded-full bg-emerald-50 flex items-center justify-center mx-auto mb-4">
              <CheckCircle2 className="h-9 w-9 text-emerald-500" />
            </div>
            <h2 className="font-display text-xl font-bold text-gray-900">Payment confirmed!</h2>
            <p className="text-sm text-gray-500 mt-1 mb-4">Your wallet has been credited.</p>

            <div className="bg-gray-50 rounded-xl p-4 space-y-2 text-left mb-6">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Amount paid</span>
                <span className="font-amount font-semibold text-gray-900">{formatMoney(result.amount)}</span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Reference</span>
                <span className="font-mono text-xs text-gray-700">{result.reference}</span>
              </div>
            </div>

            <button
              onClick={() => navigate('/member/dashboard')}
              className="w-full py-2.5 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90"
              style={{ background: 'var(--primary)' }}
            >
              Back to dashboard
            </button>
          </>
        )}

        {state === 'failed' && (
          <>
            <div className="w-16 h-16 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
              <XCircle className="h-9 w-9 text-red-500" />
            </div>
            <h2 className="font-display text-xl font-bold text-gray-900">Verification failed</h2>
            <p className="text-sm text-gray-500 mt-1 mb-2">{error}</p>
            {reference && (
              <p className="text-xs text-gray-400 mb-6">Reference: <span className="font-mono">{reference}</span></p>
            )}
            <div className="flex gap-2">
              <button
                onClick={() => navigate('/member/pay')}
                className="flex-1 py-2.5 rounded-lg text-sm font-semibold border border-gray-200 text-gray-700 hover:bg-gray-50 transition-all"
              >
                Try again
              </button>
              <button
                onClick={() => navigate('/member/dashboard')}
                className="flex-1 py-2.5 rounded-lg text-sm font-semibold text-white transition-all hover:opacity-90"
                style={{ background: 'var(--primary)' }}
              >
                Dashboard
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}