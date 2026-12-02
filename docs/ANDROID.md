# Android-Version – Architektur und erste Schritte

Stand: 02.12. (Vorschlag, mit Jimmy abgestimmt im Chat). Backlog-Punkt: F8.
Umsetzung der Schritte 2 und 5 erst nach Freigabe (neue Abhängigkeit, größere Änderung = [F]).

## Ziel und Grundsatz

- **iOS bleibt unverändert.** `client/ios/` wird nicht angefasst, außer bei einem ausdrücklich freigegebenen
  Refactoring ohne Verhaltensänderung.
- **Eine Web-App, zwei native Hüllen** (Capacitor-Standard). Kein zweites Repo und keine zweite Kopie von
  `client/src/`: Sonst müssten alle Absprachen aus `CLAUDE.md` (Übungsnamen, KI-Texte, Konto-Speicher,
  DE/EN-Texte) doppelt gepflegt werden und liefen auseinander.
- **Server bleibt gleich.** Er prüft Firebase-Tokens und kennt keine Plattform. Einzige Ausnahme: der
  Kauf (siehe „Offene Entscheidungen“).

## Ordnerstruktur

```
client/
  src/                    gemeinsamer Vue-Code (einmal)
    platform/             NEU: dünne Plattformschicht (siehe unten)
  ios/                    unverändert (Swift, Xcode, Pods)
  android/                NEU: Gradle-Projekt (Kotlin), von `npx cap add android` erzeugt
  capacitor.config.ts     gemeinsam, je Plattform ein Block (`ios: {...}`, `android: {...}`)
server/                   unverändert
```

Trennung auf drei Ebenen:

1. **Nativer Code** liegt nur in `client/android/` bzw. `client/ios/`. Keine Änderung gilt für beide.
2. **Plattformschicht im Web-Code** (`client/src/platform/`): eine Schnittstelle je Fähigkeit
   (`restAlarm`, `timerSound`, `socialLogin`, `purchases`) und je eine Umsetzung für iOS und Android.
   Heute stehen die Abfragen `Capacitor.getPlatform()` / `isNativePlatform()` verstreut in rund
   15 Dateien (u. a. `restAlarm.js`, `nativeTimerSound.js`, `trainingReminder.js`,
   `notificationPermission.js`, `savePdf.js`, `warmupSignal.js`, `restEndSignal.js`, `router/index.js`).
   Die Schicht bündelt sie; der übrige Code fragt nur noch „kann diese Plattform X?“.
3. **Build und CI:** eigene Skripte (`build:android`) und ein eigener CI-Job. Ein Android-Fehler darf den
   iOS-Ablauf nicht blockieren; `scripts/check-all.sh` bekommt `--android` als optionale Stufe.

## Was beim Code-Stand zu tun ist

| Bereich | Stand heute | Android-Arbeit |
|---|---|---|
| Eigene Plugins `RestAlarmPlugin.swift`, `TimerSoundPlugin.swift` | nur Swift (iOS) | **Größter Posten:** Kotlin-Gegenstücke (Pausen-Alarm, Timer-Töne). Sounds (`rest-*.wav`, `timer-*.wav`) nach `android/app/src/main/res/raw/` |
| Login mit Apple (`@capacitor-community/apple-sign-in`) | iOS | auf Android ausblenden; Google und E-Mail bleiben |
| Google-Login (`@southdevs/capacitor-google-auth`) | läuft auf iOS | Android-Client-ID in Firebase/Google Cloud; SHA-1 des Signierschlüssels hinterlegen |
| Firebase | `GoogleService-Info.plist` | `google-services.json` in `client/android/app/` (Secrets-Frage vorher klären, siehe Schritt 3) |
| Mitteilungen (`local-notifications`) | läuft | ab Android 13 Laufzeit-Berechtigung `POST_NOTIFICATIONS`; für präzise Pausen-Alarme `SCHEDULE_EXACT_ALARM` bzw. Alternative prüfen |
| Keep-Awake, Share, Kamera, Dateisystem, Device, Screen-Orientation, App | Capacitor-Standard | funktionieren nach `cap add android`; Berechtigungen im Manifest prüfen |
| PDF speichern/teilen (`savePdf.js`) | iOS-Teilen-Menü | Android-Share-Intent und Dateispeicherort testen |
| Start- und Splashscreen, Icons | iOS-Assets | Android-Splash und adaptive Icons; Marken-Regel „fbe“ (weiß auf dunklem Grund, gleiche Buchstabenabstände) gilt auch hier |
| Website `site/` | App-Store-Links | Play-Store-Link ergänzen, `?ct=`-Entsprechung (UTM-Parameter) klären |
| Abo/Käufe | nur Entwurf (Backlog F2, StoreKit) | Google Play Billing; Entscheidung gemeinsam mit F2 (siehe unten) |

## Erste Schritte (Reihenfolge)

Schritte mit **[Jimmy]** brauchen den eigenen Rechner bzw. Konten; die Cloud-Session kann Android nicht
bauen oder testen.

1. **[Jimmy] Voraussetzungen:** Android Studio (aktuelle stabile Version), JDK 17, Google-Play-Developer-Konto
   (einmalig 25 US-Dollar), ein echtes Android-Gerät (Emulator reicht zum Start, nicht für Benachrichtigungen,
   Töne und Hintergrundverhalten).
