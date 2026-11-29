# aman-read — جسر قراءة فقط بين Muse و Aman System

الدالة دي هي اللي تخلي Muse هنا يقرأ بياناتك الحية من غير ما تفتح التطبيق، ومن غير ما ياخد المفتاح الرئيسي (service_role).

## الفكرة في سطرين

- المفتاح الرئيسي `service_role` يفضل جوه Supabase ومش بيطلع منها أبدًا.
- Muse معاه مفتاح صغير خاص بالدالة دي بس، والدالة مبرمجة إنها **قراءة بس**، و**لصف بياناتك إنت بس** في جدول `workspace`.

## النشر (مرة واحدة)

### الطريقة الأسهل: Supabase CLI

```bash
supabase login
supabase link --project-ref wchtdoveinffnzmeygsf
supabase secrets set AMAN_MUSE_KEY=<المفتاح المشترك>
supabase functions deploy aman-read --project-ref wchtdoveinffnzmeygsf
```

### أو من Supabase Dashboard

1. افتح المشروع `wchtdoveinffnzmeygsf` في Supabase Dashboard.
2. Edge Functions ← Create a new function ← الاسم `aman-read` ← الصق محتوى `index.ts`.
3. Edge Functions ← Secrets ← أضف سر `AMAN_MUSE_KEY` بقيمة المفتاح المشترك.
4. Deploy.

## المفتاح المشترك

- مفتاح واحد طويل، يتولد مرة واحدة، ويتحط في مكانين بس: سر `AMAN_MUSE_KEY` في Supabase، وفي التخزين الآمن عند Muse.
- متلصقوش في الشات ولا في GitHub ولا في صور.
- لو شكيت إنه اتسرب، غيّره في المكانين (Supabase + Muse) فورًا.

## الاختبار

```bash
curl -H "x-aman-key: <AMAN_MUSE_KEY>" \
  "https://wchtdoveinffnzmeygsf.supabase.co/functions/v1/aman-read?keys=emps,reqs"
```

الرد المتوقع: `{ "user_id": "...", "updated_at": "...", "data": { "emps": [...], "reqs": [...] } }`.

- بدون المفتاح الصح: `401 unauthorized`.
- `?keys=emps,reqs` اختياري، يرجع فقط هذه المفاتيح لتقليل حجم الرد.

## حدود الدالة

- قراءة فقط، لا إضافة ولا تعديل ولا مسح.
- ترجع أحدث صف في `workspace` حسب `updated_at`. لتثبيت حساب واحد، أضف سر `AMAN_USER_ID` بقيمة `user_id` المطلوب.
