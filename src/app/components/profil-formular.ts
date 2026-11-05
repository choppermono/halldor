import {
  booleanAttribute,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { lokalesDatum } from '../lib/darstellung';
import { REGELN, zielBerechnen } from '../lib/ernaehrung';
import { Profil } from '../lib/typen';
import { ProfilService } from '../services/profil.service';
import { DatumFeld } from './datum-feld';
import { ZielHerleitung } from './ziel-herleitung';

// Das Formular fuer Koerperdaten und Ziel. Einrichtung und Profilseite nutzen es beide.
@Component({
  selector: 'app-profil-formular',
  imports: [FormsModule, DatumFeld, ZielHerleitung],
  templateUrl: './profil-formular.html',
  styles: ':host { display: contents; }',
})
export class ProfilFormular {
  // input: kommt von der Eltern-Seite. output: meldet ihr, dass gespeichert wurde.
  readonly onboarding = input(false, { transform: booleanAttribute });
  readonly gespeichert = output<void>();

  readonly dienst = inject(ProfilService);
  // Das Formular startet mit dem gespeicherten Stand und arbeitet danach an
  // seiner eigenen Kopie; gespeichert wird erst beim Absenden.
  private readonly bestehend = this.dienst.profil();

  readonly regeln = REGELN;
  readonly grenzen = REGELN.grenzen;
  readonly heute = lokalesDatum();
  readonly aktivitaetTexte = [
    'Überwiegend sitzend',
    'Leicht aktiv im Alltag',
    'Regelmässig aktiv',
    'Sehr aktiv im Alltag',
    'Körperlich sehr anstrengender Alltag',
  ];

  // Ein Signal pro Feld. ?? heisst: Ohne gespeicherten Wert gilt der Standard rechts davon.
  readonly geschlecht = signal(this.bestehend?.geschlecht ?? '');
  readonly geburtsdatum = signal(this.bestehend?.geburtsdatum ?? '');
  readonly groesseCm = signal<number | null>(this.bestehend?.groesseCm ?? null);
  readonly gewichtKg = signal<number | null>(this.bestehend?.gewichtsverlauf?.at(-1)?.kg ?? null);
  readonly aktivitaet = signal<number>(this.bestehend?.aktivitaet ?? REGELN.aktivitaeten[0]);
  readonly ziel = signal(this.bestehend?.ziel ?? 'halten');
  readonly rateProzent = signal<number | null>(
    (this.bestehend?.aenderungsrateProzent as number | null | undefined) ?? REGELN.rateMin,
  );
  readonly hinweisBestaetigt = signal(this.bestehend?.hinweisBestaetigt ?? false);

  readonly meldung = signal('');
  readonly erfolgreich = signal(false);

  // Baut aus allen Feldern ein Profil, das noch nicht gespeichert ist.
  private readonly entwurf = computed<Profil>(() => ({
    geschlecht: this.geschlecht(),
    geburtsdatum: this.geburtsdatum(),
    groesseCm: this.groesseCm(),
    aktivitaet: this.aktivitaet(),
    ziel: this.ziel(),
    // Ein geleertes Feld bleibt leer. null wuerde im Rechenkern still auf die
    // kleinste Rate fallen, statt als fehlende Eingabe gemeldet zu werden.
    aenderungsrateProzent: this.rateProzent() ?? '',
    hinweisBestaetigt: this.hinweisBestaetigt(),
    gewichtsverlauf: [
      ...(this.bestehend?.gewichtsverlauf ?? []).filter((wert) => wert.datum !== this.heute),
      { datum: this.heute, kg: this.gewichtKg() },
    ].sort((a, b) => a.datum.localeCompare(b.datum)),
  }));
  // Rechnet das Ziel schon beim Tippen aus, damit man das Resultat sofort sieht.
  readonly vorschau = computed(() =>
    zielBerechnen({ ...this.entwurf(), hinweisBestaetigt: true }, this.heute),
  );
  // Sind alle Pflichtfelder ausgefuellt? Erst dann erscheint die Zielberechnung.
  readonly vollstaendig = computed(
    () =>
      !!this.geschlecht() &&
      !!this.geburtsdatum() &&
      this.groesseCm() !== null &&
      this.gewichtKg() !== null,
  );

  // Speichert ueber den Service. Bei Erfolg wird die Eltern-Seite benachrichtigt.
  speichern() {
    const ergebnis = this.dienst.profilSpeichern(this.entwurf(), lokalesDatum());
    const ok = ergebnis.status === 'ok';
    this.erfolgreich.set(ok);
    this.meldung.set(
      ok
        ? 'Profil gespeichert. Bereits angelegte Tage behalten ihr Ziel.'
        : (ergebnis.meldung ?? ''),
    );
    if (ok) this.gespeichert.emit();
  }
}
