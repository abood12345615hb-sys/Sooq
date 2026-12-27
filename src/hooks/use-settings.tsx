'use client';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { getSupabase } from '@/lib/supabase/client';
import type { Currency, PublicSettings } from '@/lib/types';
import { PAYMENT_CHANNEL } from '@/lib/status';
import { formatPrice, NUM_LOCALE } from '@/lib/format';

const DEFAULTS: PublicSettings = {
  payment_methods: [{ key: 'cod', label: 'الدفع عند الاستلام', enabled: true }],
  payment_all: [], whatsapp_number: '', hub_enabled: false, pickup_enabled: false, pickup_fee: 0, return_days: 7, support_phone: '', currency: 'YER',
  loyalty: { enabled: false, point_value: 1, max_redeem_percent: 30, min_redeem: 100, daily_points: 5, streak_days: 7, streak_bonus: 50,
             purchase_percent: 0, review_spend_per_point: 0, delivery_review_enabled: false, delivery_review_points: 0, referral_inviter: 200, referral_invitee: 100, signup_points: 100 },
};

type Firebase = { enabled: boolean; apiKey: string; authDomain: string; projectId: string; messagingSenderId: string; appId: string; vapidKey: string };
type Loaded = { settings: PublicSettings; currencies: Currency[]; firebase: Firebase | null };

// تُحفظ الإعدادات العامة على الجهاز عشر دقائق (المفاتيح public_* مقروءة للجميع بسياسة RLS؛ والخادم يتحقق من كل عملية)
const KEY = 'sawqy-public-settings-2';
const TTL = 10 * 60_000;
let cache: Loaded | null = null;
let cachedAt = 0;
let inflight: Promise<Loaded> | null = null;

export function clearSettingsCache() {
  cache = null; cachedAt = 0; inflight = null;
  try { localStorage.removeItem(KEY); } catch { /* التخزين غير متاح */ }
}

export async function loadPublicSettings(): Promise<Loaded> {
  if (cache && Date.now() - cachedAt < TTL) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { t: number; v: Loaded } | null;
    if (raw && Date.now() - raw.t < TTL && raw.t <= Date.now()) { cache = raw.v; cachedAt = raw.t; return cache; }
  } catch { /* نسخة تالفة أو تخزين غير متاح: نجلب من الخادم */ }
  if (inflight) return inflight;
  const mine = (async () => {
    const sb = getSupabase();
    const [{ data: rows, error }, { data: cur, error: curError }] = await Promise.all([
      sb.from('app_settings').select('key,value').like('key', 'public_%'),
      sb.from('currencies').select('code,name_ar,symbol,rate,decimals').eq('is_active', true).order('sort'),
    ]);
    if (error || curError) throw error ?? curError; // لا نحفظ القيم الافتراضية مكان إعدادات لم تصل
    const m = Object.fromEntries((rows ?? []).map((r: { key: string; value: unknown }) => [r.key.replace(/^public_/, ''), r.value]));
    const settings: PublicSettings = {
      ...DEFAULTS,
      payment_methods: Array.isArray(m.payment_methods) ? (m.payment_methods as PublicSettings['payment_methods']).filter((x) => !x.deleted) : DEFAULTS.payment_methods,
      payment_all: Array.isArray(m.payment_methods) ? (m.payment_methods as PublicSettings['payment_methods']) : [],
      whatsapp_number: String(m.whatsapp_number ?? ''),
      hub_enabled: m.hub_enabled === true, pickup_enabled: m.pickup_enabled === true,
      pickup_fee: Number(m.pickup_fee ?? 0), return_days: Number(m.return_days ?? 7),
      support_phone: String(m.support_phone ?? ''), currency: String(m.currency ?? 'YER'),
      loyalty: { ...DEFAULTS.loyalty, ...((m.loyalty as object) ?? {}) },
    };
    const v: Loaded = {
      settings, currencies: ((cur ?? []) as Currency[]).map((c) => ({ ...c, rate: Number(c.rate) })),
      firebase: (m.firebase as Firebase | undefined) ?? null,
    };
    return v;
  })();
  inflight = mine;
  mine.then((v) => {
    if (inflight !== mine) return; // أُفرغت النسخة أثناء الجلب
    cache = v; cachedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify({ t: cachedAt, v })); } catch { /* التخزين غير متاح */ }
  }, () => {});
  mine.catch(() => {}).finally(() => { if (inflight === mine) inflight = null; });
  return mine;
}

export function usePublicSettings() {
  const [state, setState] = useState(cache);
  useEffect(() => { loadPublicSettings().then(setState).catch(() => {}); }, []);
  return { settings: state?.settings ?? DEFAULTS, currencies: state?.currencies ?? [], ready: !!state };
}

/** اسم طريقة الدفع كما سمّته الإدارة، حتى بعد حذفها */
export function usePayLabel() {
  const { settings } = usePublicSettings();
  return (key: string) => settings.payment_all.find((m) => m.key === key)?.label ?? PAYMENT_CHANNEL[key] ?? key;
}

/** عملة العرض المختارة (الأسعار مخزّنة بالريال اليمني، والتحويل للعرض فقط) */
export const useCurrencyStore = create<{ code: string; setCode: (c: string) => void }>()(
  persist((set) => ({ code: 'YER', setCode: (code) => set({ code }) }), { name: 'sawqy-currency' }),
);

export function useMoney() {
  const { currencies } = usePublicSettings();
  const code = useCurrencyStore((s) => s.code);
  const cur = currencies.find((c) => c.code === code);
  return (yer: number | string | null | undefined) => {
    if (!cur || cur.code === 'YER') return formatPrice(yer);
    const v = Number(yer || 0) / cur.rate;
    return `${new Intl.NumberFormat(NUM_LOCALE, { minimumFractionDigits: cur.decimals, maximumFractionDigits: cur.decimals }).format(v)} ${cur.symbol}`;
  };
}

/** يعرض المبلغ بعملة المستخدم، مع إظهار المبلغ بالريال اليمني كمرجع عند اختيار عملة أخرى */
export function Money({ value, className, showBase }: { value: number | string | null | undefined; className?: string; showBase?: boolean }) {
  const fmt = useMoney();
  const code = useCurrencyStore((s) => s.code);
  return (
    <span className={className}>
      {fmt(value)}
      {showBase && code !== 'YER' && <span className="mr-1 text-[11px] font-normal text-ink-muted">({formatPrice(value)})</span>}
    </span>
  );
}

/** المبلغ المستحق فعلًا بالريال اليمني، يظهر تحت الإجمالي عند العرض بعملة أخرى */
export function PaidInYer({ value }: { value: number | string | null | undefined }) {
  const code = useCurrencyStore((s) => s.code);
  return code === 'YER' ? null : <span className="block text-xs font-medium text-ink-muted">تدفع {formatPrice(value)}</span>;
}
