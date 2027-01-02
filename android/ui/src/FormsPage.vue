<script setup lang="ts">
// مكتبة النماذج: النماذج السبعة الأصلية كاملة (src/forms/form-lib-seed.js،
// تُحمَّل كسولاً)، استيراد Word/PDF/Excel مع حفظ الصور واللوجو والترويسات
// والجداول والتخطيط، كتابة في النموذج، اختيار الموظف يملأ خاناته
// (span.frm-f[data-f])، معاينة قبل الطباعة والطباعة من المعاينة فقط،
// والأصل ثابت والنسخة المعبأة تُحفظ باسم الموظف.
// البيانات في S.formLib / S.formCopies.
import { ref, computed, onMounted, nextTick } from 'vue';

const ver = ref(0);
const q = ref('');
const cat = ref('');
const editing = ref(null); // {id?, name, cat, html, empId, copyId?, kind?, dataUrl?}
const preview = ref(null); // {title, html, kind, dataUrl}
const bump = () => { ver.value++; };

function lib() {
  if (!Array.isArray(S.formLib)) S.formLib = [];
  if (!Array.isArray(S.formCopies)) S.formCopies = [];
  return S.formLib;
}
// ترقية النماذج السبعة المختصرة (seed0..seed6 من 15.11.52) إلى الأصول
// الكاملة مرة واحدة؛ النماذج التي أضافها المستخدم والنسخ لا تُمس.
function applySeed() {
  const seed = window.FORM_LIB_SEED;
  if (!Array.isArray(seed) || S.formLibSeedV >= 2) return;
  lib();
  seed.forEach(s => {
    const cur = S.formLib.find(f => f.id === s.id);
    if (cur) { cur.name = s.name; cur.cat = s.cat; cur.kind = 'text'; cur.html = s.html; delete cur.dataUrl; }
    else S.formLib.push({ id: s.id, name: s.name, cat: s.cat, kind: 'text', html: s.html });
  });
  S.formLibSeedV = 2; S.formLibSeeded = 1; save(); bump();
}
function loadSeed() {
  if (S.formLibSeedV >= 2) return;
  if (window.FORM_LIB_SEED) return applySeed();
  const sc = document.createElement('script');
  sc.src = 'src/forms/form-lib-seed.js';
  sc.onload = applySeed;
  sc.onerror = () => toast('تعذر تحميل النماذج الأصلية');
  document.head.appendChild(sc);
}
onMounted(loadSeed);

const cats = computed(() => { ver.value; return [...new Set(lib().map(f => f.cat).filter(Boolean))]; });
const rows = computed(() => { ver.value; return lib().filter(f => (!cat.value || f.cat === cat.value) && (!q.value || f.name.includes(q.value))); });
const copies = computed(() => { ver.value; lib(); return S.formCopies.slice().reverse(); });
const emps = computed(() => (S.emps || []).filter(e => !e.settlement && !e.archived).slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'ar')));

