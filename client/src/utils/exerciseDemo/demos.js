import { keyPositions, joints } from './engine.js'

// Haltungen der Strichfiguren-Demos (siehe engine.js). Nur für Übungen OHNE Foto/Video im Katalog; Schlüssel ist die Katalog-ID.
// Aufbau einer Demo:
//   id, name_en   Katalogeintrag (Test gleicht beides mit default-exercises.json ab)
//   hot           arbeitende Zone: 'torso' | 'arms' | 'legs' (genau eine Gruppe)
//   keys          Schlüsselhaltungen, gleichmäßig auf t = 0..1 verteilt (eine = statisch)
//   phases        Ablauf [{ d, from, to, hold?, linear? }]; hold = am Endpunkt wird gehalten (Leuchten); linear = gleichmäßige
//                 Geschwindigkeit statt weichem Anfahren/Bremsen. Fehlt phases = statisch.
//   anchor        fester Punkt der Figur (Standard 'wrist'; 'hip' für Liegen, 'toe' für Stehen am Boden)
//   props         { bar: true, box: true } Hang an der Stange (mit Einstiegskiste) | { wall: true } Wand hinter dem Rücken |
//                 { barbell: true } Hantelscheibe am Handgelenk | { tall: true } höhere Zeichenfläche für stehende Bewegungen
//   kind          'dynamic' = Bewegung mit Wdh./kg (kein Halten, keine Zeitmessung): Schleife ohne Haltephase, die letzte Haltung
//                 muss der ersten entsprechen (Test), sonst springt die Schleife
//   keyTimes      relative Dauer jedes Schritts zwischen den Schlüsselhaltungen (Länge = Haltungen - 1), sonst gleichmäßig; mit smooth
//   lift          (in einer Haltung) Höhe über dem Ankerpunkt in Einheiten: Sprung, Füße verlassen den Boden
//   flow          0..1, nur mit keyTimes: Anteil der Bewegung, der an Umkehrpunkten erhalten bleibt (0 = Gelenk hält dort kurz an), für fließende Abläufe
//   stops         Indizes von Schlüsselhaltungen, an denen die Bewegung anhält (für eine Pause, siehe phases)
//   smooth        true = fließende Bewegung: kubisch durch die Schlüsselhaltungen, ohne Geschwindigkeitssprung (nur für Bewegungen)
//   restT         Zeitpunkt (0..1) des Ruhebilds für Standbild und "Bewegung reduzieren" (Standard 1 = Endhaltung)
// Winkel: 0 = nach rechts, 90 = nach unten. Neue Demos nur mit Vorschaubild zur Freigabe (Genauigkeit der Haltung).

const PLANK = { torso: -7, head: -12, uarm: 90, farm: 0, thigh: 173, shin: 173, foot: 83 }

const TUCK_START = { torso: -10, head: 5, uarm: 105, farm: 105, thigh: 35, shin: 145, foot: 0 }
const TUCK_HOLD = { torso: 0, head: 14, uarm: 105, farm: 105, thigh: 30, shin: 205, foot: 175 }

const HANG_STAND = { torso: -78, head: -60, uarm: -72, farm: -72, thigh: 90, shin: 90, foot: 0 }
// HANG_STEP so gewählt, dass die Füße beim Absteigen nicht durch die Kistenkante laufen (Test in demos.test.js)
const HANG_STEP = { torso: -85, head: -62, uarm: -76, farm: -76, thigh: 50, shin: 115, foot: 0 }
const HANG = { torso: -90, head: -62, uarm: -90, farm: -90, thigh: 90, shin: 92, foot: 15 }

