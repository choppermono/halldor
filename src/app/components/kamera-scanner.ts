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
import { BarcodeFormat, BrowserMultiFormatOneDReader, IScannerControls } from '@zxing/browser';
import { DecodeHintType } from '@zxing/library';

// Text fuer jeden Fehlerzustand des Scanners.
const fehlermeldungen: Record<string, string> = {
  unsicher:
    'Die Kamera ist hier gesperrt, weil diese Seite nicht über HTTPS geladen wurde. Öffne die HTTPS-Vorschau oder verwende das Eingabefeld.',
  erlaubnis:
    'Der Kamerazugriff wurde verweigert. Öffne das Schloss- oder Kamera-Symbol neben der Browseradresse, erlaube die Kamera und lade die Seite neu. Das Eingabefeld bleibt verfügbar.',
  keine_kamera:
    'Auf diesem Gerät ist keine Kamera verfügbar. Verwende stattdessen das Eingabefeld.',
  fehler:
    'Die Kamera konnte nicht gestartet werden. Verwende das Eingabefeld oder versuche es erneut.',
  zeitlimit:
    'Nach 15 Sekunden wurde kein Barcode erkannt. Du kannst erneut starten oder den Scanner abbrechen und den Code eintippen.',
};

// Der Kamera-Scanner: zeigt das Kamerabild und liest daraus einen Barcode.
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

  // viewChild holt das <video>-Element aus dem HTML.
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  // In welchem Zustand ist der Scanner gerade, z. B. sucht, erkannt oder ein Fehler?
  readonly zustand = signal('vorbereiten');
  readonly erkannterCode = signal('');

  private kameraStream?: MediaStream;
  private scannerSteuerung?: IScannerControls;
  private zeitgeber?: ReturnType<typeof setTimeout>;
  // Zaehlt jeden Start. So faellt auf, wenn ein alter Lauf zu spaet antwortet.
  private laufNummer = 0;

  readonly ecken = [1, 2, 3, 4];
  readonly kameraAktiv = computed(() => this.zustand() === 'sucht');
  readonly wiederholbar = computed(() =>
    ['abgebrochen', 'erlaubnis', 'keine_kamera', 'fehler'].includes(this.zustand()),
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
      this.erkannterCode.set(this.pruefcode());
      this.zustand.set('erkannt');
      this.erkannt.emit(this.pruefcode());
      return;
    }
    this.scannerStarten();
  }

  // Beim Verlassen der Seite die Kamera sicher ausschalten.
  ngOnDestroy() {
    ++this.laufNummer;
    this.ressourcenStoppen();
  }

  // Stoppt Scanner, Zeitgeber und Kamera. Sonst bliebe die Kamera weiter an.
  private ressourcenStoppen() {
    clearTimeout(this.zeitgeber);
    this.scannerSteuerung?.stop();
    this.scannerSteuerung = undefined;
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

  scannerAbbrechen() {
    ++this.laufNummer;
    this.ressourcenStoppen();
    this.zustand.set('abgebrochen');
  }

  // Startet den Scanner: Kamera anfragen, Bild anzeigen, Barcode suchen.
  async scannerStarten() {
    const dieseNummer = ++this.laufNummer;
    this.ressourcenStoppen();
    this.erkannterCode.set('');

    // Die Kamera funktioniert nur ueber HTTPS oder auf localhost.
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
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: { ideal: 'environment' } },
      });
      if (dieseNummer !== this.laufNummer) {
        stream.getTracks().forEach((spur) => spur.stop());
        return;
      }
      if (!stream.getVideoTracks().length) {
        stream.getTracks().forEach((spur) => spur.stop());
        this.zustand.set('keine_kamera');
        return;
      }

      this.kameraStream = stream;
      // Der Leser aus der Bibliothek zxing, nur fuer die Barcodes EAN-13 und EAN-8.
      const leser = new BrowserMultiFormatOneDReader(
        new Map([[DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8]]]),
      );
      this.zustand.set('sucht');
      // Prueft laufend das Kamerabild. Bei einem Treffer laeuft die Funktion unten.
      this.scannerSteuerung = await leser.decodeFromStream(
        stream,
        this.video().nativeElement,
        (ergebnis) => {
          if (!ergebnis || dieseNummer !== this.laufNummer || this.zustand() !== 'sucht') return;
          const format = ergebnis.getBarcodeFormat();
          if (format !== BarcodeFormat.EAN_13 && format !== BarcodeFormat.EAN_8) return;
          const code = ergebnis.getText();
          if (!/^\d{8}$|^\d{13}$/.test(code)) return;

          this.erkannterCode.set(code);
          this.zustand.set('erkannt');
          this.ressourcenStoppen();
          this.erkannt.emit(code);
        },
      );
      if (dieseNummer !== this.laufNummer) {
        this.scannerSteuerung?.stop();
        return;
      }
      // Nach 15 Sekunden ohne Treffer aufhoeren.
      this.zeitgeber = setTimeout(() => {
        if (dieseNummer !== this.laufNummer || this.zustand() !== 'sucht') return;
        this.zustand.set('zeitlimit');
        this.ressourcenStoppen();
      }, 15000);
    } catch (fehler) {
      if (dieseNummer !== this.laufNummer) return;
      this.ressourcenStoppen();
      this.zustand.set(this.fehlerEinordnen(fehler));
    }
  }

  // Setzt den Cursor ins Barcode-Feld.
  eingabefeldFokussieren() {
    document.querySelector<HTMLElement>('#barcode-eingabe')?.focus();
  }
}
