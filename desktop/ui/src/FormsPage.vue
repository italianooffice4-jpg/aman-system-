<script setup lang="ts">
// مكتبة النماذج: استيراد Word/PDF/Excel، تحرير Word-like، طباعة كما هو،
// وحفظ نسخة معبأة باسم الموظف. البيانات في S.formLib / S.formCopies.
import { ref, computed } from 'vue';

const ver = ref(0);
const q = ref('');
const cat = ref('');
const editing = ref(null); // {id?, name, cat, html, empId, copyId?}
const SEED = [
  ['خطاب التأمين الصحي', 'تأمين صحي', 'السادة / مديرية الشئون الطبية والصحية (التأمين الصحي)\n\nنحيطكم علمًا بأن السيد / ....................\nبطاقة رقم قومي: ....................\n\nوتفضلوا بقبول فائق الاحترام.'],
  ['طلب كشف طبي', 'تأمين صحي', 'السيد / مدير مستشفى ....................\n\nيرجى الكشف الطبي على المؤمن عليه / ....................\nرقم تأميني / ....................\nويعمل بشركة إيطاليانو HT بوظيفة / ....................\nوإفادتنا بنتيجة الكشف.'],
  ['عقد عمل فردي محدد المدة', 'عقود وخطابات', 'عقد عمل فردي محدد المدة\n\nإنه في يوم .................... تحرر هذا العقد بين:\nالطرف الأول: شركة .................... ويمثلها ....................\nالطرف الثاني: السيد / ....................'],
  ['طلب تجديد رخصة', 'تأمينات', 'السيد الأستاذ / مدير مكتب تأمينات برج العرب\n\nبرجاء التكرم باتخاذ اللازم نحو إصدار إفادة موجهة للمرور لتجديد رخصة الموظف / ....................\nرقم تأميني / ....................'],
  ['تفويض', 'تأمينات', 'تفويض\n\nالسيد / مدير مكتب تأمينات برج العرب\nتحية طيبة وبعد،\nمقدمه لسيادتكم / ....................'],
  ['خطاب للموظف', 'عقود وخطابات', 'الأخ الموظف / ....................\nالمسمى الوظيفي / ....................\nالعنوان / ....................\n\nالسلام عليكم ورحمة الله وبركاته.\nالموضوع: ....................'],
  ['إنهاء علاقة العمل بالتوافق', 'عقود وخطابات', 'نموذج إنهاء علاقة العمل بالتوافق بين الطرفين\n\nإنه في يوم .................... الموافق ....................\nتحرر هذا الاتفاق بين:\nالطرف الأول: ....................\nالطرف الثاني: ....................'],
];
function lib() {
  if (!Array.isArray(S.formLib)) S.formLib = [];
  if (!S.formLib.length && !S.formLibSeeded) {
    S.formLib = SEED.map((x, i) => ({ id: 'seed' + i, name: x[0], cat: x[1], kind: 'text', html: x[2].split('\n').map(l => '<p>' + esc(l || ' ') + '</p>').join('') }));
    S.formLibSeeded = 1; save();
  }
  if (!Array.isArray(S.formCopies)) S.formCopies = [];
  return S.formLib;
}
const cats = computed(() => { ver.value; return [...new Set(lib().map(f => f.cat).filter(Boolean))]; });
const rows = computed(() => { ver.value; return lib().filter(f => (!cat.value || f.cat === cat.value) && (!q.value || f.name.includes(q.value))); });
const copies = computed(() => { ver.value; lib(); return S.formCopies.slice().reverse(); });
const emps = computed(() => (S.emps || []).filter(e => !e.settlement && !e.archived).slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar')));
const bump = () => { ver.value++; };

function printHtml(title, html) {
  const w = window.open('', '_blank');
  if (!w) { toast('المتصفح منع نافذة الطباعة'); return; }
  w.document.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + esc(title) + '</title><style>body{font-family:Arial,Tahoma,sans-serif;font-size:15px;line-height:1.9;padding:32px} p{margin:0 0 8px}</style></head><body>' + html + '<script>onload=()=>print()<\/script></body></html>');
  w.document.close();
}
function printAsIs(f) {
  if (f.dataUrl && (f.kind === 'pdf' || f.kind === 'excel' || f.kind === 'word')) {
    const w = window.open(f.dataUrl, '_blank');
    if (!w) toast('المتصفح منع فتح الملف');
    return;
  }
  printHtml(f.name, f.html || '');
}
function openWrite(f) { editing.value = { id: f.id, name: f.name, cat: f.cat || '', html: f.html || '<p></p>', empId: '', dataUrl: f.dataUrl, kind: f.kind }; }
function openNew() { editing.value = { id: '', name: '', cat: '', html: '<p></p>', empId: '' }; }
function openCopy(c) { editing.value = { id: c.formId, copyId: c.id, name: c.name, cat: c.cat || '', html: c.html, empId: c.empId || '' }; }
function saveTemplate() {
  const e = editing.value; if (!e.name.trim()) return toast('اكتب اسم النموذج');
  const html = document.getElementById('form-editor').innerHTML;
  if (e.id && lib().some(f => f.id === e.id)) Object.assign(lib().find(f => f.id === e.id), { name: e.name.trim(), cat: e.cat.trim(), html });
  else lib().push({ id: uid(), name: e.name.trim(), cat: e.cat.trim(), kind: 'text', html });
  save(); editing.value = null; bump(); toast('تم حفظ النموذج', 1);
}
function saveCopy(print) {
  const e = editing.value;
  const emp = emps.value.find(x => x.id === e.empId);
  if (!emp) return toast('اختر الموظف عشان النسخة تتحفظ باسمه');
  const html = document.getElementById('form-editor').innerHTML;
  const name = e.name + ' — ' + emp.name;
  if (e.copyId) Object.assign(S.formCopies.find(c => c.id === e.copyId), { html, name, empId: emp.id, empName: emp.name, date: today() });
  else S.formCopies.push({ id: uid(), formId: e.id, name, cat: e.cat, html, empId: emp.id, empName: emp.name, date: today() });
  save(); bump(); toast('اتحفظت النسخة باسم ' + emp.name, 1);
  if (print) printHtml(name, html);
}
function delForm(f) { if (!confirm('حذف نموذج «' + f.name + '»؟')) return; S.formLib = lib().filter(x => x.id !== f.id); save(); bump(); }
function delCopy(c) { if (!confirm('حذف نسخة «' + c.name + '»؟')) return; S.formCopies = S.formCopies.filter(x => x.id !== c.id); save(); bump(); }
function fmt(cmd) { document.execCommand(cmd); document.getElementById('form-editor').focus(); }

