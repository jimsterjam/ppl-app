# Update-Hinweis in der App

- Beim Start (und beim Zurückkehren in die App, höchstens stündlich) fragt die App `GET /api/app-update`.
- Der Server holt die Store-Version bei Apple (iTunes Lookup, App-ID 6808702632, Land `APP_STORE_COUNTRY`, Standard `de`, Cache 1 h) und liefert `latestVersion` und `minVersion`.
- **Hinweis-Fenster** („Neue Version verfügbar“): wenn die installierte Version unter der Store-Version liegt. Nur auf dem Dashboard, erst nach Einführung und Neuerungen-Seite. „Später“ gilt 7 Tage für genau diese Store-Version, je Konto.
- **Pflicht-Update** (Vollbild, kein „Später“): Render-Variable `APP_MIN_VERSION` auf `ppl-app-server` setzen, z. B. `1.0.5`. Leer oder ungültig = keine Pflicht. Wirkt nur auf Geräte mit niedrigerer Version; zurücknehmen = Variable leeren. Mögliche Gründe: kritischer Fehler in alten Versionen, geänderte Server-Schnittstelle, die alte Versionen nicht mehr verstehen, Sicherheitslücke. Nicht setzen, bevor die neue Version im Store sichtbar ist.
- Nie ein Zwang bei Offline, Fehler der Apple-Abfrage oder ungültigen Angaben; nie mitten im Training.
- Hinweis: Apple zeigt eine neue Version in der Abfrage manchmal erst Stunden nach der Freigabe.
