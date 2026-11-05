// Die einzige Datei, die localStorage anfasst. localStorage ist ein kleiner Speicher
// im Browser: Die Daten bleiben nach dem Neuladen erhalten und liegen nur auf dem Geraet.
import { Dokument } from './typen';

// Unter diesem Namen liegen die Daten. Die Version zeigt, welche Datenform sie haben.
const speicherSchluessel = 'trackify';
const dokumentVersion = 1;

// Alle Status an einer Stelle. Sonst vergleichen die naechsten Pakete diese
// Zeichenketten von Hand, und ein Tippfehler wirft keinen Fehler: er faellt
// still in den Else-Zweig und sieht aus wie "alles in Ordnung".
export const Speicherstatus = Object.freeze({
  // Laden
  leer: 'leer',
  geladen: 'geladen',
  unbekannteVersion: 'unbekannte_version',
  kaputtesJson: 'kaputtes_json',
  fremderInhalt: 'fremder_inhalt',
  // Schreiben und Zuruecksetzen
  gespeichert: 'gespeichert',
  ungueltigesDokument: 'ungueltiges_dokument',
  veralteterStand: 'veralteter_stand',
  speicherVoll: 'speicher_voll',
  zurueckgesetzt: 'zurueckgesetzt',
  bestaetigungNoetig: 'bestaetigung_noetig',
  // beides
  nichtVerfuegbar: 'nicht_verfuegbar',
} as const);

export type SpeicherstatusWert = (typeof Speicherstatus)[keyof typeof Speicherstatus];

// Das Resultat beim Laden: der Status und das Dokument.
export interface Bestand {
  status: SpeicherstatusWert;
  dokument: Dokument;
  version?: number;
}

// Das Resultat beim Speichern: bei Erfolg mit Dokument, sonst nur der Status.
export type Schreibergebnis =
  | { status: typeof Speicherstatus.gespeichert; dokument: Dokument }
  | { status: Exclude<SpeicherstatusWert, 'gespeichert'>; revision?: number };

// So sehen die Daten aus, wenn noch nichts gespeichert wurde.
export function leeresDokumentErzeugen(): Dokument {
  // revision zaehlt jeden Schreibvorgang. Damit erkennt ein zweiter offener Tab,
  // dass er auf einem ueberholten Stand sitzt, statt ihn stillschweigend
  // zurueckzuschreiben.
  return {
    version: dokumentVersion,
    revision: 0,
    einstellungen: {},
    profil: null,
    tage: {},
    trainingseinheiten: [],
  };
}

// Prueft, ob ein Wert ein echtes Objekt ist. null und Listen zaehlen nicht.
function istObjekt(wert: unknown): wert is Record<string, unknown> {
  return wert !== null && typeof wert === 'object' && !Array.isArray(wert);
}

// Prueft, ob die Daten die richtige Form haben.
function dokumentStatus(dokument: unknown): SpeicherstatusWert {
  if (!istObjekt(dokument) || !Number.isInteger(dokument['version'])) {
    return Speicherstatus.fremderInhalt;
  }
  // Andere Versionen koennen eine andere Grundform haben.
  if (dokument['version'] !== dokumentVersion) return Speicherstatus.unbekannteVersion;
  if (
    !Number.isInteger(dokument['revision']) ||
    (dokument['revision'] as number) < 0 ||
    !(dokument['profil'] === null || istObjekt(dokument['profil'])) ||
    !istObjekt(dokument['einstellungen']) ||
    !istObjekt(dokument['tage']) ||
    !Array.isArray(dokument['trainingseinheiten'])
  ) {
    return Speicherstatus.fremderInhalt;
  }
  return Speicherstatus.geladen;
}