async function docxText(file) {
  // قارئ zip صغير: يستخرج word/document.xml ويفك ضغطه بـ DecompressionStream
  const buf = new Uint8Array(await file.arrayBuffer());
  const dv = new DataView(buf.buffer);
  for (let i = 0; i < buf.length - 30; i++) {
    if (dv.getUint32(i, true) !== 0x04034b50) continue;
    const method = dv.getUint16(i + 8, true), csize = dv.getUint32(i + 18, true);
    const nlen = dv.getUint16(i + 26, true), elen = dv.getUint16(i + 28, true);
    const name = new TextDecoder().decode(buf.slice(i + 30, i + 30 + nlen));
    const start = i + 30 + nlen + elen;
    if (name !== 'word/document.xml') continue;
    let data = buf.slice(start, start + csize);
    if (method === 8) {
      const ds = new DecompressionStream('deflate-raw');
      data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(ds)).arrayBuffer());
    }
    const xml = new TextDecoder().decode(data);
    const paras = xml.split(/<w:p[\s>]/).slice(1).map(p => {
      const jc = (p.match(/<w:jc w:val="(\w+)"/) || [])[1];
      const align = jc === 'center' ? 'center' : jc === 'left' ? 'left' : 'right';
      const runs = [...p.matchAll(/<w:r>([\s\S]*?)<\/w:r>/g)].map(m => {
        const r = m[1], t = [...r.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>/g)].map(x => x[1]).join('');
        if (!t) return '';
        const font = (r.match(/w:ascii="([^"]+)"/) || [])[1] || 'Arial';
        const sz = +((r.match(/<w:sz w:val="(\d+)"/) || [])[1] || 28) / 2;
        const bold = /<w:b[\s/>]/.test(r) ? 'font-weight:700;' : '';
        const und = /<w:u[\s/>]/.test(r) ? 'text-decoration:underline;' : '';
        return '<span style="font-family:' + esc(font) + ',Arial,sans-serif;font-size:' + sz + 'pt;' + bold + und + '">' + esc(t) + '</span>';
      }).join('');
      return '<p style="text-align:' + align + '">' + (runs || ' ') + '</p>';
    });
    return paras.join('');
  }
  return '';
}
async function onImport(ev) {
  const file = ev.target.files[0]; ev.target.value = '';
  if (!file) return;
  const name = file.name.replace(/\.[^.]+$/, '');
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const dataUrl = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
  let kind = ext === 'pdf' ? 'pdf' : (ext === 'xlsx' || ext === 'xls') ? 'excel' : 'word';
  let html = '';
  if (ext === 'docx') { try { html = await docxText(file); } catch (e) { html = ''; } }
  lib().push({ id: uid(), name, cat: '', kind, html: html || '<p>' + esc(name) + '</p>', dataUrl });
  save(); bump(); toast('تم استيراد «' + name + '»', 1);
}
defineExpose({ refresh: bump });
</script>

