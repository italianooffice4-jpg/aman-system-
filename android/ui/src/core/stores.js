// مخازن Pinia لحالة الواجهة فقط (الموجة 3 §6.1) — لا بيانات هنا إطلاقاً؛
// البيانات في DataService. تُركَّب Pinia في main.js (مثيل واحد +
// setActivePinia) فيشارك المخزن بين تطبيق الصفحة والتطبيق العام.
// الجسر الحالي (bridge.js) يبقى طبقة توافق حتى تُستبدل الحافلات.
import { defineStore } from 'pinia';
import { loadUiState, saveUiState } from './ui-state.js';
import { getPrefs, listViews } from './prefs.js';

const persistUi = (s) => saveUiState({ v: 1, page: s.page, perPage: s.perPage, openModals: s.openModals });

export const useUiStore = defineStore('ui', {
  state: () => ({ ...loadUiState() }),
  actions: {
    setPage(page) {
      if (typeof page !== 'string' || !page) return;
      this.page = page;
      persistUi(this);
    },
    setPerPage(n) {
      if (![25, 50, 100].includes(+n)) return;
      this.perPage = +n;
      persistUi(this);
    },
    setModal(id, open) {
      if (typeof id !== 'string' || !id) return;
      const s = new Set(this.openModals);
      if (open) s.add(id);
      else s.delete(id);
      this.openModals = [...s].slice(0, 8);
      persistUi(this);
    },
  },
});

export const usePrefsStore = defineStore('prefs', {
  state: () => ({ prefs: getPrefs() }),
  actions: {
    refresh() {
      this.prefs = getPrefs();
    },
  },
});

export const useViewsStore = defineStore('views', {
  state: () => ({ page: '', views: [] }),
  actions: {
    refresh(page) {
      this.page = page || '';
      this.views = this.page ? listViews(this.page) : [];
    },
  },
});