// Liest die Daten aus dem Browser. Bei einem Problem kommt kein Absturz, sondern ein Status.
export function dokumentLaden(): Bestand {
  let rohwert: string | null;
  try {
    // Schon der Zugriff auf localStorage kann bei blockierten Website-Daten werfen.
    rohwert = globalThis.localStorage.getItem(speicherSchluessel);
  } catch {
    return { status: Speicherstatus.nichtVerfuegbar, dokument: leeresDokumentErzeugen() };
  }
  if (rohwert === null) {
    return { status: Speicherstatus.leer, dokument: leeresDokumentErzeugen() };
  }

  let dokument;
  try {
    // localStorage speichert nur Text. JSON.parse macht daraus wieder ein Objekt.
    dokument = JSON.parse(rohwert);
  } catch {
    return { status: Speicherstatus.kaputtesJson, dokument: leeresDokumentErzeugen() };
  }

  const status = dokumentStatus(dokument);
  if (status === Speicherstatus.geladen) return { status, dokument };
  if (status === Speicherstatus.unbekannteVersion) {
    return { status, dokument: leeresDokumentErzeugen(), version: dokument.version };
  }
  return { status, dokument: leeresDokumentErzeugen() };
}

// Speichert die Daten im Browser, aber nur wenn sie gueltig und noch aktuell sind.
// Bei Erfolg kommt das geschriebene Dokument zurueck -- mit der neuen Revision.
// Der Aufrufer arbeitet ab dann mit diesem weiter, sonst weist ihn der naechste
// Schreibversuch als veralteten Stand ab.
export function dokumentSpeichern(dokument: Dokument): Schreibergebnis {
  let rohwert: string;
  try {
    if (dokumentStatus(dokument) !== Speicherstatus.geladen) {
      return { status: Speicherstatus.ungueltigesDokument };
    }
    rohwert = JSON.stringify(dokument);
    // Auch die tatsaechlich serialisierte Grundform muss spaeter wieder lesbar sein.
    if (dokumentStatus(JSON.parse(rohwert)) !== Speicherstatus.geladen) {
      return { status: Speicherstatus.ungueltigesDokument };
    }
  } catch {
    return { status: Speicherstatus.ungueltigesDokument };
  }

  // Den Bestand vor jedem Schreiben pruefen, auch ohne vorherigen Ladeaufruf.
  const bestand = dokumentLaden();
  if (bestand.status !== Speicherstatus.leer && bestand.status !== Speicherstatus.geladen) {
    return { status: bestand.status as Exclude<SpeicherstatusWert, 'gespeichert'> };
  }

  // Hat inzwischen jemand anders geschrieben -- ein zweiter Tab, ein zweites
  // Fenster -- dann steht dort eine hoehere Revision. Dieses Dokument wuerde
  // die fremde Aenderung ueberschreiben, ohne dass es jemand merkt.
  if (
    bestand.status === Speicherstatus.geladen &&
    bestand.dokument.revision !== dokument.revision
  ) {
    return { status: Speicherstatus.veralteterStand, revision: bestand.dokument.revision };
  }

  // Revision erhoehen und als Text speichern. Ist der Speicher voll, greift der catch-Teil.
  const zuSchreiben = { ...dokument, revision: dokument.revision + 1 };
  rohwert = JSON.stringify(zuSchreiben);

  try {
    globalThis.localStorage.setItem(speicherSchluessel, rohwert);
    return { status: Speicherstatus.gespeichert, dokument: zuSchreiben };
  } catch (fehler) {
    return {
      status:
        (fehler as Error)?.name === 'QuotaExceededError'
          ? Speicherstatus.speicherVoll
          : Speicherstatus.nichtVerfuegbar,
    };
  }
}

// Loescht alle Daten, aber nur mit ausdruecklicher Bestaetigung.
export function dokumentZuruecksetzen(bestaetigt = false) {
  // Ein automatischer Aufruf nach einem Ladefehler darf nichts loeschen.
  if (bestaetigt !== true) return { status: Speicherstatus.bestaetigungNoetig };
  try {
    globalThis.localStorage.removeItem(speicherSchluessel);
    return { status: Speicherstatus.zurueckgesetzt, dokument: leeresDokumentErzeugen() };
  } catch {
    return { status: Speicherstatus.nichtVerfuegbar };
  }
}
