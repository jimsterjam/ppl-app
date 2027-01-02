// Rückblick-Diashow (Pro, Jimmy 02.01.2027): nach 3, 6 und 12 Monaten ab dem ersten Workout.
// Je Konto merkt sich der Client, was er schon angeboten hat (utils/userScopedStorage.js, Schlüssel `recap-state:<UID>`).
export const RECAP_STATE_PREF = 'recap-state'
export const RECAP_MONTHS = Object.freeze([3, 6, 12])
