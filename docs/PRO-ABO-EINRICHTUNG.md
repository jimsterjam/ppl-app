# Pro-Abo einrichten (Anleitung für Jimmy)

Stand 14.12.2026. Reihenfolge einhalten: **Server zuerst**, dann Store-Einrichtung, dann App bauen, dann Sandbox-Test, erst danach den Schalter umlegen.

## 1. Server (Render, `ppl-app-server`)
1. Der Server mit PR 250 ist schon deployt, sobald Render fertig ist.
2. Unter *Environment* `REVENUECAT_WEBHOOK_AUTH` setzen: ein langer Zufallswert (z. B. 40 Zeichen, nur Buchstaben und Zahlen). Der Wert ist ein Geheimnis, nicht in den Chat oder ins Repo.
3. Ohne diese Variable antwortet der Webhook mit 503 und ändert nichts.

## 2. App Store Connect
1. *Verträge, Steuern, Bankverbindungen*: Vertrag **Paid Apps** annehmen, Bank und Steuerdaten ausfüllen (Backlog P2).
2. *Small Business Program* beantragen (15 % statt 30 % Provision).
3. App → *Abonnements* → Abo-Gruppe **Pro** anlegen, darin zwei Abos:
   - Produkt-ID **`fbe_pro_monthly`**, Dauer 1 Monat, Preis 3,99 €
   - Produkt-ID **`fbe_pro_yearly`**, Dauer 1 Jahr, Preis 29,99 €
   - bei beiden: *Einführungsangebot* „Gratis“, 1 Woche, für neue Abonnenten (das ist die Testphase von 7 Tagen)
   - Anzeigename und Beschreibung in DE und EN, Screenshot der Kaufseite für die Prüfung
4. *App-spezifischer geheimer Schlüssel* und *In-App-Kauf-Schlüssel* erzeugen, wie RevenueCat es beim Verbinden verlangt.
5. Sandbox-Tester anlegen (*Benutzer und Zugriff → Sandbox*).
6. Auf der App-Store-Seite der Version: *Datenschutzangaben* um „Käufe“ ergänzen (RevenueCat verarbeitet Konto-ID und Kaufstatus).

## 3. RevenueCat
1. Konto anlegen, Projekt „Form Beats Ego“, App „iOS“ mit der Bundle-ID verbinden.
2. Beide Produkte importieren. Eine **Entitlement** „pro“ anlegen und beide Produkte zuordnen.
3. Ein **Offering** „default“ mit zwei Paketen anlegen (Monthly = `fbe_pro_monthly`, Annual = `fbe_pro_yearly`) und als *Current* markieren.
4. *Integrations → Webhooks*: URL `https://<ppl-app-server>.onrender.com/api/revenuecat/webhook`, als Authorization-Header **genau den Wert** von `REVENUECAT_WEBHOOK_AUTH`. Mit „Send test event“ prüfen (Antwort 200, in den Server-Logs steht „[revenuecat] ignoriert: type_TEST“).
5. Den **öffentlichen iOS-API-Schlüssel** („Public app-specific API key“, beginnt mit `appl_`) kopieren. Er ist kein Geheimnis.

## 4. App bauen
1. In `client/` eine Datei `.env.production.local` (nicht committen) mit `VITE_REVENUECAT_IOS_KEY=appl_...` anlegen. Ohne Schlüssel zeigt die Kaufseite „Pro lässt sich in dieser Version nicht kaufen“.
2. `cd client && npm ci && npm run build && npx cap sync ios`
3. **CocoaPods genügt, Swift Package Manager ist nicht nötig:** `@revenuecat/purchases-capacitor` 11.3.3 bringt ein Podspec mit und passt zu Capacitor 7. `cap sync` legt es von selbst an; falls Xcode meckert: `cd client/ios/App && pod install`.
4. In Xcode: Target *App* → *Signing & Capabilities* → **+ Capability → In-App Purchase**.
5. Build-Nummer in Xcode erhöhen (zuletzt 1.0.1 (12)), archivieren.

## 5. Sandbox-Test auf dem iPhone (vor dem Umlegen des Schalters)
Der Schalter `PRO_PURCHASE_ENABLED` in `client/src/config/features.js` steht noch auf `false`. Für den Test lokal auf `true` setzen und einen Debug-Build starten. Dann prüfen:
1. Kaufseite öffnet (gesperrtes Workout des Tages antippen → „Mit Pro freischalten“), echte Preise stehen da, Jahresabo ist vorgewählt, „7 Tage gratis testen“.
2. Kauf mit Sandbox-Tester: nach wenigen Sekunden schaltet die App Pro frei (Abo-Karte in den Einstellungen zeigt „Testphase“).
3. In den Render-Logs steht `[revenuecat] set: übernommen`.
4. „Käufe wiederherstellen“ nach Neuinstallation.
5. Kündigen über „Abo verwalten“, die Karte zeigt „Gekündigt … bis <Datum>“.
6. Zweites Konto auf demselben Gerät: sieht kein Pro vom ersten.
7. Plan-Import ist als Pro-Konto sichtbar, als Free-Konto nicht.

## 6. Freischalten
Erst wenn alles oben klappt: `PRO_PURCHASE_ENABLED = true` in einem eigenen PR (und dann App-Store-Update einreichen).

## Offen / zu entscheiden
- **Datenschutzerklärung** (`privacy.*` in `client/src/i18n/index.js`): Abschnitt „Empfänger“ um RevenueCat (USA) ergänzen und den Hinweis auf Käufe über Apple. Text liegt zur Freigabe im PR.
- **Nutzungsbedingungen:** Die Kaufseite verlinkt auf Apples Standard-Nutzungsbedingungen (Pflichtlink). Eigene AGB wären später möglich.
