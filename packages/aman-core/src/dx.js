// دوال حساب لوحة التحكم — استخراج حرفي من desktop/src/merge/aman-v9.js
// (نفس الملف في android — متطابقان بايتاً) عند main 7f009ba9.
// G1: الادعاء القديم بأن window.a9.dx بلا مصدر كان خاطئاً؛ التعريف
// في aman-v9.js:170 ومحمَّل في desktop/index.html:926. هذا الملف
// مولَّد بـ scripts/extract-dx.mjs — لا تعدّله يدوياً؛ عدّل المصدر
// وأعد التوليد. المصنع createDx يربط التبعيات (S/calc/insIn/PY/
// fm/mny) كمتغيرات حرة في نطاقه بدلاً من العامة، فيبقى نص كل دالة
// مطابقاً للأصل — والاختبار الذهبي C-3 يتحقق من ذلك آلياً.
// ملاحظة: mlab وspark وغيرهما من دوال العرض (SVG/DOM) ليست هنا؛
// هنا الحساب فقط. fm/mny حرفياً من desktop/index.html:191.
export const fmDefault = (n) => Number(n || 0).toLocaleString('ar-EG', { maximumFractionDigits: 0 });
export const mnyDefault = (n) => fmDefault(n) + ' ج.م';
export { fmDefault as fm, mnyDefault as mny };

// أسماء دوال dx المصدَّرة أصلاً في window.a9.dx (aman-v9.js:170).
export const DX_EXPORTED = ['monN', 'moData', 'CHM', 'compact', 'niceStep', 'delta', 'mlabC', 'mlabL', 'series', 'dtxt', 'greet'];
// كل الدوال المستخرجة (بما فيها المساعِدات الداخلية).
export const DX_FUNCTIONS = ['N', 'pad', 'isoD', 'mon6', 'mlab', 'series', 'monN', 'mlabY', 'mlabL', 'monthKey', 'payMo', 'compact', 'niceStep', 'CHM', 'activeIn', 'moData', 'delta', 'mlabC', 'dFmt', 'dtxt', 'greet'];