// --- Weitere Halteübungen (Haltungen von Jimmy per Vorschaubild freizugeben, bevor der PR gemergt wird) ---
// Liegestütz-Start für Hollow/Arch: flach auf dem Boden (Anker: Hüfte am Boden)
const LIE_SUPINE = { torso: 0, head: -35, uarm: 0, farm: 0, thigh: 180, shin: 180, foot: -80 }
// foot -169 = 191 Grad, aber auf kurzem Weg vom flachen Start (-80): sonst dreht sich der Fuß beim Übergang einmal um und taucht durch den Boden
const HOLLOW = { torso: -9, head: -4, uarm: -9, farm: -9, thigh: 191, shin: 191, foot: -169 }
const LIE_PRONE = { torso: 0, head: -30, uarm: 0, farm: 0, thigh: 180, shin: 180, foot: 180 }
const ARCH = { torso: -11, head: -48, uarm: -30, farm: -30, thigh: 193, shin: 197, foot: 205 }
// Wall Sit: Anker Zehen am Boden, Wand hinter dem Rücken
const WALL_STAND = { torso: -90, head: -82, uarm: 90, farm: 90, thigh: 59, shin: 59, foot: 0 }
const WALL_SIT = { torso: -90, head: -82, uarm: 64, farm: 70, thigh: 0, shin: 90, foot: 0 }
// Crow Pose: Start = Hocke (wie Tuck Planche), Haltung = Knie auf den Oberarmen
const CROW = { torso: 25, head: 15, uarm: 160, farm: 80, thigh: 45, shin: 192, foot: 190 }
// Barren-Stütz (Anker: Handgelenk an den Holmen, Körper hängt darunter)
// Oberkörper leicht nach vorn geneigt (Schulter vor der Hüfte), Arme senkrecht gestreckt, Knie leicht nach vorn gebeugt
const SUPPORT = { torso: -78, head: -68, uarm: 90, farm: 90, thigh: 60, shin: 95, foot: 15 }
// Flexed Arm Hang: Start = Hang, Ende = Kinn über der Stange
const FLEXED = { torso: -90, head: -68, uarm: 112, farm: -112, thigh: 94, shin: 95, foot: 15 }
// Front Lever (Straddle) und Back-Lever-Stufen: Start = Hang an gestreckten Armen
const FL_STRADDLE = { torso: 0, head: -40, uarm: -90, farm: -90, thigh: 180, shin: 180, foot: 180, spread: 12 }
const BL_TUCK = { torso: 0, head: 28, uarm: -106, farm: -106, thigh: 35, shin: 205, foot: 190 }
const BL_ADV_TUCK = { torso: 0, head: 28, uarm: -106, farm: -106, thigh: 90, shin: 180, foot: 180 }
const BL_STRADDLE = { torso: 0, head: 28, uarm: -106, farm: -106, thigh: 180, shin: 180, foot: 180, spread: 12 }

// --- Flutter Kicks (Rückenlage, ohne Bank; Anker Hüfte am Boden) ---
// Ersetzt das Katalog-Video, das eine Person in Bauchlage auf einer Bank zeigt (Meldung Jimmy 08.12.): Die Übung wird in Rückenlage ausgeführt, die Beine
// sind gestreckt und wenige Zentimeter vom Boden gehoben, abwechselnd hebt sich ein Bein etwas höher als das andere. Kopf liegt auf dem Boden, die Hände neben dem Körper.
// Das vordere Bein (thigh/shin/foot) und das hintere (= vorderes + spread) tauschen die Höhe: A = vorderes Bein oben (26° über dem Boden), hinteres unten (10°).
const FLUTTER_BASE = { torso: 0, head: -35, uarm: 184, farm: 180 }
const FLUTTER_A = { ...FLUTTER_BASE, thigh: 206, shin: 206, foot: 206, spread: -16 }
const FLUTTER_B = { ...FLUTTER_BASE, thigh: 190, shin: 190, foot: 190, spread: 16 }

// --- Bodyweight Squat (Kniebeuge mit Körpergewicht; Anker Zehen) ---
// Ersetzt das Katalog-Video, das einen Split Squat mit hinterem Fuß auf einer Bank zeigt (Meldung Jimmy 08.12.): Die Übung geht beidbeinig, schulterbreit, ohne Bank.
// Stand: Arme hängen locker; Tiefe: Oberschenkel etwa parallel zum Boden, Brust hoch, Rücken gerade, Arme nach vorn zum Gleichgewicht.
const SQUAT_STAND = { torso: -90, head: -86, uarm: 90, farm: 90, thigh: 88, shin: 92, foot: 0 }
const SQUAT_DEEP = { torso: -58, head: -62, uarm: 0, farm: 0, thigh: 8, shin: 112, foot: 0 }

const HOLD_PHASES = [{ d: 1.0, from: 0, to: 0 }, { d: 1.5, from: 0, to: 1 }, { d: 2.8, from: 1, to: 1, hold: true }, { d: 1.3, from: 1, to: 0 }]

