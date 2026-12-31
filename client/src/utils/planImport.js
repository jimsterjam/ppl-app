import { buildCatalogIndex, catalogNames, findCatalogEntryByName } from './exerciseMatch'
import { PLAN_LIMITS, cleanPlanText } from './trainingPlan'
import { deriveDayType } from './planBuilder'
import { measureModeField, sanitizeMeasureMode } from './measureMode'
import { buildTemplateExercise } from './planFromTemplate'

// Plan-Import (Absprache Jimmy 11.12.): Die KI (Server, routes/planImport.js) liefert Tage, Übungen, Sätze und Startgewichte
// als Vorschau. Hier der Teil im Client: jede Übung dem Katalog zuordnen, dem Nutzer die Wahl lassen, was mit Unbekanntem
// geschieht, und aus der bestätigten Vorschau die Eingabe für den Plan bauen. Reine Funktionen, ohne Netz und Speicher.
//
// Zuordnung je Übung:
//   exact   – Name im Katalog (auch andere Wortreihenfolge): wird ohne Rückfrage übernommen
//   similar – ein Katalogeintrag mit ähnlichem Namen: wird vorgeschlagen und ist in der Vorschau sichtbar markiert
//   unknown – nichts Passendes: eigene Übung anlegen (Standard) oder weglassen
// Wahl (`choice`): 'catalog' | 'custom' | 'skip'

export const SIMILAR_MIN_SCORE = 0.6
// Ab diesem Wert gilt ein Katalogeintrag noch als möglicher Treffer: er wird vor „eigene Übung“ als Hinweis genannt, aber nicht vorgeschlagen.
export const HINT_MIN_SCORE = 0.4

const ABBREVIATIONS = Object.freeze({
  db: ['dumbbell'], dbs: ['dumbbell'], bb: ['barbell'], kb: ['kettlebell'], ohp: ['overhead', 'press'], rdl: ['romanian', 'deadlift'],
  bw: ['bodyweight']
})
// Gängige Namen aus Trainingsplänen, die der Katalog anders nennt. Das Ergebnis gilt immer nur als Vorschlag ("similar") und
// ist in der Vorschau sichtbar. Jeder Eintrag muss im Katalog existieren (Test planImport.test.js).
const ENGLISH_ALIASES = {
  'squat': 'barbell high bar squat', 'back squat': 'barbell high bar squat', 'barbell squat': 'barbell high bar squat', 'barbell back squat': 'barbell high bar squat',
  'front squat': 'front squat barbell',
  'deadlift': 'barbell deadlift', 'conventional deadlift': 'barbell deadlift',
  'overhead press': 'barbell seated overhead press', 'barbell overhead press': 'barbell seated overhead press', 'standing overhead press': 'barbell seated overhead press', 'military press': 'barbell seated overhead press', 'shoulder press': 'barbell seated overhead press',
  'dumbbell shoulder press': 'dumbbell seated shoulder press', 'dumbbell overhead press': 'dumbbell standing overhead press',
  'tricep pushdown': 'cable pushdown', 'triceps pushdown': 'cable pushdown', 'tricep pushdowns': 'cable pushdown', 'rope pushdown': 'cable pushdown (with rope attachment)',
  'lat pulldown': 'lat pulldown wide grip', 'wide grip lat pulldown': 'lat pulldown wide grip',
  'barbell row': 'barbell bent over row', 'bent over row': 'barbell bent over row', 'bent over barbell row': 'barbell bent over row', 'dumbbell row': 'dumbbell bent over row',
  'pull up': 'pull-up', 'pullup': 'pull-up', 'chin up': 'chin-up', 'chinup': 'chin-up', 'dip': 'chest dip', 'dips': 'chest dip',
  'lateral raise': 'dumbbell lateral raise', 'side raise': 'dumbbell lateral raise', 'side lateral raise': 'dumbbell lateral raise',
  'biceps curl': 'dumbbell biceps curl', 'bicep curl': 'dumbbell biceps curl',
  'skull crusher': 'barbell lying triceps extension skull crusher', 'skullcrusher': 'barbell lying triceps extension skull crusher',
  'leg curl': 'lever lying leg curl', 'lying leg curl': 'lever lying leg curl', 'seated leg curl': 'lever seated leg curl',
  'leg press': 'sled 45° leg press',
  'cable fly': 'cable standing fly', 'cable crossover': 'cable standing fly',
  'lunge': 'dumbbell lunge', 'lunges': 'dumbbell lunge',
  'pull ups': 'pull-up', 'pullups': 'pull-up', 'chin ups': 'chin-up',
  'shrug': 'dumbbell shrug', 'shrugs': 'dumbbell shrug',
  'ez bar curl': 'ez barbell curl', 'ez curl': 'ez barbell curl', 'ez bar curls': 'ez barbell curl',
  'chest fly': 'dumbbell fly', 'pec fly': 'dumbbell fly', 'dumbbell chest fly': 'dumbbell fly', 'pec deck': 'lever seated fly', 'machine fly': 'lever seated fly',
  'incline fly': 'dumbbell incline fly', 'incline dumbbell fly': 'dumbbell incline fly',
  'rear delt fly': 'dumbbell rear fly', 'reverse fly': 'reverse fly dumbbell', 'rear delt raise': 'dumbbell rear fly',
  'single arm row': 'dumbbell bent over row', 'one arm row': 'dumbbell bent over row', 'one arm dumbbell row': 'dumbbell bent over row',
  'machine shoulder press': 'lever shoulder press',
  'hammer curl': 'dumbbell hammer curl', 'hammer curls': 'dumbbell hammer curl', 'preacher curl': 'dumbbell preacher curl',
  'dumbbell curl': 'dumbbell biceps curl', 'dumbbell curls': 'dumbbell biceps curl'
}


