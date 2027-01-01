-- الموجة 2ب: سياسات RLS لمخطط Aman العلائقي (ملف يدوي — Drizzle لا يولّد RLS).
-- يُطبَّق في SQL Editor في Supabase بعد هجرات Drizzle بالترتيب:
--   0000 ← 0001 ← 0002 ← 0003 ← 0004_rls.sql (هذا الملف).
-- (سُمّي 0004 لأن Drizzle ولّد 0003 لإضافة deleted_at/version إلى
-- insurance_rules؛ فلا يحمل ملفان الرقم نفسه في نظامين مختلفين.)
-- القاعدة: كل صف يملكه المستخدم الذي أنشأه (owner_id = auth.uid())،
-- ولا يرى أحد صفوف غيره. audit_log: قراءة + إدراج فقط (لا حذف ولا تعديل).
-- في 2ب يُطبَّق المخطط بلا كتابة صفوف إليه (الخيار أ — فصل مخاطر DDL
-- عن مخاطر الكتابة)؛ والمزامنة السحابية تبقى JSON حتى الموجة 4.
-- الملف قابل لإعادة التشغيل (IF NOT EXISTS / DROP POLICY IF EXISTS).
-- app_meta مستثناة عمدًا: دفاتر مرآة محلية بلا معنى مالك، ولا تُزامَن.

-- ---------- owner_id على كل جدول كيان ----------
ALTER TABLE public.companies      ADD COLUMN IF NOT EXISTS owner_id uuid NOT NULL DEFAULT auth.uid();
ALTER TABLE public.employees      ADD COLUMN IF NOT EXISTS owner_id uuid NOT NULL DEFAULT auth.uid();
ALTER TABLE public.employee_moves ADD COLUMN IF NOT EXISTS owner_id uuid NOT NULL DEFAULT auth.uid();
ALTER TABLE public.entry_requests ADD COLUMN IF NOT EXISTS owner_id uuid NOT NULL DEFAULT auth.uid();
ALTER TABLE public.payroll_runs   ADD COLUMN IF NOT EXISTS owner_id uuid NOT NULL DEFAULT auth.uid();
ALTER TABLE public.payroll_items  ADD COLUMN IF NOT EXISTS owner_id uuid NOT NULL DEFAULT auth.uid();
ALTER TABLE public.insurance_rules ADD COLUMN IF NOT EXISTS owner_id uuid NOT NULL DEFAULT auth.uid();
ALTER TABLE public.tasks          ADD COLUMN IF NOT EXISTS owner_id uuid NOT NULL DEFAULT auth.uid();
ALTER TABLE public.vehicles       ADD COLUMN IF NOT EXISTS owner_id uuid NOT NULL DEFAULT auth.uid();
ALTER TABLE public.users          ADD COLUMN IF NOT EXISTS owner_id uuid NOT NULL DEFAULT auth.uid();
ALTER TABLE public.audit_log      ADD COLUMN IF NOT EXISTS owner_id uuid NOT NULL DEFAULT auth.uid();

-- ---------- تفعيل RLS ----------
ALTER TABLE public.companies       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees       ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_moves  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entry_requests  ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_runs    ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_items   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.insurance_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tasks           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users           ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_log       ENABLE ROW LEVEL SECURITY;

-- ---------- سياسات المالك (قراءة/إدراج/تعديل/حذف) ----------
-- تُولَّد لكل جدول؛ audit_log تُستثنى من التعديل والحذف أدناه.
DO $$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['companies','employees','employee_moves','entry_requests','payroll_runs','payroll_items','insurance_rules','tasks','vehicles','users']
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS owner_select ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS owner_insert ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS owner_update ON public.%I', t);
    EXECUTE format('DROP POLICY IF EXISTS owner_delete ON public.%I', t);
    EXECUTE format('CREATE POLICY owner_select ON public.%I FOR SELECT TO authenticated USING (owner_id = auth.uid())', t);
    EXECUTE format('CREATE POLICY owner_insert ON public.%I FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid())', t);
    EXECUTE format('CREATE POLICY owner_update ON public.%I FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid())', t);
    EXECUTE format('CREATE POLICY owner_delete ON public.%I FOR DELETE TO authenticated USING (owner_id = auth.uid())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON public.%I TO authenticated', t);
  END LOOP;
END $$;

-- ---------- audit_log: قراءة + إدراج فقط (لا تعديل ولا حذف) ----------
DROP POLICY IF EXISTS owner_select ON public.audit_log;
DROP POLICY IF EXISTS owner_insert ON public.audit_log;
DROP POLICY IF EXISTS owner_update ON public.audit_log;
DROP POLICY IF EXISTS owner_delete ON public.audit_log;
CREATE POLICY owner_select ON public.audit_log FOR SELECT TO authenticated USING (owner_id = auth.uid());
CREATE POLICY owner_insert ON public.audit_log FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid());
GRANT SELECT, INSERT ON public.audit_log TO authenticated;

-- ---------- إبطال الوصول المجهول ----------
REVOKE ALL ON public.companies, public.employees, public.employee_moves, public.entry_requests, public.payroll_runs, public.payroll_items, public.insurance_rules, public.tasks, public.vehicles, public.users, public.audit_log FROM anon;
