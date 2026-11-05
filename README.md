# Trackify (Angular)

Fitness-Webapp für das Modul **IPT 4.1 Webentwicklung II** am BBZW Luzern.
Dies ist die Barebones-Fassung (Scanner und Tracker) als Angular-Portierung des
Branches `barebones`. Training, Rang und die 3D-Effekte sind hier nicht enthalten.

## Starten

```bash
npm install
npm start
```

| Befehl           | Wirkung                       |
| ---------------- | ----------------------------- |
| `npm start`      | Entwicklungsserver            |
| `npm run build`  | Produktionsbuild nach `dist/` |
| `npm run format` | Prettier schreibt Formatierung |

> **Die Kamera braucht HTTPS.** Über `http://192.168.x.x` bleibt sie am Handy
> stumm. Das ist eine Browser-Sicherheitsregel und kein Fehler im Code.

## Technik

| Thema    | Lösung                                                              |
| -------- | ------------------------------------------------------------------- |
| Build    | Angular CLI                                                         |
| Sprache  | TypeScript im Strict-Modus, auch in den Templates                   |
| Zustand  | Signals, geteilt über Services (`providedIn: 'root'`)               |
| Routing  | `@angular/router`, eine Route pro Bildschirm                        |
| Formular | Template-driven mit `ngModel`, Browser-Validierung bleibt aktiv     |
| Daten    | `localStorage`, gekapselt in `lib/speicher.ts`: kein Konto, kein Server |
| API      | Open Food Facts über `fetch`, in `lib/openfoodfacts.ts`             |
| Barcode  | `@zxing/browser`, per `@defer` erst beim Scannen geladen            |

## Ordner

```
src/app/
  lib/         reine Funktionen ohne Angular: rechnen, formatieren, speichern
  services/    geteilter Zustand: ProfilService, TagebuchService
  components/  wiederverwendbare Bausteine
  views/       ein Bildschirm pro Datei, an eine Route gehängt
src/styles/    tokens.css
src/style.css  gemeinsames Design
```

Produktdaten stammen von [Open Food Facts](https://world.openfoodfacts.org) (ODbL).