// Deutsche Begriffe aus Trainingsplänen (Absprache Jimmy 31.12.): Die KI soll englisch ausgeben, tut es aber nicht immer.
// Schreibweise mit Umlauten wie im Text; Schlüssel werden über aliasKey vereinheitlicht. Ziele müssen im Katalog existieren
// (Test planImport.test.js). Nur Vorschläge ("similar"), nie still übernommen.
const GERMAN_ALIASES = {
  'Bankdrücken': 'bench press barbell', 'Langhantel Bankdrücken': 'bench press barbell', 'Flachbankdrücken': 'bench press barbell',
  'Kurzhantel Bankdrücken': 'dumbbell bench press', 'Hantel Bankdrücken': 'dumbbell bench press',
  'Schrägbankdrücken': 'barbell incline bench press', 'Langhantel Schrägbankdrücken': 'barbell incline bench press',
  'Kurzhantel Schrägbankdrücken': 'dumbbell incline bench press', 'Schrägbank Kurzhantel': 'dumbbell incline bench press',
  'Kreuzheben': 'barbell deadlift', 'Langhantel Kreuzheben': 'barbell deadlift',
  'Rumänisches Kreuzheben': 'barbell romanian deadlift', 'Rumänisches Kreuzheben Kurzhantel': 'dumbbell romanian deadlift',
  'Sumo Kreuzheben': 'barbell sumo deadlift', 'Good Mornings': 'barbell good morning',
  'Kniebeuge': 'barbell high bar squat', 'Kniebeugen': 'barbell high bar squat', 'Langhantel Kniebeugen': 'barbell high bar squat',
  'Frontkniebeuge': 'front squat barbell', 'Frontkniebeugen': 'front squat barbell', 'Goblet Kniebeuge': 'dumbbell goblet squat',
  'Bulgarische Kniebeuge': 'dumbbell single leg split squat', 'Bulgarian Split Squat': 'dumbbell single leg split squat',
  'Kniebeuge an der Multipresse': 'smith squat', 'Hackenschmidt Kniebeuge': 'sled hack squat',
  'Schulterdrücken': 'barbell seated overhead press', 'Überkopfdrücken': 'barbell seated overhead press', 'Militärpresse': 'barbell seated overhead press',
  'Kurzhantel Schulterdrücken': 'dumbbell seated shoulder press', 'Arnold Press': 'dumbbell arnold press',
  'Klimmzug': 'pull-up', 'Klimmzüge': 'pull-up', 'Klimmzüge im Untergriff': 'chin-up', 'Klimmzüge unterstützt': 'assisted pull-up',
  'Latzug': 'lat pulldown wide grip', 'Latziehen': 'lat pulldown wide grip', 'Latzug breit': 'lat pulldown wide grip',
  'Rudern': 'barbell bent over row', 'Langhantelrudern': 'barbell bent over row', 'Rudern vorgebeugt': 'barbell bent over row', 'Vorgebeugtes Rudern': 'barbell bent over row',
  'Kurzhantelrudern': 'dumbbell bent over row', 'Einarmiges Rudern': 'dumbbell bent over row',
  'Kabelrudern': 'cable seated row', 'Rudern am Kabel': 'cable seated row', 'Sitzendes Rudern': 'cable seated row', 'Rudern sitzend': 'cable seated row',
  'Umgekehrtes Rudern': 'inverted row', 'Aufrechtes Rudern': 'barbell upright row',
  'Beinpresse': 'sled 45° leg press', 'Beinstrecker': 'leg extension', 'Beinstrecken': 'leg extension',
  'Beinbeuger': 'lever lying leg curl', 'Beinbeugen': 'lever lying leg curl', 'Liegender Beinbeuger': 'lever lying leg curl', 'Sitzender Beinbeuger': 'lever seated leg curl',
  'Seitheben': 'dumbbell lateral raise', 'Seitenheben': 'dumbbell lateral raise', 'Seitheben Kabel': 'cable lateral raise', 'Frontheben': 'dumbbell front raise',
  'Reverse Flys': 'reverse fly dumbbell', 'Umgekehrte Fliegende': 'reverse fly dumbbell', 'Hintere Schulter Fliegende': 'reverse fly dumbbell',
  'Fliegende': 'dumbbell fly', 'Butterfly': 'lever seated fly', 'Kabelfliegende': 'cable standing fly', 'Kabelcrossover': 'cable standing fly',
  'Bizepscurl': 'dumbbell biceps curl', 'Bizeps Curls': 'dumbbell biceps curl', 'Kurzhantelcurls': 'dumbbell biceps curl', 'Langhantelcurls': 'barbell curl', 'Langhantelcurl': 'barbell curl',
  'Hammercurls': 'dumbbell hammer curl', 'Hammer Curls': 'dumbbell hammer curl', 'Scottcurl': 'dumbbell preacher curl', 'Konzentrationscurl': 'dumbbell concentration curl',
  'Trizepsdrücken am Kabel': 'cable pushdown', 'Trizeps Pushdown': 'cable pushdown', 'Kabeldrücken': 'cable pushdown', 'Trizepsdrücken mit Seil': 'cable pushdown (with rope attachment)',
  'Stirndrücken': 'barbell lying triceps extension skull crusher', 'French Press': 'barbell lying triceps extension skull crusher', 'Nackendrücken': 'barbell lying triceps extension skull crusher',
  'Dips': 'chest dip', 'Barrenstütz': 'chest dip', 'Liegestütze': 'push-up', 'Liegestütz': 'push-up',
  'Ausfallschritte': 'dumbbell lunge', 'Gehende Ausfallschritte': 'walking lunge',
  'Wadenheben': 'barbell standing calf raise', 'Wadenheben stehend': 'barbell standing calf raise', 'Wadenheben sitzend': 'lever seated calf raise',
  'Schulterzucken': 'dumbbell shrug', 'Langhantel Schulterzucken': 'barbell shrug', 'Nackenheben': 'dumbbell shrug',
  'Rückenstrecker': 'hyperextension', 'Rückenstrecken': 'hyperextension', 'Hyperextensions': 'hyperextension',
  'Beinheben hängend': 'hanging leg raise', 'Hängendes Beinheben': 'hanging leg raise',
  'Unterarmstütz': 'plank', 'Planke': 'plank', 'Pullover': 'dumbbell pullover', 'Hüftheben': 'barbell glute bridge', 'Glute Bridge': 'barbell glute bridge',
  'Bergsteiger': 'mountain climber', 'Burpees': 'burpee', 'Russische Drehung': 'russian twist'
}

