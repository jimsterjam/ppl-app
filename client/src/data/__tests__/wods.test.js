import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { WODS, WOD_FORMATS, WOD_RESULT_TYPES, WOD_EQUIPMENT, getWodById } from '../wods.js'
import { wodForDate, wodDayNumber } from '@/utils/wodDaily'
import { messages } from '@/i18n'
import { findExerciseDemo } from '@/utils/exerciseDemo/demos'

const here = path.dirname(fileURLToPath(import.meta.url))
const catalog = JSON.parse(fs.readFileSync(path.resolve(here, '../../../public/data/default-exercises.json'), 'utf8'))
const catalogList = Array.isArray(catalog) ? catalog : catalog.exercises
const catalogById = new Map(catalogList.map((e) => [String(e.id), e]))

function allMovements(w) {
  return [...(w.movements || []), ...(w.minutes || []).flat()]
}

describe('WODs: Aufbau', () => {
  it('30 Workouts mit eindeutigen, stabilen IDs und Schlüsseln', () => {
    expect(WODS).toHaveLength(30)
    expect(new Set(WODS.map((w) => w.id)).size).toBe(WODS.length)
    expect(new Set(WODS.map((w) => w.key)).size).toBe(WODS.length)
    for (const w of WODS) expect(w.id).toMatch(/^wod-\d{2}$/)
    expect(getWodById('wod-05')?.key).toBe('wod05')
    expect(getWodById('gibt-es-nicht')).toBeNull()
  })

  it('Format, Ergebnisart und Pflichtfelder passen zusammen', () => {
    for (const w of WODS) {
      expect(WOD_FORMATS).toContain(w.format)
      expect(WOD_RESULT_TYPES).toContain(w.resultType)
      w.equipment.forEach((e) => expect(WOD_EQUIPMENT).toContain(e))
      if (w.format === 'amrap') {
        expect(w.resultType, w.id).toBe('rounds')
        expect(w.durationMin).toBeGreaterThan(0)
        expect(w.movements.length).toBeGreaterThan(0)
      }
      if (w.format === 'forTime') {
        expect(w.resultType, w.id).toBe('time')
        expect(w.timeCapMin, w.id).toBeGreaterThan(0)
        // entweder feste Runden oder eine Leiter
        expect(Boolean(w.rounds) !== Boolean(w.ladder), w.id).toBe(true)
      }
      if (w.format === 'emom') {
        expect(w.resultType, w.id).toBe('none')
        expect(w.minutes.length).toBeGreaterThanOrEqual(2)
        expect(w.durationMin % w.minutes.length, `${w.id}: Dauer muss durch die Zahl der Minuten-Aufgaben teilbar sein`).toBe(0)
      }
      if (w.format === 'tabata') {
        expect(w.resultType, w.id).toBe('none')
        expect(w.tabata.workSec).toBe(20)
        expect(w.tabata.restSec).toBe(10)
        expect(w.tabata.rounds).toBe(8)
      }
    }
  })

  it('jede Übung gibt es im Katalog (ID und englischer Name stimmen überein) und hat genau eine Mengenangabe', () => {
    for (const w of WODS) {
      for (const mv of allMovements(w)) {
        const entry = catalogById.get(mv.exerciseId)
        expect(entry, `${w.id}: Katalog-ID ${mv.exerciseId} fehlt`).toBeTruthy()
        expect(String(entry.name_en || '').toLowerCase(), `${w.id}: Name passt nicht zur ID ${mv.exerciseId}`).toBe(mv.exercise)
        const amounts = ['reps', 'seconds', 'meters'].filter((k) => mv[k] != null)
        const needsNone = w.format === 'tabata' || Boolean(w.ladder)
        expect(amounts.length, `${w.id}/${mv.exercise}`).toBe(needsNone ? 0 : 1)
      }
    }
  })

  it('keine doppelten Workouts (gleiche Übungen, gleiches Format, gleiche Mengen)', () => {
    const sig = (w) => JSON.stringify([w.format, w.rounds, w.ladder, w.durationMin, allMovements(w).map((x) => [x.exercise, x.reps, x.seconds, x.meters])])
    expect(new Set(WODS.map(sig)).size).toBe(WODS.length)
  })
})

describe('WODs: Texte (DE + EN)', () => {
  for (const lang of ['de', 'en']) {
    it(`${lang}: Titel, Formate, Geräte und alle Workouts haben Texte`, () => {
      const t = messages[lang].wod
      expect(t.title).toBeTruthy()
      for (const f of WOD_FORMATS) {
        expect(t.formats[f]?.name, `${lang} format ${f}`).toBeTruthy()
        expect(t.formats[f]?.explain, `${lang} format ${f}`).toBeTruthy()
      }
      for (const e of WOD_EQUIPMENT) expect(t.equipment[e], `${lang} equipment ${e}`).toBeTruthy()
      for (const w of WODS) {
        const item = t.items[w.key]
        expect(item?.name, `${lang} ${w.key}`).toBeTruthy()
        expect(item?.easier, `${lang} ${w.key}`).toBeTruthy()
        expect(item?.harder, `${lang} ${w.key}`).toBeTruthy()
      }
      expect(Object.keys(t.items).sort()).toEqual(WODS.map((w) => w.key).sort())
    })
  }
})

