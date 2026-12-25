/* ============================================================================
   Aman System v9 — طبقة الدمج (تُحمَّل بعد منطق النسخة 8.x وقبل init)
   تضيف إلى الواجهة الكاملة القديمة ما استُحدث في الإصدار الجديد:
   1) محلل الرقم القومي (14 رقماً) + معاينته أثناء إدخال/تعديل الموظف
   2) تعتيم الأرقام القومية والتأمينية (زر في الشريط العلوي) — قرار التصميم رقم 4
   3) لوحة تحكم بالتصميم المعتمد على بيانات النظام الفعلية
   4) بطاقة الموظف المنبثقة بتبويباتها وحسابات التأمينات
   5) مساعد أمان المحلي (بدون إنترنت): بحث بالاسم/الرقم القومي مع أسئلة استيضاح
   6) حافظة ملف الموظف A4 مع الشعار (الشعار يظهر فيها فقط، لا على الاستمارات الحكومية)
   7) عرض ثقة تصنيف المستند وشارة «بانتظار المراجعة» في تبويب المستندات (5-2)
   كل الدوال المضافة تحت window.a9 حتى لا تتعارض مع أسماء الكود القديم.
   ============================================================================ */
(function(){
'use strict';
const A=window.a9={};
/* علامة أمان الملونة (قوس كحلي + نقطة ذهبية) مضمَّنة base64 من
   src/assets/brand/mark/mark-color-transparent.png (256px) حتى تظهر
   في طباعة الحافظة بلا اعتماد على مسار ملف. لا تظهر على الاستمارات
   الرسمية (نموذج 1/2/6) أبداً. */
const LOGO_LOCKUP='data:image/png;base64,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'; // شعار أمان الكامل الأزرق (logo-color-transparent) مضمَّن للطباعة

/* ---------- أدوات ---------- */
const N=s=>String(s==null?'':s).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
const pad=n=>String(n).padStart(2,'0');
const isoD=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const RET_AGE=()=>(S.cfg&&+S.cfg.retAge)||60;
if(!P.eyeoff)P.eyeoff="<path d='M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24'/><path d='M1 1l22 22'/>";

/* ---------- 1) محلل الرقم القومي ---------- */
const GOV={'01':'القاهرة','02':'الإسكندرية','03':'بورسعيد','04':'السويس','11':'دمياط','12':'الدقهلية','13':'الشرقية','14':'القليوبية','15':'كفر الشيخ','16':'الغربية','17':'المنوفية','18':'البحيرة','19':'الإسماعيلية','21':'الجيزة','22':'بني سويف','23':'الفيوم','24':'المنيا','25':'أسيوط','26':'سوهاج','27':'قنا','28':'أسوان','29':'الأقصر','31':'البحر الأحمر','32':'الوادي الجديد','33':'مطروح','34':'شمال سيناء','35':'جنوب سيناء','88':'مولود خارج الجمهورية'};
const _nidRaw=function(raw){
  const id=N(raw).replace(/\D/g,'');
  if(id.length!==14)return{valid:false,error:'الرقم القومي يجب أن يكون 14 رقماً'};
  const c=id[0];if(c!=='2'&&c!=='3')return{valid:false,error:'رقم القرن غير صحيح (يجب أن يبدأ بـ 2 أو 3)'};
  const y=(c==='2'?1900:2000)+(+id.slice(1,3)),m=+id.slice(3,5),d=+id.slice(5,7);
  const b=new Date(y,m-1,d);
  if(b.getFullYear()!==y||b.getMonth()!==m-1||b.getDate()!==d)return{valid:false,error:'تاريخ الميلاد داخل الرقم غير صحيح'};
  const g=GOV[id.slice(7,9)];if(!g)return{valid:false,error:'كود المحافظة غير معروف'};
  const now=new Date();let age=now.getFullYear()-y;if(now.getMonth()<m-1||(now.getMonth()===m-1&&now.getDate()<d))age--;
  const ry=y+RET_AGE(),last=new Date(ry,m,0).getDate(),rd=new Date(ry,m-1,Math.min(d,last));
  const mleft=Math.round((rd-now)/(30.44*864e5));
  return{valid:true,id,birth:isoD(b),age,gov:g,male:(+id[12])%2===1,gender:(+id[12])%2===1?'ذكر':'أنثى',retire:isoD(rd),retired:rd<=now,monthsLeft:mleft};
};
/* الأداء (التنقل): تحليل الرقم القومي مرة واحدة لكل رقم لكل يوم —
   فكل تنقل كان يعيد تحليله مئات المرات (تنبيهات التقاعد + المطابقة
   + لوحة الجودة). المفتاح: الرقم + سن التقاعد + اليوم (العمر والأشهر
   المتبقية وحالة التقاعد تعتمد على اليوم). */
const _nidMemo=new Map();
A.nid=function(raw){
  const id=N(raw).replace(/\D/g,'');
  const _mk=id+'|'+RET_AGE()+'|'+isoD(new Date());
  const _hit=_nidMemo.get(_mk);if(_hit)return _hit;
  const out=_nidRaw(raw);
  if(_nidMemo.size>5000)_nidMemo.clear();
  _nidMemo.set(_mk,out);
  return out;
};
const nidLine=r=>r.valid?`✔ ${r.gender} · مواليد ${dmy(r.birth)} (${r.age} سنة) · ${r.gov} · سن المعاش ${dmy(r.retire)}`:'✖ '+r.error;

/* معاينة الرقم القومي أثناء إضافة/تعديل موظف */
const _form=form;
form=function(t,f,ok,w,nav){
  _form(t,f,ok,w,nav);
  try{
    const n=$('f_nid');if(!n||!f.some(x=>x.k==='nid'))return;
    const p=document.createElement('div');p.className='a9-np';n.parentNode.appendChild(p);
    const upd=()=>{const v=N(n.value).replace(/\D/g,'');if(!v){p.textContent='';p.classList.remove('bad');return}
      if(v.length<14){p.textContent='الرقم القومي: '+v.length+' من 14 رقماً';p.classList.remove('bad');return}
      const r=A.nid(v);p.textContent=nidLine(r);p.classList.toggle('bad',!r.valid)};
    n.addEventListener('input',upd);upd();
  }catch(e){}
};

/* ---------- 2) التعتيم ---------- */
A.masked=()=>{try{return localStorage.getItem('aman_mask')!=='0'}catch(e){return true}};
A.mv=v=>{v=String(v==null?'':v);return A.masked()&&v.length>4?'•••• '+v.slice(-4):v};
A.syncBtn=()=>{const b=$('mkb');if(b){b.innerHTML=ic(A.masked()?'eyeoff':'eye',18);b.title=A.masked()?'إظهار الأرقام القومية والتأمينية':'إخفاء الأرقام القومية والتأمينية'}};
A.toggleMask=()=>{try{localStorage.setItem('aman_mask',A.masked()?'0':'1')}catch(e){}A.syncBtn();
  const ec=document.querySelector('#modal.on .ec');if(ec&&ec.dataset.id)prof(ec.dataset.id);else go(cur)};
A.pass=()=>{
  try{document.querySelectorAll('#view table').forEach(tb=>{
    const hr=tb.rows[0];if(!hr)return;const idx=[];
    [...hr.cells].forEach((c,i)=>{const t=c.textContent;if(t.includes('الرقم القومي')||t.includes('الرقم التأميني'))idx.push(i)});
    if(!idx.length)return;
    for(let r=1;r<tb.rows.length;r++)idx.forEach(i=>{
      const td=tb.rows[r].cells[i];if(!td||td.children.length)return;
      const raw=td.dataset.v!==undefined?td.dataset.v:td.textContent.trim();if(!raw||raw==='—')return;
      td.dataset.v=raw;td.classList.add('a9n','mkc');td.title='اضغط لإظهار/إخفاء هذا الرقم فقط';
      td.dataset.m=A.masked()?'1':'0';td.textContent=td.dataset.m==='1'?A.mv(raw):raw;
      td.onclick=()=>{td.dataset.m=td.dataset.m==='1'?'0':'1';td.textContent=td.dataset.m==='1'?A.mv(td.dataset.v):td.dataset.v};
    });
  })}catch(e){}
};
const _go=go;go=function(v){_go(v);A.pass()};
const _rows=rows;rows=function(){_rows.apply(this,arguments);A.pass()};
(function addMaskBtn(){const th=$('thb');if(!th||$('mkb'))return;const b=document.createElement('button');b.className='ib';b.id='mkb';b.onclick=A.toggleMask;th.parentNode.insertBefore(b,th);A.syncBtn()})();

/* ---------- 3) لوحة التحكم ---------- */
const mon6=()=>{const o=[],n=new Date();for(let i=5;i>=0;i--){const x=new Date(n.getFullYear(),n.getMonth()-i,1);o.push(x.getFullYear()+'-'+pad(x.getMonth()+1))}return o};
const mlab=mo=>new Date(mo+'-01T00:00:00').toLocaleDateString('ar-EG',{month:'short'});
const series=()=>{const ms=mon6();return{ms,cnt:ms.map(mo=>S.emps.filter(e=>insIn(e,mo)).length),wage:ms.map(mo=>S.emps.filter(e=>insIn(e,mo)).reduce((a,e)=>a+calc(e,mo).w,0))}};
let gid=0;
function spark(v,col,h,big){
  /* المحور يبدأ من الصفر دائماً حتى لا يظهر الفرق الصغير كصعود/نزول حاد */
  const w=big?600:140,hh=h,id='g'+(++gid),mx=Math.max(...v,1),mn=0,rg=(mx-mn)||1,st=w/((v.length-1)||1);
  const pts=v.map((x,i)=>[i*st,(mx===mn)?hh*.55:hh-6-((x-mn)/rg)*(hh-16)]);
  let d='M'+pts[0][0]+','+pts[0][1];for(let i=1;i<pts.length;i++){const p=pts[i-1],q=pts[i],cx=(p[0]+q[0])/2;d+=' C'+cx+','+p[1]+' '+cx+','+q[1]+' '+q[0]+','+q[1]}
  return `<svg class='${big?'dv-area':'sp'}' viewBox='0 0 ${w} ${hh}' preserveAspectRatio='none'><defs><linearGradient id='${id}' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${col}' stop-opacity='.45'/><stop offset='1' stop-color='${col}' stop-opacity='0'/></linearGradient></defs><path d='${d} L${w},${hh} L0,${hh} Z' fill='url(#${id})'/><path d='${d}' fill='none' stroke='${col}' stroke-width='${big?3:2.2}' vector-effect='non-scaling-stroke' stroke-linecap='round'/></svg>`;
}

/* ---------- رسم بياني حقيقي: محور من الصفر + قيم + أسباب التغيّر ---------- */
const monN=n=>{const o=[],d=new Date();for(let i=n-1;i>=0;i--){const x=new Date(d.getFullYear(),d.getMonth()-i,1);o.push(x.getFullYear()+'-'+pad(x.getMonth()+1))}return o};
const mlabY=mo=>new Date(mo+'-01T00:00:00').toLocaleDateString('ar-EG',{month:'short',year:'2-digit'});
const mlabL=mo=>new Date(mo+'-01T00:00:00').toLocaleDateString('ar-EG',{month:'long',year:'numeric'});
const monthKey=s=>String(s||'').slice(0,7);
/* الشهر في كشوف المرتبات قد يكون YYYY-MM أو MM/YYYY */
const payMo=m=>{m=N(m).trim();let x=m.match(/^(\d{4})[-\/](\d{1,2})$/);if(x)return x[1]+'-'+pad(+x[2]);x=m.match(/^(\d{1,2})[-\/](\d{4})$/);return x?x[2]+'-'+pad(+x[1]):m};
const compact=(v,money)=>{const a=Math.abs(v),u=money?'':'';if(a>=1e6)return (v/1e6).toFixed(a>=1e7?0:1).replace(/\.0$/,'')+' مليون';if(a>=1e4)return (v/1e3).toFixed(0)+' ألف';if(a>=1e3)return (v/1e3).toFixed(1).replace(/\.0$/,'')+' ألف';return fm(v)};
const niceStep=m=>{if(m<=0)return 1;const r=m/4,p=Math.pow(10,Math.floor(Math.log10(r))),f=r/p;return (f<=1?1:f<=2?2:f<=2.5?2.5:f<=5?5:10)*p};
const CHM={cnt:{l:'عدد المؤمن عليهم',col:'#0d9488',money:0},wage:{l:'الأجور التأمينية',col:'#8b5cf6',money:1},tot:{l:'إجمالي التأمينات الشهرية',col:'#6366f1',money:1},pay:{l:'الخصومات الفعلية (كشوف المرتبات) مقابل المتوقع',col:'#f59e0b',money:1}};
A.chState={m:'wage',n:6,sel:''};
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
A.chart=function(metric,n){
  const st=A.chState;st.m=metric||st.m;st.n=n||st.n;const ms=monN(st.n),D=moData(ms);let M=st.m;
  const hasPay=D.some(x=>x.hasPay);if(M==='pay'&&!hasPay){st.m=M='wage'}
  const cf=CHM[M],noStart=S.emps.filter(e=>!e.start).length;
  const series=M==='pay'?[{k:'act',l:'المخصوم فعلياً (الكشوف)',col:'#f59e0b',dash:0},{k:'exp',l:'المتوقع حسب السجلات',col:'#8b5cf6',dash:1}]:[{k:M,l:cf.l,col:cf.col,dash:0}];
  const vals=series.flatMap(s=>D.map(x=>x[s.k])).filter(v=>v!=null);
  /* رسم مضغوط: ارتفاع صغير حتى لا يستحوذ على الشاشة الرئيسية */
  const W=680,H=190,L=46,R=14,T=16,B=26,iw=W-L-R,ih=H-T-B,mx=Math.max(...vals,0);
  const step=niceStep(mx),top=Math.max(step*Math.ceil(mx/step),step),ticks=[];for(let v=0;v<=top+1e-9;v+=step)ticks.push(v);
  const X=i=>L+(D.length>1?i*iw/(D.length-1):iw/2),Y=v=>T+ih-(v/top)*ih,band=D.length>1?iw/(D.length-1):iw;
  const gid2='cg'+(++gid);
  const grid=ticks.map(v=>`<line x1='${L}' x2='${W-R}' y1='${Y(v)}' y2='${Y(v)}' class='gl${v===0?' z':''}'/><text x='${L-8}' y='${Y(v)+3.5}' text-anchor='end' class=ax>${compact(v,cf.money)}</text>`).join('');
  const xl=D.map((x,i)=>`<text x='${X(i)}' y='${H-8}' text-anchor='middle' class=ax>${mlabC(x.mo,i,st.n)}</text>`).join('');
  const lines=series.map((s,si)=>{
    const pts=D.map((x,i)=>x[s.k]==null?null:[X(i),Y(x[s.k])]);
    let d='',pen=0,area='';
    pts.forEach(q=>{if(!q){pen=0;return}if(!pen)d+=' M'+q[0]+','+q[1];else{const pp=pts[pts.indexOf(q)-1]||q,cx=(pp[0]+q[0])/2;d+=' C'+cx+','+pp[1]+' '+cx+','+q[1]+' '+q[0]+','+q[1]}pen=1});
    const ok=pts.filter(Boolean);
    if(!s.dash&&ok.length>1)area=`<path d='${d} L${ok[ok.length-1][0]},${Y(0)} L${ok[0][0]},${Y(0)} Z' fill='url(#${gid2}${si})'/>`;
    const dots=D.map((x,i)=>{const v=x[s.k];if(v==null)return '';const last=i===D.length-1;
      return `<circle cx='${X(i)}' cy='${Y(v)}' r='${last?5:3}' fill='${last?s.col:'var(--card)'}' stroke='${s.col}' stroke-width='2'/>${last&&!s.dash?`<text x='${X(i)}' y='${Y(v)-10}' text-anchor='end' class=vl>${compact(v,cf.money)}</text>`:''}`}).join('');
    return `<defs><linearGradient id='${gid2}${si}' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='${s.col}' stop-opacity='.28'/><stop offset='1' stop-color='${s.col}' stop-opacity='0'/></linearGradient></defs>${area}<path d='${d}' fill='none' stroke='${s.col}' stroke-width='2.4' ${s.dash?"stroke-dasharray='6 5'":''} stroke-linejoin='round' stroke-linecap='round'/>${dots}`}).join('');
  /* شريط شفاف لكل شهر: الضغط عليه يفتح نافذة التفاصيل */
  const hits=D.map((x,i)=>`<rect class=hit x='${X(i)-band/2}' y='${T-6}' width='${band}' height='${ih+B+6}' onclick="a9.chSel('${x.mo}')"><title>${mlabL(x.mo)} — اضغط للتفاصيل</title></rect>`).join('');
  const tabs=Object.keys(CHM).filter(k=>k!=='pay'||hasPay).map(k=>`<button class='ctab${k===M?' on':''}' onclick="a9.chM('${k}')">${CHM[k].l.split(' (')[0]}</button>`).join('');
  const rng=[6,12].map(k=>`<button class='ctab${k===st.n?' on':''}' onclick="a9.chM(null,${k})">${k} شهر</button>`).join('');
  const legend=series.length>1?`<div class=clg>${series.map(s=>`<span><i style='background:${s.col}'></i>${s.l}</span>`).join('')}</div>`:'';
  return `<h4>${ic('trend',18)} ${cf.l} <small class=mut>· آخر ${fm(st.n)} شهر</small></h4><div class=ctabs><span class=cseg>${tabs}</span><span class=sp1></span><span class=cseg>${rng}</span></div>${legend}
<svg class=cht viewBox='0 0 ${W} ${H}' width='100%' role=img aria-label='${cf.l}'>${grid}${xl}${lines}${hits}</svg>
<div class=cfoot><span>اضغط على أي شهر لعرض التفاصيل وسبب التغيّر</span><button class='ctab' onclick=a9.chTable()>جدول الشهور</button></div>${noStart?`<div class=cnote><b class=up2>تنبيه: ${fm(noStart)} موظف بدون تاريخ التحاق ويُحسبون مؤمَّنين طوال المدة.</b></div>`:''}`;
};
A.chM=(m,n)=>{const e=$('a9ch');if(e)e.innerHTML=A.chart(m,n)};
/* نافذة منبثقة بتفاصيل شهر واحد */
A.chSel=A.chOpen=function(mo){
  const ms=monN(A.chState.n),D=moData(ms),i=D.findIndex(x=>x.mo===mo);if(i<0)return;
  const x=D[i],p=i?D[i-1]:null,dc=(k,money)=>{const d=delta(x[k],p?p[k]:null,money);return `<small class='${d.c}'>${d.t}</small>`};
  const kp=(l,v,k,money,col)=>`<div class=cmk style='--kc:${col}'><small>${l}</small><b>${dFmt(v,money)}</b>${dc(k,money)}</div>`;
  const row=(e,c)=>`<div class=cdi><span class='tag ${c}'>${c==='a'?'التحاق':'خروج'}</span> <b>${esc(e.name)}</b> <small>${esc(cn(e.cid))} · ${dmy(c==='a'?e.start:e.end)}</small></div>`;
  const mv=x.hires.length||x.leaves.length;
  const html=`<div class=cmh><div><h3 style='margin:0'>${mlabL(x.mo)}</h3><small class=mut>تفاصيل الشهر وسبب التغيّر عن الشهر السابق</small></div><button class='btn s sm' onclick=closeM()>إغلاق</button></div>
<div class=cmkp>${kp('المؤمن عليهم',x.cnt,'cnt',0,'#0d9488')}${kp('الأجور التأمينية',x.wage,'wage',1,'#8b5cf6')}${kp('إجمالي التأمينات',x.tot,'tot',1,'#6366f1')}${x.hasPay?`<div class=cmk style='--kc:#f59e0b'><small>المخصوم فعلياً / المتوقع</small><b>${mny(x.act)}</b><small>المتوقع ${mny(x.exp)}</small></div>`:''}</div>
<h5 class=cmt>سبب التغيّر</h5>
<div class=cml>${x.hires.map(e=>row(e,'a')).join('')}${x.leaves.map(e=>row(e,'r')).join('')}${mv?'':'<p class=mut style="margin:6px 0">لا توجد التحاقات أو خروج مؤثر في هذا الشهر؛ الأرقام مرحَّلة من الشهر السابق.</p>'}</div>
${x.leaves.length?'<small class=mut>من انتهت خدمته يُحتسب حتى نهاية شهر خروجه، ويظهر أثر خروجه في الشهر التالي.</small>':''}
<div class=cmn><button class='btn s' ${i?`onclick="a9.chOpen('${D[i-1].mo}')"`:'disabled'}>▶ الشهر السابق</button><button class='btn s' ${i<D.length-1?`onclick="a9.chOpen('${D[i+1].mo}')"`:'disabled'}>الشهر التالي ◀</button></div>`;
  openM(html,560);
};
/* جدول كل الشهور في نافذة منبثقة */
A.chTable=function(){
  const st=A.chState,ms=monN(st.n),D=moData(ms),M=st.m,cf=CHM[M],main=M==='pay'?'act':M;
  const rows=D.map((x,i)=>{const dl=delta(x[main],i?D[i-1][main]:null,cf.money);
    return `<tr onclick="a9.chOpen('${x.mo}')"><td>${mlabL(x.mo)}</td><td><b>${dFmt(x[main],cf.money)}</b></td><td class='${dl.c}'>${dl.t}</td><td>${x.hires.length?`<span class='tag a'>+${fm(x.hires.length)} التحاق</span> `:''}${x.leaves.length?`<span class='tag r'>−${fm(x.leaves.length)} خرجوا</span>`:''}${!x.hires.length&&!x.leaves.length?'<span class=mut>لا حركة</span>':''}</td></tr>`}).join('');
  openM(`<div class=cmh><div><h3 style='margin:0'>${cf.l.split(' (')[0]}</h3><small class=mut>آخر ${fm(st.n)} شهر — اضغط على صف لعرض تفاصيله</small></div><button class='btn s sm' onclick=closeM()>إغلاق</button></div><div class=tw style='max-height:60vh;overflow:auto'><table class=ctb><tr><th>الشهر</th><th>${cf.l.split(' (')[0]}</th><th>التغيّر</th><th>الحركة</th></tr>${rows}</table></div>`,640);
};
const dtxt=(v,lbl)=>{if(v.length<2)return '';const d=v[v.length-1]-v[v.length-2];return d?(d>0?'▲ +':'▼ −')+fm(Math.abs(d))+' '+lbl:'بدون تغيير '+lbl};
const greet=()=>{const h=new Date().getHours();return h<12?'صباح الخير':'مساء الخير'};
/* v14: تصدير دوال حساب اللوحة للواجهة الجديدة (Vue) — إضافة فقط، لا تغيير في السلوك */
A.dx={monN,moData,CHM,compact,niceStep,delta,mlabC,mlabL,series,dtxt,greet};
R.dash=()=>{
  const t=stats(),sr=series(),pend=Q().filter(q=>q.status==QS[0]),cm=isoD(new Date()).slice(0,7);
  const added=S.emps.filter(e=>e.status=='active'&&String(e.start||'').slice(0,7)==cm).length;
  const cp=S.cfg.emp+S.cfg.er,pc=t.n?Math.round(t.act/t.n*100):0;
  const up=TS().filter(x=>['late','today','soon'].includes(tst(x))).sort(tsort).slice(0,4);
  const name=(typeof CU!=='undefined'&&CU&&CU.name)?CU.name:'';
  const kp=(l,v,dl,col,body,m)=>`<div class=dvk style='--kc:${col}'><small>${l}</small><b data-n='${Math.round(v)}' ${m?'data-m=1':''}>${m?mny(v):fm(v)}</b><div class=dl>${dl||'&nbsp;'}</div>${body}</div>`;
  const cs=S.companies.map(c=>stats(c.id).act);
  return `<h2 class=dv-greet>${greet()}${name?'، '+esc(name):''}</h2><p class=dv-sub>نبض النظام في نظرة واحدة: الأرقام والطلبات والشغل المعلّق</p>
<div class=dv-kpis>
${kp('المؤمن عليهم',t.act,dtxt(sr.cnt,'عن الشهر الماضي')||(added?'+'+fm(added)+' هذا الشهر':''),'#0d9488',spark(sr.cnt,'#0d9488',46))}
${kp('الشركات',S.companies.length,fm(t.n)+' موظف إجمالاً','#34d399',(()=>{const mx=Math.max(1,...cs);return `<div class=cbars>${S.companies.slice(0,4).map((c,i)=>`<div title='${esc(c.name)}: ${fm(cs[i])} مؤمن عليه'><i style='width:${Math.round(cs[i]/mx*100)}%'></i><span>${esc(c.name)}</span><b>${fm(cs[i])}</b></div>`).join('')}</div>`})())}
${kp('طلبات قيد المراجعة',pend.length,Q().length?'من إجمالي '+fm(Q().length)+' طلب':'لا توجد طلبات','#7c3aed',`<div class=prog style='margin:16px 0 8px'><i style='width:${Q().length?Math.round(pend.length/Q().length*100):0}%'></i></div>`)}
${kp('إجمالي التأمينات الشهرية',t.t,(()=>{const w=sr.wage.map(x=>x*cp/100),d=w.length>1?w[w.length-1]-w[w.length-2]:0;return (d?(d>0?'▲ +':'▼ −')+mny(Math.abs(d))+' عن الشهر الماضي':'بدون تغيير عن الشهر الماضي')})(),'#8b5cf6',spark(sr.wage.map(x=>x*cp/100),'#8b5cf6',46),1)}
</div>
<div class=dv-quick><button onclick=editE()>+ موظف جديد</button><button onclick=editQ()>طلب دخول</button><button onclick=impP()>رفع كشف مرتبات</button><button onclick="nv('fin')">تقرير سريع</button></div>
<div class='dv-row dv-r2'>
<div class='dvp v dv-chart' id=a9ch>${A.chart(A.chState.m,A.chState.n)}</div>
<div class='dvp t'><h4>${ic('users',18)} توزيع المؤمن عليهم (${fm(t.n)} إجمالي)</h4><div class=dv-don><div class=donut style='background:conic-gradient(var(--pri2) 0 ${pc}%,var(--pri) ${pc}% 100%)'><span>${pc}%</span></div><div class=dv-leg><div><i style='background:var(--pri2)'></i>نشط ${fm(t.act)}</div><div><i style='background:var(--pri)'></i>مستقيل ${fm(t.res)}</div></div></div></div>
</div>
<div class='dv-row dv-r3 dv-row3'>
<div class='dvp t'><h4>${ic('clip',18)} طلبات بانتظار المراجعة (${fm(pend.length)})</h4>${pend.slice(0,4).map(r=>`<div class=it><span>${esc(r.name)}</span><button class='btn s sm' onclick="nv('req')">مراجعة</button></div>`).join('')||'<p class=mut>لا توجد طلبات معلّقة.</p>'}</div>
<div class='dvp dv-ops'><h4>${ic('history',18)} آخر العمليات</h4>${S.log.slice(0,4).map(l=>`<div class=op><b>${esc(l.a)}</b> ${esc(l.d)}<small>${new Date(l.t).toLocaleString('ar-EG')}</small></div>`).join('')||'<p class=mut>لا توجد عمليات بعد</p>'}</div>
<div class='dvp v dv-ai'><h4>${ic('search',18)} مساعد أمان — اسأل أو اطلب إجراء</h4>
<div class=chips>${['ملخص اليوم','طلبات الدخول','المقبلون على المعاش','إجمالي التأمينات'].map(x=>`<button class=chip onclick="a9.dashAsk('${x}')">${x}</button>`).join('')}</div>
<div class=am id=a9am></div><div class=row><input id=a9q placeholder='اسم موظف أو رقم قومي أو سؤال…' autocomplete=off onkeydown="if(event.key=='Enter')a9.dashAsk()"><button class='btn ibt' style='width:40px;height:40px' onclick=a9.dashAsk()>${ic('search',16)}</button></div></div>
</div>
<div class='dv-row dv-r3 dv-row3'><div class=dvp style='grid-column:1/-1'><h4>${ic('clock',18)} مهامي القادمة</h4>${up.map(tcard).join('')||'<p class=mut>لا توجد مهام قادمة.</p>'}</div></div>
<div class='card mt'><h3>${ic('layers',18)} موقف الشركات</h3>${compTable()}</div>`;
};

/* ---------- 5) مساعد أمان المحلي ---------- */
const _cl=chatLocal;
const STOP=/^(ملف|بطاقه|بطاقة|موظف|الموظف|الموظفه|موظفه|ابحث|عن|اعرض|افتح|رقم|كود|اظهر|فين|وين|هات|دور|علي|على|لو|سمحت)$/;
const empCard=e=>`<div class=ab><b>${esc(e.name)}</b><div class=mut>${esc(e.job||'—')} · ${esc(cn(e.cid))} · ${e.status=='active'?'مؤمن عليه':'مستقيل'}</div><div class=acts><button class='btn sm' onclick="prof('${e.id}')">فتح الملف</button><button class='btn s sm' onclick="a9.dossier('${e.id}')">حافظة A4</button><button class='btn s sm' onclick="docs('${e.id}')">المستندات</button></div></div>`;
const pickList=l=>`<div class=acts style='display:flex;flex-direction:column;gap:6px;margin-top:8px'>${l.slice(0,8).map(e=>`<button class='btn s sm' style='justify-content:flex-start' onclick="prof('${e.id}')">${ic('user',14)} ${esc(e.name)} — ${esc(cn(e.cid))} (${esc(e.code||'')})</button>`).join('')}</div>`;
A.assist=function(q){
  const raw=String(q||'').trim();if(!raw)return null;const dg=N(raw).replace(/\D/g,'');
  if(dg.length===14&&/^[\d\s\-.]+$/.test(N(raw))){
    const e=S.emps.find(x=>String(x.nid)===dg),r=A.nid(dg);
    if(e)return{text:'وجدت الموظف برقمه القومي:',html:empCard(e)};
    return{text:r.valid?'هذا الرقم القومي غير مسجل لدينا. '+nidLine(r):'تعذر قراءة الرقم: '+r.error,html:r.valid?`<div class=acts><button class='btn sm' onclick=editE()>تسجيل موظف جديد</button></div>`:''};
  }
  if(/معاش|تقاعد|بلوغ.*سن/.test(raw)){
    const l=S.emps.filter(e=>e.status=='active').map(e=>({e,r:A.nid(e.nid)})).filter(x=>x.r.valid&&x.r.monthsLeft<=12).sort((a,b)=>a.r.monthsLeft-b.r.monthsLeft);
    return l.length?{text:'المقبلون على سن المعاش (خلال 12 شهراً أو بلغوه):\n'+l.map(x=>'• '+x.e.name+' — '+dmy(x.r.retire)).join('\n'),html:pickList(l.map(x=>x.e))}:{text:'لا يوجد مؤمن عليه يبلغ سن المعاش خلال 12 شهراً.'};
  }
  if(/طلبات/.test(raw)&&/دخول|معلق|انتظار|قيد/.test(raw)){
    const p=Q().filter(x=>x.status==QS[0]);return p.length?{text:'طلبات الدخول قيد الانتظار ('+fm(p.length)+'):\n'+p.slice(0,8).map(x=>'• '+x.name).join('\n'),html:`<div class=acts><button class='btn sm' onclick="nv('req')">فتح طلبات الدخول</button></div>`}:{text:'لا توجد طلبات دخول معلّقة.'};
  }
  if(/اجمالي|إجمالي|اشتراك|حصه|حصة|تأمينات/.test(raw)&&/اجمالي|إجمالي|اشتراك|حصه|حصة|كم/.test(raw)){
    const t=stats();return{text:'إجمالي الأجور التأمينية: '+mny(t.w)+'\nحصة صاحب العمل ('+S.cfg.er+'%): '+m2(t.b)+'\nاستقطاع العامل ('+S.cfg.emp+'%): '+m2(t.a)+'\nإجمالي السداد الشهري: '+m2(t.t)};
  }
  if(/^(كم|عدد)/.test(raw)){
    const t=stats();
    if(/شرك/.test(raw))return{text:'عدد الشركات: '+fm(S.companies.length)};
    if(/مستقيل/.test(raw))return{text:'عدد المستقيلين: '+fm(t.res)};
    if(/موظف|مؤمن/.test(raw))return{text:'المؤمن عليهم حالياً: '+fm(t.act)+' من '+fm(t.n)+' موظف (المستقيلون '+fm(t.res)+').'};
  }
  const toks=nz(N(raw)).split(' ').filter(x=>x&&!STOP.test(x));
  if(!toks.length)return null;
  const cand=S.emps.filter(e=>{const h=hay(e);return toks.every(x=>h.includes(x))});
  const askish=/ملف|بطاق|موظف|ابحث|اعرض|افتح|فين|دور|هات/.test(raw);
  if(cand.length===1)return{text:'تم العثور على الموظف:',html:empCard(cand[0])};
  if(cand.length>1)return{text:'وجدت '+fm(cand.length)+' نتائج متقاربة. أيهم تقصد؟',html:pickList(cand)};
  return askish?{text:'لم أجد موظفاً بهذه البيانات. جرّب الاسم الأول والأخير، أو الكود، أو الرقم القومي.'}:null;
};
A.ask=function(q){
  if(/^(ذكرني|فكرني|ذكّرني|أضف|اضف|ضيف|سجل)\s/.test(q)){const t=_cl(q);return t===null?null:{text:t}}
  const a=A.assist(q);if(a)return a;
  const l=_cl(q);return l!==null?{text:l}:null;
};
A.cards=new Map();A.n=0;
chatLocal=function(q){
  const r=A.ask(q);if(!r)return null;
  if(r.html){const id=++A.n;A.cards.set(id,r.html);return r.text+'\u200bA9#'+id+'\u200b'}
  return r.text;
};
chatRender=function(){
  const m=$('chatmsg');if(!m)return;
  const w=`مرحبًا${CU?' '+CU.name.split(' ')[0]:''}! أنا مساعد أمان.\nاكتب لي مثلًا:\n• اسم موظف أو رقمه القومي\n• «المقبلون على المعاش» أو «طلبات الدخول» أو «إجمالي التأمينات»\n• «ذكرني بتجديد رخصة العربية بكرة الساعة 3 العصر»`;
  m.innerHTML=`<div class='cb a'>${esc(w)}</div>`+AIH.map((x,i)=>{let t=String(x.t||''),h='';t=t.replace(/\u200bA9#(\d+)\u200b/g,(_,n)=>{h=A.cards.get(+n)||'';return ''});
    return `<div class='cb ${x.r=='user'?'u':'a'}'>${esc(t)}${h}${x.tasks&&x.tasks.length?`<div style='margin-top:8px'><button class='btn sm' onclick=aiAdd(${i})>إضافة ${fm(x.tasks.length)} مهمة مقترحة</button></div>`:''}</div>`}).join('')+(aiBusy?`<div class='cb a'>جارٍ التفكير…</div>`:'');
  m.scrollTop=m.scrollHeight;
};
A.dashAsk=function(q){
  const i=$('a9q');q=String(q||(i?i.value:'')).trim();if(!q)return;if(i)i.value='';
  const box=$('a9am');if(!box)return;
  box.insertAdjacentHTML('beforeend',`<div class='ab u'>${esc(q)}</div>`);
  let r=null;try{r=(/ملخص/.test(q)&&!A.assist(q))?{text:brief()}:A.ask(q)}catch(e){}
  if(r){box.insertAdjacentHTML('beforeend',`<div class=ab>${esc(r.text).replace(/\n/g,'<br>')}${r.html||''}</div>`)}
  else{box.insertAdjacentHTML('beforeend',`<div class=ab>لم أفهم المطلوب محلياً. فتحت لك المحادثة الكاملة.</div>`);try{chatToggle();chatSend(q)}catch(e){}}
  box.scrollTop=box.scrollHeight;
};

/* ---------- 4) بطاقة الموظف ---------- */
const DOCKIND=[['عقد','عقد العمل المعتمد'],['بطاقة','صورة بطاقة الرقم القومي'],['ميلاد','شهادة الميلاد المميكنة'],['مؤهل','المؤهل الدراسي'],['111|كشف|طبي','تقرير الكشف الطبي'],['فيش|جنائي','صحيفة الحالة الجنائية'],['استمارة|التحاق','صورة استمارة (1) تأمينات']];
A.tab=function(b,p){const r=b.closest('.ec');r.querySelectorAll('.ec-tab').forEach(x=>x.classList.toggle('on',x===b));r.querySelectorAll('.ec-pane').forEach(x=>x.classList.toggle('on',x.dataset.p===p))};
prof=function(id){
  const e=S.emps.find(x=>x.id==id);if(!e)return;const r=calc(e),n=A.nid(e.nid),ev=[];
  if(e.reqIn)ev.push([e.reqInDate,'طلب التحاق رقم '+e.reqIn]);if(e.start)ev.push([e.start,'تاريخ الالتحاق']);
  if(e.reqOut)ev.push([e.reqOutDate,'طلب '+(e.rtype||'استقالة')+' رقم '+e.reqOut]);if(e.status=='resigned')ev.push([e.end,'انتهاء الخدمة: '+(e.rtype||'استقالة')]);
  S.log.filter(l=>l.eid==id).forEach(l=>ev.push([new Date(l.t).toISOString().slice(0,10),l.a]));ev.sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
  let fno='—';try{fno=fm(FNM().get(e.id))+' من '+fm(fnTot(e))+' في '+cn(e.cid)}catch(x){}
  let fnoN='';try{fnoN=FNM().get(e.id)||''}catch(x){}
  let cf='—';try{cf=(e.status=='resigned'?'خروج: ':'دخول: ')+(cfOf(e).st||'غير محدد')}catch(x){}
  const f=(l,v,mono)=>`<div><small>${l}</small><b class='${mono?'a9n':''}'>${esc(v==null||v===''?'—':v)}</b></div>`;
  const notes=[];
  if(+e.wage<S.cfg.min)notes.push('الأجر أقل من الحد الأدنى ('+mny(S.cfg.min)+') — يُحتسب التأمين على الحد الأدنى.');
  if(+e.wage>S.cfg.max)notes.push('الأجر أعلى من الحد الأقصى ('+mny(S.cfg.max)+') — يُحتسب التأمين على الحد الأقصى.');
  if(n.valid&&e.status=='active'&&n.retired)notes.push('بلغ سن المعاش ('+RET_AGE()+' سنة) بتاريخ '+dmy(n.retire)+'.');
  else if(n.valid&&e.status=='active'&&n.monthsLeft<=12)notes.push('يبلغ سن المعاش بتاريخ '+dmy(n.retire)+' (بعد نحو '+fm(Math.max(n.monthsLeft,0))+' شهر).');
  const dl=e.docs||[];
  openM(`<div class=ec data-id='${e.id}'>
<div class=ec-head><div class=av>${esc(fnoN||ini(e.name))}</div><div><h3>${esc(e.name)}</h3><span class=mut>${esc(e.job||'—')} · ${esc(cn(e.cid))}</span><br>${e.status=='active'?`<span class='tag a'>مؤمن عليه</span>`:`<span class='tag r'>${esc(e.rtype||'مستقيل')}</span>`}</div>
<div class=sp><button class='ib' onclick=a9.toggleMask() title='إظهار/إخفاء الأرقام'>${ic(A.masked()?'eyeoff':'eye',18)}</button><button class=ib onclick=closeM() title=إغلاق>${ic('x',18)}</button></div></div>
<div class=ec-tabs><button class='ec-tab on' onclick="a9.tab(this,'info')">البيانات</button><button class=ec-tab onclick="a9.tab(this,'ins')">التأمينات</button><button class=ec-tab onclick="a9.tab(this,'docs')">المستندات (${fm(dl.length)})</button><button class=ec-tab onclick="a9.tab(this,'log')">السجل</button></div>
<div class='ec-pane on' data-p=info><div class=ec-grid>${f('رقم الملف',fno)}${f('رسالة التأكيد',cf)}${f('الكود',e.code,1)}${f('الرقم التأميني',A.mv(e.insno),1)}${f('الرقم القومي',A.mv(e.nid),1)}${f('تاريخ الالتحاق',dmy(e.start))}${n.valid?f('تاريخ الميلاد والسن',dmy(n.birth)+' ('+n.age+' سنة)')+f('النوع · محافظة الميلاد',n.gender+' · '+n.gov):''}</div></div>
<div class=ec-pane data-p=ins><div class=ec-calc><div><small>الأجر الشهري</small><b>${mny(e.wage)}</b></div><div><small>الأجر التأميني المحتسب</small><b>${mny(r.w)}</b></div><div class=hl><small>خصم العامل (${S.cfg.emp}%)</small><b>${m2(r.a)}</b></div><div class=hl><small>حصة صاحب العمل (${S.cfg.er}%)</small><b>${m2(r.b)}</b></div><div style='grid-column:1/-1'><small>إجمالي السداد الشهري عن الموظف</small><b>${m2(r.a+r.b)}</b></div></div>${notes.map(x=>`<div class=ec-note>${esc(x)}</div>`).join('')}${n.valid?`<div class=ec-grid>${f('سن المعاش ('+RET_AGE()+' سنة)',dmy(n.retire))}${f('المتبقي',n.retired?'بلغ السن':fm(Math.max(n.monthsLeft,0))+' شهر')}</div>`:`<div class=ec-note>تعذر تحليل الرقم القومي: ${esc(n.error)}</div>`}</div>
<div class=ec-pane data-p=docs>${dl.map(d=>`<div class=ec-doc><span class='tag i'>${esc(d.kind||'مستند')}</span><span>${esc(d.name)}</span>${d.aiKindConf!=null?`<small class=mut>ثقة ${Math.round(d.aiKindConf*100)}٪</small>`:''}${d.aiReview?`<span class='tag r'>بانتظار المراجعة</span>`:''}${ab('eye','عرض',`vd('${e.id}','${d.id}')`)}</div>`).join('')||'<p class=mut>لا توجد مستندات</p>'}</div>
<div class=ec-pane data-p=log><div class=tl>${ev.map(x=>`<div><b>${esc(x[1])}</b><div class=mut>${fd(x[0])}</div></div>`).join('')||'<p class=mut>لا توجد أحداث</p>'}</div></div>
<div class=ec-foot><button class=btn onclick="closeM();editE('${e.id}')">${ic('edit',15)} تعديل</button><button class='btn s' onclick="closeM();docs('${e.id}')">${ic('pclip',15)} المستندات</button><button class='btn s' onclick="a9.dossier('${e.id}')">${ic('print',15)} حافظة الملف A4</button><button class='btn s' onclick=closeM()>إغلاق</button></div></div>`,780);
};


/* ---------- اختيار المستندات المودعة قبل طباعة الحافظة ---------- */
const sysHas=(e,k)=>(e.docs||[]).some(d=>new RegExp(k).test((d.kind||'')+' '+(d.name||'')));
/* on = ما علّم عليه المستخدم يدوياً؛ وإن لم يُعلَّم شيء يُؤخذ من المستندات المرفوعة بالنظام */
A.depItems=e=>{const dep=e.dep||{};return [...DOCKIND.map(([k,l])=>{const s=sysHas(e,k);return{k,l,sys:s,on:(k in dep)?!!dep[k]:s}}),...(e.depX||[]).map((x,i)=>({k:'x'+i,l:x.l,sys:false,on:!!x.on,x:1}))]};
A.depRead=e=>{const dep={};(e.depX||[]).forEach(x=>x.on=false);document.querySelectorAll('.dpl input[data-k]').forEach(c=>{const k=c.dataset.k;if(k[0]==='x'&&/^x\d+$/.test(k)){const x=(e.depX||[])[+k.slice(1)];if(x)x.on=c.checked}else dep[k]=c.checked});e.dep=dep};
A.dossier=function(id){
  const e=S.emps.find(x=>x.id==id);if(!e)return;const it=A.depItems(e);
  openM(`<h3>${ic('print',20)} حافظة ملف: ${esc(e.name)}</h3><p class=mut>علّم على المستندات المودعة فعلياً بالملف الورقي. ما رُفع بالنظام يُعلَّم تلقائياً ويمكنك تغييره، ويُحفظ اختيارك لهذا الموظف.</p>
<div class=dpl>${it.map(x=>`<label class=dpi><input type=checkbox data-k='${x.k}' ${x.on?'checked':''}><span>${esc(x.l)}</span>${x.sys?"<small class='tag a'>مرفوع بالنظام</small>":''}${x.x?`<a class=dpx title='حذف' onclick="a9.depDel('${id}',${+x.k.slice(1)})">✕</a>`:''}</label>`).join('')}</div>
<div class=dpa><input id=dpn placeholder='مستند آخر (مثال: شهادة خبرة، إقرار...)' onkeydown="if(event.key=='Enter')a9.depAdd('${id}')"><button class='btn s' onclick="a9.depAdd('${id}')">+ إضافة</button></div>
<div class=row><button class=btn onclick="a9.depGo('${id}')">${ic('print',15)} حفظ وطباعة</button><button class='btn s' onclick="a9.depGo('${id}',1)">حفظ فقط</button><button class='btn s' onclick="a9.depAll(1)">تحديد الكل</button><button class='btn s' onclick="a9.depAll(0)">إلغاء التحديد</button><button class='btn s' onclick=closeM()>إغلاق</button></div>`,540);
};
A.depAll=v=>document.querySelectorAll('.dpl input[data-k]').forEach(c=>c.checked=!!v);
A.depAdd=id=>{const e=S.emps.find(x=>x.id==id),i=$('dpn'),t=i?i.value.trim():'';if(!e||!t)return toast('اكتب اسم المستند أولاً');A.depRead(e);(e.depX=e.depX||[]).push({l:t,on:true});save();A.dossier(id)};
A.depDel=(id,i)=>{const e=S.emps.find(x=>x.id==id);if(!e)return;A.depRead(e);(e.depX||[]).splice(i,1);save();A.dossier(id)};
A.depGo=(id,noPrint)=>{const e=S.emps.find(x=>x.id==id);if(!e)return;A.depRead(e);save();lg('تحديث المستندات المودعة',e.name,e.id);
  if(noPrint){toast('تم حفظ المستندات المودعة',1);A.dossier(id);return}
  closeM();A.dossierPrint(id)};
/* أنواع المستندات في شاشة الرفع تطابق بيان الحافظة، مع زر الحافظة */
const _docs=docs;
docs=function(id){_docs(id);try{const s=$('dk');if(s)s.innerHTML=['التحاق','استقالة','عقد العمل','بطاقة الرقم القومي','شهادة الميلاد','المؤهل الدراسي','تقرير الكشف الطبي 111','صحيفة الحالة الجنائية (فيش)','أخرى'].map(x=>`<option>${x}</option>`).join('');
  const r=document.querySelector('#modal .mb .row');if(r){const b=document.createElement('button');b.className='btn s';b.type='button';b.innerHTML=ic('print',15)+' حافظة الملف A4';b.onclick=()=>A.dossier(id);r.insertBefore(b,r.lastElementChild)}}catch(x){}};
/* ---------- 6) حافظة ملف الموظف A4 ---------- */
A.dossierPrint=function(id){
  const e=S.emps.find(x=>x.id==id);if(!e)return;const c=S.companies.find(x=>x.id==e.cid)||{},r=calc(e),n=A.nid(e.nid);
  let fno='—';try{fno=String(FNM().get(e.id)).padStart(3,'0')}catch(x){}
  const dit=A.depItems(e),dn=dit.filter(x=>x.on).length;
  const chk=dit.map(x=>`<div class=ci><span class='bx'>${x.on?'✓':''}</span><span>${esc(x.l)}</span></div>`).join('');
  const long=s=>s?new Date(s+'T00:00:00').toLocaleDateString('ar-EG',{day:'numeric',month:'long',year:'numeric'}):'—';
  const row=(a,b,c2,d)=>`<tr><td class=l>${a}</td><td class=v>${b}</td>${c2?`<td class=l>${c2}</td><td class=v>${d}</td>`:''}</tr>`;
  const html=`<!DOCTYPE html><html lang=ar dir=rtl><head><meta charset=utf-8><title>حافظة ملف موظف — أمان</title><style>
@page{size:A4 portrait;margin:0}*{box-sizing:border-box;margin:0;padding:0}
body{font-family:'IBM Plex Sans Arabic',Cairo,'Segoe UI',Tahoma,sans-serif;color:#0f172a;direction:rtl}
.sheet{width:210mm;min-height:297mm;padding:14mm 16mm;display:flex;flex-direction:column}
.hd{display:flex;justify-content:space-between;align-items:center;border-bottom:2.5px solid #0B2D5B;padding-bottom:12px;margin-bottom:14px}
.br{display:flex;align-items:center}.br img{height:64px;width:auto;object-fit:contain;display:block}
.tt{text-align:center}.tt h2{font-size:19px;border:2px solid #0f172a;padding:4px 20px;border-radius:6px}.tt small{display:block;font-size:10.5px;color:#64748b;margin-top:4px}
.fb{display:inline-block;font-family:monospace;font-size:14px;font-weight:800;border:2px solid #0f172a;padding:3px 10px;border-radius:4px;direction:ltr}.cn{font-size:12.5px;font-weight:700;margin-top:4px}
.st{font-size:13px;font-weight:700;border-right:4px solid #0f172a;border-bottom:1px solid #cbd5e1;padding:4px 10px;margin:12px 0 7px}
table{width:100%;border-collapse:collapse;font-size:12px}td{padding:7px 10px;border:1px solid #cbd5e1}.l{width:22%;font-weight:600;color:#475569}.v{width:28%;font-weight:700}.m{font-family:monospace;letter-spacing:.4px;direction:ltr;text-align:right}
.ck{display:grid;grid-template-columns:1fr 1fr;gap:7px 14px;padding:9px 12px;border:1px solid #cbd5e1;border-radius:6px;font-size:12px}.ci{display:flex;align-items:center;gap:8px}
.bx{width:15px;height:15px;border:1.5px solid #0f172a;border-radius:3px;display:inline-grid;place-items:center;font-size:12px;font-weight:800;flex-shrink:0}
.ft{margin-top:auto;border-top:1.5px dashed #94a3b8;padding-top:12px}.sg{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;text-align:center}
.sb{border:1px solid #94a3b8;border-radius:6px;padding:8px;min-height:84px;display:flex;flex-direction:column;justify-content:space-between}.sb b{font-size:11.5px;color:#334155}.sb span{font-size:11px;color:#64748b;border-top:1px dotted #94a3b8;padding-top:4px}
.mf{display:flex;justify-content:space-between;font-size:10px;color:#64748b;margin-top:10px;padding-top:6px;border-top:1px solid #e2e8f0}
</style></head><body><div class=sheet>
<div class=hd><div class=br><img src='${LOGO_LOCKUP}' alt='أمان — AMAN SYSTEM — تأميناتك، في أمان'></div>
<div class=tt><h2>حافظة ملف الموظف</h2><small>الملف الورقي الرسمي للأرشيف والحفظ</small></div>
<div style='text-align:right'><span class=fb>FILE NO: #${esc(fno)}</span><div class=cn>${esc(c.name||'')}</div><small style='font-size:10.5px;color:#64748b'>كود المنشأة: ${esc(c.no||'—')}</small></div></div>
<div class=st>أولاً: البيانات الأساسية والشخصية للموظف</div>
<table><tr><td class=l>اسم الموظف:</td><td class=v colspan=3 style='font-size:13.5px'>${esc(e.name)}</td></tr>
${row('الرقم القومي (14 رقم):',`<span class=m>${esc(e.nid||'—')}</span>`,'تاريخ الميلاد والسن:',n.valid?long(n.birth)+' ('+n.age+' سنة)':'—')}
${row('المسمى الوظيفي:',esc(e.job||'—'),'الشركة:',esc(c.name||'—'))}
${row('تاريخ الالتحاق:',long(e.start),'كود الموظف الداخلي:',`<span class=m>${esc(e.code||'—')}</span>`)}</table>
<div class=st>ثانياً: البيانات التأمينية والاشتراكات</div>
<table>${row('الرقم التأميني:',`<span class=m>${esc(e.insno||'—')}</span>`,'الحالة:',e.status=='active'?'مؤمن عليه':esc(e.rtype||'مستقيل')+(e.end?' — '+long(e.end):''))}
${row('الأجر الشهري:',mny(e.wage),'الأجر التأميني المحتسب:',mny(r.w))}
${row('رقم طلب الالتحاق:',`<span class=m>${esc(e.reqIn||'—')}</span>`,'تاريخ طلب الالتحاق:',long(e.reqInDate))}
${row('حصة المنشأة ('+S.cfg.er+'%):',m2(r.b),'استقطاع العامل ('+S.cfg.emp+'%):',m2(r.a))}</table>
<div class=st>ثالثاً: بيان المستندات المودعة بالملف الورقي (✓ = مودع) — ${fm(dn)} من ${fm(dit.length)}</div><div class=ck>${chk}</div>
<div class=ft><div class=sg><div class=sb><b>مسؤول شؤون العاملين والتأمينات</b><span>الاسم والتوقيع: ..........................</span></div><div class=sb><b>خاتم المنشأة الرسمي</b><span>خاتم الشركة المعتمد</span></div><div class=sb><b>اعتماد الإدارة</b><span>التوقيع والتاريخ: ..........................</span></div></div>
<div class=mf><span>تمت الطباعة آلياً عبر: أمان · AMAN SYSTEM — تأميناتك، في أمان</span><span>تاريخ الطباعة: ${isoD(new Date())}</span></div></div></div></body></html>`;
  A.lastDossier=html;
  if(window.desk&&desk.printHtml){desk.printHtml(html,{duplex:false});return}
  const w=window.open('','_blank');if(!w)return toast('تعذر فتح نافذة الطباعة');w.document.write(html);w.document.close();setTimeout(()=>{try{w.print()}catch(x){}},500);
};
})();
