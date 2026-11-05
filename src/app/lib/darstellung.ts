import { REGELN } from './ernaehrung';

export function kcalRunden(wert: unknown) {
  return Number.isFinite(wert)
    ? Math.round((wert as number) / REGELN.kcalRundung) * REGELN.kcalRundung
    : null;
}
export function zahl(wert: unknown, stellen = 0) {
  return Number.isFinite(wert)
    ? (wert as number).toLocaleString('de-CH', { maximumFractionDigits: stellen })
    : 'unbekannt';
}
export function kalorien(wert: unknown) {
  return zahl(kcalRunden(wert));
}
export function lokalesDatum(datum = new Date()) {
  return `${datum.getFullYear()}-${String(datum.getMonth() + 1).padStart(2, '0')}-${String(datum.getDate()).padStart(2, '0')}`;
}
export function tagVerschieben(datum: string, schritt: number) {
  const zeit = new Date(`${datum}T12:00:00`);
  zeit.setDate(zeit.getDate() + schritt);
  return lokalesDatum(zeit);
}
