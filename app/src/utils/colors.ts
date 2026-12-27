import type { ColorKey } from '../types/models';

export interface ColorThemeStyle {
  key: ColorKey;
  label: string;
  swatch: string;
  cardBg: string;
  cardBorder: string;
  badgeBg: string;
  accentText: string;
  ring: string;
}

export const COLOR_THEMES: Record<ColorKey, ColorThemeStyle> = {
  indigo: {
    key: 'indigo',
    label: 'インディゴ',
    swatch: 'bg-indigo-600',
    cardBg: 'bg-white hover:bg-indigo-50/70 active:bg-indigo-100',
    cardBorder: 'border-indigo-300 border-l-indigo-600',
    badgeBg: 'bg-indigo-100 text-indigo-800',
    accentText: 'text-indigo-700',
    ring: 'focus-visible:ring-indigo-500',
  },
  sky: {
    key: 'sky',
    label: 'スカイ',
    swatch: 'bg-sky-500',
    cardBg: 'bg-white hover:bg-sky-50/70 active:bg-sky-100',
    cardBorder: 'border-sky-300 border-l-sky-500',
    badgeBg: 'bg-sky-100 text-sky-800',
    accentText: 'text-sky-700',
    ring: 'focus-visible:ring-sky-500',
  },
  emerald: {
    key: 'emerald',
    label: 'エメラルド',
    swatch: 'bg-emerald-600',
    cardBg: 'bg-white hover:bg-emerald-50/70 active:bg-emerald-100',
    cardBorder: 'border-emerald-300 border-l-emerald-600',
    badgeBg: 'bg-emerald-100 text-emerald-800',
    accentText: 'text-emerald-700',
    ring: 'focus-visible:ring-emerald-500',
  },
  amber: {
    key: 'amber',
    label: 'アンバー',
    swatch: 'bg-amber-500',
    cardBg: 'bg-white hover:bg-amber-50/70 active:bg-amber-100',
    cardBorder: 'border-amber-300 border-l-amber-500',
    badgeBg: 'bg-amber-100 text-amber-900',
    accentText: 'text-amber-700',
    ring: 'focus-visible:ring-amber-500',
  },
  rose: {
    key: 'rose',
    label: 'ローズ',
    swatch: 'bg-rose-500',
    cardBg: 'bg-white hover:bg-rose-50/70 active:bg-rose-100',
    cardBorder: 'border-rose-300 border-l-rose-500',
    badgeBg: 'bg-rose-100 text-rose-800',
    accentText: 'text-rose-700',
    ring: 'focus-visible:ring-rose-500',
  },
  violet: {
    key: 'violet',
    label: 'バイオレット',
    swatch: 'bg-violet-600',
    cardBg: 'bg-white hover:bg-violet-50/70 active:bg-violet-100',
    cardBorder: 'border-violet-300 border-l-violet-600',
    badgeBg: 'bg-violet-100 text-violet-800',
    accentText: 'text-violet-700',
    ring: 'focus-visible:ring-violet-500',
  },
  teal: {
    key: 'teal',
    label: 'ティール',
    swatch: 'bg-teal-600',
    cardBg: 'bg-white hover:bg-teal-50/70 active:bg-teal-100',
    cardBorder: 'border-teal-300 border-l-teal-600',
    badgeBg: 'bg-teal-100 text-teal-800',
    accentText: 'text-teal-700',
    ring: 'focus-visible:ring-teal-500',
  },
  orange: {
    key: 'orange',
    label: 'オレンジ',
    swatch: 'bg-orange-500',
    cardBg: 'bg-white hover:bg-orange-50/70 active:bg-orange-100',
    cardBorder: 'border-orange-300 border-l-orange-500',
    badgeBg: 'bg-orange-100 text-orange-800',
    accentText: 'text-orange-700',
    ring: 'focus-visible:ring-orange-500',
  },
  slate: {
    key: 'slate',
    label: 'スレート',
    swatch: 'bg-slate-600',
    cardBg: 'bg-white hover:bg-slate-50 active:bg-slate-100',
    cardBorder: 'border-slate-300 border-l-slate-600',
    badgeBg: 'bg-slate-100 text-slate-800',
    accentText: 'text-slate-700',
    ring: 'focus-visible:ring-slate-500',
  },
};

export const COLOR_LIST: ColorThemeStyle[] = Object.values(COLOR_THEMES);
