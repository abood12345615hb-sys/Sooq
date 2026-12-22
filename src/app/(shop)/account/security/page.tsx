'use client';
import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { getSupabase } from '@/lib/supabase/client';
import { errorMessage } from '@/lib/utils';
import { Authenticators } from '@/components/account/authenticators';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/field';

export default function SecurityPage() {
  const sb = getSupabase();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);

  async function changePassword() {
    if (pw.length < 8) return toast.error('8 أحرف على الأقل');
    setBusy(true);
    const { error } = await sb.auth.updateUser({ password: pw });
    setBusy(false);
    if (error) return toast.error(errorMessage(error));
    toast.success('تم تغيير كلمة المرور'); setPw('');
  }

  return (
    <div className="space-y-5">
      <Authenticators />
      <div className="tile p-4 md:p-6">
        <h2 className="mb-4 flex items-center gap-2 text-xl font-extrabold"><KeyRound className="h-6 w-6 text-brand-500" /> تغيير كلمة المرور</h2>
        <div className="flex max-w-md gap-2"><Input type="password" dir="ltr" autoComplete="new-password" placeholder="كلمة المرور الجديدة" value={pw} onChange={(e) => setPw(e.target.value)} /><Button loading={busy} onClick={changePassword}>حفظ</Button></div>
      </div>
    </div>
  );
}
