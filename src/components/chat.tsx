'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Ban, ChevronRight, Flag, MessageCircle, Send } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { FastLink as Link } from '@/components/ui/fast-link';
import { useQuery } from '@/hooks/use-query';
import { NUM_LOCALE, timeAgo } from '@/lib/format';
import { cn, errorMessage } from '@/lib/utils';
import { EmptyState, Skeleton } from '@/components/ui/misc';
import { Badge } from '@/components/ui/badge';

type Prod = { name: string; slug: string; image: string | null };
export type ChatRow = { id: string; last: string; at: string; blocked: boolean; unread: number; with: string; product: Prod };
type Msg = { id: number; sender: 'customer' | 'store'; body: string; at: string; pending?: boolean };
type Conv = { role: 'customer' | 'store' | 'staff'; blocked: boolean; reported: boolean; with: string; product: Prod; messages: Msg[] };
const POLL = 5000;
const clock = (s: string) => new Intl.DateTimeFormat(NUM_LOCALE, { hour: 'numeric', minute: '2-digit' }).format(new Date(s));

export function ChatList({ store, reported, onOpen, active, empty }: { store?: string; reported?: boolean; onOpen?: (id: string) => void; active?: string | null; empty: string }) {
  const { data, loading, error, reload } = useQuery(async () => {
    const { data, error } = await getSupabase().rpc('chat_list', { p_store: store ?? null, p_reported: !!reported });
    if (error) throw error;
    return data as ChatRow[];
  }, [store, reported, active]);
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) reload(); }, 20_000);
    return () => clearInterval(t);
  }, [reload]);
  if (loading && !data) return <Skeleton className="h-64" />;
  if (error && !data) return <p className="tile p-6 text-sm text-ink-soft">{error}</p>;
  if (!data?.length) return <div className="tile"><EmptyState icon={<MessageCircle />} title="لا توجد محادثات" text={empty} /></div>;
  return (
    <ul className="tile divide-y divide-slate-100 overflow-hidden">
      {data.map((c) => {
        const inner = (
          <>
            <Thumb p={c.product} className="h-14 w-14" />
            <span className="min-w-0 flex-1 text-right">
              <span className="flex items-center gap-2"><b className="truncate text-sm">{c.with}</b><span className="mr-auto shrink-0 text-[11px] text-ink-muted">{timeAgo(c.at)}</span></span>
              <span className="block truncate text-xs text-ink-soft">{c.product.name}</span>
              <span className={cn('mt-0.5 flex items-center gap-2 text-sm', c.unread ? 'font-semibold text-ink' : 'text-ink-muted')}><span className="truncate">{c.last}</span>
                {c.unread > 0 && <span className="mr-auto grid h-5 min-w-5 shrink-0 place-items-center rounded-full bg-accent-500 px-1 text-[11px] font-bold text-white">{c.unread}</span>}{c.blocked && <Badge>موقوفة</Badge>}</span>
            </span>
          </>
        );
        const cls = cn('flex w-full items-center gap-3 p-3.5 transition hover:bg-mist', active === c.id && 'bg-brand-50');
        return <li key={c.id}>{onOpen ? <button className={cls} onClick={() => onOpen(c.id)}>{inner}</button> : <Link href={`/account/chats/${c.id}`} className={cls}>{inner}</Link>}</li>;
      })}
    </ul>
  );
}

function Thumb({ p, className }: { p: Prod; className: string }) {
  return (
    <span className={cn('shrink-0 overflow-hidden rounded-xl bg-slate-100', className)}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {p.image && <img src={p.image} alt="" loading="lazy" className="h-full w-full object-cover" />}
    </span>
  );
}

