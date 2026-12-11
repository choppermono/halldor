// Holt Produktdaten von Open Food Facts, einer freien Online-Datenbank fuer Lebensmittel.
// Man schickt einen Barcode und bekommt die Naehrwerte zurueck.
import { NAEHRWERTE, PRODUKT_GRENZEN, zahlOderUnbekannt } from './lebensmittel';
import { NaehrwertKey, Naehrwerte } from './typen';

// Nur diese Felder anfragen, damit die Antwort klein bleibt.
const felder =
  'code,product_name,product_name_de,brands,nutriments,serving_quantity,serving_quantity_unit,nutrition_data_per';
// API-Dokumentation: https://openfoodfacts.github.io/openfoodfacts-server/api/
const api = 'https://world.openfoodfacts.org';
// Technische Wartezeit (unbelegt), keine fachliche Konstante.
const zeitlimitMs = 12000;
// Pause vor dem zweiten Versuch, wenn der erste am Netz gescheitert ist.
const wiederholungMs = 800;
// Uebersetzt unsere Namen in die Feldnamen der API.
const zuordnung: Record<NaehrwertKey, string> = {
  kcal: 'energy-kcal_100g',
  proteinG: 'proteins_100g',
  fettG: 'fat_100g',
  kohlenhydrateG: 'carbohydrates_100g',
  zuckerG: 'sugars_100g',
  gesaettigtG: 'saturated-fat_100g',
  salzG: 'salt_100g',
};

// So sieht ein Produkt aus, nachdem die Antwort der API geprueft wurde.
export interface GeladenesProdukt {
  barcode: string | null;
  name: string;
  marke: string | null;
  pro100g: Naehrwerte;
  portionG: number | null;
  volumenbasis: boolean;
}

// Alles, was beim Abrufen schiefgehen kann.
type Abruffehler = {
  status:
    | 'zeitlimit'
    | 'netzfehler'
    | 'dienst_unverfuegbar'
    | 'abfragelimit'
    | 'http_fehler'
    | 'kein_json'
    | 'antwort_ungueltig';
  meldung: string;
};
type Abfrage = { status: 'ok'; daten: any } | Abruffehler;
type Abrufen = typeof globalThis.fetch;

export type ProduktAntwort =
  | { status: 'gefunden'; produkt: GeladenesProdukt }
  | { status: 'unbekannt'; produkt: null; meldung: string }
  | { status: 'barcode_ungueltig'; meldung: string }
  | Abruffehler;

// Die Antwort kommt von aussen und ist ein Wiki: Hier wird sie nicht geglaubt,
// sondern Feld fuer Feld geprueft. Darum bleibt «roh» bewusst ungetypt.
function produktUmwandeln(roh: any, barcode: string | null = null): GeladenesProdukt | null {
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return null;
  // Text kuerzen und Leerzeichen entfernen. Alles andere wird zu einem leeren Text.
  const text = (wert: unknown) =>
    typeof wert === 'string' ? wert.trim().slice(0, PRODUKT_GRENZEN.nameMax) : '';
  const naehrwerte = roh.nutriments && typeof roh.nutriments === 'object' ? roh.nutriments : {};
  // OFF nutzt *_100g auch fuer 100 ml. Ohne Dichte laesst sich ml nicht in g umrechnen.
  const volumenbasis = roh.nutrition_data_per === '100ml';
  const pro100g: Naehrwerte = Object.fromEntries(
    NAEHRWERTE.map((feld) => [
      feld.key,
      volumenbasis ? null : zahlOderUnbekannt(naehrwerte[zuordnung[feld.key]], feld.max),
    ]),
  );
  const portion = zahlOderUnbekannt(roh.serving_quantity, PRODUKT_GRENZEN.portionMax);
  const portionG =
    portion !== null &&
    portion >= PRODUKT_GRENZEN.mengeMin &&
    (!roh.serving_quantity_unit || roh.serving_quantity_unit === 'g') &&
    !volumenbasis
      ? portion
      : null;
  return {
    barcode:
      barcode ?? (typeof roh.code === 'string' && /^\d{8,14}$/.test(roh.code) ? roh.code : null),
    // Zuerst der deutsche Name, sonst der allgemeine, sonst ein Platzhalter.
    name: text(roh.product_name_de) || text(roh.product_name) || 'Produkt ohne Namen',
    marke: text(roh.brands) || null,
    pro100g,
    portionG,
    volumenbasis,
  };
}

