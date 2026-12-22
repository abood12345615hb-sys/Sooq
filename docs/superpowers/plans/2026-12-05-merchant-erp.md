# «محلي» — خطة التنفيذ

> **للمنفّذ:** استخدم superpowers:executing-plans (أو subagent-driven-development). الخطوات بصيغة checkbox.

**الهدف:** قسم «محلي» في لوحة التاجر: مخزن رئيسي ومبيعات ومشتريات ومصروفات وديون يعمل دون إنترنت ويزامن، مع تحويل للمنصة، وتفعيل/إيقاف من الإدارة.

**المعمارية:** المنطق النقي (مخطط العمليات، الإسقاط، التقارير، النسخ الاحتياطي) في `src/lib/erp/*` بلا اعتماد على المتصفح ليُختبر بـ`node --test`؛ التخزين المحلي عبر واجهة `Storage` (IndexedDB في المتصفح، ذاكرة في الاختبار)؛ الخادم: جداول `erp_*` + سجل `erp_ops` ودوال `erp_sync/erp_pull` بنمط SECURITY DEFINER الحالي.

**التقنية:** Next.js 15، Supabase، IndexedDB خام (لا تبعيات جديدة؛ الشبكة معطلة للتثبيت)، WebCrypto، `node:test`.

**المواصفة:** `docs/superpowers/specs/2026-12-05-merchant-erp-design.md`

## قيود عامة
- هجرات جديدة تبدأ من `0023`؛ RLS + FORCE وGRANT صريح؛ دوال `SECURITY DEFINER` بـ`set search_path = ''`.
- المبالغ `numeric(14,2)` بالريال؛ الكميات `numeric(14,3)`.
- السجلات إلحاقية؛ لا حذف فعلي؛ التصحيح بمستند عكسي. البيع لا يُمنع بسبب الرصيد.
- العمليات idempotent على معرّف UUID يولده الجهاز. التحقق من `store_id` من المعامل لا من الحمولة.
- منطقة زمنية `Asia/Aden`. مهلة انتهاء الخطة 7 أيام، تجربة 14 يومًا.
- واجهة عربية RTL بنمط لوحة التاجر الحالي. نص التنبيه القانوني من القسم 5.8 يظهر في القسم.
- إخفاء التكلفة عن الموظف في الواجهة فقط (قرار صاحب المنصة).

## تركيز المراجعة
1. بيع دون اتصال لصنف رصيده 0: يُسجَّل والرصيد يصبح سالبًا بعلامة جرد (اختبار في المهمة 1).
2. إعادة إرسال الدفعة نفسها مرتين: لا تكرار (المهمة 4 + اختبار الإسقاط في المهمة 1).
3. استرجاع نسخة قديمة بالدمج ثم المزامنة: لا تكرار ولا فقد (المهمة 2).
4. رفض تحويل للمنصة بعد خصمه محليًا: يُعكس تلقائيًا (المهمة 8).
5. كمية عشرية وخصم ودفعة جزئية: المجاميع صحيحة بدون خطأ تقريب (المهمة 1).

---

### المهمة 1: المحرك النقي
**الملفات:** إنشاء `src/lib/erp/types.ts`, `money.ts`, `project.ts`, `reports.ts`؛ اختبار `src/lib/erp/__tests__/engine.test.ts`.
**الواجهات (Produces):**
- `type Op = { id: string; store_id: string; device_id: string; type: OpType; payload: any; client_ts: string }`
- `type OpType = 'item_upsert'|'party_upsert'|'sale'|'sale_return'|'purchase'|'expense'|'debt_payment'|'stock_adjust'|'transfer_out'|'transfer_in'|'transfer_reject'|'platform_sale'`
- `project(ops: Op[]): State` (State: `items, parties, stock: Record<itemId,{qty,avgCost,needsCount}>, docs, cash`)
- `r2(n)`, `r3(n)` تقريب مالي/كمي.
- `reports.dailyCash(state, dateISO, tz)`, `reports.profit(state, fromISO, toISO)`, `reports.debts(state, nowISO)`, `reports.lowStock(state)`.
- [ ] اكتب اختبارات: بيع على رصيد صفر ⇒ `stock.qty` سالب و`needsCount=true`؛ شراء ثم بيع ⇒ متوسط مرجح صحيح وتكلفة البيع مثبتة في العملية؛ كمية 1.5 × سعر 3.3 مع خصم 10 ⇒ إجمالي بتقريب صحيح؛ بيع آجل جزئي ⇒ دين العميل = الإجمالي − المدفوع؛ إسقاط العملية نفسها مرتين ⇒ نفس الحالة؛ `sale_return` يعيد الكمية ويخفض النقد؛ `transfer_reject` يعكس `transfer_out`.
- [ ] شغّل `node --experimental-strip-types --test src/lib/erp/__tests__/` وتأكد من الفشل.
- [ ] نفّذ الدوال أعلاه؛ التوقيع كما في الواجهات؛ المتوسط المرجح يُثبَّت في حمولة `sale` كـ`cogs` عند إنشائها لا عند الإسقاط.
- [ ] شغّل الاختبارات: PASS.

