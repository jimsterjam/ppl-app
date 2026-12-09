# Review-Checkliste (vor dem PR durchgehen)

Entstanden am 09.12.2026 aus den Copilot-Funden der gemergten PRs (51 Kommentare in 24 PRs, Auswertung im
Chat). Ziel: dieselben Fehlerarten nicht noch einmal einreichen. Vor jedem PR gehe ich die Liste durch
und gebe sie dem Sub-Agenten für den Selbst-Review mit (`/code-review`). Nach jeder Copilot-Runde trage
ich die Funde in die Tabelle „Review-Funde je Thema“ in `docs/BACKLOG.md` ein; taucht ein Thema ein
drittes Mal auf, wird hier oder als Test nachgeschärft.

Je Punkt gilt: nicht „sollte passen“, sondern gesehen (Test, Befehl oder Stelle im Code).

## 1. Zustandsmatrix (häufigster Fund)
Jede neue Oberfläche und jede neue Logik für **alle** Zustände durchspielen: Leerlauf, läuft, pausiert,
fertig (Ergebnis offen), minimiert, Fehler, offline, noch nicht geladen, leer, anderes Konto, Gerät gedreht.
- Gibt es in jedem Zustand eine sinnvolle Anzeige und einen Weg heraus (kein Knopf, der nur in einem
  Zustand existiert, aber in einem anderen gebraucht wird)?
- Tippen auf eine Zeile oder Karte: führt es im Zustand „fertig“ und „pausiert“ an dieselbe Stelle?
- Zahlen, Farben und Größen, die im PR-Text versprochen werden (z. B. „wie der Pausentimer“): im Code
  nachgemessen, nicht nur gleich benannt?

## 2. Konto und Lebenszyklus
- Wird beim **Kontowechsel** neu geladen und der alte Stand verworfen (`resetUserBoundStores`, Watch auf
  UID **und** Zugang, nicht nur auf eines von beiden)?
- Läuft es nach einem **Kaltstart** auf jeder Route (nicht nur auf dem Dashboard)? Wer lädt den Speicher?
- Tageswechsel (Mitternacht bei geöffneter App), App im Hintergrund, Rückkehr: bleibt die Anzeige richtig?

## 3. Asynchrone Reihenfolge
- Kommt eine **Serverantwort nach einer lokalen Änderung** zurück: überschreibt sie den neueren Stand?
- Eine Operation startet, während eine andere noch läuft (Planen/Stornieren, Speichern/Laden, zwei
  Speichern): wird nichts verschluckt oder doppelt ausgeführt?
- Gemeinsame Betriebsmittel (Wecker, Mitteilung, Audio, Bildschirm-an) haben einen **Besitzer**: nur der
  Besitzer darf sie zurücknehmen.

## 4. Fehler, Grenzen, Randwerte
- Jeder Fehlercode des Servers ist **einzeln** behandelt (403 gesperrt, 404, 409 Limit, 5xx vorübergehend);
  nichts bleibt für immer in „wird geladen“ oder in einer endlosen Wiederholung.
- Grenzen: `>` oder `>=`? Eins vor und eins nach der Grenze getestet? Leere Liste, genau eine Zahl,
  Singular/Plural („1 Satz“), `null`/leer/`false` nicht stillschweigend zu 0 gemacht?
- Abfragen und Listen: gibt es eine Obergrenze (z. B. `limit`), die stillschweigend abschneidet?
  Obergrenzen und Raten-Limits gelten für **alle** Wege (GET, POST, DELETE), nicht nur für einen.
- Rundung einheitlich (Anzeige und Speicherung gleich: `floor` oder `round`, nicht gemischt).

## 5. Tests
- Zu jeder Freigabe, Ausnahme oder Sonderregel ein Test für den Fall, der **nicht** freigegeben sein darf.
- Der Test schlägt **ohne** die Änderung fehl (ausprobiert, nicht angenommen). Prüft er wirklich das Feld
  und den Weg, die er im Titel nennt (Testdaten enthalten das Feld, die Variable existiert, der Zweig wird
  tatsächlich durchlaufen)?
- Wartebedingungen in Tests prüfen etwas, das erst nach dem Laden gilt (nicht „Text ist nicht leer“).

## 6. Texte, i18n, Barrierefreiheit
- Jeder sichtbare Text über `t()`, auch `aria-label`, `title`, `placeholder`, Toasts; Plural über i18n.
  Kein Textzeichen im Template, das Bedeutung trägt (Pfeile als Symbol, nicht als `›`).
- Laufende Werte (Timer, Zähler): `role="timer"`; Overlay mit `aria-modal`: Hintergrund `inert`, Fokus
  hinein und beim Schließen zurück, Escape schließt nur die oberste Ebene.
- Neue Modal-Ebene: Teleport + `useScrollLock()`, und sie schließt keine laufenden Zustände.

## 7. Doku und PR-Text
- `docs/BACKLOG.md`: Kopfdatum „Zuletzt aktualisiert“ gesetzt (ein Test prüft das), Zeilen stimmen mit dem
  Code überein (Zustandsnamen, Zahlen), erledigte Punkte nicht mehr als offen genannt.
- PR-Text: jede Zusage („alle Aufrufe“, „passt auf iPhone 13“, „nur für Admin“) im Code belegt; Verifiziert
  und Nur-per-Code-Lektüre sauber getrennt.
