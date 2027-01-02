import { TEXT_LIMITS, textSetter } from '../utils/textLimits.js';
import { sanitizeWarmup } from '../utils/workoutWarmup.js';
import { sanitizePlanRef } from '../utils/trainingPlanValidation.js';
import { sanitizeFeedbackLanguage } from '../utils/feedbackLanguage.js';
import { sanitizeStoredNoteAnswers } from '../utils/noteQuestions.js';
import { sanitizeWorkoutOrigin, sanitizeStoredCoachCheck } from '../utils/coachCheck.js';
import { sanitizeStoredAthleteAnswers } from '../utils/athleteAnswers.js';
import mongoose from "mongoose";

// Hilfsfunktion zur Kanonisierung des Workout-Typs
function normalizeType(input, name, firstExerciseCategory) {
  const src = [input, name, firstExerciseCategory]
    .map(v => (v ?? '').toString().toLowerCase())
    .find(s => s && s.trim().length > 0) || '';

  if (src.includes('full') || src.includes('ganz') || src.includes('freestyle')) return 'fullbody';
  if (src.includes('push')) return 'push';
  if (src.includes('pull')) return 'pull';
  if (src.includes('leg')) return 'legs';
  // Mappe eventuelle Kategorien von Exercises
  if (src.includes('brust') || src.includes('schulter') || src.includes('trizeps')) return 'push';
  if (src.includes('rücken') || src.includes('bizeps')) return 'pull';
  if (src.includes('bein') || src.includes('quadrizeps') || src.includes('hamstrings') || src.includes('waden')) return 'legs';
  if (src.includes('core') || src.includes('bauch') || src.includes('cardio')) return 'fullbody';
  return 'push';
}