### المهمة 2: التخزين المحلي والنسخ الاحتياطي
**الملفات:** إنشاء `src/lib/erp/storage.ts`, `backup.ts`؛ اختبار `__tests__/backup.test.ts`.
**الواجهات:** `interface Storage { putOps(ops: Op[]): Promise<void>; allOps(): Promise<Op[]>; pending(): Promise<Op[]>; markSynced(ids: string[]): Promise<void>; getMeta(k): Promise<string|null>; setMeta(k, v): Promise<void>; clear(): Promise<void> }`؛ `createMemoryStorage(): Storage`؛ `createIdbStorage(dbName: string): Storage`؛ `exportBackup(s: Storage, opts: {password?: string}): Promise<Uint8Array>`؛ `importBackup(s: Storage, data: Uint8Array, mode: 'merge'|'replace', opts: {password?: string}): Promise<{added: number}>`.
- [ ] اختبارات: تصدير ثم استيراد دمجًا إلى تخزين فارغ يعيد نفس العمليات؛ الاستيراد مرتين لا يكرر؛ كلمة مرور خاطئة ترمي خطأً؛ ملف بدون كلمة مرور يُقرأ؛ `replace` يمسح المحلي ثم يضيف مع الإبقاء على `pending` غير الموجود في النسخة؟ لا: يعيد الجهاز لحالة النسخة (قرار 9).
- [ ] نفّذ: JSON بإصدار `v:1`؛ التشفير PBKDF2(SHA-256, 210000)+AES-GCM عبر `globalThis.crypto.subtle`.
- [ ] شغّل الاختبارات: PASS.

### المهمة 3: هجرة الخادم الأساسية
**الملفات:** إنشاء `supabase/migrations/0023_erp_core.sql`.
- [ ] جداول: `erp_ops(id uuid pk, store_id, device_id, type, payload jsonb, client_ts, server_ts default now(), seq bigint identity, skew boolean)`، `erp_items`, `erp_parties`, `erp_docs`, `erp_doc_lines`, `erp_stock_moves` (كلها بـ`store_id`، كميات `numeric(14,3)`)، `erp_store_grants(store_id, note, ends_at, granted_by)`، `erp_devices` اختياري.
- [ ] دالة `private.erp_enabled(p_store uuid, p_write boolean) returns boolean`: `app_settings.erp_enabled = true` **و**(خطة سارية تحوي `"erp"` في `features` — مع مهلة 7 أيام للكتابة — **أو** منح غير منتهٍ)؛ القراءة تبقى متاحة بعد الإيقاف.
- [ ] سياسات SELECT لأعضاء المتجر بصلاحية `erp` فقط (لا أدوار إدارة)؛ لا INSERT/UPDATE مباشر.
- [ ] إعادة تعريف `invite_store_member` لقبول `'erp'` في المصفوفة المسموحة.
- [ ] إدراج `app_settings(erp_enabled, true)` وإضافة `"erp"` إلى `features` كخيار تضعه الإدارة.
- [ ] تحقق: ملف SQL سليم نحويًا (`psql --set ON_ERROR_STOP` غير متاح؛ مراجعة يدوية + اختبار على مشروع Supabase عند توفر الاتصال).

### المهمة 4: دوال المزامنة
**الملفات:** إنشاء `supabase/migrations/0024_erp_sync.sql`.
- [ ] `erp_sync(p_store uuid, p_ops jsonb) returns jsonb`: حد 200 عملية و64KB للعملية؛ يتحقق `erp_enabled(p_store,true)` وصلاحية `erp` ونوع العملية (التكلفة تتطلب لا شيء إضافي في المرحلة 1)؛ يُدرج في `erp_ops` بـ`on conflict (id) do nothing`؛ يعيد لكل عملية `applied|duplicate|rejected` مع السبب؛ يوسم `skew` إن زاد الفرق عن 24 ساعة؛ يُسقِط المطبَّعات (items/parties/docs/moves).
- [ ] `erp_pull(p_store uuid, p_since bigint, p_limit int default 500) returns jsonb` بمؤشر `seq`.
- [ ] GRANT EXECUTE لـauthenticated فقط وREVOKE من anon.