// deps: { S, calc, insIn, PY?, fm?, mny? } — S محوِّل رقيق
// {emps, pay, cfg:{emp,er}} (من SQL عبر read-sql.js) أو S نفسه
// من JSON؛ وcalc دالة مربوطة بالقاعدة (e) => calcCore(e, rule).
export function createDx(deps) {
  const S = deps.S;
  const calc = deps.calc;
  const insIn = deps.insIn;
  const PY = deps.PY || (() => S.pay || []);
  // fm/mny داخل الدوال المستخرجة يشيران إلى هذين الاسمين المحليين.
  const fm = deps.fm || fmDefault;
  const mny = deps.mny || mnyDefault;
  const N=s=>String(s==null?'':s).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  const pad=n=>String(n).padStart(2,'0');
  const isoD=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
  const mon6=()=>{const o=[],n=new Date();for(let i=5;i>=0;i--){const x=new Date(n.getFullYear(),n.getMonth()-i,1);o.push(x.getFullYear()+'-'+pad(x.getMonth()+1))}return o};
  const mlab=mo=>new Date(mo+'-01T00:00:00').toLocaleDateString('ar-EG',{month:'short'});
  const series=()=>{const ms=mon6();return{ms,cnt:ms.map(mo=>S.emps.filter(e=>insIn(e,mo)).length),wage:ms.map(mo=>S.emps.filter(e=>insIn(e,mo)).reduce((a,e)=>a+calc(e,mo).w,0))}};
  const monN=n=>{const o=[],d=new Date();for(let i=n-1;i>=0;i--){const x=new Date(d.getFullYear(),d.getMonth()-i,1);o.push(x.getFullYear()+'-'+pad(x.getMonth()+1))}return o};
  const mlabY=mo=>new Date(mo+'-01T00:00:00').toLocaleDateString('ar-EG',{month:'short',year:'2-digit'});
  const mlabL=mo=>new Date(mo+'-01T00:00:00').toLocaleDateString('ar-EG',{month:'long',year:'numeric'});
  const monthKey=s=>String(s||'').slice(0,7);
  const payMo=m=>{m=N(m).trim();let x=m.match(/^(\d{4})[-\/](\d{1,2})$/);if(x)return x[1]+'-'+pad(+x[2]);x=m.match(/^(\d{1,2})[-\/](\d{4})$/);return x?x[2]+'-'+pad(+x[1]):m};
  const compact=(v,money)=>{const a=Math.abs(v),u=money?'':'';if(a>=1e6)return (v/1e6).toFixed(a>=1e7?0:1).replace(/\.0$/,'')+' مليون';if(a>=1e4)return (v/1e3).toFixed(0)+' ألف';if(a>=1e3)return (v/1e3).toFixed(1).replace(/\.0$/,'')+' ألف';return fm(v)};
  const niceStep=m=>{if(m<=0)return 1;const r=m/4,p=Math.pow(10,Math.floor(Math.log10(r))),f=r/p;return (f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*p};
  const CHM={cnt:{l:'عدد المؤمن عليهم',col:'#0d9488',money:0},wage:{l:'الأجور التأمينية',col:'#8b5cf6',money:1},tot:{l:'إجمالي التأمينات الشهرية',col:'#6366f1',money:1},pay:{l:'الخصومات الفعلية (كشوف المرتبات) مقابل المتوقع',col:'#f59e0b',money:1}};
  const activeIn=mo=>S.emps.filter(e=>insIn(e,mo));
  const moData=ms=>{return ms.map(mo=>{const l=activeIn(mo),w=l.reduce((s,e)=>s+calc(e,mo).w,0);
  const pd0=new Date(mo+'-01T00:00:00'),pm=new Date(pd0.getFullYear(),pd0.getMonth()-1,1),pmo=pm.getFullYear()+'-'+pad(pm.getMonth()+1);
  /* الموظف يُحسب مؤمَّناً حتى شهر انتهاء خدمته، فيظهر أثر الخروج في الشهر التالي */
  const hires=S.emps.filter(e=>monthKey(e.start)===mo),leaves=S.emps.filter(e=>e.status!='active'&&monthKey(e.end)===pmo);
  const pb=PY().filter(b=>payMo(b.month)===mo);
  return{mo,cnt:l.length,wage:w,tot:l.reduce((s,e)=>{const c=calc(e,mo);return s+c.a+c.b},0),hires,leaves,exp:l.reduce((s,e)=>s+calc(e,mo).a,0),act:pb.length?pb.reduce((s,b)=>s+b.rows.reduce((x,r)=>x+(+r.ded||0),0),0):null,hasPay:pb.length>0}})};
  const delta=(c,p,money)=>{if(p==null)return{t:'—',c:'mut'};const d=c-p;if(!d)return{t:'بدون تغيير',c:'mut'};const pc=p?Math.round(d/p*100):null;return{t:(d>0?'▲ +':'▼ −')+(money?compact(Math.abs(d),1):fm(Math.abs(d)))+(pc!=null?' ('+fm(Math.abs(pc))+'٪)':''),c:d>0?'up':'dn'}};
  const mlabC=(mo,i,n)=>{const d=new Date(mo+'-01T00:00:00'),m=d.toLocaleDateString('ar-EG',{month:'short'});return n>6?(i===0||d.getMonth()===0?m+' '+d.toLocaleDateString('ar-EG',{year:'2-digit'}):m):mlabY(mo)};
  const dFmt=(v,money)=>v==null?'—':money?mny(v):fm(v);
  const dtxt=(v,lbl)=>{if(v.length<2)return '';const d=v[v.length-1]-v[v.length-2];return d?(d>0?'▲ +':'▼ −')+fm(Math.abs(d))+' '+lbl:'بدون تغيير '+lbl};
  const greet=()=>{const h=new Date().getHours();return h<12?'صباح الخير':'مساء الخير'};
  return { N, pad, isoD, mon6, mlab, series, monN, mlabY, mlabL, monthKey, payMo, compact, niceStep, CHM, activeIn, moData, delta, mlabC, dFmt, dtxt, greet };
}
