import { ChatList } from '@/components/chat';

export default function Chats() {
  return <div className="space-y-3"><h1 className="text-xl font-bold">محادثاتي</h1><ChatList empty="افتح أي منتج واضغط «اسأل البائع» لبدء محادثة." /></div>;
}