// Schlüssel einheitlich über aliasKey (Umlaute, ß, Satzzeichen); englische Einträge gelten zuerst.
export const IMPORT_ALIASES = Object.freeze({
  ...Object.fromEntries(Object.entries(GERMAN_ALIASES).map(([name, target]) => [aliasKey(name), target])),
  ...ENGLISH_ALIASES
})

const STOP_WORDS = new Set(['the', 'a', 'an', 'with', 'of', 'on', 'to', 'and', 'der', 'die', 'das', 'mit'])

// Einfache Mehrzahl: "presses" -> "press", "curls" -> "curl"; "press" und kurze Wörter bleiben.
function singular(word) {
  if (word.length <= 3) return word
  if (word.endsWith('sses')) return word.slice(0, -2)
  return word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word
}

/** Wörter eines Übungsnamens: klein, ohne Satzzeichen, Abkürzungen ausgeschrieben, einfache Mehrzahl entfernt. */
export function nameTokens(name) {
  const words = String(name || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter(Boolean)
  const out = []
  for (const word of words) {
    if (STOP_WORDS.has(word)) continue
    for (const part of ABBREVIATIONS[word] || [word]) {
      out.push(singular(part))
    }
  }
  return new Set(out)
}

function jaccard(a, b) {
  if (!a.size || !b.size) return 0
  let shared = 0
  for (const token of a) if (b.has(token)) shared += 1
  return shared / (a.size + b.size - shared)
}

/** Schlüssel für die Alias-Tabelle: klein, ohne Satzzeichen, Leerzeichen einfach, Abkürzungen ausgeschrieben. */
function aliasKey(name) {
  const words = String(name || '').replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
  return words.flatMap((word) => ABBREVIATIONS[word] || [word]).join(' ')
}

/** Einmal je Katalog aufbauen (ca. 1.300 Einträge): Index für exakte Treffer und Wortmengen für ähnliche. */
export function buildImportMatcher(catalog) {
  const list = Array.isArray(catalog) ? catalog : []
  const tokens = list.map((entry) => ({ entry, sets: catalogNames(entry).map(nameTokens).filter((set) => set.size) }))
  // Varianten mit Zusatzgewicht ("weighted pull-up"): Schlüssel = übrige Wörter ohne "weighted", Wert = Eintrag mit dem kürzesten Namen.
  const weighted = new Map()
  for (const { entry, sets } of tokens) {
    for (const set of sets) {
      if (!set.has('weighted') || set.size < 2) continue
      const key = [...set].filter((token) => token !== 'weighted').sort().join(' ')
      const known = weighted.get(key)
      if (!known || set.size < known.size) weighted.set(key, { entry, size: set.size })
    }
  }
  return { index: buildCatalogIndex(list), tokens, weighted }
}

/**
 * Hat ein Katalogeintrag eine Variante mit Zusatzgewicht ("Pull-Up" -> "Weighted Pull-Up"), gib sie zurück, sonst null.
 * Gebraucht, wenn im Plantext ein Gewicht zu einer Übung steht, die im Katalog ohne Zusatzgewicht geführt wird.
 */
export function findWeightedVariant(matcher, entry) {
  if (!entry || !matcher?.weighted?.size) return null
  for (const name of catalogNames(entry)) {
    const set = nameTokens(name)
    if (!set.size || set.has('weighted')) continue
    const hit = matcher.weighted.get([...set].sort().join(' '))
    if (hit && hit.entry !== entry) return hit.entry
  }
  return null
}

/** @returns {{ status: 'exact'|'similar'|'unknown', entry: object|null, score: number }} */
export function matchImportedExercise(matcher, name) {
  const exact = findCatalogEntryByName(matcher.index, name)
  if (exact) return { status: 'exact', entry: exact, score: 1 }
  const aliasTarget = IMPORT_ALIASES[aliasKey(name)]
  const aliased = aliasTarget ? findCatalogEntryByName(matcher.index, aliasTarget) : null
  if (aliased) return { status: 'similar', entry: aliased, score: 0.9 }
  const wanted = nameTokens(name)
  let best = null
  let bestScore = 0
  for (const { entry, sets } of matcher.tokens) {
    for (const set of sets) {
      const score = jaccard(wanted, set)
      const contains = [...wanted].every((token) => set.has(token))
      // Bei gleichem Wert gewinnt ein Name, der alle gesuchten Wörter enthält, dann der kürzere (Grundübung statt Variante).
      const better = score > bestScore
        || (score === bestScore && best && ((contains && !best.contains) || (contains === best.contains && set.size < best.size)))
      if (better) {
        best = { entry, size: set.size, contains }
        bestScore = score
      }
    }
  }
  if (bestScore >= SIMILAR_MIN_SCORE) return { status: 'similar', entry: best.entry, score: Math.round(bestScore * 100) / 100 }
  // Kein Vorschlag, aber ein möglicher Treffer für den Hinweis vor „eigene Übung“ (verhindert Dubletten im eigenen Konto).
  return { status: 'unknown', entry: null, score: 0, candidate: best && bestScore >= HINT_MIN_SCORE ? best.entry : null }
}

/**
 * Katalogsuche für die Vorschau: Treffer, deren Name den Suchtext enthält, vor Treffern mit gemeinsamen Wörtern.
 * @returns {object[]} höchstens `limit` Katalogeinträge, beste zuerst
 */
export function suggestCatalogEntries(matcher, query, limit = 6) {
  const text = String(query || '').trim().toLowerCase()
  if (text.length < 2) return []
  const wanted = nameTokens(text)
  const scored = []
  for (const { entry, sets } of matcher.tokens) {
    const names = catalogNames(entry).map((n) => String(n).toLowerCase())
    const contains = names.some((n) => n.includes(text))
    const overlap = sets.reduce((max, set) => Math.max(max, jaccard(wanted, set)), 0)
    const score = contains ? 1 + overlap : overlap
    if (score < HINT_MIN_SCORE) continue
    scored.push({ entry, score, size: Math.min(...sets.map((set) => set.size), 99) })
  }
  scored.sort((a, b) => b.score - a.score || a.size - b.size)
  return scored.slice(0, Math.max(1, limit)).map((item) => item.entry)
}

const entryId = (entry) => String(entry?._id || entry?.exerciseId || entry?.id || '')
const englishName = (entry) => String(entry?.name_en || entry?.name || '')

/**
 * Antwort des Servers (`plan`) zu einer Vorschau machen: je Übung Zuordnung und Standard-Wahl.
 * Die Vorschau ist die einzige Quelle für das Anlegen; sie wird in der Ansicht nur per Wahl verändert.
 */
export function buildImportPreview(serverPlan, catalog) {
  const matcher = buildImportMatcher(catalog)
  const days = (Array.isArray(serverPlan?.days) ? serverPlan.days : []).map((day) => ({
    label: String(day?.label || ''),
    cutExercises: Number(day?.cutExercises) || 0,
    exercises: (Array.isArray(day?.exercises) ? day.exercises : []).map((item) => {
      let match = matchImportedExercise(matcher, item?.name)
      // Steht ein Gewicht im Text und gibt es die Übung auch mit Zusatzgewicht, wird diese Variante vorgeschlagen
      // (Fund Jimmy 12.12.: "Pull-Ups 3x8, 25 kg" fand nur "Pull-Up"); die Übung ohne Zusatzgewicht bleibt wählbar.
      let plainEntry = null
      let weightedEntry = null
      if (match.entry && Number(item?.weightKg) > 0 && item?.timed !== true) {
        const variant = findWeightedVariant(matcher, match.entry)
        if (variant) {
          plainEntry = match.entry
          weightedEntry = variant
          match = { status: 'similar', entry: variant, score: match.score }
        }
      }
      return {
        name: String(item?.name || ''),
        sets: item?.sets,
        // Nur im Modus „Workout aus Text“ vom Server mitgeliefert (null = im Text nicht angegeben)
        reps: Number.isInteger(item?.reps) ? item.reps : null,
        weightKg: item?.weightKg ?? null,
        muscleGroup: item?.muscleGroup || 'other',
        timed: item?.timed === true,
        match: match.status,
        entry: match.entry,
        candidate: match.candidate || null,
        plainEntry,
        weightedEntry,
        picked: false,
        choice: match.status === 'unknown' ? 'custom' : 'catalog'
      }
    })
  }))
  const cut = serverPlan?.cut || {}
  return {
    name: String(serverPlan?.name || ''),
    days,
    weeksDetected: serverPlan?.weeksDetected === true,
    weightsInPercent: serverPlan?.weightsInPercent === true,
    moreDays: serverPlan?.moreDays === true,
    cut: {
      days: Number(cut.days) || 0,
      dayLabels: Array.isArray(cut.dayLabels) ? cut.dayLabels : [],
      exercises: Number(cut.exercises) || 0,
      exerciseNames: Array.isArray(cut.exerciseNames) ? cut.exerciseNames : []
    }
  }
}

/** Schlüssel einer Zeile für die Doppelt-Prüfung: Katalog-ID bzw. Name der eigenen Übung; null = weggelassen. */
function rowKey(ex) {
  if (ex.choice === 'skip') return null
  if (ex.choice === 'catalog' && ex.entry) return `id:${entryId(ex.entry)}`
  return `custom:${String(ex.name || '').trim().toLowerCase()}`
}

/**
 * Zeilen, die dieselbe Übung am selben Tag ein zweites Mal enthalten (`"<Tag>-<Zeile>"`). Der Plan nimmt je Tag jede Übung
 * nur einmal (wie der Plan-Builder), die erste bleibt; die Vorschau markiert die weiteren, damit sichtbar ist, was gespeichert wird.
 */
export function findDuplicateRows(preview) {
  const out = new Set()
  ;(preview?.days || []).forEach((day, d) => {
    const seen = new Set()
    day.exercises.forEach((ex, e) => {
      const key = rowKey(ex)
      if (!key) return
      if (seen.has(key)) out.add(`${d}-${e}`)
      seen.add(key)
    })
  })
  return out
}

export function countImportStats(preview) {
  const all = (preview?.days || []).flatMap((day) => day.exercises)
  const duplicates = findDuplicateRows(preview).size
  return {
    days: (preview?.days || []).length,
    exercises: all.filter((ex) => ex.choice !== 'skip').length - duplicates,
    duplicates,
    similar: all.filter((ex) => ex.match === 'similar').length,
    custom: all.filter((ex) => ex.choice === 'custom').length,
    skipped: all.filter((ex) => ex.choice === 'skip').length,
    startWeights: all.filter((ex) => ex.choice !== 'skip' && ex.weightKg && !ex.timed).length
  }
}

/**
 * Begriffe für die Admin-Liste (Absprache Jimmy 31.12.): Übungen ohne Katalogtreffer und solche, die der Nutzer selbst
 * einer Katalogübung zugeordnet hat. Nur Name + Katalog-ID, keine Zahlen, kein Text. Übersprungene Übungen zählen nicht.
 */
export function unmappedTermReports(preview) {
  const out = []
  for (const day of preview?.days || []) {
    for (const ex of day.exercises || []) {
      if (ex.choice === 'skip' || !ex.name) continue
      if (ex.match !== 'unknown' && !ex.picked) continue
      const id = ex.choice === 'catalog' && ex.entry ? entryId(ex.entry) : ''
      out.push({ name: String(ex.name).slice(0, 60), ...(id ? { targetId: id } : {}) })
    }
  }
  return out.slice(0, 30)
}

/** Neue Wahl für eine Übung (ändert die Vorschau nicht, gibt eine neue zurück). 'catalog' nur, wenn es einen Katalogeintrag gibt. */
export function setExerciseChoice(preview, dayIndex, exIndex, choice) {
  return {
    ...preview,
    days: preview.days.map((day, i) => (i !== dayIndex ? day : {
      ...day,
      exercises: day.exercises.map((ex, j) => {
        if (j !== exIndex) return ex
        if (choice === 'catalog' && !ex.entry) return ex
        return ['catalog', 'custom', 'skip'].includes(choice) ? { ...ex, choice } : ex
      })
    }))
  }
}

/** Katalogeintrag von Hand wählen (Suche oder Hinweis): gilt als bewusste Wahl, nicht mehr als automatischer Vorschlag. */
export function pickCatalogEntry(preview, dayIndex, exIndex, entry, { manual = true } = {}) {
  if (!entry || !entryId(entry)) return preview
  return {
    ...preview,
    days: preview.days.map((day, i) => (i !== dayIndex ? day : {
      ...day,
      exercises: day.exercises.map((ex, j) => (j !== exIndex ? ex : { ...ex, entry, choice: 'catalog', picked: manual }))
    }))
  }
}

/** Eigene Übungen, die vor dem Speichern angelegt werden müssen (je Name einmal). `key` = Schlüssel für `createdIds`. */
export function customExercisesToCreate(preview) {
  const seen = new Set()
  const out = []
  for (const day of preview?.days || []) {
    for (const ex of day.exercises) {
      if (ex.choice !== 'custom') continue
      const key = ex.name.trim().toLowerCase()
      if (!key || seen.has(key)) continue
      seen.add(key)
      out.push({ key, name: ex.name.trim().slice(0, 60), muscleGroup: ex.muscleGroup || 'other', ...measureModeField(ex.timed ? 'time' : 'weight') })
    }
  }
  return out
}

/**
 * Eingabe für `createTrainingPlan` aus der bestätigten Vorschau.
 * @param {object} preview
 * @param {{ createdIds?: Map<string, string>, planName?: string, dayFallback?: (n: number) => string }} [options]
 *   `createdIds`: kleingeschriebener Name -> ID der eben angelegten eigenen Übung
 * @returns {{ name: string, days: object[] }}
 */
export function previewToPlanInput(preview, { createdIds = new Map(), planName = '', dayFallback = (n) => `Day ${n}` } = {}) {
  const days = []
  for (const day of preview?.days || []) {
    const exercises = []
    const usedIds = new Set() // eine Übung je Tag nur einmal (wie im Plan-Builder)
    for (const ex of day.exercises) {
      if (ex.choice === 'skip') continue
      const isCatalog = ex.choice === 'catalog' && ex.entry
      const exerciseId = isCatalog ? entryId(ex.entry) : createdIds.get(ex.name.trim().toLowerCase())
      if (!exerciseId || usedIds.has(exerciseId)) continue
      usedIds.add(exerciseId)
      // Messart und Gewicht richten sich nach der Übung selbst (Katalog) bzw. der Angabe der KI (eigene Übung).
      const mode = isCatalog ? ex.entry.measureMode : (ex.timed ? 'time' : 'weight')
      const weighted = !mode || mode === 'weight'
      exercises.push({
        exerciseId,
        name: isCatalog ? englishName(ex.entry) : ex.name.trim(),
        muscleGroup: isCatalog ? (ex.entry.muscleGroup || '') : (ex.muscleGroup || ''),
        category: isCatalog ? (ex.entry.category || '') : '',
        sets: ex.sets,
        measureMode: mode,
        ...(weighted && ex.weightKg ? { startWeight: ex.weightKg } : {})
      })
    }
    if (!exercises.length) continue
    days.push({
      label: cleanPlanText(day.label, PLAN_LIMITS.maxLabel) || dayFallback(days.length + 1),
      type: deriveDayType(exercises),
      goal: 'hypertrophy',
      exercises
    })
  }
  return { name: cleanPlanText(planName || preview?.name, PLAN_LIMITS.maxName), days: days.slice(0, PLAN_LIMITS.maxDays) }
}

// --- Workout aus Text (Absprache Jimmy 15.12.): EIN Workout statt Plan, mit Wiederholungen ----------------------------------

// Ab so vielen Wiederholungen gilt ein Satz nicht mehr als Kraft-Satz (gleiche Grenze wie die Kraft-Zielbereiche 3-6 in
// utils/weightSuggestion.js REP_TARGETS: Grundübungen 3-6, 7 = Übergang)
export const STRENGTH_MAX_REPS = 6
const DEFAULT_REPS = { strength: 5, hypertrophy: 10 }

/**
 * Fokus des Workouts aus den Wiederholungen (feste Regel, Absprache Jimmy 15.12.): liegt die Mehrheit der Sätze bei höchstens
 * 6 Wiederholungen, ist es Kraft, sonst Muskelaufbau. Zählt nur Sätze mit Wiederholungen von nicht weggelassenen Übungen
 * (Zeit-Übungen zählen nicht). Gleichstand und alles ab 7 = Muskelaufbau. Keine Angabe im Text: null (der Nutzer wählt).
 * @returns {'strength'|'hypertrophy'|null}
 */
export function detectWorkoutFocus(preview) {
  let strength = 0
  let total = 0
  const duplicates = findDuplicateRows(preview)
  for (const [dIndex, day] of (preview?.days || []).slice(0, 1).entries()) {
    for (const [eIndex, ex] of day.exercises.entries()) {
      if (duplicates.has(`${dIndex}-${eIndex}`) || ex.choice === 'skip' || ex.timed || !Number.isInteger(ex.reps) || ex.reps < 1) continue
      const sets = Math.max(1, Math.min(PLAN_LIMITS.maxSets, Number(ex.sets) || 3))
      total += sets
      if (ex.reps <= STRENGTH_MAX_REPS) strength += sets
    }
  }
  if (!total) return null
  return strength * 2 > total ? 'strength' : 'hypertrophy'
}

/** Sätze und Wiederholungen einer Zeile ändern (neue Vorschau). Sätze 1 bis Planmaximum, Wiederholungen 1-100 oder leer. */
export function setExerciseNumbers(preview, dayIndex, exIndex, { sets, reps } = {}) {
  const clampInt = (value, min, max) => {
    const n = typeof value === 'number' ? value : /^\s*\d{1,3}\s*$/.test(String(value)) ? Number(value) : NaN
    return Number.isInteger(n) ? Math.min(max, Math.max(min, n)) : null
  }
  return {
    ...preview,
    days: preview.days.map((day, i) => (i !== dayIndex ? day : {
      ...day,
      exercises: day.exercises.map((ex, j) => {
        if (j !== exIndex) return ex
        const next = { ...ex }
        if (sets !== undefined) next.sets = clampInt(sets, 1, PLAN_LIMITS.maxSets) ?? ex.sets
        if (reps !== undefined) next.reps = clampInt(reps, 1, 100)
        return next
      })
    }))
  }
}

/**
 * Übungen des Workouts aus der bestätigten Vorschau (nur der erste Tag): Format wie beim Start eines Plan-Tags
 * (`buildTemplateExercise`), dazu die Wiederholungen aus dem Text in jedem Satz. Ohne Angabe im Text gilt der Standard des Fokus.
 * Gewicht aus dem Text ist in allen Sätzen vorbelegt (nur bei Gewicht-Übungen). Je Übung nur einmal.
 * @param {object} preview
 * @param {{ createdIds?: Map<string, string>, goal?: 'strength'|'hypertrophy' }} [options]
 */
export function previewToWorkoutExercises(preview, { createdIds = new Map(), goal = 'hypertrophy' } = {}) {
  const day = (preview?.days || [])[0]
  if (!day) return []
  const fallbackReps = DEFAULT_REPS[goal === 'strength' ? 'strength' : 'hypertrophy']
  const out = []
  const used = new Set()
  for (const ex of day.exercises) {
    if (ex.choice === 'skip') continue
    const isCatalog = ex.choice === 'catalog' && ex.entry
    const id = isCatalog ? entryId(ex.entry) : createdIds.get(ex.name.trim().toLowerCase())
    if (!id || used.has(id)) continue
    used.add(id)
    const base = isCatalog
      ? { ...ex.entry, _id: id }
      : { _id: id, name: ex.name.trim(), name_en: ex.name.trim(), muscleGroup: ex.muscleGroup || '', ...measureModeField(ex.timed ? 'time' : 'weight') }
    const sets = Math.max(1, Math.min(PLAN_LIMITS.maxSets, Number(ex.sets) || 3))
    const built = buildTemplateExercise(base, sets, ex.weightKg)
    const repsMode = sanitizeMeasureMode(base.measureMode) !== 'time'
    if (repsMode) {
      const reps = Number.isInteger(ex.reps) && ex.reps >= 1 ? ex.reps : fallbackReps
      built.reps = reps
      built.setDetails = built.setDetails.map((set) => ({ ...set, reps }))
    }
    out.push(built)
  }
  return out
}
