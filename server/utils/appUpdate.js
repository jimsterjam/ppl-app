// Update-Hinweis (Jimmy 29.12.): Die App fragt beim Start, welche Version im App Store liegt und ab welcher Version sie
// zwingend aktualisiert werden muss. Der Server holt die Store-Version bei Apple (Cache 1 h) und liefert die Mindestversion
// aus APP_MIN_VERSION (Render). Beides ist öffentlich, es gibt keine Nutzerdaten. Fehler führen nie zu einem Zwang:
// Ohne gültige Angabe antwortet der Server mit null, und die App zeigt dann nichts.

export const APP_STORE_ID = '6808702632';

// Strikt "1", "1.2" oder "1.2.3" (nur Ziffern). Alles andere gilt als ungültig, damit eine Tippfehler-Variable nie sperrt.
export function parseVersion(value) {
  const text = String(value ?? '').trim();
  if (!/^\d{1,4}(\.\d{1,4}){0,2}$/.test(text)) return null;
  const parts = text.split('.').map(Number);
  while (parts.length < 3) parts.push(0);
  return parts;
}

/** -1, 0, 1 oder null, wenn eine der Versionen ungültig ist. */
export function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

/** Mindestversion aus der Umgebung; ungültig oder leer = keine Pflicht. */
export function readMinVersion(env = process.env) {
  const raw = String(env.APP_MIN_VERSION ?? '').trim();
  return parseVersion(raw) ? raw : null;
}

const OK_TTL_MS = 60 * 60 * 1000;
const FAIL_TTL_MS = 5 * 60 * 1000;

/** Holt die Store-Version bei Apple (iTunes Lookup) und merkt sie sich. Gibt bei jedem Fehler null zurück. */
export function createStoreVersionLookup({
  fetchImpl = globalThis.fetch,
  appId = APP_STORE_ID,
  country = 'de',
  now = () => Date.now(),
  timeoutMs = 4000
} = {}) {
  let cached = { value: null, until: 0 };
  let inflight = null;

  async function load() {
    try {
      const url = `https://itunes.apple.com/lookup?id=${encodeURIComponent(appId)}&country=${encodeURIComponent(country)}`;
      const res = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) return null;
      const body = await res.json();
      const entry = Array.isArray(body?.results) ? body.results[0] : null;
      const version = String(entry?.version ?? '');
      return parseVersion(version) ? version : null;
    } catch {
      return null;
    }
  }

  return async function getStoreVersion() {
    if (now() < cached.until) return cached.value;
    if (!inflight) {
      inflight = load()
        .then((value) => {
          cached = { value, until: now() + (value ? OK_TTL_MS : FAIL_TTL_MS) };
          return value;
        })
        .finally(() => { inflight = null; });
    }
    return inflight;
  };
}
