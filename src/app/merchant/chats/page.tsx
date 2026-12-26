'use client';
import { Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useMerchant } from '@/hooks/use-merchant';
import { ChatList, ChatThread } from '@/components/chat';
import { PageHeader } from '@/components/dashboard/shell';

function Inner() {
  const { store } = useMerchant();
  const router = useRouter();
  const c = useSearchParams().get('c');
  if (!store) return null;
  return (
    <div>
      <PageHeader title="محادثات العملاء" subtitle="يراك العميل باسم «البائع» فقط. الرد السريع يرفع المبيعات." />
      <div className="grid gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        <div className={c ? 'hidden lg:block' : ''}><ChatList store={store.id} active={c} onOpen={(id) => router.push(`/merchant/chats?c=${id}`)} empty="تظهر هنا أسئلة العملاء عن منتجاتك." /></div>
        {c && <ChatThread key={c} id={c} onBack={() => router.push('/merchant/chats')} />}
      </div>
    </div>
  );
}
export default function MerchantChats() { return <Suspense><Inner /></Suspense>; }
