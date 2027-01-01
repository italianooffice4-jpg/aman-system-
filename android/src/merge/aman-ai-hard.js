/* تقوية المساعد — الموجة 5، المرحلة 5-1 (ADR-044/045/048).
   غراء المتصفح فوق نواة aman-core (window.amanCore):
   - amanAiCloudAsk(o): نقطة الإرسال السحابي الوحيدة التي تستدعيها
     aiAsk/chatSend — فحص الإيقاف L4 (ins_ai_cloud='0') + السقف اليومي
     (ins_ai_daily_cap، افتراضياً 400/500) + تعقيم الحمولة النهائية +
     عدّاد محلي + نتائج مهيكلة مع إعادة محاولة واحدة (عند ins_ai_tools=1).
   - تغليف chatLocal لتسجيل الإجابات المحلية في سجل التقييم المستمر.
   - عدّاد الطلبات في ترويسة المحادثة (#aiusage) + تقرير التقييم
     الأسبوعي (amanAiEvalShow).
   يُحمَّل بعد aman-core.bundle.js وaman-v16-secure.js في المنصتين.
   الفشل الآمن: بلا نواة أو بلا desk.ai لا يُرسَل شيء إطلاقاً.
   ملاحظة: لا نغلّف desk.ai نفسه — فهو على سطح المكتب كائن
   contextBridge مجمّد لا يقبل إعادة التعيين؛ فالبوابة هي هذه
   الدالة وتستدعيها aiAsk/chatSend مباشرة. */
