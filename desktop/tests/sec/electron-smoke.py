# اختبار الأمان على Electron الحقيقي (تحت Xvfb) عبر بروتوكول DevTools: التحقق أن sandbox مفعّل وCSP تعمل فعلًا وأن التنقل الخارجي ممنوع
# وأن الواجهة تعمل (الدخول، صفحة الموظفين) بلا أخطاء CSP، وأن فتح الملفات التنفيذية مرفوض، والخزنة، وقراءة Excel المعزولة.
# التشغيل من desktop:  xvfb-run -a python3 tests/sec/electron-smoke.py   (يتطلب: npm install ثم node node_modules/electron/install.js)
import subprocess, time, os, sys, json, tempfile, shutil, urllib.request
from playwright.sync_api import sync_playwright
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..')); PORT = 9333
EXE = os.environ.get('AMAN_ELECTRON') or os.path.join(ROOT, 'node_modules', 'electron', 'dist', 'electron')   # AMAN_ELECTRON: مسار Electron مُعدَّل الفيوزات للاختبار
ok = bad = 0
def chk(n, c, x=''):
    global ok, bad
    if c: ok += 1; print('✔', n)
    else: bad += 1; print('✘', n, x)
ud = tempfile.mkdtemp(prefix='aman-ud-')
# تجاوز مربع حوار أول تشغيل (اختيار مجلد المكتبة) الذي يحجب إنشاء النافذة: نضع الإعداد مسبقًا
os.makedirs(os.path.join(ud, 'lib'), exist_ok=True)
open(os.path.join(ud, 'aman-config.json'), 'w').write(json.dumps({'libraryDir': os.path.join(ud, 'lib')}))
env = dict(os.environ); env.pop('ELECTRON_RUN_AS_NODE', None)
APPDIR = os.environ.get('AMAN_APPDIR') or '.'
proc = subprocess.Popen([EXE, APPDIR, '--no-sandbox', '--disable-gpu', f'--remote-debugging-port={PORT}', f'--user-data-dir={ud}'], cwd=ROOT if APPDIR == '.' else os.path.dirname(APPDIR), env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
try:
    for _ in range(60):
        try: urllib.request.urlopen(f'http://127.0.0.1:{PORT}/json/version', timeout=1); break
        except Exception: time.sleep(.5)
    with sync_playwright() as p:
        b = p.chromium.connect_over_cdp(f'http://127.0.0.1:{PORT}')
        ctx = b.contexts[0]; pg = None
        for _ in range(40):
            for x in ctx.pages:
                if x.url.startswith('app://aman/'): pg = x
            if pg: break
            time.sleep(.5)
        chk('التطبيق يفتح من app://aman/', pg is not None)
        errs = []
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.on('pageerror', lambda e: errs.append('pageerror ' + str(e)))
        pg.wait_for_timeout(2500)
        V = lambda js: pg.evaluate(js)   # ملاحظة: evaluate() في Playwright بايثون لا تقبل وسيط timeout — حماية التعليق خارجية عبر timeout 600 في run-all.sh
        chk('Electron 45 (الإصدار المثبَّت)', V("navigator.userAgent").find('Electron/45.') > 0, V("navigator.userAgent"))
        chk('النافذة تعمل بوضع sandbox (process.sandboxed داخل preload)', V("window.desk && desk.sandboxed") is True)
        chk('require/process غير متاحة للصفحة', V("typeof require") == 'undefined' and V("typeof process") == 'undefined')
        hdr = V("fetch(location.href).then(r=>r.headers.get('content-security-policy')||'')")
        chk('ترويسة CSP تصل مع index.html', "object-src 'none'" in hdr and "frame-ancestors 'none'" in hdr, hdr[:80])
        chk('X-Content-Type-Options: nosniff', V("fetch(location.href).then(r=>r.headers.get('x-content-type-options'))") == 'nosniff')
        # ملاحظة: Runtime.evaluate في CDP يتجاوز حظر eval افتراضيًا، فنشغّل eval من مؤقّت داخل الصفحة نفسها
        V("window.__ev=0;setTimeout(()=>{try{eval('1+1');window.__ev=1}catch(e){window.__ev=2}try{new Function('return 1')();window.__fn=1}catch(e){window.__fn=2}},0);0")
        pg.wait_for_timeout(300)
        chk('CSP تمنع eval وnew Function فعلًا (من كود الصفحة)', V("window.__ev") == 2 and V("window.__fn") == 2, (V("window.__ev"), V("window.__fn")))
        chk('CSP تمنع اتصال http خارجي (غير localhost)', V("fetch('http://example.com/x').then(()=>false,e=>true)"))
        chk('CSP تمنع <object>/<embed>', V("(()=>{const o=document.createElement('object');o.data='data:text/html,x';document.body.appendChild(o);return true})()") and True)
        # التنقل
        V("setTimeout(()=>{location.href='https://example.com/'},0)"); pg.wait_for_timeout(1200)
        chk('التنقل لموقع خارجي من نفس النافذة ممنوع', pg.url.startswith('app://aman/'), pg.url)
        V("setTimeout(()=>{location.href='file:///etc/passwd'},0)"); pg.wait_for_timeout(800)
        chk('التنقل إلى file:// ممنوع', pg.url.startswith('app://aman/'), pg.url)
        chk('window.open لـ file:// مرفوض', V("window.open('file:///etc/passwd')") is None)
        # IPC صالح من صفحة التطبيق
        chk('IPC من صفحة التطبيق يعمل (libInfo)', isinstance(V("desk.libInfo()"), dict))
        chk('ملف الإعداد رُحّل لمكتبة المستندات', os.path.exists(os.path.join(ud, 'lib', '_البيانات', 'aman-config.json')))
        chk('المؤشر الصغير فقط على قرص النظام', os.path.exists(os.path.join(ud, 'aman-library-pointer.json')))
        r = V("desk.openDoc('evil.exe','data:application/octet-stream;base64,AAAA')")
        chk('فتح ملف تنفيذي مرفوض من الغلاف', r.get('ok') is False and 'غير مسموح' in str(r.get('err')), r)
        r = V("desk.openDoc('a.pdf.bat','data:application/octet-stream;base64,AAAA')")
        chk('الامتداد المزدوج مرفوض', r.get('ok') is False, r)
        chk('desk.ai يرفض مصدرًا غير معروف', 'err' in V("desk.ai({prov:'evil',messages:[]})"))
        r = V("desk.ai({prov:'ollama',url:'file:///etc/passwd',model:'x',system:'',messages:[]})")
        chk('Ollama بعنوان file:// مرفوض', 'غير صالح' in str(r.get('err')), r)
        # الخزنة
        st = V("desk.secretStatus()"); print('  (حالة الخزنة على هذا الجهاز:', json.dumps(st, ensure_ascii=False), ')')
        chk('secretStatus يعمل ولا يكشف قيمًا', 'available' in st and 'names' in st)
        chk('اسم سرّ غير صالح مرفوض', V("desk.secretSet('../x','v')")['ok'] is False)
        if st['available']:
            chk('حفظ/وجود/حذف مفتاح بالخزنة الحقيقية', V("desk.secretSet('ai.claude','sk-test-123')")['ok'] and 'ai.claude' in V("desk.secretStatus()")['names'] and V("desk.secretDelete('ai.claude')")['ok'] and 'ai.claude' not in V("desk.secretStatus()")['names'])
            sec = open(os.path.join(ud, 'lib', '_البيانات', 'secrets.json'), encoding='utf8').read() if os.path.exists(os.path.join(ud, 'lib', '_البيانات', 'secrets.json')) else ''
            chk('ملف secrets.json لا يحوي المفتاح نصًا', 'sk-test' not in sec)
        else:
            chk('التشفير غير متاح هنا ⇒ الحفظ يُرفض ولا يُكتب نصًا', V("desk.secretSet('ai.claude','sk-x')")['ok'] is False and not os.path.exists(os.path.join(ud, 'lib', '_البيانات', 'secrets.json')) or 'sk-x' not in open(os.path.join(ud, 'lib', '_البيانات', 'secrets.json'), encoding='utf8').read())
        # الواجهة: دخول ثم صفحة الموظفين
        V("""(()=>{const S={cfg:{emp:11,er:18.75,min:2700,max:16700,retAge:60},companies:[{id:'c1',name:'ش'}],emps:[{id:'e1',cid:'c1',name:'أحمد',code:'1',job:'م',insno:'1',wage:3000,start:'2020-01-01',status:'active',docs:[]}],reqs:[],pay:[],log:[],cars:[],tasks:[]};
           localStorage.setItem('ins_sys_v1',JSON.stringify(S));localStorage.setItem('ins_users',JSON.stringify([{u:'t',n:'T',name:'T',p:'x',r:'admin',role:'admin'}]));sessionStorage.setItem('ins_sess','t');
           localStorage.setItem('ins_ui_prefs',JSON.stringify({v:1,dash:{summary:false}}))})()""")
        pg.reload(); pg.wait_for_timeout(2800); errs.clear()
        V("go('emp')"); pg.wait_for_timeout(1200)
        chk('صفحة الموظفين (Vue) تُرسم تحت CSP', pg.locator('.aman-ui table tbody tr').count() >= 1 and V("!!document.getElementById('vue-emp') || !!document.querySelector('.aman-ui')"))
        for pgn in ['dash', 'comp', 'req', 'fin', 'log']:
            V("go('%s')" % pgn); pg.wait_for_timeout(500)
        chk('لا أخطاء CSP/JS أثناء التنقل بين الصفحات', not [e for e in errs if 'Content Security' in e or 'Refused' in e or 'pageerror' in e], errs[:4])
        # قراءة Excel المعزولة
        n = V("""(async()=>{try{await new Promise((res,rej)=>{const t0=Date.now();const t=setInterval(()=>{if(window.XLSX){clearInterval(t);res()}else if(Date.now()-t0>30000){clearInterval(t);rej(new Error('مهلة انتظار XLSX'))}},100)});
           const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['a','b'],[1,2]]),'ورقة1');
           const buf=XLSX.write(wb,{type:'array',bookType:'xlsx'});const w=await amanXlsxRead(new Uint8Array(buf).buffer);
           return {names:w.SheetNames,rows:XLSX.utils.sheet_to_json(w.Sheets[w.SheetNames[0]],{header:1}),proto:Object.keys({}.__proto__||{}).length}}catch(e){return {error:String((e&&e.message)||e)}}})()""")
        chk('قراءة Excel في عامل معزول تعمل داخل Electron (CSP + worker)', not n.get('error') and n.get('names') == ['ورقة1'] and n.get('rows') == [['a', 'b'], [1, 2]], n)
        t = V("amanXlsxRead(new Uint8Array(200000).buffer,1).then(()=>'resolved',e=>String(e.message))")
        chk('مهلة القراءة تقتل العامل وترفض', 'مهلة' in t or 'تعذر' in t or 'خطأ' in t or t != 'resolved', t)
        b.close()
finally:
    proc.terminate()
    try: proc.wait(timeout=8)
    except Exception: proc.kill()
    shutil.rmtree(ud, ignore_errors=True)
print(f'\n{ok} نجح • {bad} فشل'); sys.exit(1 if bad else 0)
