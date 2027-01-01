// عامل (Worker) معزول لقراءة ملفات Excel: مكتبة xlsx 0.18.5 فيها ثغرات معروفة (Prototype Pollution وReDoS) عند قراءة ملف خبيث.
// القراءة تتم هنا فقط، والنتيجة تعود نسخة بيانات (structured clone) فلا يصل أي تلوث لـ Object.prototype في الصفحة، ويُقتل العامل عند انتهاء المهلة.
self.onmessage = (ev) => {
  try {
    if (!self.XLSX) importScripts('../../node_modules/xlsx/dist/xlsx.full.min.js');
    const wb = self.XLSX.read(ev.data.buf, { type: 'array', cellDates: true });
    self.postMessage({ ok: true, wb });
  } catch (e) { self.postMessage({ ok: false, err: String((e && e.message) || e) }); }
};