// Benchmark-Wächter (Absprache 07.12.): Kein Workout enthält ALLE Übungen eines bekannten benannten
// Workouts anderer Anbieter (Girls- und Hero-Listen), und kein Text enthält Markennamen oder deren
// Workout-Namen. Die Liste stammt aus dem Abgleich vom 07.12. (WodBase Girls, offizielle Hero-Liste);
// bei neuen Workouts erweitern, wenn weitere Quellen geprüft werden.
const BENCHMARKS = {
  Fran: ['thruster', 'pull-up'],
  Cindy: ['pull-up', 'push-up', 'squat'],
  Chelsea: ['pull-up', 'push-up', 'squat'],
  Mary: ['handstand push-up', 'pistol', 'pull-up'],
  Angie: ['pull-up', 'push-up', 'sit-up', 'squat'],
  Barbara: ['pull-up', 'push-up', 'sit-up', 'squat'],
  Candy: ['pull-up', 'push-up', 'squat'],
  Helen: ['swing', 'pull-up'],
  Eva: ['swing', 'pull-up'],
  Diane: ['deadlift', 'handstand push-up'],
  Elizabeth: ['squat clean', 'ring dip'],
  Nancy: ['overhead squat'],
  Jack: ['push press', 'swing', 'box jump'],
  Bell: ['deadlift', 'pull-up', 'front squat'],
  Josh: ['overhead squat', 'pull-up'],
  Loredo: ['squat', 'push-up', 'walking lunge'],
  Dork: ['double-under', 'swing', 'burpee'],
  Annie: ['double-under', 'sit-up'],
  JT: ['handstand push-up', 'ring dip', 'push-up'],
  Nutts: ['handstand push-up', 'deadlift', 'box jump', 'pull-up'],
  // Erweiterung 09.12. (Absprache Jimmy: nichts, was auf geschützte Workouts schließen lässt)
  Murph: ['pull-up', 'push-up', 'squat'],
  DT: ['deadlift', 'power clean', 'push jerk'],
  Linda: ['deadlift', 'bench press', 'clean'],
  Lynne: ['bench press', 'pull-up'],
  Grace: ['clean and jerk'],
  Isabel: ['snatch'],
  Karen: ['wall ball'],
  Jackie: ['row', 'thruster', 'pull-up'],
  Kelly: ['box jump', 'wall ball'],
  Amanda: ['muscle-up', 'squat snatch']
}
// Weitere Namen bekannter benannter Workouts: nur als Namen geprüft (kein Workout, Text oder Name darf so heißen)
const BENCHMARK_NAMES_ONLY = ['Amanda', 'Nicole', 'Kelly', 'Lynne', 'Linda', 'Grace', 'Isabel', 'Karen', 'Jackie', 'Michael', 'Chad', 'Badger', 'Hansen', 'Fight Gone Bad', 'Filthy Fifty', 'Death by', 'Murph', 'DT', 'Nate', 'Randy', 'Daniel', 'Tommy V']
// Bekannte Wiederholungsschemata benannter Workouts: auch mit anderen Übungen und anderem Namen nicht übernehmen
const BENCHMARK_LADDERS = [[21, 15, 9], [9, 15, 21], [50, 40, 30, 20, 10], [10, 9, 8, 7, 6, 5, 4, 3, 2, 1], [5, 10, 15], [15, 12, 9], [27, 21, 15, 9]]

function tokens(name) {
  const n = String(name).toLowerCase()
    .replace(/^(barbell|dumbbell|kettlebell) /, '')
    .replace(/ kettlebell$/, '')
  const out = new Set([n])
  if (n === 'bodyweight squat') out.add('squat')
  if (n === 'kettlebell swing') out.add('swing')
  if (n.includes('sit-up')) out.add('sit-up')
  return out
}

