// aman-read — جسر قراءة فقط بين Muse و Aman System.
//
// ماذا تفعل؟
//   تستقبل طلبًا من Muse، وتتأكد من مفتاح مشترك، ثم تقرأ صف بيانات
//   المكتب الوحيد في جدول public.workspace، وترجعه كما هو.
//   قراءة فقط: لا إضافة ولا تعديل ولا مسح، ولا ترجع أي جدول آخر.
//
// الأسرار (تُضبط في Supabase Dashboard > Edge Functions > Secrets، ولا تُكتب هنا أبدًا):
//   AMAN_MUSE_KEY            — المفتاح المشترك الذي يرسله Muse في هيدر x-aman-key
//   SUPABASE_URL             — متوفر تلقائيًا في Edge Functions
//   SUPABASE_SERVICE_ROLE_KEY — متوفر تلقائيًا في Edge Functions، ويبقى على خادم Supabase
//                               ولا يُعطى لـ Muse أبدًا؛ الدالة وحدها تستخدمه داخليًا.
//
// الاستخدام من Muse:
//   GET https://<project-ref>.supabase.co/functions/v1/aman-read
//   Header: x-aman-key: <AMAN_MUSE_KEY>
//   اختياري: ?keys=emps,reqs  — يرجع فقط هذه المفاتيح من data (مثلًا لتقليل حجم الرد)
//   الرد: { user_id, updated_at, data: { companies, emps, reqs, pay, tasks, cars, ... } }
//
// ملاحظة: إذا كان هناك أكثر من حساب في workspace يومًا ما، ستعيد الدالة أحدث صف
//   حسب updated_at. لتثبيت حساب واحد، أضف سر AMAN_USER_ID بقيمة user_id المطلوب.

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-aman-key",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET") return json({ error: "method not allowed" }, 405);

  const expected = Deno.env.get("AMAN_MUSE_KEY") || "";
  const provided = req.headers.get("x-aman-key") || "";
  if (!expected || provided !== expected) return json({ error: "unauthorized" }, 401);

  const url = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!url || !serviceKey) return json({ error: "server misconfigured" }, 500);

  const pinnedUser = Deno.env.get("AMAN_USER_ID") || "";
  const query = pinnedUser
    ? `user_id=eq.${encodeURIComponent(pinnedUser)}`
    : "order=updated_at.desc&limit=1";
  const res = await fetch(
    `${url}/rest/v1/workspace?select=user_id,data,updated_at&${query}`,
    { headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` } },
  );
  if (!res.ok) return json({ error: "workspace read failed", status: res.status }, 502);
  const rows = await res.json();
  const row = Array.isArray(rows) ? rows[0] : null;
  if (!row) return json({ error: "no workspace row" }, 404);

  const keysParam = new URL(req.url).searchParams.get("keys");
  let data = row.data ?? {};
  if (keysParam) {
    const wanted = new Set(keysParam.split(",").map((k) => k.trim()).filter(Boolean));
    data = Object.fromEntries(Object.entries(data).filter(([k]) => wanted.has(k)));
  }
  return json({ user_id: row.user_id, updated_at: row.updated_at, data });
});