/* ===== ملء خانات الموظف ===== */
function fmtDate(iso) { const p = String(iso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : iso; }
function empVals(e) {
  const comp = (typeof cn === 'function' ? cn(e.cid) : '') || '';
  return {
    name: e.name || '', insno: e.insno || '', nid: e.nid || '', job: e.job || '',
    company: comp === '—' ? '' : comp, date: fmtDate(today()),
    address: [e.addr_b, e.addr_s, e.addr_v, e.addr_d, e.addr_g].filter(Boolean).join(' - ') || e.addr || '',
    phone: e.phone || ''
  };
}
function fillFields(root, emp) {
  if (!root) return;
  const vals = emp ? empVals(emp) : {};
  root.querySelectorAll('.frm-f').forEach(sp => {
    const v = vals[sp.dataset.f] || '';
    sp.textContent = v || sp.dataset.dots || '....................';
    sp.classList.toggle('frm-filled', !!v);
  });
}
function onEmpPick() {
  const emp = emps.value.find(x => x.id === editing.value.empId);
  fillFields(document.getElementById('form-editor'), emp || null);
  if (emp) toast('اتملت خانات ' + emp.name, 1);
}
function editorHtml(resetFields) {
  const el = document.getElementById('form-editor');
  if (!el) return editing.value.html || '';
  if (!resetFields) return el.innerHTML;
  const clone = el.cloneNode(true);
  fillFields(clone, null); // القالب يفضل فاضي: الخانات ترجع نقط
  return clone.innerHTML;
}

/* ===== المعاينة والطباعة منها فقط ===== */
const SHEET_CSS = [
  '.frm-sheet{direction:rtl;color:#111;background:#fff;font-family:Arial,Tahoma,sans-serif;white-space:pre-wrap;box-sizing:border-box}',
  '.frm-sheet p{margin:0}',
  '.frm-frame{border:1px solid #000;box-decoration-break:clone;-webkit-box-decoration-break:clone}',
  '.frm-frame-d{border:3px double #000}',
  '.frm-sheet table{border-collapse:collapse}',
  '.frm-pb{break-after:page;height:0}',
  'br.frm-pb{break-after:page}',
  '.frm-f{border-bottom:1px dotted #999}'
].join('\n');
function openPreview(title, html, kind, dataUrl) {
  preview.value = { title, html: html || '', kind: kind || 'text', dataUrl: dataUrl || '' };
}
function previewForm(f) { openPreview(f.name, f.html, f.kind, f.dataUrl); }
function previewCopy(c) { openPreview(c.name, c.html, c.kind, c.dataUrl); }
function previewEditor() { openPreview(editing.value.name || 'نموذج', editorHtml(false), 'text', ''); }
function printPreview() {
  const p = preview.value; if (!p) return;
  if (p.kind === 'pdf' && p.dataUrl) {
    const fr = document.getElementById('frm-pdf-frame');
    if (fr && fr.contentWindow) { fr.contentWindow.focus(); fr.contentWindow.print(); }
    else toast('المعاينة لسه بتحمل، استنى لحظة');
    return;
  }
  let printHtml = p.html;
  const hasHead = /frm-head/.test(p.html);
  if (hasHead) {
    // الترويسة تتكرر أعلى كل صفحة مطبوعة عبر thead (position:fixed يقع أسفل الصفحة في كروم)
    const parsed = new DOMParser().parseFromString(p.html, 'text/html');
    const headEl = parsed.querySelector('.frm-head');
    const sheetEl = parsed.querySelector('.frm-sheet');
    if (headEl && sheetEl) {
      const pad = (sheetEl.getAttribute('style') || '').match(/padding:\s*([^;]+)/);
      const parts = pad ? pad[1].trim().split(/\s+/) : [];
      headEl.setAttribute('style', 'padding:6pt ' + (parts[1] || '42pt') + ' 0 ' + (parts[3] || parts[1] || '42pt'));
      headEl.remove();
      printHtml = '<table style="border-collapse:collapse;width:100%"><thead><tr><td style="padding:0">'
        + headEl.outerHTML + '</td></tr></thead><tbody><tr><td style="padding:0">'
        + parsed.body.innerHTML + '</td></tr></tbody></table>';
    }
  }
  const css = '@page{size:A4;margin:6mm 6mm 12mm;'
    + (/frm-pageno/.test(p.html) ? '@bottom-right{content:"الصفحة " counter(page) " من " counter(pages);font-family:Arial;font-size:10pt}' : '') + '}'
    + 'body{margin:0}' + SHEET_CSS
    + (/frm-pb/.test(p.html) ? '' : '.frm-frame{min-height:calc(297mm - ' + (hasHead ? '42mm' : '18mm') + ')}')
    + '.frm-f{border-bottom:none;background:none!important}';
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;width:0;height:0;border:0';
  document.body.appendChild(f);
  const doc = f.contentWindow.document;
  doc.open();
  doc.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>' + esc(p.title) + '</title><style>' + css + '</style></head><body>' + printHtml + '</body></html>');
  doc.close();
  const imgs = [...doc.images];
  Promise.all(imgs.map(im => im.complete ? 1 : new Promise(r => { im.onload = im.onerror = r; }))).then(() => {
    f.contentWindow.focus(); f.contentWindow.print();
    setTimeout(() => f.remove(), 60000);
  });
}

/* ===== فتح/حفظ ===== */
function openWrite(f) {
  if (f.kind === 'pdf' && f.dataUrl) return previewForm(f);
  editing.value = { id: f.id, name: f.name, cat: f.cat || '', html: f.html || '<p></p>', empId: '', dataUrl: f.dataUrl, kind: f.kind };
}
function openNew() { editing.value = { id: '', name: '', cat: '', html: '<div class="frm-sheet" style="padding:36pt 42pt"><p></p></div>', empId: '' }; }
function openCopy(c) { editing.value = { id: c.formId, copyId: c.id, name: c.name, cat: c.cat || '', html: c.html, empId: c.empId || '' }; }
function saveTemplate() {
  const e = editing.value; if (!e.name.trim()) return toast('اكتب اسم النموذج');
  const html = editorHtml(true);
  if (e.id && lib().some(f => f.id === e.id)) Object.assign(lib().find(f => f.id === e.id), { name: e.name.trim(), cat: e.cat.trim(), html });
  else lib().push({ id: uid(), name: e.name.trim(), cat: e.cat.trim(), kind: 'text', html });
  save(); editing.value = null; bump(); toast('تم حفظ النموذج', 1);
}
function saveCopy(thenPreview) {
  const e = editing.value;
  const emp = emps.value.find(x => x.id === e.empId);
  if (!emp) return toast('اختر الموظف عشان النسخة تتحفظ باسمه وتتملا خاناته');
  const html = editorHtml(false);
  const name = (e.copyId ? e.name.replace(/ — .*$/, '') : e.name) + ' — ' + emp.name;
  if (e.copyId && S.formCopies.some(c => c.id === e.copyId)) Object.assign(S.formCopies.find(c => c.id === e.copyId), { html, name, empId: emp.id, empName: emp.name, date: today() });
  else S.formCopies.push({ id: uid(), formId: e.id, name, cat: e.cat, html, empId: emp.id, empName: emp.name, date: today() });
  save(); bump(); toast('اتحفظت النسخة باسم ' + emp.name + ' والأصل زي ما هو', 1);
  if (thenPreview) { openPreview(name, html, 'text', ''); editing.value = null; }
}
function delForm(f) { if (!confirm('حذف نموذج «' + f.name + '»؟')) return; S.formLib = lib().filter(x => x.id !== f.id); save(); bump(); }
function delCopy(c) { if (!confirm('حذف نسخة «' + c.name + '»؟')) return; S.formCopies = S.formCopies.filter(x => x.id !== c.id); save(); bump(); }
function fmt(cmd) { document.execCommand(cmd); document.getElementById('form-editor').focus(); }

/* ===== استيراد Word: صور/لوجو/ترويسات/جداول/تخطيط ===== */
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
async function unzipEntries(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('zip');
  const count = dv.getUint16(eocd + 10, true);
  let off = dv.getUint32(eocd + 16, true);
  const entries = {};
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(off, true) !== 0x02014b50) break;
    const method = dv.getUint16(off + 10, true);
    const csize = dv.getUint32(off + 20, true);
    const nlen = dv.getUint16(off + 28, true), elen = dv.getUint16(off + 30, true), clen = dv.getUint16(off + 32, true);
    const lho = dv.getUint32(off + 42, true);
    const name = new TextDecoder().decode(buf.slice(off + 46, off + 46 + nlen));
    entries[name] = { method, csize, lho };
    off += 46 + nlen + elen + clen;
  }
  async function read(name) {
    const e = entries[name]; if (!e) return null;
    const nlen = dv.getUint16(e.lho + 26, true), elen = dv.getUint16(e.lho + 28, true);
    const start = e.lho + 30 + nlen + elen;
    let data = buf.slice(start, start + e.csize);
    if (e.method === 8) {
      const ds = new DecompressionStream('deflate-raw');
      data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(ds)).arrayBuffer());
    }
    return data;
  }
  return { names: Object.keys(entries), read };
}
const xmlOf = bytes => new DOMParser().parseFromString(new TextDecoder().decode(bytes), 'text/xml');
const kids = (el, ns, tag) => el ? [...el.children].filter(c => c.namespaceURI === ns && c.localName === tag) : [];
const kid = (el, ns, tag) => kids(el, ns, tag)[0] || null;
const wval = el => el ? el.getAttributeNS(W, 'val') : null;
function relsMap(doc) {
  const m = {};
  if (doc) [...doc.getElementsByTagName('Relationship')].forEach(r => { m[r.getAttribute('Id')] = r.getAttribute('Target'); });
  return m;
}
function b64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(s);
}
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', bmp: 'image/bmp', webp: 'image/webp', svg: 'image/svg+xml' };

