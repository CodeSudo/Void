import { auth } from './firebase';

interface Order {
  keyId: string;
  orderId: string;
  amount: number;
  currency: string;
  plan: { name: string; days: number };
}
interface Receipt {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}
declare global {
  interface Window {
    Razorpay?: new (options: {
      key: string;
      order_id: string;
      amount: number;
      currency: string;
      name: string;
      description: string;
      prefill: { email: string };
      theme: { color: string };
      handler(receipt: Receipt): void;
      modal: { ondismiss(): void };
    }) => {
      on(event: 'payment.failed', listener: (failure: { error?: { description?: string } }) => void): void;
      open(): void;
    };
  }
}

// Base URL of the payment server (the home-proxy project), e.g. https://your-project.vercel.app/api/pay
export const PAY_API = (import.meta.env.VITE_PAY_API || '').replace(/\/$/, '');

// GET without a body (plans); POST with a body sends the signed-in user's token so the server knows who is paying.
export async function payFetch(path: string, body?: object): Promise<unknown> {
  const headers: Record<string, string> = {};
  if (body && !auth.currentUser) throw new Error('Please sign in again.');
  if (body && auth.currentUser) {
    headers['Content-Type'] = 'application/json';
    headers.Authorization = `Bearer ${await auth.currentUser.getIdToken()}`;
  }
  let res;
  try {
    res = await fetch(`${PAY_API}${path}`, {
      method: body ? 'POST' : 'GET',
      headers,
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    throw Object.assign(new Error('Couldn’t reach the payment server. Check your connection and try again.'), {
      network: true,
    });
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok)
    throw Object.assign(new Error(json.error || `The payment server answered HTTP ${res.status}.`), {
      status: res.status,
    });
  return json;
}

export const loadRazorpay = () =>
  new Promise<void>((resolve, reject) => {
    if (window.Razorpay) return resolve();
    const s = document.createElement('script');
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve();
    s.onerror = () =>
      reject(new Error('Couldn’t load the Razorpay checkout. Check your connection and try again.'));
    document.head.appendChild(s);
  });

// Resolves with Razorpay's success response; rejects with { cancelled: true } if the window is closed first.
export const openCheckout = ({
  order,
  email,
  onFail,
}: {
  order: Order;
  email: string;
  onFail?: (message: string) => void;
}) =>
  new Promise<Receipt>((resolve, reject) => {
    if (!window.Razorpay) throw new Error('Checkout is unavailable.');
    const rz = new window.Razorpay({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      name: 'Void',
      description: `${order.plan.name}, ${order.plan.days} days`,
      prefill: { email },
      theme: { color: '#ff5d8f' },
      handler: resolve,
      modal: { ondismiss: () => reject(Object.assign(new Error('cancelled'), { cancelled: true })) },
    });
    rz.on('payment.failed', (f) => onFail?.(f.error?.description || 'The payment failed. You can try again.'));
    rz.open();
  });
