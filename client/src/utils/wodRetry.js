// Offene Änderungen der Tages-Workouts (Speichern/Löschen ohne Netz) nachsenden, sobald die Verbindung zurück ist oder die
// App wieder im Vordergrund ist – ohne dass jemand erneut eine WOD-Ansicht öffnen muss. Der Speicher prüft selbst das Konto
// (createAccountGuard), hier wird nur der Anstoß gegeben.

/**
 * @param {{ flush: () => any, hasPending?: boolean }} store
 * @param {EventTarget} [target] window
 * @param {{ visibilityState?: string, addEventListener: Function, removeEventListener: Function }} [doc] document
 * @returns {() => void} Entfernt die Anstöße wieder
 */
export function installWodRetry(store, target = globalThis.window, doc = globalThis.document) {
  const kick = () => {
    if (store.hasPending) Promise.resolve(store.flush()).catch(() => {})
  }
  const onVisible = () => {
    if (doc?.visibilityState !== 'hidden') kick()
  }
  target?.addEventListener?.('online', kick)
  doc?.addEventListener?.('visibilitychange', onVisible)
  return () => {
    target?.removeEventListener?.('online', kick)
    doc?.removeEventListener?.('visibilitychange', onVisible)
  }
}
