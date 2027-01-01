const { contextBridge, ipcRenderer } = require('electron');
// استرجاع تلقائي: لو بيانات البرنامج فارغة (مسحها المتصفح/إعادة تثبيت) ويوجد ملف نسخة في المكتبة، أعدها قبل تحميل الصفحة
try {
  const ls = window.localStorage;
  if (!ls.getItem('ins_sys_v1')) {
    const raw = ipcRenderer.sendSync('desk:loadDataSync');
    const m = raw ? (JSON.parse(raw).ls || {}) : {};
    Object.keys(m).forEach(k => { if (ls.getItem(k) == null) ls.setItem(k, m[k]); });
  }
} catch (e) {}

contextBridge.exposeInMainWorld('desk', {
  printers: () => ipcRenderer.invoke('desk:printers'),
  scanners: () => ipcRenderer.invoke('desk:scanners'),
  cfgGet: () => ipcRenderer.invoke('desk:cfgGet'),
  cfgSet: (p) => ipcRenderer.invoke('desk:cfgSet', p),
  libInfo: () => ipcRenderer.invoke('desk:libInfo'),
  libStats: () => ipcRenderer.invoke('desk:libStats'),
  libSave: (o) => ipcRenderer.invoke('desk:libSave', o),
  libGet: (id) => ipcRenderer.invoke('desk:libGet', id),
  libDelete: (id) => ipcRenderer.invoke('desk:libDelete', id),
  libOpenFolder: () => ipcRenderer.invoke('desk:libOpenFolder'),
  libChoose: () => ipcRenderer.invoke('desk:libChoose'),
  libSaveData: (j) => ipcRenderer.invoke('desk:libSaveData', j),
  libLoadData: () => ipcRenderer.invoke('desk:libLoadData'),
  libSnapshot: () => ipcRenderer.invoke('desk:libSnapshot'),
  refocus: () => ipcRenderer.invoke('desk:refocus'),
  titleBar: (o) => ipcRenderer.invoke('desk:titleBar', o),
  clipRead: () => ipcRenderer.invoke('desk:clipRead'),
  printHtml: (html, opts) => ipcRenderer.invoke('desk:printHtml', html, opts),
  pdf: (html, opts) => ipcRenderer.invoke('desk:pdf', html, opts),
  saveFile: (o) => ipcRenderer.invoke('desk:saveFile', o),
  dbStatus: () => ipcRenderer.invoke('desk:dbStatus'),
  dbSave: (o) => ipcRenderer.invoke('desk:dbSave', o),
  dbMigrate: (o) => ipcRenderer.invoke('desk:dbMigrate', o),
  dbVerify: (o) => ipcRenderer.invoke('desk:dbVerify', o),
  dbSearch: (q, n) => ipcRenderer.invoke('desk:dbSearch', q, n),
  dbBackupNow: () => ipcRenderer.invoke('desk:dbBackupNow'),
  dbSettings: (p) => ipcRenderer.invoke('desk:dbSettings', p),
  dbReadBackup: (n) => ipcRenderer.invoke('desk:dbReadBackup', n),
  dbExport: (o) => ipcRenderer.invoke('desk:dbExport', o),
  dbImportPick: () => ipcRenderer.invoke('desk:dbImportPick'),
  dbImportApply: (o) => ipcRenderer.invoke('desk:dbImportApply', o),
  // الموجة 2ب: ملف المرآة العلائقية (aman-relational.db) — قراءة/حفظ.
  readRelationalFile: () => ipcRenderer.invoke('desk:readRelationalFile'),
  saveRelationalFile: (o) => ipcRenderer.invoke('desk:saveRelationalFile', o),
  docsAudit: (ids) => ipcRenderer.invoke('desk:docsAudit', ids),
  openDoc: (name, data) => ipcRenderer.invoke('desk:openDoc', name, data),
  sandboxed: process.sandboxed,
  secretStatus: () => ipcRenderer.invoke('desk:secretStatus'),
  secretSet: (n, v) => ipcRenderer.invoke('desk:secretSet', n, v),
  secretDelete: (n) => ipcRenderer.invoke('desk:secretDelete', n),
  latestScan: (dir) => ipcRenderer.invoke('desk:latestScan', dir),
  scan: (opts) => ipcRenderer.invoke('desk:scan', opts),
  scanCancel: () => ipcRenderer.invoke('desk:scanCancel'),
  ocrLog: (m) => ipcRenderer.invoke('desk:ocrLog', m),
  scanWatchState: () => ipcRenderer.invoke('desk:scanWatchState'),
  scanWatchChoose: () => ipcRenderer.invoke('desk:scanWatchChoose'),
  scanWatchStop: () => ipcRenderer.invoke('desk:scanWatchStop'),
  scanWatchRead: (name) => ipcRenderer.invoke('desk:scanWatchRead', name),
  onScanFile: (cb) => ipcRenderer.on('desk:scanFile', (_e, f) => cb(f)),
  ai: (opts) => ipcRenderer.invoke('desk:ai', opts),
  // التحديث من GitHub
  updInfo: (o) => ipcRenderer.invoke('desk:updInfo', o || {}),
  updCheck: (o) => ipcRenderer.invoke('desk:updCheck', o || {}),
  updInstall: (o) => ipcRenderer.invoke('desk:updInstall', o),
  updOk: () => ipcRenderer.invoke('desk:updOk'),
  updFail: (reason, detail) => ipcRenderer.invoke('desk:updFail', reason, detail),
  updAck: () => ipcRenderer.invoke('desk:updAck'),
  updSkip: (v) => ipcRenderer.invoke('desk:updSkip', v),
  updAuto: (on) => ipcRenderer.invoke('desk:updAuto', on),
  onUpdAvail: (cb) => ipcRenderer.on('desk:updAvail', (_e, d) => cb(d)),
  onUpdProgress: (cb) => ipcRenderer.on('desk:updProgress', (_e, d) => cb(d))
});