// --- Clean (Langhantel; Füße am Boden, Anker Zehen; Hantel = Scheibe am Handgelenk) ---
// Schlüsselhaltungen nach der Bewegungsbeschreibung: Setup (Hüfte etwas höher als die Knie, Rücken flach, Schultern vor der Stange),
// erster Zug (Rückenwinkel gleich, Hüfte und Schultern steigen zusammen, Arme gestreckt), Power Position, Streckung auf den Fußballen
// (Arme noch gestreckt), Arme beugen, Untertauchen und Fangen (Stange liegt schon auf den Schultern, Oberkörper leicht nach vorn), Aufstehen, Ablegen.
const CLEAN_SETUP = { torso: -34, head: -48, uarm: 93.4, farm: 93.4, thigh: 7, shin: 109, foot: 0 }
const CLEAN_FIRST_PULL = { torso: -34, head: -48, uarm: 94.1, farm: 94.1, thigh: 37, shin: 100, foot: 0 }
const CLEAN_POWER = { torso: -49, head: -66, uarm: 102.3, farm: 102.3, thigh: 51, shin: 94, foot: 0 }
const CLEAN_EXTENSION = { torso: -92, head: -84, uarm: 84.4, farm: 84.4, thigh: 95, shin: 92, foot: 38 }
const CLEAN_PULL_UNDER = { torso: -90, head: -84, uarm: 70, farm: -60, thigh: 50, shin: 118, foot: 0 }
const CLEAN_CATCH = { torso: -76, head: -70, uarm: 0, farm: -165, thigh: 25, shin: 132, foot: 0 }
const CLEAN_STAND = { torso: -88, head: -86, uarm: 0, farm: -165, thigh: 84, shin: 94, foot: 0 }
const CLEAN_LOWER = { torso: -88, head: -80, uarm: 88.4, farm: 68.3, thigh: 86, shin: 93, foot: 0 }