<template>
  <div class="card aman-ui noprint">
    <div class="emp-head">
      <h2>مكتبة النماذج</h2><span class="ef-sp"></span>
      <label class="btn sm" style="cursor:pointer">استيراد نموذج<input type="file" accept=".docx,.pdf,.xlsx,.xls" hidden @change="onImport" /></label>
      <button type="button" class="btn sm" @click="openNew">+ نموذج جديد</button>
    </div>
    <div class="tb">
      <input v-model="q" placeholder="ابحث عن نموذج…" style="flex:1" />
      <select v-model="cat"><option value="">كل التصنيفات</option><option v-for="c in cats" :key="c" :value="c">{{ c }}</option></select>
    </div>
    <div class="form-grid">
      <div v-for="f in rows" :key="f.id" class="form-card">
        <b>{{ f.name }}</b><small>{{ f.cat || 'بدون تصنيف' }}</small>
        <div class="form-acts">
          <button type="button" class="btn sm" @click="openWrite(f)">كتابة فيه</button>
          <button type="button" class="btn s sm" @click="printAsIs(f)">طباعة زي ما هو</button>
          <button type="button" class="btn s sm d" @click="delForm(f)">حذف</button>
        </div>
      </div>
      <p v-if="!rows.length" class="mut">لا توجد نماذج مطابقة.</p>
    </div>
    <h3 style="margin:20px 0 8px">النسخ المعبأة المحفوظة</h3>
    <div v-for="c in copies" :key="c.id" class="form-copy">
      <span style="flex:1"><b>{{ c.name }}</b> <small class="mut">{{ c.date }}</small></span>
      <button type="button" class="btn s sm" @click="openCopy(c)">فتح</button>
      <button type="button" class="btn s sm" @click="printAsIs(c)">طباعة</button>
      <button type="button" class="btn s sm d" @click="delCopy(c)">حذف</button>
    </div>
    <p v-if="!copies.length" class="mut">لسه مفيش نسخ معبأة محفوظة.</p>

    <div v-if="editing" class="ef-ov">
      <div class="ef-box" style="max-width:820px">
        <div class="ef-h"><b>{{ editing.name || 'نموذج جديد' }}</b><span class="ef-sp"></span>
          <button type="button" class="btn s sm" @click="editing = null">إغلاق</button></div>
        <div class="ef-b">
          <div class="tb">
            <input v-model="editing.name" placeholder="اسم النموذج" style="flex:2" />
            <input v-model="editing.cat" placeholder="التصنيف" style="flex:1" />
            <select v-model="editing.empId" style="flex:2"><option value="">اختر الموظف لحفظ النسخة باسمه</option>
              <option v-for="e in emps" :key="e.id" :value="e.id">{{ e.name }}</option></select>
          </div>
          <div class="tb">
            <button type="button" class="btn s sm" @click="fmt('bold')"><b>B</b></button>
            <button type="button" class="btn s sm" @click="fmt('underline')"><u>U</u></button>
            <button type="button" class="btn s sm" @click="fmt('justifyRight')">يمين</button>
            <button type="button" class="btn s sm" @click="fmt('justifyCenter')">وسط</button>
            <button type="button" class="btn s sm" @click="fmt('justifyLeft')">شمال</button>
          </div>
          <div id="form-editor" contenteditable="true" class="form-editor" v-html="editing.html"></div>
        </div>
        <div class="ef-f2">
          <button type="button" class="btn sm" @click="saveCopy(true)">حفظ باسم الموظف وطباعة</button>
          <button type="button" class="btn s sm" @click="saveCopy(false)">حفظ باسم الموظف</button>
          <button type="button" class="btn s sm" @click="saveTemplate">حفظ كقالب</button>
        </div>
      </div>
    </div>
  </div>
</template>