async function docxToHtml(file) {
  const zip = await unzipEntries(file);
  const docBytes = await zip.read('word/document.xml');
  if (!docBytes) throw new Error('docx');
  const doc = xmlOf(docBytes);
  const numBytes = await zip.read('word/numbering.xml');
  const numFmt = {}, counters = {};
  if (numBytes) {
    const nd = xmlOf(numBytes), abs = {};
    [...nd.getElementsByTagNameNS(W, 'abstractNum')].forEach(an => {
      kids(an, W, 'lvl').forEach(lv => {
        const lt = kid(lv, W, 'lvlText');
        abs[an.getAttributeNS(W, 'abstractNumId') + ':' + lv.getAttributeNS(W, 'ilvl')] = lt ? wval(lt) : '';
      });
    });
    [...nd.getElementsByTagNameNS(W, 'num')].forEach(nm => {
      const aid = wval(kid(nm, W, 'abstractNumId')), nid = nm.getAttributeNS(W, 'numId');
      Object.keys(abs).forEach(k => { if (k.split(':')[0] === aid) numFmt[nid + ':' + k.split(':')[1]] = abs[k]; });
    });
  }
  async function mediaFor(relsName) {
    const rb = await zip.read(relsName);
    const rels = relsMap(rb ? xmlOf(rb) : null), media = {};
    for (const rid of Object.keys(rels)) {
      const target = 'word/' + String(rels[rid]).replace(/^\.\.\//, '').replace(/^\//, '');
      if (!/^word\/media\//.test(target)) continue;
      const bytes = await zip.read(target);
      if (bytes) media[rid] = 'data:' + (MIME[target.split('.').pop().toLowerCase()] || 'image/png') + ';base64,' + b64(bytes);
    }
    return media;
  }
  function runHtml(r, media) {
    let out = '';
    [...r.getElementsByTagNameNS(A, 'blip')].forEach(bl => {
      const src = media[bl.getAttributeNS(R, 'embed')];
      if (!src) return;
      const ext = r.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing', 'extent')[0];
      const w = ext ? Math.round(+ext.getAttribute('cx') / 12700) : 80;
      const h = ext ? Math.round(+ext.getAttribute('cy') / 12700) : 60;
      const prst = r.getElementsByTagNameNS(A, 'prstGeom')[0];
      const round = prst && prst.getAttribute('prst') === 'ellipse' ? ';border-radius:50%' : '';
      out += '<img src="' + src + '" style="width:' + w + 'pt;height:' + h + 'pt;vertical-align:middle' + round + '" alt="">';
    });
    [...r.children].forEach(c => {
      if (c.namespaceURI !== W) return;
      if (c.localName === 'tab') out += '\t';
      else if (c.localName === 'br') out += wval(c) === 'page' || c.getAttributeNS(W, 'type') === 'page' ? '<br class="frm-pb">' : '<br>';
      else if (c.localName === 'lastRenderedPageBreak') { /* تجاهل */ }
    });
    const t = [...r.getElementsByTagNameNS(W, 't')].map(x => x.textContent).join('');
    if (!t) return out;
    const rpr = kid(r, W, 'rPr'), st = [];
    if (rpr) {
      const f = kid(rpr, W, 'rFonts');
      const fam = f && (f.getAttributeNS(W, 'cs') || f.getAttributeNS(W, 'ascii'));
      if (fam && fam !== 'inherit') st.push('font-family:' + fam + ',Arial,Tahoma,sans-serif');
      const sz = wval(kid(rpr, W, 'sz'));
      if (sz) st.push('font-size:' + (+sz / 2) + 'pt');
      if (kid(rpr, W, 'b') && wval(kid(rpr, W, 'b')) !== '0') st.push('font-weight:700');
      if (kid(rpr, W, 'i')) st.push('font-style:italic');
      if (kid(rpr, W, 'u') && wval(kid(rpr, W, 'u')) !== 'none') st.push('text-decoration:underline');
      const col = wval(kid(rpr, W, 'color'));
      if (col && col !== 'auto') st.push('color:#' + col);
      const hl = wval(kid(rpr, W, 'highlight'));
      if (hl && hl !== 'none') st.push('background:' + hl);
    }
    return out + (st.length ? '<span style="' + esc(st.join(';')) + '">' + esc(t) + '</span>' : esc(t));
  }
  function runs0(p) {
    const runs = [];
    [...p.children].forEach(c => {
      if (c.namespaceURI === W && c.localName === 'r') runs.push(c);
      else if (c.namespaceURI === W && c.localName === 'hyperlink') kids(c, W, 'r').forEach(r => runs.push(r));
    });
    return runs;
  }
  function paraHtml(p, media) {
    const ppr = kid(p, W, 'pPr');
    const jc = ppr ? wval(kid(ppr, W, 'jc')) : null;
    const align = jc === 'center' ? 'center' : jc === 'left' ? 'left' : jc === 'both' ? 'justify' : 'right';
    const st = ['text-align:' + align, 'margin:0'];
    if (ppr) {
      const sp = kid(ppr, W, 'spacing');
      if (sp) {
        const line = sp.getAttributeNS(W, 'line'), rule = sp.getAttributeNS(W, 'lineRule');
        if (line) st.push('line-height:' + (rule === 'atLeast' || rule === 'exact' ? (+line / 20) + 'pt' : (+line / 240 * 1.15).toFixed(2)));
        const before = sp.getAttributeNS(W, 'before'), after = sp.getAttributeNS(W, 'after');
        if (before) st.push('margin-top:' + (+before / 20) + 'pt');
        if (after) st.push('margin-bottom:' + (+after / 20) + 'pt');
      }
      const shd = kid(ppr, W, 'shd');
      if (shd && shd.getAttributeNS(W, 'fill') && shd.getAttributeNS(W, 'fill') !== 'auto') st.push('background:#' + shd.getAttributeNS(W, 'fill'));
      const bdr = runs0(p).some(r => r.getElementsByTagNameNS(A, 'blip').length) ? null : kid(ppr, W, 'pBdr');
      if (bdr) [...bdr.children].forEach(bd => {
        const v = wval(bd);
        if (v && v !== 'none' && v !== 'nil') st.push('border-' + bd.localName + ':' + (v === 'double' ? 'double' : 'solid') + ' ' + Math.max(0.5, (+(bd.getAttributeNS(W, 'sz') || 4)) / 8) + 'px #000');
      });
    }
    const runs = runs0(p);
    const hasImg = runs.some(r => r.getElementsByTagNameNS(A, 'blip').length);
    const hasText = runs.some(r => [...r.getElementsByTagNameNS(W, 't')].some(x => x.textContent.trim()));
    let inner;
    if (hasImg && hasText) {
      const img = runs.filter(r => r.getElementsByTagNameNS(A, 'blip').length).map(r => runHtml(r, media)).join('');
      const txt = runs.filter(r => !r.getElementsByTagNameNS(A, 'blip').length).map(r => runHtml(r, media)).join('');
      inner = '<span style="display:flex;justify-content:space-between;align-items:center;gap:12px"><span>' + txt + '</span><span>' + img + '</span></span>';
    } else {
      if (hasImg) st[0] = 'text-align:left';
      inner = runs.map(r => runHtml(r, media)).join('');
    }
    if (!inner.trim()) inner = '&nbsp;';
    const numPr = ppr ? kid(ppr, W, 'numPr') : null;
    if (numPr) {
      const ilvl = wval(kid(numPr, W, 'ilvl')) || '0', numId = wval(kid(numPr, W, 'numId'));
      const fmt = numFmt[numId + ':' + ilvl];
      if (fmt) {
        const key = numId + ':' + ilvl;
        counters[key] = (counters[key] || 0) + 1;
        let marker = fmt;
        for (let lv = 0; lv < 3; lv++) marker = marker.split('%' + (lv + 1)).join(String(counters[numId + ':' + lv] || (lv === 0 ? 1 : counters[key])));
        marker = marker.replace(/[\uf0b7\uf0a7]/g, '•');
        st.push('padding-right:30pt');
        inner = '<span style="display:inline-block;width:30pt;margin-right:-30pt">' + esc(marker) + '</span>' + inner;
      }
    }
    return '<p style="' + esc(st.join(';')) + '">' + inner + '</p>';
  }
  function blocksHtml(node, media) {
    let out = '';
    [...node.children].forEach(c => {
      if (c.namespaceURI !== W) return;
      if (c.localName === 'p') out += paraHtml(c, media);
      else if (c.localName === 'tbl') {
        const grid = kids(kid(c, W, 'tblGrid'), W, 'gridCol').map(g => +(g.getAttributeNS(W, 'w') || 0));
        const total = grid.reduce((a, b) => a + b, 0) || 1;
        const rows = kids(c, W, 'tr').map(tr => '<tr>' + kids(tr, W, 'tc').map((tc, i) => {
          const tcpr = kid(tc, W, 'tcPr');
          const tcw = tcpr ? kid(tcpr, W, 'tcW') : null;
          const w = tcw ? +(tcw.getAttributeNS(W, 'w') || 0) : (grid[i] || total / 2);
          const span = tcpr ? wval(kid(tcpr, W, 'gridSpan')) : null;
          const shd = tcpr ? kid(tcpr, W, 'shd') : null;
          let cst = 'border:1px solid #000;padding:4px 8px;vertical-align:top;width:' + (100 * w / total).toFixed(1) + '%';
          if (shd && shd.getAttributeNS(W, 'fill') && shd.getAttributeNS(W, 'fill') !== 'auto') cst += ';background:#' + shd.getAttributeNS(W, 'fill');
          return '<td' + (span && span !== '1' ? ' colspan="' + span + '"' : '') + ' style="' + cst + '">' + blocksHtml(tc, media) + '</td>';
        }).join('') + '</tr>').join('');
        const tblPr = kid(c, W, 'tblPr');
        const dir = tblPr && kid(tblPr, W, 'bidiVisual') ? 'rtl' : 'ltr';
        out += '<table style="border-collapse:collapse;width:100%;direction:' + dir + '"><tbody>' + rows + '</tbody></table>';
      }
    });
    return out;
  }
  const body = doc.getElementsByTagNameNS(W, 'body')[0];
  const sectPr = body ? kid(body, W, 'sectPr') : null;
  let head = '', frame = '', pad = 'padding:36pt 42pt';
  if (sectPr) {
    if (kid(sectPr, W, 'pgBorders')) frame = ' frm-frame';
    const mar = kid(sectPr, W, 'pgMar');
    if (mar) pad = 'padding:' + [mar.getAttributeNS(W, 'top'), mar.getAttributeNS(W, 'right'), mar.getAttributeNS(W, 'bottom'), mar.getAttributeNS(W, 'left')]
      .map(v => ((+(v || 720)) / 20) + 'pt').join(' ');
    const href = kids(sectPr, W, 'headerReference').find(h => (h.getAttributeNS(W, 'type') || 'default') === 'default');
    if (href) {
      const rels = relsMap(xmlOf(await zip.read('word/_rels/document.xml.rels') || new Uint8Array()));
      const target = 'word/' + String(rels[href.getAttributeNS(R, 'id')] || '').replace(/^\//, '');
      const hb = await zip.read(target);
      if (hb) {
        const hmedia = await mediaFor('word/_rels/' + target.split('/').pop() + '.rels');
        head = '<div class="frm-head">' + blocksHtml(xmlOf(hb).documentElement, hmedia) + '</div>';
      }
    }
  }
  const media = await mediaFor('word/_rels/document.xml.rels');
  if (sectPr && kids(sectPr, W, 'footerReference').length) frame += ' frm-pageno';
  return '<div class="frm-sheet' + frame + '" style="' + pad + '">' + head + blocksHtml(body, media) + '</div>';
}

async function onImport(ev) {
  const file = ev.target.files[0]; ev.target.value = '';
  if (!file) return;
  const name = file.name.replace(/\.[^.]+$/, '');
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  try {
    if (ext === 'docx') {
      const html = await docxToHtml(file);
      lib().push({ id: uid(), name, cat: '', kind: 'text', html });
    } else if (ext === 'pdf') {
      const dataUrl = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
      lib().push({ id: uid(), name, cat: '', kind: 'pdf', html: '', dataUrl });
    } else if (ext === 'xlsx' || ext === 'xls') {
      let html = '';
      if (window.XLSX) {
        const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
        html = '<div class="frm-sheet" style="padding:24pt">' + wb.SheetNames.map(sn =>
          '<p style="text-align:right;font-weight:700;margin:0 0 6pt">' + esc(sn) + '</p>' +
          XLSX.utils.sheet_to_html(wb.Sheets[sn], { editable: false })).join('<div class="frm-pb"></div>') + '</div>';
      }
      const dataUrl = html ? '' : await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
      lib().push({ id: uid(), name, cat: '', kind: 'excel', html, dataUrl });
    } else if (ext === 'doc') {
      return toast('الملف بصيغة Word القديمة (.doc) — افتحه في Word واحفظه .docx ثم استورده');
    } else {
      return toast('الصيغة دي مش مدعومة، استورد Word (.docx) أو PDF أو Excel');
    }
  } catch (e) {
    return toast('تعذر استيراد «' + name + '»: الملف مش سليم أو صيغته قديمة (.doc)');
  }
  save(); bump(); toast('تم استيراد «' + name + '»', 1);
}
defineExpose({ refresh: bump });
</script>

<template>
  <div class="card aman-ui noprint">
    <div class="emp-head">
      <h2>مكتبة النماذج</h2><span class="ef-sp"></span>
      <label class="btn sm" style="cursor:pointer">استيراد نموذج<input type="file" accept=".docx,.doc,.pdf,.xlsx,.xls" hidden @change="onImport" /></label>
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
          <button type="button" class="btn s sm" @click="previewForm(f)">معاينة وطباعة</button>
          <button type="button" class="btn s sm d" @click="delForm(f)">حذف</button>
        </div>
      </div>
      <p v-if="!rows.length" class="mut">لا توجد نماذج مطابقة.</p>
    </div>
    <h3 style="margin:20px 0 8px">النسخ المعبأة المحفوظة</h3>
    <div v-for="c in copies" :key="c.id" class="form-copy">
      <span style="flex:1"><b>{{ c.name }}</b> <small class="mut">{{ fmtDate(c.date) }}</small></span>
      <button type="button" class="btn s sm" @click="openCopy(c)">فتح</button>
      <button type="button" class="btn s sm" @click="previewCopy(c)">معاينة وطباعة</button>
      <button type="button" class="btn s sm d" @click="delCopy(c)">حذف</button>
    </div>
    <p v-if="!copies.length" class="mut">لسه مفيش نسخ معبأة محفوظة.</p>

    <div v-if="editing" class="ef-ov">
      <div class="ef-box" style="max-width:920px">
        <div class="ef-h"><b>{{ editing.name || 'نموذج جديد' }}</b><span class="ef-sp"></span>
          <button type="button" class="btn s sm" @click="editing = null">إغلاق</button></div>
        <div class="ef-b">
          <div class="tb">
            <input v-model="editing.name" placeholder="اسم النموذج" style="flex:2" />
            <input v-model="editing.cat" placeholder="التصنيف" style="flex:1" />
            <select v-model="editing.empId" style="flex:2" @change="onEmpPick"><option value="">اختر الموظف عشان خاناته تتملى</option>
              <option v-for="e in emps" :key="e.id" :value="e.id">{{ e.name }}</option></select>
          </div>
          <div class="tb">
            <button type="button" class="btn s sm" @click="fmt('bold')"><b>B</b></button>
            <button type="button" class="btn s sm" @click="fmt('underline')"><u>U</u></button>
            <button type="button" class="btn s sm" @click="fmt('justifyRight')">يمين</button>
            <button type="button" class="btn s sm" @click="fmt('justifyCenter')">وسط</button>
            <button type="button" class="btn s sm" @click="fmt('justifyLeft')">شمال</button>
          </div>
          <div id="form-editor" contenteditable="true" class="form-editor frm-edit" v-html="editing.html"></div>
        </div>
        <div class="ef-f2">
          <button type="button" class="btn sm" @click="saveCopy(true)">حفظ باسم الموظف ومعاينة</button>
          <button type="button" class="btn s sm" @click="saveCopy(false)">حفظ باسم الموظف</button>
          <button type="button" class="btn s sm" @click="previewEditor">معاينة قبل الطباعة</button>
          <button type="button" class="btn s sm" @click="saveTemplate">حفظ كقالب</button>
        </div>
      </div>
    </div>

    <div v-if="preview" class="ef-ov">
      <div class="ef-box" style="max-width:920px">
        <div class="ef-h"><b>معاينة: {{ preview.title }}</b><span class="ef-sp"></span>
          <button type="button" class="btn sm" @click="printPreview">طباعة</button>
          <button type="button" class="btn s sm" @click="preview = null">إغلاق</button></div>
        <div class="ef-b frm-prev-wrap">
          <iframe v-if="preview.kind === 'pdf' && preview.dataUrl" id="frm-pdf-frame" :src="preview.dataUrl" class="frm-pdf"></iframe>
          <div v-else class="frm-prev" v-html="preview.html"></div>
        </div>
      </div>
    </div>
  </div>
</template>

<style>
.frm-edit .frm-sheet, .frm-prev .frm-sheet { direction: rtl; color: #111; background: #fff; font-family: Arial, Tahoma, sans-serif; white-space: pre-wrap; box-sizing: border-box; }
.frm-edit .frm-sheet p, .frm-prev .frm-sheet p { margin: 0; }
.frm-edit .frm-frame, .frm-prev .frm-frame { border: 1px solid #000; }
.frm-edit .frm-frame-d, .frm-prev .frm-frame-d { border: 3px double #000; }
.frm-edit .frm-sheet table, .frm-prev .frm-sheet table { border-collapse: collapse; }
.frm-edit .frm-f, .frm-prev .frm-f { background: #fff3b0; border-bottom: 1px dotted #999; }
.frm-edit .frm-filled, .frm-prev .frm-filled { background: #d9f2d9; }
.frm-edit .frm-pb, .frm-prev .frm-pb { border-top: 2px dashed #bbb; margin: 14px 0; height: 0; }
.frm-prev-wrap { background: #888; }
.frm-prev { width: min(210mm, 100%); margin: 0 auto; box-shadow: 0 2px 14px #0008; }
.frm-pdf { width: 100%; height: 75vh; border: 0; background: #fff; }
</style>