### المهمة 5: عميل المزامنة وعامل الخدمة والمزوِّد
**الملفات:** إنشاء `src/lib/erp/sync.ts`, `src/hooks/use-erp.tsx`, `public/erp-sw.js`؛ تعديل `src/app/merchant/layout.tsx`.
**الواجهات:** `syncOnce(s: Storage, rpc: Rpc, store: string): Promise<{sent: number; rejected: Op[]}>`؛ `useErp(): { ready, online, pending, state, addOp(type, payload), syncNow(), enabled, writable }`.
- [ ] اختبار `__tests__/sync.test.ts`: `rpc` وهمي يعيد `duplicate` ⇒ تُعلَّم متزامنة؛ `rejected` ⇒ تبقى محفوظة وتُرجَع؛ فشل الشبكة ⇒ تبقى pending.
- [ ] نفّذ `syncOnce`، ثم المزوِّد (يطلب `navigator.storage.persist()`، يستمع `online`، مزامنة دورية)، ثم `erp-sw.js` بنطاق `/merchant/erp` (cache-first لقشرة التطبيق، لا تخزين لردود Supabase).
- [ ] أضف عنصر «محلي» في `nav` بصلاحية `erp`.

### المهمة 6: صفحات المرحلة 1
**الملفات:** إنشاء `src/app/merchant/erp/{layout,page}.tsx` و`pos|stock|purchases|expenses|parties|reports|backup/page.tsx`.
- [ ] لوحة اليوم، بيع سريع (باركود بإدخال لوحة مفاتيح، كميات عشرية، خصم، آجل/جزئي، مرتجع)، مخزن (أصناف، جرد، نقص)، مشتريات وموردون، مصروفات، عملاء وديون، تقارير، نسخ احتياطي (تصدير/استيراد/تذكير أسبوعي).
- [ ] إخفاء التكلفة/الأرباح بدون `finance`؛ مؤشر اتصال وعدد المعلّق؛ وضع القراءة فقط عند `!writable`؛ التنبيه القانوني.
- [ ] تحقق يدوي: `npm run typecheck` و`npm run build` عند توفر `node_modules`.

### المهمة 7: لوحة الإدارة: التفعيل والمنح
**الملفات:** إنشاء `supabase/migrations/0025_erp_admin.sql`, `src/app/admin/erp/page.tsx`؛ تعديل تنقل الإدارة.
- [ ] دوال: `admin_set_erp_global(p_enabled boolean)`, `admin_grant_erp(p_store uuid, p_note text, p_ends timestamptz)`, `admin_revoke_erp(p_store uuid)`, `admin_erp_usage()` (عدّادات فقط)؛ كلها `require_admin` وتكتب `audit_logs`.
- [ ] الصفحة: مفتاح عام، قائمة المتاجر مع الخطة/المنح، منح تجربة 14 يومًا، عدّادات الاستخدام.

### المهمة 8: التحويل من/إلى المنصة (المرحلة 2)
**الملفات:** إنشاء `supabase/migrations/0026_erp_transfer.sql`, `src/app/merchant/erp/transfer/page.tsx`؛ تعديل `project.ts`.
- [ ] إضافة `'erp_transfer_in'` و`'erp_transfer_out'` إلى قيد `reason` في `inventory_movements`.
- [ ] `erp_transfer(p_store uuid, p_op_id uuid, p_offer uuid, p_delta int) returns jsonb`: قفل صف `inventory_levels`؛ `p_delta>0` يزيد `qty_on_hand`؛ `p_delta<0` يتطلب `qty_available >= |delta|`؛ idempotent على `p_op_id`؛ يتحقق أن العرض يخص المتجر.
- [ ] ربط الصنف بالعرض (`erp_items.linked_offer_id`)؛ العميل يرسل `transfer_out/in` ثم عند الرد `rejected` يُنشئ `transfer_reject` تلقائيًا ويُبلِغ التاجر (اختبار في `engine.test.ts`).

### المهمة 9: المرحلة 3: ربط مبيعات المنصة والفاتورة
**الملفات:** إنشاء `supabase/migrations/0027_erp_platform_link.sql`, `src/app/merchant/erp/invoice/[id]/page.tsx`.
- [ ] مفتاح لكل متجر `erp_link_platform_sales` (في جدول المنح أو عمود في `erp_store_settings`)؛ مشغِّل على تسليم `sub_orders` يُنشئ عملية `platform_sale` (دون حركة مخزن محلي) فقط لمن فعّل الربط؛ idempotent بمعرّف `sub_order`.
- [ ] صفحة فاتورة/إيصال قابلة للطباعة من مستند البيع.
- [ ] عمود `currency` افتراضي `YER` على المستندات (تعدد العملات الكامل والتطبيق المستقل خارج هذا التنفيذ، مدوَّنان كمتبقٍ).

### المهمة 10: مراجعة التغطية
- [ ] شغّل كل اختبارات `node --test`، وراجع الخطة مقابل المواصفة، ودوّن ما لم يُحقَّق.
