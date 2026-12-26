# Pro-Abo einrichten (Checkliste für Jimmy)

Stand 17.12.2026. Alles, was im Repo möglich war, ist vorbereitet (Kaufseite, Abo-Karte, Datenschutzerklärung, Server-Webhook). Diese Liste ist der Rest: Schritte in Render, App Store Connect, RevenueCat und Xcode. **Reihenfolge einhalten.** Kästchen = erledigt.

## 0. Bereits im Code (nichts zu tun)
- Server: Webhook `POST /api/revenuecat/webhook`, Produkte `fbe_pro_monthly` und `fbe_pro_yearly`, Ablauf wird auch ohne Webhook durchgesetzt (PR 250, gemergt).
- App: Kaufseite mit allen Pflichtangaben, „Käufe wiederherstellen“, Abo-Karte in den Einstellungen, Plan-Import für Pro (PR 254).
- Datenschutzerklärung (App und Website): RevenueCat als Empfänger, Satz zum Abo, Stand 17.12.2026.
- Schalter `PRO_PURCHASE_ENABLED` steht seit 20.12. auf `true`, aber `PRO_PURCHASE_ADMIN_ONLY` ebenfalls: den Kauf sehen nur Admin-Konten. **Vor der Einreichung bei Apple `PRO_PURCHASE_ADMIN_ONLY = false` setzen** (eigener PR), sonst kann Apples Prüfung nicht kaufen und lehnt ab.
- Freigabe für alle Konten: Branch `claude/pro-purchase-open` setzt `PRO_PURCHASE_ADMIN_ONLY = false`; erst mergen, wenn Monatsabo und Jahresabo mit einem normalen Konto getestet sind.

## 1. Render (`ppl-app-server`)
- [ ] *Environment* → `REVENUECAT_WEBHOOK_AUTH` = langer Zufallswert (ca. 40 Zeichen, Buchstaben und Zahlen). Geheimnis: nicht in Chat oder Repo. Ohne die Variable antwortet der Webhook 503 und ändert nichts.