describe('WODs: Benchmark-Wächter', () => {
  it('kein Workout enthält alle Übungen eines bekannten benannten Workouts', () => {
    for (const w of WODS) {
      const have = new Set()
      allMovements(w).forEach((mv) => tokens(mv.exercise).forEach((t) => have.add(t)))
      for (const [name, need] of Object.entries(BENCHMARKS)) {
        const all = need.every((x) => have.has(x))
        expect(all, `${w.id} enthält alle Übungen von „${name}“`).toBe(false)
      }
    }
  })

  it('Schema-Wächter: keine Leiter entspricht dem Wiederholungsschema eines bekannten benannten Workouts', () => {
    for (const w of WODS) {
      if (!w.ladder) continue
      const key = JSON.stringify(w.ladder)
      expect(BENCHMARK_LADDERS.map((l) => JSON.stringify(l)), `${w.id} übernimmt das Schema ${key}`).not.toContain(key)
    }
  })

  it('Gegenfall: der Schema-Wächter erkennt 21-15-9 und die Name-Liste ist vollständig geprüft', () => {
    expect(BENCHMARK_LADDERS.map((l) => JSON.stringify(l))).toContain(JSON.stringify([21, 15, 9]))
    const names = [...WODS.map((w) => messages.de.wod.items[w.key].name.toLowerCase())]
    for (const n of BENCHMARK_NAMES_ONLY) expect(names, `Name „${n}“`).not.toContain(n.toLowerCase())
  })

  it('Gegenfall: der Wächter erkennt eine Kopie (Fran = Thruster + Pull-up)', () => {
    const copy = { id: 'x', movements: [{ exercise: 'barbell thruster' }, { exercise: 'pull-up' }] }
    const have = new Set()
    allMovements(copy).forEach((mv) => tokens(mv.exercise).forEach((t) => have.add(t)))
    expect(BENCHMARKS.Fran.every((x) => have.has(x))).toBe(true)
  })

  it('Workout-Namen sind in beiden Sprachen englisch und gleich (wie die Übungsnamen, Absprache 07.12.)', () => {
    for (const w of WODS) expect(messages.de.wod.items[w.key].name, w.key).toBe(messages.en.wod.items[w.key].name)
  })

  it('keine Markennamen und keine Namen benannter Workouts in Texten oder Daten', () => {
    const own = fs.readFileSync(path.resolve(here, '../wods.js'), 'utf8')
    const texts = JSON.stringify(messages.de.wod) + JSON.stringify(messages.en.wod) + own
    expect(texts.toLowerCase()).not.toContain('crossfit')
    const names = [...WODS.map((w) => messages.de.wod.items[w.key].name), ...WODS.map((w) => messages.en.wod.items[w.key].name)]
    const known = Object.keys(BENCHMARKS).map((n) => n.toLowerCase())
    for (const n of names) expect(known, `Name „${n}“ ist ein bekannter Benchmark-Name`).not.toContain(n.toLowerCase())
  })
})

describe('Tages-Auswahl', () => {
  it('derselbe Kalendertag ergibt immer dasselbe Workout, egal zu welcher Uhrzeit', () => {
    const a = wodForDate(new Date(2026, 11, 7, 0, 0, 1))
    const b = wodForDate(new Date(2026, 11, 7, 23, 59, 59))
    expect(a.id).toBe(b.id)
  })

  it('jeden Tag das nächste Workout, nach 30 Tagen wieder das erste (über Monats-, Jahres- und Zeitumstellungsgrenzen)', () => {
    let day = new Date(2026, 2, 20) // vor der Umstellung auf Sommerzeit
    let prev = WODS.findIndex((w) => w.id === wodForDate(day).id)
    for (let i = 0; i < 400; i++) {
      day = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1, 12)
      const idx = WODS.findIndex((w) => w.id === wodForDate(day).id)
      expect(idx).toBe((prev + 1) % WODS.length)
      prev = idx
    }
  })

  it('alle 30 Workouts kommen innerhalb von 30 Tagen genau einmal dran', () => {
    const ids = new Set()
    for (let i = 0; i < WODS.length; i++) ids.add(wodForDate(new Date(2026, 5, 1 + i)).id)
    expect(ids.size).toBe(WODS.length)
  })

  it('Tageszahl ist unabhängig von der Uhrzeit; leere Liste ergibt null', () => {
    expect(wodDayNumber(new Date(2026, 0, 1, 3))).toBe(wodDayNumber(new Date(2026, 0, 1, 22)))
    expect(wodForDate(new Date(), [])).toBeNull()
  })
})

describe('WODs: Medien der Übungen', () => {
  it('jede Übung hat ein Bild, ein Video oder eine Strichfigur (nie eine leere Karte)', () => {
    const ids = new Set(WODS.flatMap((w) => [...(w.movements || []), ...(w.minutes || []).flat()]).map((mv) => mv.exerciseId))
    for (const id of ids) {
      const entry = catalogById.get(id)
      expect(entry, `Katalog ohne ${id}`).toBeTruthy()
      const hasMedia = Boolean(entry.thumbnailStaticUrl || entry.thumbnailUrl || entry.imageUrl || entry.mediaUrl)
      expect(hasMedia || Boolean(findExerciseDemo(entry)), `Übung ${id} (${entry.name_en}) ohne Bild, Video und Strichfigur`).toBe(true)
    }
  })
})