const workoutSchema = new mongoose.Schema({
  userId: {
    type: String,
    required: true
  },
  name: {
    type: String,
    required: true,
    default: 'Neues Workout',
    set: textSetter(TEXT_LIMITS.workoutName)
  },
  // Kanonischer Workout-Typ (push|pull|legs|fullbody)
  type: {
    type: String,
    enum: ['push', 'pull', 'legs', 'fullbody'],
    set: function(v) {
      // Versuche zusätzlich aus Name/Exercise-Kategorie abzuleiten
      const firstCat = Array.isArray(this.exercises) && this.exercises[0]?.category
        ? this.exercises[0].category
        : undefined;
      return normalizeType(v, this.name, firstCat);
    },
    default: function() {
      const firstCat = Array.isArray(this.exercises) && this.exercises[0]?.category
        ? this.exercises[0].category
        : undefined;
      return normalizeType(this.type, this.name, firstCat);
    }
  },
  exercises: [{
    exerciseId: { type: String },
    // Freitext-Felder: Steuerzeichen raus, auf feste Länge gekürzt (utils/textLimits.js).
    name: { type: String, set: textSetter(TEXT_LIMITS.exerciseName) },
    sets: Number,
    reps: Number,
    weight: Number,
    // optional zur Ableitung
    category: String,
    // Notiz pro Übung für DIESE Session (KI-Coach Konzept-PDF Kap. 25: "sessionNote" -
    // gilt nur für dieses eine Workout, im Gegensatz zur persistenten, übungsgebundenen
    // "exerciseNote" in models/UserExerciseNote.js. Feldname bewusst NICHT umbenannt,
    // um bestehende Clients/Daten nicht zu brechen - nur semantisch hier dokumentiert).
    note: { type: String, set: textSetter(TEXT_LIMITS.exerciseNote, { multiline: true }) },
    // Trainingsart DIESER Übung, falls vom Nutzer abweichend vom Workout-Ziel gewählt
    // ('strength'|'hypertrophy'|'explosive'); fehlt = Workout-Ziel bzw. automatische Erkennung
    // (siehe client/src/utils/weightSuggestion.js resolveExerciseGoal).
    trainingType: { type: String, enum: ['strength', 'hypertrophy', 'explosive', 'technique'], default: undefined },
    // Vom Nutzer gemerkte Pausendauer zwischen Sätzen in Sekunden (Pausentimer); fehlt = Standard
    // je Trainingsart (client/src/utils/restTimerRules.js).
    restSeconds: { type: Number, min: 15, max: 600 },
    // Messart der Übung (Absprache Jimmy 15.10.): fehlt = 'weight' (Wdh. + kg). 'time' = Zeit halten,
    // 'repsTime' = Wiederholungen in fester Zeit - die Zeit steht je Satz in setDetails.durationSeconds.
    measureMode: { type: String, enum: ['time', 'repsTime'], default: undefined, set: (value) => (['time', 'repsTime'].includes(value) ? value : undefined) },
    // Tatsächlich bewegtes externes Gewicht für diese Übung in dieser Session (Kap. 24.2:
    // strikt getrennt von athleteBodyweightKg - z.B. Zusatzgewicht am Gürtel bei
    // Klimmzügen. Additiv/optional, null = nicht erfasst.)
    externalLoadKg: { type: Number, default: null },
    // Übungswechsel in DIESER Session (Monatsbericht V1): Name der ursprünglich geplanten Übung und ob der
    // Wechsel nur heute galt ('today') oder auch im Plan gespeichert wurde ('plan'). Beides optional; ältere
    // Workouts haben keins von beiden. Ungültiger Bereich wird zu undefined statt das Speichern zu stoppen.
    replacedFrom: { type: String, default: undefined, set: textSetter(TEXT_LIMITS.exerciseName) },
    replacedScope: { type: String, default: undefined, set: (v) => (['today', 'plan'].includes(v) ? v : undefined) },
    // Detaillierte Set-Informationen (modernes Format)
    setDetails: [{
      reps: Number,
      weight: Number,
      // Zeit des Satzes in Sekunden (Messart 'time'/'repsTime'), sonst nicht gesetzt.
      durationSeconds: { type: Number, min: 0, max: 7200 },
      restTime: Number, // in Sekunden
      notes: { type: String, set: textSetter(TEXT_LIMITS.setNote, { multiline: true }) },
      isWarmup: { type: Boolean, default: false },
      // Im laufenden Workout abgehakt (Client: Satznummer antippen). Bewusst OHNE Default: fehlt
      // das Feld (alle Workouts vor dieser Änderung), gilt der Satz als gemacht. Beim finalen
      // Speichern bleiben nur abgehakte Sätze übrig (Client "Kurz prüfen").
      done: { type: Boolean }
    }]
  }],
  date: {
    type: Date,
    default: Date.now
  },
  duration: {
    type: Number, // in Minuten
    default: 0
  },
  completed: {
    type: Boolean,
    default: false
  },
  // Zeitpunkt des ERSTEN Übergangs completed:false -> true (siehe PUT /:id in
  // routes/workouts.js). Wird bewusst nur einmalig gesetzt und bei späteren Bearbeitungen
  // NICHT mehr verändert, damit er als stabiler Anker für das "Nachträglich bearbeiten"-
  // Zeitfenster (WORKOUT_EDIT_WINDOW_HOURS, Default 24h) dient - ein erneutes Speichern
  // innerhalb des Fensters darf dieses Fenster nicht immer wieder neu starten. `date` (vom
  // Nutzer wählbares Trainingsdatum) und `createdAt` (oft schon beim Draft gesetzt, also vor
  // dem eigentlichen Abschluss) sind dafür beide ungeeignet.
  completedAt: { type: Date, default: null },
  notes: { type: String, set: textSetter(TEXT_LIMITS.workoutNotes, { multiline: true }) }
  ,
  // Optionales Workout-Coverbild
  imageUrl: { type: String },
  thumbnailUrl: { type: String },

  // Tatsächliches, gemessenes Körpergewicht des Nutzers zum Zeitpunkt dieser Session
  // (KI-Coach Konzept-PDF Kap. 24: "Null-Annahmen-Prinzip" - strikt getrennt von
  // loadType/exercises[].category = 'Körpergewicht' (Eigenschaft der ÜBUNG, nicht des
  // Körpergewichts des Nutzers). Darf NIEMALS aus loadType='bodyweight' abgeleitet werden.
  // Additiv/optional, null = nicht erfasst -> KI darf dann keine Aussage über Bodyweight treffen.
  athleteBodyweightKg: { type: Number, default: null },

  // Ziel dieses Workouts (Muskelaufbau/Kraft/Explosiv/Technik) - wird beim Erstellen im Client immer abgefragt
  // und ist danach fest. Bestimmt das Wiederholungsziel des Gewichtsvorschlags. Optional:
  // ältere Workouts haben kein Ziel (null). Setter statt enum, damit ungültige Werte zu null
  // werden, statt das Speichern des ganzen Workouts scheitern zu lassen.
  goal: {
    type: String,
    default: null,
    set: (v) => (['hypertrophy', 'strength', 'explosive', 'technique'].includes(v) ? v : null)
  },

  // Deload-Workout (Absprache Jimmy 18.12.): der Nutzer markiert im laufenden Workout, dass es bewusst leichter ist (Erholung).
  // Das KI-Feedback wertet weniger Gewicht/Volumen dann nicht als Rückschritt, und spätere Vergleiche (Feedback, Gewichtsvorschlag)
  // nehmen die letzte NORMALE Einheit als Basis. Nur true zählt, alles andere ist false (Setter statt Validator: nie das Speichern stoppen).
  deload: { type: Boolean, default: false, set: (v) => v === true },

  // Trainingsplan, aus dem dieses Workout gestartet wurde (Plan-ID und Tag-ID, siehe
  // client/src/utils/trainingPlan.js). Optional: null bei Workouts ohne Plan. Setter statt Validator,
  // damit eine ungültige ID zu null wird, statt das Speichern scheitern zu lassen.
  planId: { type: String, default: null, set: sanitizePlanRef },
  planDayId: { type: String, default: null, set: sanitizePlanRef },
  // Herkunft (Absprache Jimmy 13.11., siehe utils/coachCheck.js): 'manual' = selbst zusammengestellt, 'generated' = vom
  // KI-Generator, 'favorite' = aus einem Favoriten, 'plan' = aus einem Trainingsplan. null = älteres Workout. Steuert den
  // Coach-Check (nur selbst zusammengestellt). Setter statt Enum, damit ein unbekannter Wert nie das Speichern stoppt.
  origin: { type: String, default: null, set: sanitizeWorkoutOrigin },

  // Warm-up-Karte (Cardio, Gelenke, übungsspezifisch): je Schritt abgehakt oder nicht. null = Workout
  // von vor dieser Funktion (unbekannt). Der Setter lässt nur die drei Booleans durch - kein Freitext
  // (siehe utils/workoutWarmup.js).
  warmup: {
    type: {
      _id: false,
      cardio: { type: Boolean, default: false },
      joints: { type: Boolean, default: false },
      specific: { type: Boolean, default: false }
    },
    default: null,
    set: sanitizeWarmup
  },

  // KI-generiertes Trainings-Feedback (einmal generiert, danach wiederverwendet)
  ai_feedback: { type: String },
  ai_generated_at: { type: Date },
  ai_metadata: {
    provider: String,
    model: String
  },
  // Nutzer-Feature "Feedback später bewerten": beim Speichern eines Workouts mit noch
  // unvollständigen Notizen kann der Nutzer die KI-Analyse bewusst zurückstellen, um erst in
  // Ruhe Notizen zu ergänzen, statt sie sofort (mit fehlenden Notizen als Kontext) generieren
  // zu lassen. 'deferred' markiert genau diesen Fall, damit die Feedback-Verlauf-Ansicht das
  // Workout als "ausstehend" mit einem "Jetzt generieren"-Button zeigen kann - im Unterschied
  // zu 'none' (Analyse wurde nie angefragt/ist nicht relevant, z.B. ältere Workouts von vor
  // diesem Feature) und 'generated' (ai_feedback wurde erfolgreich erzeugt, siehe
  // POST /:id/ai-analysis in routes/workouts.js).
  // 'pending' = Analyse wurde angefragt, ist aber noch nicht fertig (z.B. KI-Relay im Kaltstart);
  // der Client lädt automatisch nach (client/src/utils/feedbackTracker.js). Seit ai_pending_since
  // länger als FEEDBACK_PENDING_FAILED_AFTER_MS offen -> in der Liste als "failed" ausgeliefert.
  ai_feedback_status: {
    type: String,
    enum: ['none', 'deferred', 'pending', 'generated'],
    default: 'none'
  },
  ai_pending_since: { type: Date },
  // Art des Feedbacks: 'first_look' = Erste Einordnung (weniger als 4 gleiche Workouts, ohne Vergleich), 'early_comparison' =
  // nur Vergleich mit dem letzten Mal (2. und 3. gleiches Workout, ohne Wertung), 'comparison' = vergleichendes Feedback. null = älteres Feedback. Setter statt Enum, damit ein unbekannter Wert nie das Speichern stoppt.
  ai_feedback_kind: {
    type: String,
    default: null,
    set: (v) => (['first_look', 'early_comparison', 'comparison', 'coach_check'].includes(v) ? v : null)
  },
  // Coach-Check auf Wunsch (Knopf im Feedback-Verlauf, utils/coachCheck.js) - getrennt vom normalen Feedback, damit es
  // dieses nicht überschreibt. Wird nur vom Server gesetzt (POST /:id/coach-check), nie aus dem Request-Body.
  ai_coach_check: {
    type: {
      _id: false,
      text: { type: String, maxlength: 1400 },
      language: { type: String },
      generated_at: { type: Date }
    },
    default: null,
    set: sanitizeStoredCoachCheck
  },
  // Antworten auf die kurzen Fragen nach dem Training (Backlog F16): nur feste Werte, höchstens zwei Einträge. Setzt nur
  // der Server (POST /:id/athlete-answers), nie der Request-Body (siehe SERVER_ONLY_CREATE_FIELDS).
  athlete_answers: {
    type: [{
      _id: false,
      topic: { type: String },
      exercise: { type: String, maxlength: 120 },
      exerciseIndex: { type: Number },
      answer: { type: String },
      reason: { type: String, default: null },
      variant: { type: String, default: null }
    }],
    default: [],
    set: sanitizeStoredAthleteAnswers
  },
  // Sperre, solange ein Coach-Check läuft (Copilot-Review 13.11.): Zwei gleichzeitige Anfragen sollen nicht zweimal das
  // Kontingent verbrauchen. Nur der Server setzt sie (routes/workouts.js, claimCoachCheckLock); nach COACH_CHECK_LOCK_MS
  // gilt sie als verfallen (Server-Absturz mitten in der Anfrage).
  ai_coach_check_lock_at: { type: Date, default: null },
  // Sprache des gespeicherten Feedback-Texts ('de' | 'en'), null = älteres Feedback ohne Angabe.
  ai_feedback_language: {
    type: String,
    default: null,
    set: sanitizeFeedbackLanguage
  },
  // Antworten auf Fragen in den Notizen dieser Einheit ("Deine Frage", siehe utils/noteQuestions.js): kind = 'training' (mit
  // Antworttext) | 'health' | 'other' (ohne Text, die App zeigt feste Hinweise). Leer = keine Frage gestellt.
  ai_note_answers: {
    type: [new mongoose.Schema({
      kind: { type: String, enum: ['training', 'health', 'other'], required: true },
      text: { type: String, default: '' }
    }, { _id: false })],
    default: [],
    set: sanitizeStoredNoteAnswers
  },
  // Kompakte, strukturierte Delta-Zusammenfassung je Übung (Sätze/Wdh./Gewicht mehr bzw.
  // weniger als die vorherige Session) - wird zusammen mit ai_feedback einmalig berechnet und
  // gespeichert, damit die UI (PostWorkoutSummary/AIFeedbackHistory) eine übersichtliche,
  // farblich unterscheidbare Zusammenfassung zeigen kann, statt dass der Nutzer die kompletten
  // Sätze/Wiederholungen aus dem Fließtext der KI heraussuchen muss. Rein additiv, reine
  // Zahlen (kein "gut"/"schlecht") - siehe server/routes/workouts.js (POST /:id/ai-analysis).
  ai_analysis_snapshot: [{
    exercise: String,
    sets_change: { type: Number, default: 0 },
    reps_change: { type: Number, default: 0 },
    weight_change_kg: { type: Number, default: 0 },
    // Bug-Fix (User-Report "0,5kg statt 2,5kg"): weight_change_kg wird jetzt satzgenau
    // aufgelöst (siehe resolveSatzgenauWeightChange in trainingAnalysisService.js) statt als
    // Session-Ø-Differenz - diese beiden Felder geben dem Frontend (AiFeedbackDeltaSummary.vue)
    // den nötigen Kontext, um bei "partial" die betroffenen Sätze konkret zu benennen statt
    // eine pauschale Zahl zu behaupten.
    weight_change_scope: { type: String, enum: ['none', 'uniform', 'partial', 'increased', 'decreased', 'mixed', 'unknown'], default: 'unknown' },
    weight_change_set_numbers: [{ type: Number }],
    // 'increased'/'decreased': kleinste und größte Satz-Änderung (gleiche Richtung).
    weight_change_min_kg: { type: Number },
    weight_change_max_kg: { type: Number },
    // Schwerster Arbeitssatz dieser Session und Änderung ggü. der letzten (Maßstab bei 'mixed').
    top_weight_kg: { type: Number },
    top_weight_change_kg: { type: Number },
    volume_change_percent: { type: Number, default: 0 },
    // Wiederholungsänderung je Satz (nur Sätze mit Änderung != 0), siehe resolveRepsSetChanges.
    // Fehlt bei älteren Einträgen -> die App fällt auf die Gesamt-Differenz (reps_change) zurück.
    reps_set_changes: [{ _id: false, set_number: Number, change: Number }],
    // Zeit-Übungen ('time' = Zeit halten, 'repsTime' = Wdh. in fester Zeit): Wdh./kg zählen dort nicht, die App zeigt Sekunden.
    measure_mode: { type: String, enum: ['time', 'repsTime'] },
    time_change_seconds: { type: Number },
    is_first_session: { type: Boolean, default: false },
    // Nur gesetzt, wenn die Übung eine tatsächlich auffällige Veränderung zeigt (siehe
    // routes/workouts.js) - "history" enthält dann bis zu 4 Volumen-Werte (älteste zuerst,
    // aktuelle Session zuletzt) für eine kleine Trend-Grafik im Frontend.
    is_notable: { type: Boolean, default: false },
    history: [{ type: Number }]
  }]
}, {
  timestamps: true
});

