// Bilingual text core (pure TypeScript, usable from models, services and tests).
// Keys are the English source text; src/i18n/ar.ts maps every key to Modern Standard Arabic.
// TypeScript rejects a tr() key that has no Arabic entry, so nothing can ship untranslated.
import { AR } from './ar';

export type Language = 'en' | 'ar';
export type TrKey = keyof typeof AR;
export type TrParams = Record<string, string | number>;

let current: Language = 'en';
export function setLanguage(language: Language) { current = language; }
export function getLanguage(): Language { return current; }
export function isRTL(language: Language = current) { return language === 'ar'; }

// Unicode isolates keep inserted values (phone numbers, measurements, names) in their own
// direction inside Arabic sentences, e.g. "+971 50 000 0000" never reverses.
const FSI = '⁨', LRI = '⁦', PDI = '⁩';
/** Force left-to-right for numbers, units, phone numbers and codes inside Arabic text. */
export function ltr(value: string | number) { return current === 'ar' ? LRI + String(value) + PDI : String(value); }

export function tr(key: TrKey, params?: TrParams): string {
  const template: string = current === 'ar' ? AR[key] : key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.hasOwn(params, name) ? (current === 'ar' ? FSI + String(params[name]) + PDI : String(params[name])) : match);
}
/** Labels for stored values (categories, statuses). Unknown values are shown as stored. */
export function trValue(value: string): string {
  return current === 'ar' && Object.hasOwn(AR, value) ? AR[value as TrKey] : value;
}