export function ChatThread({ id, onBack }: { id: string; onBack: () => void }) {
  const sb = getSupabase();
  const [c, setC] = useState<Conv | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const last = useRef(0);
  const inflight = useRef(false);
  const box = useRef<HTMLDivElement>(null);
  const stick = useRef(true);

  const load = useCallback(async () => {
    if (inflight.current) return;
    inflight.current = true;
    const { data, error } = await sb.rpc('chat_messages_get', { p_chat: id, p_after: last.current });
    inflight.current = false;
    if (error) { if (!last.current) setErr(errorMessage(error)); return; }
    const d = data as Conv;
    if (d.messages.length) last.current = d.messages[d.messages.length - 1].id;
    setErr(null);
    setC((p) => {
      if (!p) return d;
      if (!d.messages.length && p.blocked === d.blocked && p.reported === d.reported) return p;
      const seen = new Set(d.messages.map((m) => m.id));
      return { ...d, messages: [...p.messages.filter((m) => !m.pending && !seen.has(m.id)), ...d.messages] };
    });
  }, [sb, id]);
  useEffect(() => {
    last.current = 0; setC(null); load();
    const t = setInterval(() => { if (!document.hidden) load(); }, POLL);
    const v = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', v);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', v); };
  }, [load]);
  useEffect(() => { const el = box.current; if (el && stick.current) el.scrollTop = el.scrollHeight; }, [c?.messages.length]);

  async function send() {
    const body = text.trim();
    if (!body || busy || !c) return;
    setBusy(true); stick.current = true; setText('');
    setC({ ...c, messages: [...c.messages, { id: Number.MAX_SAFE_INTEGER, sender: c.role as 'customer' | 'store', body, at: new Date().toISOString(), pending: true }] });
    const { error } = await sb.rpc('chat_send', { p_chat: id, p_body: body });
    if (error) { toast.error(errorMessage(error)); setText(body); setC((p) => p && { ...p, messages: p.messages.filter((m) => !m.pending) }); }
    else await load();
    setBusy(false);
  }
  async function flag(action: string, ok: string, ask?: string) {
    if (ask && !confirm(ask)) return;
    const { error } = await sb.rpc('chat_flag', { p_chat: id, p_action: action });
    if (error) return toast.error(errorMessage(error));
    toast.success(ok); load();
  }

  if (err) return <div className="tile p-8 text-center text-sm text-ink-soft"><p>{err}</p><button className="mt-3 font-bold text-brand-600" onClick={onBack}>رجوع</button></div>;
  if (!c) return <Skeleton className="h-[60vh]" />;
  const mine = c.role === 'store' ? 'store' : 'customer';
  return (
    <section className="tile flex h-[calc(100dvh-240px)] min-h-[380px] flex-col overflow-hidden md:h-[70vh]">
      <header className="flex items-center gap-3 border-b border-line p-3">
        <button onClick={onBack} aria-label="رجوع" className="grid h-10 w-8 place-items-center"><ChevronRight className="h-5 w-5" /></button>
        <Thumb p={c.product} className="h-11 w-11" />
        <span className="min-w-0 flex-1"><b className="block text-sm">{c.with}</b><Link href={`/p/${c.product.slug}`} className="block truncate text-xs text-brand-600">{c.product.name}</Link></span>
        {c.role !== 'customer' && <button onClick={() => (c.blocked ? flag('unblock', 'أُعيد فتح المحادثة') : flag('block', 'أُوقفت المحادثة', 'إيقاف هذه المحادثة؟ لن يستطيع العميل الكتابة فيها.'))} aria-label={c.blocked ? 'إعادة فتح المحادثة' : 'إيقاف المحادثة'} className={cn('grid h-10 w-10 place-items-center rounded-xl', c.blocked ? 'bg-red-50 text-red-600' : 'text-ink-muted hover:bg-mist')}><Ban className="h-4 w-4" /></button>}
        {c.role === 'staff' ? <button onClick={() => flag('resolve', 'أُغلق البلاغ')} className="rounded-xl bg-mist px-3 py-2 text-xs font-bold">إغلاق البلاغ</button>
          : !c.reported && <button onClick={() => flag('report', 'وصل البلاغ إلى إدارة سوقي', 'إرسال هذه المحادثة إلى إدارة سوقي لمراجعتها؟')} aria-label="إبلاغ الإدارة" className="grid h-10 w-10 place-items-center rounded-xl text-ink-muted hover:bg-mist"><Flag className="h-4 w-4" /></button>}
      </header>
      <div ref={box} onScroll={(e) => { const el = e.currentTarget; stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }} className="flex-1 space-y-2 overflow-y-auto overscroll-contain bg-surface p-3" aria-live="polite">
        {!c.messages.length && <p className="py-10 text-center text-sm text-ink-muted">اكتب سؤالك عن المنتج ويصل للبائع مباشرة.</p>}
        {c.messages.map((m) => (
          <div key={m.id} className={cn('flex', m.sender === mine ? 'justify-start' : 'justify-end')}>
            <div className={cn('max-w-[80%] rounded-2xl px-3.5 py-2 text-sm leading-6', m.sender === mine ? 'rounded-br-md bg-brand-600 text-white' : 'rounded-bl-md bg-white ring-1 ring-line', m.pending && 'opacity-60')}>
              <p className="whitespace-pre-wrap break-words" dir="auto">{m.body}</p>
              <p className={cn('text-[10px]', m.sender === mine ? 'text-white/75' : 'text-ink-muted')}>{m.pending ? 'يُرسل…' : clock(m.at)}</p>
            </div>
          </div>
        ))}
      </div>
      {c.role === 'staff' ? <p className="border-t border-line p-3 text-center text-xs text-ink-muted">عرض للمراجعة فقط</p> : c.blocked ? <p className="border-t border-line p-4 text-center text-sm text-ink-muted">أُوقفت هذه المحادثة</p> : (
        <form className="flex items-end gap-2 border-t border-line p-2.5" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={1} placeholder="اكتب رسالتك" aria-label="الرسالة"
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(pointer: fine)').matches) { e.preventDefault(); send(); } }}
            className="input max-h-32 min-h-11 flex-1 resize-none py-2.5 [field-sizing:content]" />
          <button disabled={!text.trim() || busy} aria-label="إرسال" className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-brand-500 text-white disabled:opacity-40"><Send className="h-5 w-5 -scale-x-100" /></button>
        </form>
      )}
    </section>
  );
}