## 2. App Store Connect
1. [ ] *Business* (Vereinbarungen, Steuern, Bank): **Paid Apps** annehmen, Bank- und Steuerdaten eintragen. Ohne diesen Vertrag gibt es auch im Sandbox-Test keine Produkte.
2. [ ] *Small Business Program* beantragen (15 % statt 30 % Provision; [Apple](https://developer.apple.com/app-store/small-business-program/)).
3. [ ] App → *Monetarisierung → Abonnements* → Abo-Gruppe anlegen: Referenzname `Pro`, Anzeigename der Gruppe `Form Beats Ego Pro` (DE und EN).
4. [ ] Darin zwei Abos (die **Produkt-ID lässt sich nach dem Speichern nicht mehr ändern** und kann nie wieder verwendet werden, also genau so tippen):

| | Monatlich | Jährlich |
|---|---|---|
| Referenzname | Pro monthly | Pro yearly |
| Produkt-ID | `fbe_pro_monthly` | `fbe_pro_yearly` |
| Dauer | 1 Monat | 1 Jahr |
| Preis | 3,99 € (Deutschland als Basis, die anderen Länder rechnet Apple um) | 29,99 € |
| Einführungsangebot | Kostenlos, 1 Woche, neue Abonnenten, alle Länder | genauso |

5. [ ] Lokalisierungen je Abo (Grenzen laut [Apple](https://developer.apple.com/help/app-store-connect/reference/in-app-purchases-and-subscriptions/in-app-purchase-information): Anzeigename höchstens 30, Beschreibung höchstens 45 Zeichen):

| | Anzeigename | Beschreibung |
|---|---|---|
| Monatlich, Deutsch | `Pro monatlich` | `Alle Pro-Funktionen, monatlich kündbar` |
| Monatlich, Englisch | `Pro monthly` | `All Pro features, cancel anytime` |
| Jährlich, Deutsch | `Pro jährlich` | `Alle Pro-Funktionen, 1 Jahr Laufzeit` |
| Jährlich, Englisch | `Pro yearly` | `All Pro features, billed yearly` |

6. [ ] Je Abo einen **Screenshot der Kaufseite** als Prüfbild hochladen (nur für Apple, wird nicht angezeigt). Entsteht beim Sandbox-Test (Punkt 5).
7. [ ] *App-Datenschutz* ergänzen (Empfehlung, bitte gegen die Fragen in App Store Connect prüfen): **Käufe** (Kaufverlauf) und **Nutzer-ID**, jeweils mit dem Konto verknüpft, Zweck „App-Funktionalität“, nicht für Tracking.
8. [ ] *In-App-Kauf-Schlüssel* (Benutzer und Zugriff → Integrationen → In-App-Kauf → „Schlüssel erstellen“): die `.p8`-Datei sofort herunterladen (nur einmal möglich), **Issuer-ID** notieren, beides gleich in RevenueCat eintragen (Punkt 3.2). Quelle: [RevenueCat](https://www.revenuecat.com/docs/service-credentials/itunesconnect-app-specific-shared-secret/in-app-purchase-key-configuration.md).
9. [ ] *App-Informationen → App Store Server Notifications*: die URL eintragen, die RevenueCat in den App-Einstellungen anzeigt (Produktion und Sandbox).
10. [ ] Sandbox-Tester anlegen (Benutzer und Zugriff → Sandbox).
11. [ ] Zur Einreichung (Punkt 6): Die Abos **mit der neuen App-Version zusammen** zur Prüfung einreichen. Das erste Abo geht nicht allein durch. In den Prüfhinweisen steht der Text aus Abschnitt 7.

## 3. RevenueCat
1. [ ] Konto anlegen, Projekt „Form Beats Ego“, App „iOS“ mit der Bundle-ID der App verbinden.
2. [ ] Unter *In-app purchase key configuration* die `.p8`-Datei und die Issuer-ID hochladen. Es muss „Valid credentials“ erscheinen.
3. [ ] Beide Produkte importieren. **Entitlement** `pro` anlegen, beide Produkte zuordnen.
4. [ ] **Offering** `default` mit zwei Paketen anlegen (Monthly = `fbe_pro_monthly`, Annual = `fbe_pro_yearly`) und als *Current* markieren. Die App liest genau dieses Offering.
5. [ ] *Integrations → Webhooks*: URL `https://<ppl-app-server>.onrender.com/api/revenuecat/webhook`, Authorization-Header **genau der Wert** von `REVENUECAT_WEBHOOK_AUTH`. „Send test event“: Antwort 200, in den Render-Logs steht `[revenuecat] ignoriert: type_TEST`.
6. [ ] Den **öffentlichen iOS-Schlüssel** (beginnt mit `appl_`) kopieren. Er ist kein Geheimnis und kommt im nächsten Schritt in die App.

## 4. App bauen (auf dem Mac)
1. [ ] In `client/` die Datei `.env.production.local` (nicht committen) mit `VITE_REVENUECAT_IOS_KEY=appl_...` anlegen. Ohne Schlüssel zeigt die Kaufseite „Pro lässt sich in dieser Version nicht kaufen“.
2. [ ] `cd client && npm ci && npm run build && npx cap sync ios`. **Kein Swift Package Manager nötig:** `@revenuecat/purchases-capacitor` 11.3.3 bringt ein Podspec mit und passt zu Capacitor 7. Falls Xcode meckert: `cd client/ios/App && pod install`.
3. [ ] Xcode: Target *App* → *Signing & Capabilities* → **+ Capability → In-App Purchase**.
4. [ ] Build-Nummer erhöhen (zuletzt 1.0.1 (12)), archivieren.

## 5. Sandbox-Test auf dem iPhone (vor dem Umlegen des Schalters)
Für den Test lokal `PRO_PURCHASE_ENABLED = true` in `client/src/config/features.js` setzen und einen Debug-Build starten. Prüfen:
1. [ ] Kaufseite öffnet (gesperrtes Workout des Tages antippen → „Mit Pro freischalten“). Echte Preise, Jahresabo vorgewählt, „7 Tage gratis testen“, Enddatum der Testphase, Hinweis zur Verlängerung, Links zu Nutzungsbedingungen und Datenschutz. **Hier die Prüf-Screenshots für Apple machen.**
2. [ ] Kauf mit Sandbox-Tester: nach wenigen Sekunden schaltet die App Pro frei; Abo-Karte zeigt „Testphase“. In den Render-Logs steht `[revenuecat] set: übernommen`.
3. [ ] Alle 30 Workouts des Tages und der Plan-Import sind offen, als Free-Konto nicht.
4. [ ] „Käufe wiederherstellen“ nach Neuinstallation.
5. [ ] „Abo verwalten“ öffnet die Apple-Abo-Seite; nach Kündigung zeigt die Karte „Gekündigt … bis <Datum>“.
6. [ ] Zweites Konto auf demselben Gerät: sieht kein Pro vom ersten.
7. [ ] Kauf abbrechen: nichts ändert sich, keine Fehlermeldung.
(Sandbox-Abos laufen stark verkürzt ab; die Dauer zeigt RevenueCat im Dashboard.)

## 6. Freischalten und einreichen
1. [ ] `PRO_PURCHASE_ADMIN_ONLY = false` in einem eigenen PR (kommt von Claude) direkt vor der Einreichung, Server vorher deployt, `REVENUECAT_WEBHOOK_AUTH` gesetzt.
2. [ ] App-Version in App Store Connect anlegen, „Was ist neu“ (Abschnitt 7) eintragen, Abos auswählen, zur Prüfung einreichen.

## 7. Texte

**Prüfhinweise für Apple (Englisch, in „App Review Information → Notes“):**
> Form Beats Ego Pro is an auto-renewable subscription (monthly and yearly, 7-day free trial for new subscribers) bought through Apple In-App Purchase. To see it: open “Workout of the Day” and tap a locked workout, or open Settings and use “Subscription”. The purchase screen shows price, period, trial end date, auto-renewal terms, “Restore purchases”, Terms of Use and Privacy Policy. Pro unlocks all 30 daily workouts with timer, importing your own training plan from text, the monthly report with charts and PDF, and AI feedback without a monthly limit. The demo account is in the fields above.

(Zugangsdaten des Demo-Kontos trägst du selbst in den dafür vorgesehenen Feldern ein, nicht in den Text.)

**„Was ist neu“ (Deutsch):**
> Neu: Form Beats Ego Pro. Alle 30 Workouts des Tages mit Timer, eigenen Trainingsplan als Text einfügen und automatisch anlegen lassen, Monatsbericht mit Diagrammen und PDF. Pro gibt es monatlich oder jährlich, die ersten 7 Tage sind gratis und du kannst jederzeit in den Apple-Einstellungen kündigen.

**„What’s New“ (Englisch):**
> New: Form Beats Ego Pro. All 30 workouts of the day with timer, paste your own training plan as text and let the app set it up, monthly report with charts and PDF. Pro is available monthly or yearly, the first 7 days are free and you can cancel any time in your Apple settings.

## Offen / später
- **Nutzungsbedingungen:** Die Kaufseite verlinkt Apples Standardbedingungen (Pflichtlink). Eigene AGB wären später möglich.
- **Übertragung (TRANSFER):** überträgt RevenueCat ein Abo von einem App-Konto auf ein anderes, verliert nur das alte Konto Pro. Das neue bekommt es mit dem nächsten Ereignis oder beim Wiederherstellen.
