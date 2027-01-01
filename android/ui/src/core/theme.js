// مولَّد وقت البناء من design-assets/theme-tokens.css — لا تعدّله يدوياً.
// المولّد: packages/aman-ui/scripts/gen-theme.mjs (الموجة 3، الخطوة 0.1).
// المصدر الواحد لرموز التصميم: تغيير لون في theme-tokens.css يغيّر
// تهيئة PrimeVue هنا ومتغيرات CSS معاً (اختبار ذهبي W3-3).
import { definePreset } from '@primeuix/themes';
import Aura from '@primeuix/themes/aura';

// الرموز كما في theme-tokens.css (فاتح/داكن).
export const TOKENS = {
  "light": {
    "bg": "#edf1f7",
    "card": "#f8fafc",
    "tx": "#1d2130",
    "mut": "#5f6b80",
    "bd": "#d8dfea",
    "pri": "#0B2D5B",
    "pri2": "#F4B400",
    "ok": "#16a34a",
    "bad": "#dc2626",
    "warn": "#d97706",
    "info": "#0284c7",
    "side": "#1e1a29",
    "sidetx": "#c9c6d6"
  },
  "dark": {
    "bg": "#12101a",
    "card": "#1b1825",
    "tx": "#ecebf2",
    "mut": "#9996a8",
    "bd": "#2b2837",
    "side": "#0d0b13"
  }
};

// مقياس Plum العشري — الخانة 500 هي --pri دائماً.
export const Plum = definePreset(Aura, { semantic: { primary: {
  "50": "#f4f1f3",
  "100": "#e5dfe4",
  "200": "#cfc2cb",
  "300": "#b5a1b0",
  "400": "#967a8f",
  "500": "#0B2D5B",
  "600": "#63425b",
  "700": "#51364a",
  "800": "#3f2a3a",
  "900": "#2f202b",
  "950": "#20151d",
} } });