// Feedback-Liste: userId + ai_generated_at DESC mit Limit
workoutSchema.index({ userId: 1, ai_generated_at: -1 })
// Feedback-Verlauf: "ausstehende" (zurückgestellte) Workouts schnell finden
workoutSchema.index({ userId: 1, ai_feedback_status: 1 })

// 🚀 Database Indexes für Performance-Optimierung
// Häufige Query-Patterns:
// 1. GET /workouts → Alle Workouts eines Users, sortiert nach Datum
// 2. Dashboard Stats → Aggregation nach userId + type
// 3. Recent Workouts → userId + date DESC mit Limit

workoutSchema.index({ userId: 1, date: -1 })       // User-Workouts sortiert nach Datum (neueste zuerst)
workoutSchema.index({ userId: 1, type: 1 })        // Filter nach Workout-Typ (Push/Pull/Legs)
workoutSchema.index({ userId: 1, createdAt: -1 })  // Alternative mit timestamps
workoutSchema.index({ date: 1 })                   // Globale Datumssuche (Admin)

// Pre-Save: sichere Kanonisierung vor dem Persistieren
workoutSchema.pre('save', function(next) {
  const firstCat = Array.isArray(this.exercises) && this.exercises[0]?.category
    ? this.exercises[0].category
    : undefined;
  this.type = normalizeType(this.type, this.name, firstCat);
  next();
});

// Pre-FindOneAndUpdate: Kanonisierung bei Updates
workoutSchema.pre('findOneAndUpdate', function(next) {
  const update = this.getUpdate() || {};
  // Falls type explizit gesetzt oder ableitbar
  const name = update.name;
  const firstCat = Array.isArray(update.exercises) && update.exercises[0]?.category
    ? update.exercises[0].category
    : undefined;
  if (update.type !== undefined || name !== undefined || firstCat !== undefined) {
    const normalized = normalizeType(update.type, name, firstCat);
    // Stelle sicher, dass type gesetzt ist
    update.type = normalized;
    this.setUpdate(update);
  }
  next();
});

const Workout = mongoose.model("Workout", workoutSchema);

export default Workout;