2. **Projekt anlegen** (nach Freigabe, Branch `claude/android-projekt`):
   `cd client && npm i -D @capacitor/android@^7 && npx cap add android`. Berührt `ios/` nicht;
   Lockfile-Änderung nur in `client/`. Die `appId` `com.pushpulllegs.com` gilt dann auch als Paketname.
   **Der Paketname ist nach der Veröffentlichung nicht mehr änderbar** – vorher bewusst entscheiden.
3. **[Jimmy] Firebase:** Android-App in der Firebase-Konsole anlegen (Paketname + SHA-1 des Debug- und später
   des Upload-Schlüssels). `google-services.json` nicht ungeprüft committen; wir klären zuerst, ob sie ins
   Repo darf (sie enthält keine Geheimnisse im engeren Sinn, aber Projekt-IDs und API-Schlüssel).
4. **Erster Lauf:** `cd client && npm run build && npx cap sync android`, in Android Studio auf dem Emulator
   starten. Ziel: App startet, Login und ein Workout gehen, auch ohne Alarm und Töne.
5. **Plattformschicht** `client/src/platform/` einführen (Refactoring ohne Verhaltensänderung, Branch
   `claude/platform-schicht`). Vorher/nachher: alle Client-Tests grün, iOS-Verhalten gleich.
   Tests nach `CLAUDE.md`: mit dem iOS-Proxy-Mock (`capacitorPluginThenable.test.js`) und je ein Gegenfall
   (Android darf kein iOS-Plugin aufrufen).
6. **Kotlin-Plugins** für Pausen-Alarm und Timer-Ton (eigenes Capacitor-Plugin je Fähigkeit, gleiche
   JS-Schnittstelle wie auf iOS), danach Test auf dem echten Gerät: Ton bei gesperrtem Bildschirm, nach
   App-Wechsel, mit Bluetooth-Kopfhörern, Energiesparmodus.
7. **[Jimmy] Signierung und Release:** Upload-Schlüssel erzeugen und sicher aufbewahren (nicht ins Repo),
   Play App Signing aktivieren, Build als Android App Bundle (`.aab`), interner Testtrack, dann geschlossener
   Test. Neue persönliche Play-Konten brauchen meist einen geschlossenen Test (aktuell meist mindestens
   12 Tester über 14 Tage), bevor die Produktion freigeschaltet wird – **Stand in der Play Console prüfen**.
8. **CI:** Gradle-Build (`./gradlew assembleDebug`) als eigener Job; Lint und Unit-Tests der Plugins. Änderungen
   an `.github/workflows/**` sind [F].
9. **Store-Auftritt [Jimmy]:** Screenshots, Beschreibung DE/EN, Datenschutzangaben („Data safety“ statt
   Privacy Labels), Altersfreigabe, Support-Mail `support@formbeatsego.de`.

## Offene Entscheidungen

1. **Abo/Käufe (F1, F2):** Pro soll per In-App-Kauf laufen. Auf Android ist das Google Play Billing. Zwei
   getrennte Eigenbauten (StoreKit + Play Billing) doppeln Prüfung und Serveranbindung; **RevenueCat** (ein
   SDK für beide Läden, serverseitige Entitlement-Abfrage) würde das vereinfachen, ist aber ein neuer externer
   Dienst ([!]). Entscheiden, **bevor** F2 gebaut wird, damit nichts doppelt entsteht.
2. **Paketname:** `com.pushpulllegs.com` übernehmen oder jetzt einen sauberen wählen (z. B. `de.formbeatsego.app`).
   Auf iOS kann die Bundle-ID nicht ohne Neuanlage der App geändert werden; auf Android gilt dasselbe für den
   Paketnamen. Ein abweichender Paketname ist erlaubt, aber Google-Login und Firebase brauchen dann eigene IDs.
3. **Konten:** Gleiche Firebase-Konten auf beiden Plattformen sind gewollt (ein Konto, zwei Geräte). Die
   Konto-Regeln (`userScopedStorage.js`) gelten unverändert.
4. **Veröffentlichungsreihenfolge:** Erst iOS im App Store fertig (F8 war deshalb zurückgestellt), oder
   parallel. Empfehlung: Schritte 1–5 jetzt, Play-Release erst nach dem iOS-Release.

## Risiken

- Hintergrund-Alarm und exakte Timer sind auf Android herstellerabhängig (Akku-Optimierung bei Samsung,
  Xiaomi usw.); die Pausen-Alarme sind das Hauptrisiko und brauchen Tests auf mehreren Geräten.
- Die WebView-Version schwankt je Gerät; Layout (Safe-Areas, Tastatur, Zurück-Geste) separat prüfen
  (`docs/UI-CHECKLISTE.md`).
- Zusätzlicher Pflegeaufwand: jede native Fähigkeit existiert zweimal (Swift und Kotlin).

## Definition of Done je Etappe

- `bash scripts/check-all.sh` grün (Client-Änderung mit `--build`), iOS-Verhalten unverändert.
- Neue Texte in DE und EN über `t()`.
- Im PR klar getrennt: was auf Emulator/Gerät geprüft ist und was nur per Code-Lektüre.
- Android-Build für Jimmy: `npm run build` + `npx cap sync android` + Android Studio.
