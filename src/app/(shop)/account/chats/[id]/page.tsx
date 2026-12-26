'use client';
import { use } from 'react';
import { useRouter } from 'next/navigation';
import { ChatThread } from '@/components/chat';

export default function Chat({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  return <ChatThread id={id} onBack={() => router.push('/account/chats')} />;
}
