// Kleine Helfer fuer die Anzeige: Zahlen und Daten formatieren.
import { REGELN } from './ernaehrung';

// Rundet Kalorien auf 50 kcal genau. Ist der Wert keine Zahl, kommt null zurueck.
export function kcalRunden(wert: unknown) {
  return Number.isFinite(wert)
    ? Math.round((wert as number) / REGELN.kcalRundung) * REGELN.kcalRundung
    : null;
}
// Zahl als Text im Schweizer Format. Keine Zahl ergibt den Text "unbekannt".
export function zahl(wert: unknown, stellen = 0) {
  return Number.isFinite(wert)
    ? (wert as number).toLocaleString('de-CH', { maximumFractionDigits: stellen })
    : 'unbekannt';
}
// Kalorien runden und als Text ausgeben.
export function kalorien(wert: unknown) {
  return zahl(kcalRunden(wert));
}
// Datum als Text wie "2026-11-05". So lassen sich Daten direkt mit < und > vergleichen.
export function lokalesDatum(datum = new Date()) {
  return `${datum.getFullYear()}-${String(datum.getMonth() + 1).padStart(2, '0')}-${String(datum.getDate()).padStart(2, '0')}`;
}
// Springt Tage vor oder zurueck. 12 Uhr, damit die Zeitumstellung nichts verschiebt.
export function tagVerschieben(datum: string, schritt: number) {
  const zeit = new Date(`${datum}T12:00:00`);
  zeit.setDate(zeit.getDate() + schritt);
  return lokalesDatum(zeit);
}
