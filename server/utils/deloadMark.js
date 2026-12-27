// Nachträgliches Markieren eines gespeicherten Workouts als Deload (Absprache Jimmy 20.12.): PATCH /api/workouts/:id/deload.
// Nur dieses eine Feld wird geändert, nichts anderes aus dem Request-Body wird gespeichert.

/**
 * Prüft den Request-Body: nur ein echter Boolean `deload` ist gültig ("true" als Text, 1 oder fehlend nicht).
 * @returns {{ ok: true, deload: boolean } | { ok: false }}
 */
export function parseDeloadFlag(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false };
  return typeof body.deload === 'boolean' ? { ok: true, deload: body.deload } : { ok: false };
}