// --- Snatch (Reißen; Langhantel mit sehr breitem Griff vom Boden über den Kopf) ---
// Breiter Griff (Jimmy 30.11.): die Arme bleiben während der ganzen Bewegung möglichst gestreckt. Von vorn steht die Stange im Stehen auf Hüfthöhe
// (Hüftbeuge); dadurch ist der Arm in der Seitenansicht nur so lang wie der Rumpf (Schulter bis Hüfte). Das bildet arm: 0.86 nach (Armlänge als Faktor).
// Zug am Bein entlang (Stange hat Kontakt), Oberkörper beim Hochziehen leicht zurückgelehnt, dann Sprung unter die Hantel und Fangen mit gestreckten
// Armen in der tiefen Überkopf-Hocke (Stange über dem Mittelfuß), Aufstehen (1 s Pause), Ablegen. Kopf neutral nach vorn (Referenzvideos 29./30.11.).
const WIDE = 0.86
// Start (Jimmy 30.11.): Knie 0,22 vor den Zehen, Schultern deutlich (0,21) vor der Stange, Arme gestreckt, Stange berührt das Schienbein knapp unter der Mitte (48 %)
const SNATCH_SETUP = { torso: -33, head: -54, uarm: 99.6, farm: 99.6, thigh: 3, shin: 125, foot: 0, arm: WIDE }
const SNATCH_FIRST_PULL = { torso: -33, head: -56, uarm: 91.8, farm: 91.8, thigh: 31, shin: 99, foot: 0, arm: WIDE }
// Ab oberhalb der Kniescheibe (Jimmy 30.11.): die Stange wandert nicht zur Hüfte, sondern die Hüfte schiebt sich unter die Stange (Kontakt am Oberschenkel bleibt),
// die Knie gehen dabei nach vorn (bis 0,10 vor die Zehen); Stange steigt nahe senkrecht, Arme bleiben gestreckt (Armfaktor, Schulter vor der Stange).
const SNATCH_HIP_A = { torso: -37, head: -60, uarm: 100.6, farm: 100.6, thigh: 38, shin: 105, foot: 0, arm: WIDE }
const SNATCH_HIP_B = { torso: -40, head: -63, uarm: 110.3, farm: 110.3, thigh: 45, shin: 111, foot: 0, arm: WIDE }
const SNATCH_HIP_C = { torso: -43, head: -66, uarm: 121.6, farm: 121.6, thigh: 57, shin: 117, foot: 0, arm: WIDE }
const SNATCH_EXTENSION = { torso: -88, head: -84, uarm: 87, farm: 87, thigh: 88, shin: 92, foot: 38, arm: WIDE }
// Hand (Stange) als Weg statt Armwinkel: ha/hr = Winkel und Abstand der Hand von der Schulter (siehe joints in engine.js). Zwischen den Haltungen läuft die Hand
// auf einem Kreisbogen um die Schulter: der Abstand bleibt gleich, die Arme bleiben gestreckt (beim Snatch ist Beugen an keiner Stelle gewollt).
const handNow = (pose) => { const j = joints(pose); const hx = j.wrist[0] - j.shoulder[0]; const hy = j.wrist[1] - j.shoulder[1]; return { ...pose, ha: (Math.atan2(hy, hx) * 180) / Math.PI, hr: Math.hypot(hx, hy) } }
// Hochziehen (Bild 5): Oberkörper weit zurückgelehnt (35°), dadurch bleiben die Arme fast gestreckt (winzige Beuge), Stange auf Bauchhöhe nahe am Körper
const SNATCH_PULL = (() => {
  const body = { torso: -125, head: -118, uarm: 0, farm: 0, thigh: 80, shin: 96, foot: 28, arm: WIDE }
  const j = joints(body)
  const dx = -0.12 - (j.shoulder[0] - j.toe[0]) // Stange 0,12 hinter den Zehen
  const hr = 1.235
  return { ...body, ha: (Math.atan2(Math.sqrt(Math.max(0, hr * hr - dx * dx)), dx) * 180) / Math.PI, hr }
})()
// im Sprung (Bild 6): Füße knapp über dem Boden (lift), Körper schon fast in der Hocke, Arme gestreckt über dem Kopf, Stange auf ihrer höchsten Stelle
const SNATCH_JUMP = { torso: -78, head: -84, uarm: -91, farm: -91, thigh: 8, shin: 136, foot: 0, lift: 0.22, arm: WIDE }
// Fangen (Bild 7): Beine so, dass die Person fast auf den Fersen sitzt (Hüfte 0,10 hinter dem Fußgelenk, nicht ganz so tief, Knie weit vorn); Oberkörper und Arme wie bisher
const SNATCH_CATCH = { torso: -66, head: -75, uarm: -95, farm: -95, thigh: 18, shin: 154, foot: 0, arm: WIDE }
// Endposition (Jimmy 30.11.): Beine gestreckt, Oberkörper ca. 10° nach vorn geneigt, Arme senkrecht zum Boden, der Kopf steht vor den Schultern
const SNATCH_STAND = { torso: -80, head: -62, uarm: -90, farm: -90, thigh: 90, shin: 90, foot: 0, arm: WIDE }
const SNATCH_LOWER = { torso: -88, head: -80, uarm: 90, farm: 90, thigh: 86, shin: 93, foot: 0, arm: WIDE }
const SNATCH_RAW = [SNATCH_SETUP, SNATCH_FIRST_PULL, SNATCH_HIP_A, SNATCH_HIP_B, SNATCH_HIP_C, SNATCH_EXTENSION, SNATCH_PULL, SNATCH_JUMP, SNATCH_CATCH, SNATCH_STAND, SNATCH_LOWER, SNATCH_FIRST_PULL, SNATCH_SETUP]
const SNATCH_KEYS = SNATCH_RAW.map((k) => (Number.isFinite(k.ha) ? k : handNow(k)))
// relative Dauer jedes Schritts: der Zug nach oben, der Sprung und das Fangen laufen schnell, der Rest ruhiger
// Dauer der Schritte so verteilt, dass die Geschwindigkeit stetig an- und abschwillt (Jimmy 30.11.: fließende Bewegung, nicht abgehackt)
const SNATCH_KEY_TIMES = [1.1, 0.6, 0.55, 0.5, 0.5, 0.75, 0.6, 0.55, 1.1, 1, 1, 1]
const SNATCH_POS = keyPositions({ keys: SNATCH_KEYS, keyTimes: SNATCH_KEY_TIMES })
const SNATCH_CATCH_INDEX = SNATCH_RAW.indexOf(SNATCH_CATCH) // Ruhebild/Standbild
const SNATCH_STAND_INDEX = SNATCH_RAW.indexOf(SNATCH_STAND) // 1 s Pause oben
const SNATCH_STAND_T = SNATCH_POS[SNATCH_STAND_INDEX]

