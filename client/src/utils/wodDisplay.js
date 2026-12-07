// Anzeige-Helfer für "Your Workout of the Day": setzt aus den Daten (data/wods.js) und den Texten Zeilen zusammen.
// `t` ist die Übersetzungsfunktion (vue-i18n); so bleibt alles ohne Komponente testbar.

/** Übungsname englisch wie im Katalog, Wörter groß: "push-up" -> "Push-up", "3/4 sit-up" -> "3/4 Sit-up". */
export function wodExerciseLabel(name) {
  return String(name || '')
    .split(' ')
    .map((word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : word))
    .join(' ')
}

/** Menge einer Übung: "8×", "40 s", "40 m"; leer, wenn keine Menge angegeben ist (Leiter, Tabata). */
export function wodAmountText(movement, t) {
  if (movement?.reps != null) return t('wod.amountReps', { n: movement.reps })
  if (movement?.seconds != null) return t('wod.amountSeconds', { n: movement.seconds })
  if (movement?.meters != null) return t('wod.amountMeters', { n: movement.meters })
  return ''
}

/** Umfang je Format: Dauer (AMRAP/EMOM/Tabata), Runden oder Leiter (auf Zeit). */
export function wodScopeText(wod, t) {
  if (wod.format === 'forTime') {
    return wod.ladder ? t('wod.ladderLabel', { steps: wod.ladder.join('-') }) : t('wod.roundsCount', { n: wod.rounds })
  }
  return t('wod.unitMin', { n: wod.durationMin })
}

export function wodEquipmentText(wod, t) {
  return (wod.equipment || []).map((e) => t(`wod.equipment.${e}`)).join(' + ')
}

/** Kurzzeile für die Dashboard-Zeile: "AMRAP · 12 Min · Kein Gerät". */
export function wodMetaLine(wod, t) {
  return [t(`wod.formats.${wod.format}.name`), wodScopeText(wod, t), wodEquipmentText(wod, t)].filter(Boolean).join(' · ')
}

/** Kurzform für die Dashboard-Zeile (ohne Gerät, damit sie in eine Zeile passt): "AMRAP · 12 Min". */
export function wodShortMetaLine(wod, t) {
  // Leiter nur als „10→2“ (die einzelnen Stufen stehen im Fenster)
  const scope = wod.ladder ? t('wod.ladderLabel', { steps: `${wod.ladder[0]}→${wod.ladder[wod.ladder.length - 1]}` }) : wodScopeText(wod, t)
  return [t(`wod.formats.${wod.format}.name`), scope].filter(Boolean).join(' · ')
}

/** Chips im Fenster: [{ text, accent }]. */
export function wodChips(wod, t) {
  const chips = [{ text: `${t(`wod.formats.${wod.format}.name`)} · ${wodScopeText(wod, t)}`, accent: true }]
  if (wod.timeCapMin) chips.push({ text: t('wod.timeCap', { n: wod.timeCapMin }), accent: false })
  chips.push({ text: wodEquipmentText(wod, t), accent: false })
  return chips
}

/** Ergebnistext eines Eintrags: "6 Runden", "12:34", "erledigt". */
export function wodResultText(log, wod, t, formatTime) {
  if (wod.resultType === 'rounds' && Number.isFinite(log?.rounds)) return t('wod.resultRounds', { n: log.rounds }, log.rounds)
  if (wod.resultType === 'time' && Number.isFinite(log?.timeSeconds)) return formatTime(log.timeSeconds)
  return t('wod.resultDone')
}