// Schickt die Anfrage ins Internet und behandelt jeden moeglichen Fehler.
// async/await: Die Funktion wartet auf die Antwort, ohne die Seite zu blockieren.
async function abfragen(pfad: string, abrufen: Abrufen): Promise<Abfrage> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // Kommt nach 12 Sekunden keine Antwort, wird die Anfrage abgebrochen.
    const controller = new AbortController();
    const zeitlimit = new Promise<Abfrage>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve({
          status: 'zeitlimit',
          meldung: 'Die Abfrage dauert zu lange. Erneut versuchen oder von Hand erfassen.',
        });
      }, zeitlimitMs);
    });
    const anfrage = (async (): Promise<Abfrage> => {
      let antwort: Response | undefined;
      let letzterFehler: unknown;
      // Bis zu zwei Versuche: Auf dem iPhone (App auf dem Home-Bildschirm) schlaegt die erste
      // Anfrage nach dem Zurueckkommen von der Kamera oft fehl, weil iOS die App kurz pausiert hat.
      for (let versuch = 1; versuch <= 2 && !antwort; versuch++) {
        try {
          // Hier geht die Anfrage wirklich raus. await wartet auf die Antwort.
          antwort = await abrufen(`${api}${pfad}`, { signal: controller.signal });
        } catch (fehler) {
          letzterFehler = fehler;
          // Abgebrochen wegen Zeitlimit: kein zweiter Versuch, das Zeitlimit meldet sich selbst.
          if (controller.signal.aborted) break;
          if (versuch === 1) await new Promise((weiter) => setTimeout(weiter, wiederholungMs));
        }
      }
      if (!antwort) {
        // Technischen Grund anhaengen, damit man auf dem Handy sieht, was genau passiert ist.
        const grund = letzterFehler instanceof Error ? letzterFehler.message : String(letzterFehler);
        return {
          status: 'netzfehler',
          meldung: `Open Food Facts ist nicht erreichbar (${grund}). Der Verlauf bleibt bedienbar; von Hand erfassen ist weiterhin möglich.`,
        };
      }
      // HTTP-Statuscodes pruefen: 503 = Dienst nicht verfuegbar, 429 = zu viele Anfragen.
      if (antwort.status === 503)
        return {
          status: 'dienst_unverfuegbar',
          meldung: 'Open Food Facts ist vorübergehend nicht verfügbar (503). Erneut versuchen.',
        };
      if (antwort.status === 429)
        return {
          status: 'abfragelimit',
          meldung: 'Zu viele Abfragen. Bitte eine Minute warten und erneut versuchen.',
        };
      if (!antwort.ok && antwort.status !== 404)
        return {
          status: 'http_fehler',
          meldung: `Open Food Facts antwortet mit HTTP ${antwort.status}. Erneut versuchen.`,
        };
      let daten;
      try {
        // Die Antwort ist Text im JSON-Format und wird hier zum Objekt.
        daten = await antwort.json();
      } catch {
        return {
          status: 'kein_json',
          meldung: 'Die Antwort von Open Food Facts ist kein gültiges JSON. Erneut versuchen.',
        };
      }
      if (!daten || typeof daten !== 'object' || Array.isArray(daten))
        return {
          status: 'antwort_ungueltig',
          meldung: 'Die Antwort enthält keine lesbaren Produktdaten.',
        };
      return { status: 'ok', daten };
    })();
    // Was zuerst fertig ist, gewinnt: die Antwort oder das Zeitlimit.
    return await Promise.race([anfrage, zeitlimit]);
  } catch {
    return { status: 'netzfehler', meldung: 'Die Produktabfrage ist nicht verfügbar.' };
  } finally {
    clearTimeout(timer);
  }
}

// Die Funktion, die der Rest der App aufruft: Barcode rein, Produkt oder Fehler raus.
// fetch wird ueber den Parameter gereicht, damit es im Test ersetzbar bleibt.
export async function produktLaden(
  barcode: string,
  abrufen: Abrufen = (...argumente) => globalThis.fetch(...argumente),
): Promise<ProduktAntwort> {
  // Barcode zuerst pruefen: 8 bis 14 Ziffern. Erst dann lohnt sich die Anfrage.
  if (typeof barcode !== 'string' || !/^\d{8,14}$/.test(barcode))
    return {
      status: 'barcode_ungueltig',
      meldung: 'Der Barcode muss aus 8 bis 14 Ziffern bestehen.',
    };
  const antwort = await abfragen(`/api/v2/product/${barcode}.json?fields=${felder}`, abrufen);
  if (antwort.status !== 'ok') return antwort;
  // status 0 heisst bei Open Food Facts: Diesen Barcode kennen wir nicht.
  if (antwort.daten.status === 0)
    return {
      status: 'unbekannt',
      produkt: null,
      meldung: 'Produkt unbekannt — von Hand eintragen.',
    };
  // status 1 heisst: gefunden. Die Antwort wird geprueft und in unsere Form gebracht.
  const produkt = produktUmwandeln(antwort.daten.product, barcode);
  if (antwort.daten.status !== 1 || !produkt)
    return { status: 'antwort_ungueltig', meldung: 'Die Antwort enthält kein lesbares Produkt.' };
  return { status: 'gefunden', produkt };
}