const CLEAN_KEYS = [CLEAN_SETUP, CLEAN_FIRST_PULL, CLEAN_POWER, CLEAN_EXTENSION, CLEAN_PULL_UNDER, CLEAN_CATCH, CLEAN_STAND, CLEAN_LOWER, CLEAN_FIRST_PULL, CLEAN_SETUP]
const CLEAN_STEPS = CLEAN_KEYS.length - 1
const CLEAN_CATCH_INDEX = CLEAN_KEYS.indexOf(CLEAN_CATCH) // Ruhebild/Standbild
const CLEAN_STAND_INDEX = CLEAN_KEYS.indexOf(CLEAN_STAND) // 1 s Pause oben

export const EXERCISE_DEMOS = Object.freeze([
  { id: '9019', name_en: 'plank', hot: ['torso'], keys: [PLANK] },
  {
    id: '9013', name_en: 'tuck planche', hot: ['arms'], keys: [TUCK_START, TUCK_HOLD],
    phases: [{ d: 1.0, from: 0, to: 0 }, { d: 1.5, from: 0, to: 1 }, { d: 2.8, from: 1, to: 1, hold: true }, { d: 1.3, from: 1, to: 0 }]
  },
  {
    id: '9022', name_en: 'dead hang', hot: ['arms'], keys: [HANG_STAND, HANG_STEP, HANG], props: { bar: true, box: true },
    phases: [{ d: 1.0, from: 0, to: 0 }, { d: 1.8, from: 0, to: 1 }, { d: 2.8, from: 1, to: 1, hold: true }, { d: 1.3, from: 1, to: 0 }]
  },
  { id: '9020', name_en: 'hollow body hold', hot: ['torso'], anchor: 'hip', keys: [LIE_SUPINE, HOLLOW], phases: HOLD_PHASES },
  { id: '9021', name_en: 'arch body hold', hot: ['torso'], anchor: 'hip', keys: [LIE_PRONE, ARCH], phases: HOLD_PHASES },
  {
    id: '0459', name_en: 'flutter kicks', kind: 'dynamic', smooth: true, flow: 0.6, hot: ['legs'], anchor: 'hip',
    keys: [FLUTTER_A, FLUTTER_B, FLUTTER_A, FLUTTER_B, FLUTTER_A],
    // zwei Kicks pro Durchlauf, gleichmäßig (Bewegung ohne Haltephase, die Schleife beginnt und endet in der Haltung A)
    phases: [{ d: 2.4, from: 0, to: 1, linear: true }]
  },
  {
    id: '3533', name_en: 'bodyweight squat', kind: 'dynamic', smooth: true, hot: ['legs'], anchor: 'toe', props: { tall: true },
    keys: [SQUAT_STAND, SQUAT_DEEP, SQUAT_STAND],
    phases: [{ d: 3.2, from: 0, to: 1 }]
  },
  { id: '9023', name_en: 'flexed arm hang', hot: ['arms'], keys: [HANG, FLEXED], props: { bar: true }, phases: HOLD_PHASES },
  { id: '9024', name_en: 'wall sit', hot: ['legs'], anchor: 'toe', keys: [WALL_STAND, WALL_SIT], props: { wall: true }, phases: HOLD_PHASES },
  { id: '9025', name_en: 'crow pose', hot: ['arms'], keys: [TUCK_START, CROW], phases: HOLD_PHASES },
  { id: '9026', name_en: 'parallel bar support hold', hot: ['arms'], keys: [SUPPORT], props: { bar: true } },
  { id: '9027', name_en: 'straddle front lever', hot: ['torso'], keys: [HANG, FL_STRADDLE], props: { bar: true }, phases: HOLD_PHASES },
  { id: '9028', name_en: 'tuck back lever', hot: ['torso'], keys: [HANG, BL_TUCK], props: { bar: true }, phases: HOLD_PHASES },
  { id: '9029', name_en: 'advanced tuck back lever', hot: ['torso'], keys: [HANG, BL_ADV_TUCK], props: { bar: true }, phases: HOLD_PHASES },
  { id: '9030', name_en: 'straddle back lever', hot: ['torso'], keys: [HANG, BL_STRADDLE], props: { bar: true }, phases: HOLD_PHASES },
  {
    id: '9009', name_en: 'clean', kind: 'dynamic', smooth: true, stops: [CLEAN_STAND_INDEX], restT: CLEAN_CATCH_INDEX / CLEAN_STEPS, hot: ['legs'], anchor: 'toe', props: { barbell: true, tall: true },
    keys: CLEAN_KEYS,
    // Bewegung ohne Haltephase: kurze Pause am Anfang, gleichmäßig durch die Haltungen, oben (Stehen mit Stange auf den Schultern)
    // 1 Sekunde Pause, dann Ablegen. Gesamtdauer der Bewegung 8 s, aufgeteilt nach den Schritten; alles hängt an den Indizes oben.
    phases: [
      { d: 0.8, from: 0, to: 0 },
      { d: 8.0 * (CLEAN_STAND_INDEX / CLEAN_STEPS), from: 0, to: CLEAN_STAND_INDEX / CLEAN_STEPS, linear: true },
      { d: 1.0, from: CLEAN_STAND_INDEX / CLEAN_STEPS, to: CLEAN_STAND_INDEX / CLEAN_STEPS },
      { d: 8.0 * (1 - CLEAN_STAND_INDEX / CLEAN_STEPS), from: CLEAN_STAND_INDEX / CLEAN_STEPS, to: 1, linear: true }
    ]
  },
  {
    id: '9010', name_en: 'snatch', kind: 'dynamic', smooth: true, flow: 0.8, stops: [SNATCH_STAND_INDEX], keyTimes: SNATCH_KEY_TIMES, restT: SNATCH_POS[SNATCH_CATCH_INDEX], hot: ['legs'], anchor: 'toe', props: { barbell: true, tall: true },
    keys: SNATCH_KEYS,
    // wie beim Clean: Pause am Anfang, 8 s Bewegung, 1 s Pause oben (Stehen mit der Stange über dem Kopf), dann Ablegen
    phases: [
      { d: 0.8, from: 0, to: 0 },
      { d: 8.0 * SNATCH_STAND_T, from: 0, to: SNATCH_STAND_T, linear: true },
      { d: 1.0, from: SNATCH_STAND_T, to: SNATCH_STAND_T },
      { d: 8.0 * (1 - SNATCH_STAND_T), from: SNATCH_STAND_T, to: 1, linear: true }
    ]
  }
])