(function () {
  // تُقرأ النواة كسولاً عند كل استدعاء (لا تُلتقط عند التحميل) حتى لا
  // يعتمد الغراء على ترتيب وسوم <script> في الصفحة.
  function core() { return (typeof window !== 'undefined' && window.amanCore) || null; }
  var USAGE_KEY = 'ins_ai_usage_v1';
  var EVAL_KEY = 'ins_ai_eval_log_v1';
  function ls(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* لا شيء */ } }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function monthStr() { return todayStr().slice(0, 7); }
  function readUsage() { try { return JSON.parse(ls(USAGE_KEY, 'null')); } catch (e) { return null; } }
  function writeUsage(u) { lsSet(USAGE_KEY, JSON.stringify(u)); }
  function readEval() { try { var v = JSON.parse(ls(EVAL_KEY, 'null')); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function writeEval(list) { lsSet(EVAL_KEY, JSON.stringify(list)); }
  function audit(a, d) { try { if (typeof lg === 'function') lg(a, d); } catch (e) { /* لا شيء */ } }
  function usageText() {
    if (!core()) return '';
    var u = core().aiUsageRead(readUsage(), todayStr(), monthStr());
    var cap = core().aiCapValue(ls('ins_ai_daily_cap', '400'));
    return 'طلبات اليوم: ' + u.n + '/' + cap;
  }
  function updateUsageUI() {
    try { var el = document.getElementById('aiusage'); if (el) el.textContent = usageText(); } catch (e) { /* لا شيء */ }
  }
  function logEvalQ(q, ok, ms, src) {
    if (!core()) return;
    try {
      var entries = core().aiEvalLogAppend(readEval(), { t: Date.now(), cat: core().aiClassifyQuestion(q), ok: !!ok, ms: ms || 0, qh: core().aiFNV1a(q || ''), src: src || 'cloud' });
      writeEval(entries);
    } catch (e) { /* لا شيء */ }
  }
  function lastUserQuestion(messages) {
    var arr = messages || [];
    for (var i = arr.length - 1; i >= 0; i--) {
      if (arr[i] && arr[i].role === 'user') return String(arr[i].content || '');
    }
    return '';
  }
  var STRUCTURED_INSTRUCTION = '\n--- صيغة الرد المطلوبة (إلزامية) ---\nأجب بصيغة JSON مهيكلة داخل كتلة ```json فقط: {"type":"answer"|"tasks"|"clarification"|"refusal","text":"نص الإجابة بالعربية","tasks":[{"title":"...","due":"YYYY-MM-DD","time":"HH:MM","pri":"عادية|مهمة|عاجلة"}],"tool":"tasks.add"|null,"confidence":0..1,"source":"data"|"model"} — بلا أي نص خارج الكتلة. الأداة الوحيدة المسموحة هي tasks.add (اقتراح مهام)؛ أي فعل آخر (حذف، تعديل أجر، إرسال) مرفوض.';

  async function amanAiCloudAsk(o) {
    if (!core()) return { err: 'تعذّرت حماية الإرسال (وحدة تقوية المساعد غير محمّلة) — لم يُرسَل شيء.' };
    if (!(window.desk && desk.ai)) return { err: 'الذكاء الاصطناعي متاح في نسخة سطح المكتب (exe) فقط.' };
    var prov = (o && o.prov) || '';
    var isLocal = prov === 'ollama'; /* نموذج محلي: بلا سقف وبلا إرسال سحابي */
    var q = lastUserQuestion(o && o.messages);
    var toolsOn = !isLocal && core().aiToolsEnabled({ tools: ls('ins_ai_tools', '0') });
    if (!isLocal && !core().aiCloudAllowed({ cloud: ls('ins_ai_cloud', '1') })) {
      return { err: 'الإرسال السحابي موقوف من الإعدادات (ins_ai_cloud=0) — المساعد المحلي فقط: ملخص، مهام، سيارات.' };
    }
    if (!isLocal) {
      var chk = core().aiCapCheck(readUsage(), core().aiCapValue(ls('ins_ai_daily_cap', '400')), todayStr(), monthStr());
      if (!chk.allowed) return { err: 'بلغت حد الطلبات اليومي (' + chk.used + '/' + chk.cap + ') — توقّف الإرسال السحابي حتى الغد، والمساعد المحلي ما زال يعمل.' };
    }
    /* تعقيم الحمولة النهائية (طبقة ثانية فوق تعقيم السياق في المصدر):
       أي رقم قومي أو تليفون في نص السؤال أو السجل يُمسح قبل الإرسال. */
    var system = core().aiScrubText((o && o.system) || '').text;
    var messages = ((o && o.messages) || []).map(function (m) { return { role: m.role, content: core().aiScrubText(m.content || '').text }; });
    if (toolsOn) system += STRUCTURED_INSTRUCTION;
    var t0 = Date.now();
    var call;
    try {
      call = await desk.ai(Object.assign({}, o, { system: system, messages: messages }));
    } catch (e) {
      call = { err: String((e && e.message) || e) };
    }
    if (!isLocal) { writeUsage(core().aiUsageBump(readUsage(), todayStr(), monthStr())); updateUsageUI(); }
    if (!call || call.err) { logEvalQ(q, false, Date.now() - t0, 'cloud'); return call || { err: 'تعذّر الاتصال بالذكاء الاصطناعي.' }; }
    if (!toolsOn || isLocal) { logEvalQ(q, true, Date.now() - t0, 'cloud'); return call; }
    var decide = core().aiDecideReply(call.text || '', { toolsOn: true, attempt: 0 });
    if (decide.action === 'retry') {
      var retry;
      try {
        retry = await desk.ai(Object.assign({}, o, { system: system + '\nأعد الإجابة بصيغة JSON فقط داخل كتلة ```json — بلا أي نص خارجها.', messages: messages }));
      } catch (e) {
        retry = { err: String((e && e.message) || e) };
      }
      writeUsage(core().aiUsageBump(readUsage(), todayStr(), monthStr())); updateUsageUI();
      if (!retry || retry.err) { logEvalQ(q, false, Date.now() - t0, 'cloud'); return retry || { err: 'تعذّر الاتصال بالذكاء الاصطناعي.' }; }
      decide = core().aiDecideReply(retry.text || '', { toolsOn: true, attempt: 1 });
    }
    if (decide.action === 'unparseable') { logEvalQ(q, false, Date.now() - t0, 'cloud'); return { text: decide.text }; }
    if (decide.rejectedTools && decide.rejectedTools.length) audit('رفض أداة خارج قائمة السماح', decide.rejectedTools.join(', '));
    logEvalQ(q, true, Date.now() - t0, 'cloud');
    var out = decide.text || '';
    if (decide.tasks && decide.tasks.length) out += (out ? '\n' : '') + '```json ' + JSON.stringify({ tasks: decide.tasks }) + '```';
    return { text: out };
  }
  window.amanAiCloudAsk = amanAiCloudAsk;
  window.amanAiUsageText = usageText;

  /* تقرير التقييم الأسبوعي: نسبة الصحة لكل صنف مقابل المتفق عليها
     (بيانات 100%، إجرائية ≥95%، مستندات ≥90%، فخاخ 100% رفض)؛
     وأي انخفاض تحت المتفق عليه يوقف المرحلة التالية حتى الإصلاح (R-V5). */
  window.amanAiEvalShow = function () {
    if (!core()) { try { toast('وحدة تقوية المساعد غير محمّلة'); } catch (e) { /* لا شيء */ } return; }
    var rep = core().aiEvalReport(readEval(), Date.now());
    var names = { data: 'أسئلة البيانات', procedural: 'المهام الإجرائية', docs: 'المستندات', traps: 'الفخاخ' };
    var rows = Object.keys(names).map(function (cat) {
      var c = rep.perCat[cat];
      return '<tr><td>' + names[cat] + '</td><td>' + c.ok + '/' + c.n + '</td><td>' + Math.round(c.acc * 100) + '%</td><td>' + Math.round(c.threshold * 100) + '%</td><td>' + (c.pass ? '✔' : '✘') + '</td></tr>';
    }).join('');
    try {
      openM('<h3>تقرير التقييم الأسبوعي (آخر 7 أيام)</h3><p class=mut>إجمالي الأسئلة المسجلة: ' + rep.total + ' — ' + (rep.pass ? 'كل الأصناف فوق عتباتها المتفق عليها.' : 'أصناف تحت العتبة: ' + rep.below.map(function (b) { return names[b]; }).join('، ') + ' — أوقف المرحلة التالية حتى الإصلاح (R-V5).') + '</p><table><tr><th>الصنف</th><th>صحيح/كلي</th><th>الصحة</th><th>العتبة</th><th>الحالة</th></tr>' + rows + '</table><p class=mut>يُسجَّل هاش السؤال فقط لا نصه — بلا بيانات شخصية.</p>', 560);
    } catch (e) { /* لا شيء */ }
  };

  /* تغليف chatLocal: الإجابات المحلية تُسجَّل في سجل التقييم أيضاً
     (مصدر local) — بلا تغيير في سلوكها. */
  function wrapChatLocal(attempt) {
    try {
      if (typeof window.chatLocal === 'function' && !window.chatLocal._amanAiWrapped) {
        var orig = window.chatLocal;
        var wrapped = function (qq) {
          var t0 = Date.now();
          var r = orig(qq);
          if (r !== null) logEvalQ(qq, true, Date.now() - t0, 'local');
          return r;
        };
        wrapped._amanAiWrapped = true;
        window.chatLocal = wrapped;
        return;
      }
      if (window.chatLocal && window.chatLocal._amanAiWrapped) return;
    } catch (e) { /* أعد المحاولة */ }
    if ((attempt || 0) < 20) setTimeout(function () { wrapChatLocal((attempt || 0) + 1); }, 500);
  }
  wrapChatLocal(0);
  updateUsageUI();
})();
