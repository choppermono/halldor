import {
  AfterViewInit,
  Component,
  computed,
  ElementRef,
  input,
  OnDestroy,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { BarcodeDetector, DetectedBarcode, prepareZXingModule } from 'barcode-detector/ponyfill';

// Die Erkennung steckt in einer WebAssembly-Datei (zxing-wasm). Sie liegt in
// unserem eigenen Projekt unter /wasm/, damit keine Anfrage an einen fremden
// Server geht. angular.json kopiert sie beim Bauen aus node_modules dorthin.
prepareZXingModule({
  overrides: {
    locateFile: (pfad: string, praefix: string) =>
      pfad.endsWith('.wasm')
        ? new URL('wasm/zxing_reader.wasm', document.baseURI).href
        : praefix + pfad,
  },
});

// Der Leser: sucht nur nach den Barcodes auf Lebensmitteln (EAN-13 und EAN-8).
const leser = new BarcodeDetector({ formats: ['ean_13', 'ean_8'] });

// Pause zwischen zwei Kamerabildern. Technischer Wert, keine Fachregel.
const bildPauseMs = 120;
// Nach so langer Zeit ohne Treffer hoert der Live-Scan auf.
const zeitlimitMs = 15000;

// Text fuer jeden Fehlerzustand des Scanners.
const fehlermeldungen: Record<string, string> = {
  unsicher:
    'Die Live-Kamera ist hier gesperrt, weil diese Seite nicht über HTTPS geladen wurde. «Foto aufnehmen» funktioniert trotzdem, oder tippe den Code ins Eingabefeld.',
  erlaubnis:
    'Der Kamerazugriff wurde verweigert. Öffne das Schloss- oder Kamera-Symbol neben der Browseradresse, erlaube die Kamera und lade die Seite neu. «Foto aufnehmen» und das Eingabefeld bleiben verfügbar.',
  keine_kamera:
    'Auf diesem Gerät ist keine Live-Kamera verfügbar. Nimm ein Foto auf oder verwende das Eingabefeld.',
  fehler:
    'Die Kamera konnte nicht gestartet werden. Nimm ein Foto auf, verwende das Eingabefeld oder versuche es erneut.',
  zeitlimit:
    'Nach 15 Sekunden wurde kein Barcode erkannt. Starte erneut, nimm ein Foto auf oder tippe den Code ein.',
  foto_ohne_treffer:
    'Auf dem Foto wurde kein Barcode erkannt. Fotografiere den Barcode näher und gerade, oder tippe die Ziffern ein.',
  foto_fehler:
    'Das Foto konnte nicht gelesen werden. Versuche ein anderes Foto oder tippe die Ziffern ein.',
};

// Der Kamera-Scanner: zeigt das Kamerabild und liest daraus einen Barcode.
// Zweiter Weg: ein Foto mit der Kamera-App des Handys aufnehmen und das Foto lesen.
@Component({
  selector: 'app-kamera-scanner',
  templateUrl: './kamera-scanner.html',
  styles: ':host { display: contents; }',
})
export class KameraScanner implements AfterViewInit, OnDestroy {
  // input: Werte von der Eltern-Seite. output: meldet ihr einen erkannten Barcode.
  readonly abfrageStatus = input('bereit');
  readonly produktname = input('');
  readonly pruefzustand = input('');
  readonly pruefcode = input('');
  readonly erkannt = output<string>();

  // viewChild holt Elemente aus dem HTML: das <video> und das versteckte Foto-Feld.
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private readonly fotoEingabe = viewChild.required<ElementRef<HTMLInputElement>>('fotoEingabe');
  // In welchem Zustand ist der Scanner gerade, z. B. sucht, erkannt oder ein Fehler?
  readonly zustand = signal('vorbereiten');
  readonly erkannterCode = signal('');

  private kameraStream?: MediaStream;
  private zeitgeber?: ReturnType<typeof setTimeout>;
  // Zaehlt jeden Start. So faellt auf, wenn ein alter Lauf zu spaet antwortet.
  private laufNummer = 0;

  readonly ecken = [1, 2, 3, 4];
  readonly kameraAktiv = computed(() => this.zustand() === 'sucht');
  readonly fotoPruefung = computed(() => this.zustand() === 'foto_pruefen');
  readonly wiederholbar = computed(() =>
    [
      'abgebrochen',
      'erlaubnis',
      'keine_kamera',
      'fehler',
      'foto_wahl',
      'foto_ohne_treffer',
      'foto_fehler',
    ].includes(this.zustand()),
  );
  readonly fehlertext = computed(() => fehlermeldungen[this.zustand()] ?? '');
  // Dieser Text wird von Screenreadern vorgelesen.
  readonly liveMeldung = computed(() => {
    const code = this.erkannterCode();
    if (this.abfrageStatus() === 'treffer')
      return `Produkt gefunden: ${this.produktname()}. Erkannter Barcode: ${code}.`;
    if (this.abfrageStatus() === 'unbekannt')
      return `Produkt unbekannt. Open Food Facts kennt den Barcode ${code} nicht. Von Hand eintragen.`;
    if (this.zustand() === 'erkannt')
      return `Barcode ${code} erkannt. Produkt wird bei Open Food Facts gesucht.`;
    if (this.zustand() === 'sucht') return 'Kamera aktiv. Barcode in das Suchraster halten.';
    if (this.zustand() === 'foto_pruefen') return 'Foto wird nach einem Barcode durchsucht.';
    if (this.zustand() === 'abgebrochen')
      return 'Scanner abgebrochen. Der Barcode kann in das Eingabefeld eingetragen werden.';
    return this.fehlertext();
  });

  // Erst hier: Das <video>-Element muss existieren, und die Kamera-Erlaubnis
  // darf erst beim Oeffnen des Scanners erfragt werden.
  ngAfterViewInit() {
    if (this.pruefzustand()) {
      this.zustand.set(this.pruefzustand());
      return;
    }
    if (/^\d{8}$|^\d{13}$/.test(this.pruefcode())) {
      this.codeGefunden(this.pruefcode());
      return;
    }
    this.scannerStarten();
  }

  // Beim Verlassen der Seite die Kamera sicher ausschalten.
  ngOnDestroy() {
    ++this.laufNummer;
    this.ressourcenStoppen();
  }

  // Stoppt Zeitgeber und Kamera. Sonst bliebe die Kamera weiter an.
  private ressourcenStoppen() {
    clearTimeout(this.zeitgeber);
    this.kameraStream?.getTracks().forEach((spur) => spur.stop());
    this.kameraStream = undefined;
    const element = this.video().nativeElement;
    if (globalThis.MediaStream && element.srcObject instanceof MediaStream)
      element.srcObject.getTracks().forEach((spur) => spur.stop());
    element.srcObject = null;
  }

  // Uebersetzt Fehlernamen des Browsers in unsere Zustaende.
  private fehlerEinordnen(fehler: unknown) {
    const name = (fehler as Error)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'erlaubnis';
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'keine_kamera';
    return 'fehler';
  }

  // Nimmt aus den Treffern den ersten gueltigen Lebensmittel-Barcode.
  private gueltigerCode(treffer: DetectedBarcode[]) {
    const barcode = treffer.find(
      (eintrag) =>
        (eintrag.format === 'ean_13' || eintrag.format === 'ean_8') &&
        /^\d{8}$|^\d{13}$/.test(eintrag.rawValue),
    );
    return barcode?.rawValue ?? null;
  }

  // Ein Barcode wurde gefunden, egal ob live oder auf dem Foto: Kamera aus, Zahl melden.
  private codeGefunden(code: string) {
    this.ressourcenStoppen();
    this.erkannterCode.set(code);
    this.zustand.set('erkannt');
    this.erkannt.emit(code);
  }

  scannerAbbrechen() {
    ++this.laufNummer;
    this.ressourcenStoppen();
    this.zustand.set('abgebrochen');
  }

  // Startet den Live-Scan: Kamera anfragen, Bild anzeigen, Barcode suchen.
  async scannerStarten() {
    const dieseNummer = ++this.laufNummer;
    this.ressourcenStoppen();
    this.erkannterCode.set('');

    // Die Live-Kamera funktioniert nur ueber HTTPS oder auf localhost.
    if (!window.isSecureContext) {
      this.zustand.set('unsicher');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      this.zustand.set('keine_kamera');
      return;
    }

    this.zustand.set('vorbereiten');
    try {
      // Fragt nach der Kamera-Erlaubnis. environment heisst: moeglichst die hintere Kamera.
      // width/height: ein grosses Bild, damit die feinen Striche scharf genug sind.
      // ideal heisst "wenn moeglich"; kann die Kamera es nicht, nimmt sie das Beste.
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      if (dieseNummer !== this.laufNummer) {
        stream.getTracks().forEach((spur) => spur.stop());
        return;
      }
      const spur = stream.getVideoTracks()[0];
      if (!spur) {
        stream.getTracks().forEach((einzelspur) => einzelspur.stop());
        this.zustand.set('keine_kamera');
        return;
      }
      // Dauernd scharfstellen, wo der Browser das kann (vor allem Android).
      // Die Einstellung fehlt in den TypeScript-Typen, darum die Umwandlung.
      spur
        .applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] })
        .catch(() => undefined);

      this.kameraStream = stream;
      const video = this.video().nativeElement;
      video.srcObject = stream;
      await video.play();
      if (dieseNummer !== this.laufNummer) return;

      this.zustand.set('sucht');
      // Nach 15 Sekunden ohne Treffer aufhoeren.
      this.zeitgeber = setTimeout(() => {
        if (dieseNummer !== this.laufNummer || this.zustand() !== 'sucht') return;
        this.zustand.set('zeitlimit');
        this.ressourcenStoppen();
      }, zeitlimitMs);
      this.suchschleife(dieseNummer);
    } catch (fehler) {
      if (dieseNummer !== this.laufNummer) return;
      this.ressourcenStoppen();
      this.zustand.set(this.fehlerEinordnen(fehler));
    }
  }

  // Prueft immer wieder das aktuelle Kamerabild, bis ein Barcode gefunden ist
  // oder der Scanner gestoppt wurde.
  private async suchschleife(dieseNummer: number) {
    while (dieseNummer === this.laufNummer && this.zustand() === 'sucht') {
      const video = this.video().nativeElement;
      // readyState 2 oder mehr heisst: Das Video hat ein Bild, das man lesen kann.
      if (video.readyState >= 2) {
        try {
          const code = this.gueltigerCode(await leser.detect(video));
          if (dieseNummer !== this.laufNummer || this.zustand() !== 'sucht') return;
          if (code) {
            this.codeGefunden(code);
            return;
          }
        } catch {
          // Ein einzelnes Bild war nicht lesbar: einfach das naechste versuchen.
        }
      }
      await new Promise((weiter) => setTimeout(weiter, bildPauseMs));
    }
  }

  // Knopf "Foto aufnehmen": Live-Kamera anhalten und das versteckte Foto-Feld oeffnen.
  // Am Handy oeffnet das die Kamera-App, am Computer ein Fenster zur Bildauswahl.
  fotoWaehlen() {
    ++this.laufNummer;
    this.ressourcenStoppen();
    this.zustand.set('foto_wahl');
    const feld = this.fotoEingabe().nativeElement;
    // Leeren, damit dasselbe Foto ein zweites Mal gewaehlt werden kann.
    feld.value = '';
    feld.click();
  }

  // Ein Foto wurde aufgenommen oder ausgewaehlt: darin den Barcode suchen.
  async fotoGewaehlt(ereignis: Event) {
    const foto = (ereignis.target as HTMLInputElement).files?.[0];
    if (!foto) return;
    const dieseNummer = ++this.laufNummer;
    this.erkannterCode.set('');
    this.zustand.set('foto_pruefen');
    try {
      const code = this.gueltigerCode(await leser.detect(foto));
      if (dieseNummer !== this.laufNummer) return;
      if (code) this.codeGefunden(code);
      else this.zustand.set('foto_ohne_treffer');
    } catch {
      if (dieseNummer !== this.laufNummer) return;
      this.zustand.set('foto_fehler');
    }
  }

  // Setzt den Cursor ins Barcode-Feld.
  eingabefeldFokussieren() {
    document.querySelector<HTMLElement>('#barcode-eingabe')?.focus();
  }
}