/**
 * Übungen, die im Katalog ein Foto/Video haben, aber bewusst durch die Strichfigur ersetzt sind, weil die Katalog-Animation falsch ist.
 * Die Demo hat in der App Vorrang vor Foto und Video (Übungsliste, Workout, Tages-Workouts).
 * - 0459 Flutter Kicks: das Katalog-Video zeigt eine Person in Bauchlage auf einer Bank, die Übung geht in Rückenlage am Boden (Jimmy 08.12.).
 * - 3533 Bodyweight Squat: das Katalog-Video zeigt einen Split Squat mit dem hinteren Fuß auf einer Bank, die Übung ist eine beidbeinige Kniebeuge (Jimmy 08.12.).
 */
export const MEDIA_REPLACING_DEMO_IDS = Object.freeze(['0459', '3533'])

const BY_ID = new Map(EXERCISE_DEMOS.map((d) => [d.id, d]))
const BY_NAME = new Map(EXERCISE_DEMOS.map((d) => [d.name_en, d]))
const clean = (value) => String(value || '').trim().toLowerCase()
const stripPrefix = (value) => String(value || '').trim().replace(/^ex_/, '')

/**
 * Demo zu einer Übung (Katalogeintrag oder Übung im Workout) oder null.
 * Die ID ist maßgeblich (id, _id, exerciseId, auch mit Präfix "ex_"): Gibt es eine ID, die nicht zu einer Demo gehört, gibt es keine Demo,
 * auch wenn der Name passt (eigene Übung "Plank" mit eigenem Foto/Video). Nur ohne jede ID entscheidet der englische Name
 * (ältere Workouts nur mit Namen). Eigene Übungen des Nutzers (_isCustom) bekommen nie eine Demo.
 */
export function findExerciseDemo(exercise) {
  if (!exercise || typeof exercise !== 'object' || exercise._isCustom) return null
  const ids = [exercise.id, exercise._id, exercise.exerciseId].map(stripPrefix).filter(Boolean)
  for (const id of ids) {
    const demo = BY_ID.get(id)
    if (demo) return demo
  }
  if (ids.length) return null
  for (const candidate of [exercise.name_en, exercise.displayName, exercise.name]) {
    const demo = BY_NAME.get(clean(candidate))
    if (demo) return demo
  }
  return null
}
