import { Speicherstatus, SpeicherstatusWert } from './speicher';

// Darf gespeichert werden? Nur wenn der Speicher leer oder sauber geladen ist.
export function speicherLesbar(status: SpeicherstatusWert) {
  return status === Speicherstatus.leer || status === Speicherstatus.geladen;
}
// Macht aus einem Speicherstatus einen verstaendlichen Text. Ist alles gut, bleibt er leer.
export function speicherhinweis(status: SpeicherstatusWert) {
  if (speicherLesbar(status) || status === Speicherstatus.gespeichert) return '';
  if (status === Speicherstatus.speicherVoll)
    return 'Der Gerätespeicher ist voll. Die Änderung wurde nicht gespeichert.';
  if (status === Speicherstatus.veralteterStand)
    return 'Ein anderer Tab hat Daten geändert. Lade die Seite neu und prüfe die Angaben vor dem erneuten Speichern.';
  if (status === Speicherstatus.nichtVerfuegbar)
    return 'Der Gerätespeicher ist nicht verfügbar. Die Änderung wurde nicht gespeichert.';
  return 'Gespeicherte Daten sind unlesbar oder haben eine unbekannte Version. Sie bleiben unverändert; neue Änderungen können nicht gespeichert werden.';
}
