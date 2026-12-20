/**
 * Training Analysis Service
 * Reine Backend-Berechnungen – KEINE AI-Abhängigkeit
 *
 * Verantwortlich für:
 * - Trainingsvolumen-Berechnung
 * - Gewichtsveränderungen
 * - Wiederholungsveränderungen
 * - Trend-Erkennung
 * - Daten-Strukturierung für AI
 */

import { logger } from '../utils/logger.js';
import { isExerciseNotDone } from '../utils/exerciseDone.js';
import { detectGoalChange } from '../utils/goalChange.js';
import { determineTrendWithProfile, resolveEffectiveProfile, buildNoteContext } from './exerciseAnalysisRules.js';

// Satzgewichte und ihre Änderungen auf 2 Nachkommastellen: 1,25-kg-Scheiben ergeben Werte wie
// 31,25 kg - auf 1 Stelle gerundet wurde daraus 31,3 kg bzw. "+1,2 kg" (User-Report 04.10.).
function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}

/**
 * Zählt ein Workout als "Vergleichs-Session"? Nur abgeschlossene, keine Entwürfe: angefangene
 * und nie gespeicherte Workouts landen per Sync ebenfalls auf dem Server (mit ggf. Platzhalter-
 * Gewichten) und dürfen weder als "letzte Session" noch im Verlauf auftauchen. Gleiche Regel wie
 * bei der "Nächstes Mal"-Zeile (routes/workouts.js); ein fehlendes completed-Feld (alte Daten)
 * gilt weiter als abgeschlossen.
 */
export function isFinishedWorkout(w) {
  return !!w && w.completed !== false && w.isDraft !== true && w._isDraft !== true;
}

/**
 * Berechne echte Exercise-Stats
 * Nutzt setDetails wenn vorhanden (modern), sonst weight/reps/sets (legacy)
 * Ignoriert Warm-up Sets
 *
 * WICHTIG zu "reps": das ist die GESAMTZAHL der Wiederholungen über alle Arbeitssätze
 * (nicht der Durchschnitt pro Satz). War bisher ein Durchschnitt - das erzeugte bei der
 * Session-zu-Session-Differenz (rep_change) bedeutungslose Bruchzahlen wie "-0,2
 * Wiederholungen" (z.B. wenn sich nur die Verteilung zwischen den Sätzen leicht ändert, ohne
 * dass der Athlet real "0,2 Wiederholungen weniger" gemacht hat) - für den Nutzer nicht
 * nachvollziehbar/umsetzbar. Die Gesamtsumme liefert dagegen immer eine ganze, direkt
 * verständliche Zahl ("28 statt 24 Wiederholungen insgesamt").
 *
 * @param {Object} exercise - Exercise-Objekt aus Workout
 * @returns {Object|null} { weight, reps, sets, volume } oder null wenn keine echten Sets
 */
export function calculateExerciseStats(exercise) {
  if (!exercise) return null;

  // Moderne Struktur: setDetails mit isWarmup-Flag
  if (Array.isArray(exercise.setDetails) && exercise.setDetails.length > 0) {
    const workingSets = exercise.setDetails.filter(set => !set.isWarmup && set.done !== false);
    if (workingSets.length === 0) return null; // Keine echten Sets

    const avgWeight = workingSets.reduce((sum, set) => sum + (set.weight || 0), 0) / workingSets.length;
    const totalReps = workingSets.reduce((sum, set) => sum + (set.reps || 0), 0);
    const totalVolume = workingSets.reduce((sum, set) => sum + ((set.weight || 0) * (set.reps || 0)), 0);

    return {
      weight: Math.round(avgWeight * 10) / 10,
      reps: totalReps,
      sets: workingSets.length,
      volume: totalVolume
    };
  }

  // Legacy-Struktur: weight/reps/sets direkt (reps hier ist Wdh. PRO SATZ, nicht Gesamtsumme -
  // anders als bei setDetails oben. Für einheitliche "reps"-Semantik (Gesamtsumme, s.o.)
  // hier mit sets multiplizieren; volume-Berechnung bleibt unverändert korrekt.)
  if (exercise.weight && exercise.reps && exercise.sets) {
    return {
      weight: exercise.weight,
      reps: exercise.reps * exercise.sets,
      sets: exercise.sets,
      volume: exercise.weight * exercise.reps * exercise.sets
    };
  }

  return null;
}

/**
 * Übung wurde nicht gemacht: sie hat Arbeitssätze, aber keiner davon wurde abgehakt (done:false,
 * siehe Client saveReview/markOpenSetsNotDone). Ältere Daten ohne done-Angabe zählen als gemacht.
 * Nicht gemachte Übungen fließen NICHT in die Zahlen-Analysen ein (calculateExerciseStats -> null), werden
 * der KI aber als "nicht gemacht" samt Notiz mitgegeben (collectNotDoneExercises).
 */
export { isExerciseNotDone };

/**
 * Nicht gemachte Übungen des aktuellen Workouts für den KI-Kontext (Absprache Jimmy 13.10.):
 * [{ exercise, exerciseNameForAI, workoutIndex, note, noteContext }] - ohne jede Zahl.
 */
export function collectNotDoneExercises(currentWorkout, { userNoteByExerciseName = new Map(), enNameByExerciseName = new Map() } = {}) {
  const result = [];
  (currentWorkout?.exercises || []).forEach((exercise, workoutIndex) => {
    if (!isExerciseNotDone(exercise)) return;
    const name = exercise.name || 'Unknown';
    const lookupKey = name.toLowerCase();
    const note = typeof exercise.note === 'string' ? exercise.note.trim() : '';
    const userNote = userNoteByExerciseName.get(lookupKey) || null;
    result.push({
      exercise: name,
      exerciseNameForAI: enNameByExerciseName.get(lookupKey) || name,
      workoutIndex,
      note: note || null,
      noteContext: buildNoteContext({ sessionNote: note, userNote })
    });
  });
  return result;
}

/**
 * Working-Sets (ohne Warm-ups) als flache {weight, reps}-Liste, in Satz-Reihenfolge.
 * Grundlage für den Pro-Satz-Vergleich (buildSetsComparison) - siehe dort für den Hintergrund.
 *
 * @param {Object} exercise
 * @returns {{weight:number, reps:number}[]}
 */
function getWorkingSetsArray(exercise) {
  if (!exercise) return [];
  if (Array.isArray(exercise.setDetails) && exercise.setDetails.length > 0) {
    return exercise.setDetails
      .filter(set => !set?.isWarmup && set?.done !== false)
      .map(set => ({
        weight: round2(Number(set?.weight) || 0),
        reps: Number(set?.reps) || 0
      }));
  }
  // Legacy-Struktur: kein echter Pro-Satz-Verlauf vorhanden, alle Sätze hatten laut
  // Datenmodell zwangsläufig das gleiche Gewicht/die gleichen Wiederholungen.
  if (exercise.weight && exercise.reps && exercise.sets) {
    return Array.from({ length: Math.max(0, Number(exercise.sets) || 0) }, () => ({
      weight: Number(exercise.weight) || 0,
      reps: Number(exercise.reps) || 0
    }));
  }
  return [];
}

/**
 * Pro-Satz-Vergleich zur letzten Session einer Übung.
 *
 * Hintergrund (User-Report): das bisher an die AI gelieferte "Gewicht" ist ein Durchschnitt
 * über alle Arbeitssätze (siehe calculateExerciseStats). Die Differenz zweier Durchschnitte
 * kann ein für den Nutzer bedeutungsloses Bruchergebnis sein (z.B. "0,8kg mehr"), obwohl real
 * z.B. genau EIN Satz um 2,5kg gesteigert wurde - ohne Pro-Satz-Daten kann die AI weder das
 * erkennen noch benennen, in welchem Satz sich etwas geändert hat ("eine Wiederholung
 * weniger" - aber wo?). Dieser Vergleich liefert die fehlende Grundlage dafür.
 *
 * Sätze werden ausschließlich über ihre Position einander zugeordnet (Satz 1 zu Satz 1 usw.) -
 * es gibt keine andere Möglichkeit, Sätze zwischen zwei Sessions zu identifizieren. Hat die
 * aktuelle Session mehr Arbeitssätze als die vorherige, bekommen die überzähligen Sätze KEINEN
 * Vergleichswert (is_new_set: true), statt einen erfundenen/irreführenden Vergleich (z.B. gegen
 * 0 oder gegen den letzten bekannten Satz).
 *
 * @param {Object} currentEx
 * @param {Object|null} previousEx
 * @returns {Array<Object>} leer, wenn currentEx keine echten Arbeitssätze hat
 */
export function buildSetsComparison(currentEx, previousEx) {
  const currentSets = getWorkingSetsArray(currentEx);
  if (currentSets.length === 0) return [];
  const previousSets = getWorkingSetsArray(previousEx);

  return currentSets.map((set, idx) => {
    const prev = previousSets[idx];
    if (!prev) {
      return {
        set_number: idx + 1,
        current_weight: set.weight,
        current_reps: set.reps,
        is_new_set: true
      };
    }
    return {
      set_number: idx + 1,
      current_weight: set.weight,
      current_reps: set.reps,
      previous_weight: prev.weight,
      previous_reps: prev.reps,
      weight_change_kg: round2(set.weight - prev.weight),
      reps_change: set.reps - prev.reps,
      is_new_set: false,
      // Vorher kein Trainingsgewicht (reine Körpergewichtsübung) -> die jetzige Last ist ein
      // Zusatzgewicht, keine "normale" Gewichtssteigerung (User-Report: z.B. Dips mit +3kg
      // sollen als Zusatzgewicht benannt werden, nicht als hätte vorher schon ein
      // Trainingsgewicht bestanden).
      is_added_weight: prev.weight === 0 && set.weight > 0
    };
  });
}

/**
 * Schwerster Arbeitssatz aktuell vs. vorher (kg). Maßstab, wenn sich die Sätze gegenläufig
 * verändert haben (scope 'mixed', z.B. Pyramide mit anderem Einstieg).
 */
export function buildTopWeightChange(currentEx, previousEx) {
  const top = (ex) => {
    const weights = getWorkingSetsArray(ex).filter((s) => s.reps > 0).map((s) => s.weight);
    return weights.length ? Math.max(...weights) : 0;
  };
  const current = top(currentEx);
  const previous = top(previousEx);
  return {
    top_weight_current: current,
    top_weight_previous: previous,
    top_weight_change: round2(current - previous)
  };
}

/**
 * Löst die "wie viel Gewicht mehr/weniger" - Aussage satzgenau auf, statt (wie zuvor) einen
 * blanken Durchschnitt über alle Sätze zu bilden (Session-Ø-Gewicht aktuell minus Session-Ø-
 * Gewicht vorher, siehe calculateExerciseStats/analyzeExercise -> changes.weight_change).
 *
 * User-Bug-Report: Bankdrücken mit 3 Sätzen, nur im dritten Satz +2,5kg, die anderen beiden
 * Sätze unverändert -> Session-Ø-Differenz ist (2,5+0+0)/3 = 0,83 ≈ 0,5-1kg, was das Frontend
 * (AiFeedbackDeltaSummary.vue, feedbackShareImage.js) bisher als "0,5kg mehr gestemmt bei
 * gleicher Satz-/Wiederholungszahl" anzeigte - komplett irreführend, exakt das Muster, das für
 * den KI-Feedbacktext bereits mit Regel 3 (satzgenau, siehe OpenAIProvider.js) behoben wurde,
 * hier aber in einem separaten, rein deterministischen UI-Pfad (kein AI-Call) unverändert blieb.
 *
 * Diese Funktion wird zentral hier aufgerufen (routes/workouts.js baut daraus
 * Workout.ai_analysis_snapshot) - beide Frontend-Verbraucher (die Delta-Zusammenfassung UND das
 * Teilen-Bild) lesen nur noch das bereits korrekt aufgelöste Ergebnis, keine eigene Logik nötig.
 *
 * @param {Array<Object>} setsComparison - Ergebnis von buildSetsComparison()
 * @param {number} fallbackWeightChangeKg - Session-Ø-Differenz (bisheriges Verhalten) - wird
 *   nur genutzt, wenn kein satzgenauer Vergleich möglich ist (fehlende Sätze-Daten) oder die
 *   Sätze wirklich gegenläufig verändert wurden (scope 'mixed', siehe unten).
 * @returns {{ weightChangeKg: number, scope: 'none'|'uniform'|'partial'|'increased'|'decreased'|'mixed'|'unknown', setNumbers: number[], minKg?: number, maxKg?: number }}
 *   - 'none': keine Gewichtsveränderung.
 *   - 'uniform': ALLE vergleichbaren Sätze haben sich um denselben Betrag verändert - ein
 *     einzelner Satz-Vergleich fehlt hier extra zu nennen (setNumbers bleibt leer).
 *   - 'partial': NUR einzelne Sätze (setNumbers) haben sich verändert, der Rest blieb gleich -
 *     UI sollte die konkreten Satznummern nennen, statt den (irreführenden) Durchschnitt.
 *   - 'increased' / 'decreased': alle veränderten Sätze in DIESELBE Richtung, aber um
 *     unterschiedlich viel (z.B. +2,5kg und +5kg) - UI nennt die Spanne (minKg bis maxKg).
 *     User-Report: vorher landete das als 'mixed' ("unterschiedliche Gewichtsänderungen"), obwohl
 *     jeder Satz schwerer war - und zählte damit nie als Steigerung.
 *   - 'mixed': Sätze haben sich GEGENLÄUFIG verändert (z.B. +40kg und -30kg, typisch bei einer
 *     verschobenen Pyramide) - ein Satz-für-Satz-Vergleich ist dann irreführend; UI/KI nutzen
 *     stattdessen den schwersten Satz und das insgesamt bewegte Gewicht (top_weight_*,
 *     volume_change_percent).
 *   - 'unknown': keine satzgenauen Vergleichsdaten vorhanden (z.B. Legacy-Struktur ohne
 *     setDetails) - Fallback auf die bisherige Session-Ø-Differenz.
 */
export function resolveSatzgenauWeightChange(setsComparison, fallbackWeightChangeKg = 0) {
  const fallbackKg = round2(Number(fallbackWeightChangeKg) || 0);

  const comparable = (Array.isArray(setsComparison) ? setsComparison : [])
    .filter((s) => s && s.is_new_set !== true && typeof s.weight_change_kg === 'number');

  if (comparable.length === 0) {
    return { weightChangeKg: fallbackKg, scope: 'unknown', setNumbers: [] };
  }

  const changed = comparable.filter((s) => round2(s.weight_change_kg) !== 0);
  if (changed.length === 0) {
    return { weightChangeKg: 0, scope: 'none', setNumbers: [] };
  }

  const distinctValues = [...new Set(changed.map((s) => round2(s.weight_change_kg)))];
  if (distinctValues.length > 1) {
    const allUp = distinctValues.every((v) => v > 0);
    const allDown = distinctValues.every((v) => v < 0);
    if (allUp || allDown) {
      // Gleiche Richtung, unterschiedlich viel: Spanne statt "gemischt". weightChangeKg = der
      // betragsmäßig größte Schritt (Vorzeichen = Richtung) - nur für die Steigerungs-Wertung.
      const minKg = Math.min(...distinctValues);
      const maxKg = Math.max(...distinctValues);
      return {
        weightChangeKg: allUp ? maxKg : minKg,
        scope: allUp ? 'increased' : 'decreased',
        setNumbers: changed.map((s) => s.set_number),
        minKg: allUp ? minKg : maxKg,
        maxKg: allUp ? maxKg : minKg
      };
    }
    return { weightChangeKg: fallbackKg, scope: 'mixed', setNumbers: changed.map((s) => s.set_number) };
  }

  const uniform = changed.length === comparable.length;
  return {
    weightChangeKg: distinctValues[0],
    scope: uniform ? 'uniform' : 'partial',
    setNumbers: uniform ? [] : changed.map((s) => s.set_number)
  };
}

/**
 * Wiederholungsänderung je Satz (nur Sätze mit echtem Vorher-Wert und Änderung != 0), direkt aus
 * dem Satzvergleich. Fakten über einzelne Sätze kommen ausschließlich aus dieser Berechnung und
 * werden von der App selbst angezeigt (AiFeedbackDeltaSummary) - der KI-Text nennt sie nie.
 *
 * @param {Array<Object>} setsComparison - Ergebnis von buildSetsComparison()
 * @returns {{ set_number: number, change: number }[]}
 */
export function resolveRepsSetChanges(setsComparison) {
  return (Array.isArray(setsComparison) ? setsComparison : [])
    .filter((s) => s && s.is_new_set !== true && Number.isFinite(Number(s.reps_change)) && Number(s.reps_change) !== 0)
    .map((s) => ({ set_number: s.set_number, change: Number(s.reps_change) }));
}

/**
 * Bestimme Trend basierend auf Gewichts- und Volumenveränderung
 *
 * @param {number} weightChange - Kg-Differenz
 * @param {number} volumeChange - Prozentuale Volumenveränderung
 * @returns {string} 'positive' | 'negative' | 'stable'
 */
export function determineTrend(weightChange, volumeChange) {
  if (weightChange > 0 || volumeChange > 5) {
    return 'positive';
  } else if (weightChange < -2 || volumeChange < -5) {
    return 'negative';
  } else {
    return 'stable';
  }
}

/** Messart der Übung: 'time' (Zeit halten), 'repsTime' (Wiederholungen in fester Zeit) oder null (Wdh. + kg). */
export function getMeasureMode(exercise) {
  return ['time', 'repsTime'].includes(exercise?.measureMode) ? exercise.measureMode : null;
}

function totalSeconds(exercise) {
  return (Array.isArray(exercise?.setDetails) ? exercise.setDetails : [])
    .filter(set => set && !set.isWarmup && set.done !== false)
    .reduce((sum, set) => sum + (Number(set.durationSeconds) || 0), 0);
}

function totalReps(exercise) {
  return (Array.isArray(exercise?.setDetails) ? exercise.setDetails : [])
    .filter(set => set && !set.isWarmup && set.done !== false)
    .reduce((sum, set) => sum + (Number(set.reps) || 0), 0);
}

/**
 * Zeit-Übungen haben kein Gewicht, "Zeit halten" auch keine Wiederholungen. In den Sätzen können trotzdem Werte stehen, die der
 * Nutzer nie gesehen hat (Standardwerte 10 Wdh./0 kg einer neu hinzugefügten Übung, Rest aus der Zeit vor einem Wechsel der Messart).
 * Für die Auswertung zählen sie nicht: sonst steht im Feedback "20 Wiederholungen mehr bei gleichem Gewicht" (Fund Jimmy 20.11.).
 * Gibt eine Kopie ohne diese Felder zurück (Zeit halten: ohne Wdh. und kg, Wiederholungen in Zeit: ohne kg); andere Übungen unverändert.
 */
export function withoutUnusedMeasureFields(exercise) {
  const mode = getMeasureMode(exercise);
  if (!mode || !Array.isArray(exercise?.setDetails)) return exercise;
  return {
    ...exercise,
    setDetails: exercise.setDetails.map((set) => (set
      ? { ...set, weight: 0, ...(mode === 'time' ? { reps: 0 } : {}) }
      : set))
  };
}

/** Zeitänderung (Sekunden) einer "Zeit halten"-Übung gegenüber der letzten Session, sonst null (kein Vergleich möglich). */
export function timeChangeSeconds(currentEx, previousEx) {
  // Nur gegen eine frühere Zeit-Session vergleichen: nach einem Wechsel der Messart bleiben alte durationSeconds stehen.
  if (getMeasureMode(currentEx) !== 'time' || getMeasureMode(previousEx) !== 'time') return null;
  const before = totalSeconds(previousEx);
  if (!before) return null;
  return totalSeconds(currentEx) - before;
}

/** Felder der Zeit-Übung für den Vergleichs-Eintrag der Feedback-Übersicht (ai_analysis_snapshot); leer bei normalen Übungen. */
export function timedSnapshotFields(analysis) {
  if (!analysis?.measureMode) return {};
  return {
    measure_mode: analysis.measureMode,
    ...(typeof analysis.timeChangeSeconds === 'number' ? { time_change_seconds: analysis.timeChangeSeconds } : {})
  };
}

/** Zeit-/Wiederholungsverlauf einer Zeit-Übung gegenüber der letzten Session: 'more' | 'less' | 'same' | null (kein Vergleich). */
export function compareTimedExercise(currentEx, previousEx) {
  const mode = getMeasureMode(currentEx);
  if (!mode || getMeasureMode(previousEx) !== mode) return null;
  const pick = mode === 'time' ? totalSeconds : totalReps;
  const now = pick(currentEx);
  const before = pick(previousEx);
  if (!before) return null;
  if (now > before) return 'more';
  return now < before ? 'less' : 'same';
}

/**
 * Analysiere eine einzelne Übung (aktuell vs. vorherig)
 *
 * @param {string} exerciseName - Name der Übung
 * @param {Object} currentEx - Aktuelle Übung
 * @param {Object} previousEx - Vorherige Übung (optional)
 * @param {number} daysDiff - Tage seit letzter Session
 * @param {Object} [options] - Additive, optionale Korrektheits-Daten (Kap. 24-26, Phase 2).
 *   Standardmäßig leer -> Verhalten bleibt 1:1 identisch zum bisherigen Bestand, solange
 *   Aufrufer (Phase 3) noch kein Profil/keine Notiz übergeben.
 * @param {Object|null} [options.globalProfile] - Exercise.metricProfile (Rang 3)
 * @param {Object|null} [options.userNote] - UserExerciseNote-Dokument (Rang 1/2)
 * @returns {Object} Analysis-Objekt
 */
export function analyzeExercise(exerciseName, currentExRaw, previousExRaw = null, daysDiff = 0, options = {}) {
  // Zeit-Übungen ohne Wdh./kg rechnen (siehe withoutUnusedMeasureFields); die Zeit selbst bleibt in den Sätzen.
  const currentEx = withoutUnusedMeasureFields(currentExRaw);
  const previousEx = previousExRaw ? withoutUnusedMeasureFields(previousExRaw) : previousExRaw;
  const currentStats = calculateExerciseStats(currentEx);

  if (!currentStats) {
    return null; // Keine echten Sets in Current
  }

  const { globalProfile = null, userNote = null } = options || {};
  const effectiveProfile = resolveEffectiveProfile(globalProfile, userNote);

  // Nutzer-Notiz zur aktuellen Übung (z.B. "heute war die Technik gefühlt besser" oder
  // Hinweis auf eine technikfokussierte Übung ohne Gewichtssteigerung). Wird unverändert
  // an die AI weitergereicht, damit sie Stagnation/fehlendes Gewicht nicht fälschlich als
  // negative Progression wertet, wenn der Nutzer das selbst erklärt hat.
  const note = typeof currentEx?.note === 'string' ? currentEx.note.trim() : '';

  // Kap. 25: persistente exerciseNote (Rang 1/2) + sessionNote dieser Session zusammen -
  // additiv neben dem bisherigen "note"-Feld, ersetzt es nicht (Rückwärtskompatibilität).
  const noteContext = buildNoteContext({ sessionNote: note, userNote });

  // Geschätztes 1RM des Nutzers für diese Übung (siehe UserExerciseNote.estimatedOneRepMaxKg) -
  // rein additiv/optional (Null-Annahmen-Prinzip: ohne hinterlegten Wert kein Prozentwert, die
  // KI darf niemals selbst eins schätzen, siehe Regel 19 in OpenAIProvider.js). Rein
  // deterministisch berechnet (Regel 1 "Datenwahrheit") - die KI bekommt nur das fertige
  // Ergebnis, nicht die Rohwerte zum Selbstausrechnen.
  const estimatedOneRepMaxKg = (typeof userNote?.estimatedOneRepMaxKg === 'number'
    && Number.isFinite(userNote.estimatedOneRepMaxKg) && userNote.estimatedOneRepMaxKg > 0)
    ? userNote.estimatedOneRepMaxKg
    : null;
  const oneRepMax = estimatedOneRepMaxKg != null
    ? {
      estimatedOneRepMaxKg,
      currentWeightPercentOf1RM: Math.round((currentStats.weight / estimatedOneRepMaxKg) * 100)
    }
    : null;

  let analysis = {
    exercise: exerciseName,
    current: currentStats,
    // Arbeitssätze dieser Session (Fehler 16.12.): ohne Vorher-Session gibt es keinen Satzvergleich, die KI sah dann
    // "Keine Satzdaten" und wertete z.B. 3x10 Körpergewicht-Sätze als nicht gemacht.
    currentSets: getWorkingSetsArray(currentEx).filter((set) => set.reps > 0),
    previous: null,
    changes: {
      weight_change: 0,
      rep_change: 0,
      sets_change: 0,
      volume_change: 0,
      volume_change_percent: 0
    },
    progression: 'first_session',
    period_days: daysDiff,
    // Zeit-Übung (Absprache Jimmy 15.10.): keine kg-Analyse, nur Messart + Verlauf (Regel 30).
    ...(getMeasureMode(currentEx) ? { measureMode: getMeasureMode(currentEx), timeTrend: compareTimedExercise(currentEx, previousEx), timeChangeSeconds: timeChangeSeconds(currentEx, previousEx) } : {}),
    note: note || null,
    noteContext,
    oneRepMax,
    // Vom Nutzer gewählte Trainingsart DIESER Übung (abweichend vom Workout-Ziel), siehe
    // Workout.exercises[].trainingType - verbindlich für die Einordnung (Regel 26 im Prompt).
    trainingType: ['strength', 'hypertrophy', 'explosive', 'technique'].includes(currentEx?.trainingType) ? currentEx.trainingType : null,
    // Kap. 26: schlanker Hinweis fürs Prompt (Phase 4), damit die AI z.B. bei einer reinen
    // Technikübung nicht trotzdem eine Gewichtssteigerung empfiehlt. Nur gesetzt, wenn ein
    // Profil (global oder per User-Override) tatsächlich vorliegt - sonst weiterhin keine
    // übungsspezifische Aussage (Null-Annahmen-Prinzip).
    profileHint: effectiveProfile ? {
      exerciseType: effectiveProfile.exerciseType || null,
      externalLoadRelevant: effectiveProfile.externalLoadRelevant !== false,
      higherRepsAreProgress: effectiveProfile.higherRepsAreProgress !== false,
      trainingVolumeRelevant: effectiveProfile.trainingVolumeRelevant !== false,
      targetRepRange: effectiveProfile.targetRepRange || null
    } : null
  };

  // Wenn vorherige Session existiert
  if (previousEx) {
    const prevStats = calculateExerciseStats(previousEx);
    if (prevStats) {
      const volumeChangePct = prevStats.volume > 0
        ? Math.round(((currentStats.volume - prevStats.volume) / prevStats.volume) * 100 * 10) / 10
        : 0;

      analysis.previous = prevStats;
      // Pro-Satz-Vergleich, ergänzend zu den Aggregat-Werten oben (siehe buildSetsComparison).
      analysis.setsComparison = buildSetsComparison(currentEx, previousEx);
      analysis.changes = {
        weight_change: Math.round((currentStats.weight - prevStats.weight) * 10) / 10,
        // reps ist jetzt eine Gesamtsumme (siehe calculateExerciseStats), die Differenz ist
        // dadurch immer eine ganze Zahl - kein Runden auf Nachkommastellen mehr nötig.
        rep_change: currentStats.reps - prevStats.reps,
        // Additiv (UI-Zusammenfassung "wieviel Sätze mehr/weniger"): Differenz der reinen
        // Arbeitssatz-Anzahl (Warm-ups bereits in calculateExerciseStats() herausgefiltert).
        // Fließt NICHT in determineTrendWithProfile()/progression ein (siehe
        // exerciseAnalysisRules.js) - rein additive Zahl fürs Frontend, ändert nichts an der
        // bestehenden Trend-Berechnung.
        sets_change: currentStats.sets - prevStats.sets,
        volume_change: Math.round((currentStats.volume - prevStats.volume) * 10) / 10,
        volume_change_percent: volumeChangePct,
        // Schwerster Arbeitssatz (User-Report Pyramide: Satz-für-Satz-Vergleich ergab "gemischt",
        // obwohl die Spitze gleich blieb und insgesamt mehr bewegt wurde).
        ...buildTopWeightChange(currentEx, previousEx)
      };

      // Kap. 26: übungstypabhängige Trendbewertung, wenn ein Profil vorliegt (Rang 1-3);
      // ohne Profil identisch zum bisherigen determineTrend()-Verhalten.
      analysis.progression = determineTrendWithProfile({
        weightChange: analysis.changes.weight_change,
        volumeChangePercent: volumeChangePct,
        repsChange: analysis.changes.rep_change,
        profile: effectiveProfile
      });

      // Kategorisiere Zeitraum
      if (daysDiff > 30) {
        analysis.period = `${Math.floor(daysDiff / 7)} weeks`;
      } else if (daysDiff >= 7) {
        analysis.period = '1 week';
      } else if (daysDiff > 0) {
        analysis.period = `${daysDiff} days`;
      } else {
        analysis.period = 'same day';
      }
    }
  }

  return analysis;
}

/**
 * Analysiere komplettes Workout mit historischem Vergleich
 *
 * @param {Object} currentWorkout - Aktuelles Workout
 * @param {Array} allWorkouts - Alle Workouts des Users (sortiert nach Datum DESC)
 * @param {Object} [profileMaps] - Additiv/optional (Phase 2/3, default leer -> altes Verhalten)
 * @param {Map<string, Object>} [profileMaps.profileByExerciseName] - lowercased exerciseName -> Exercise.metricProfile
 * @param {Map<string, Object>} [profileMaps.userNoteByExerciseName] - lowercased exerciseName -> UserExerciseNote
 * @returns {Array} Array von Exercise-Analysen
 */
export function analyzeWorkoutProgression(currentWorkout, allWorkouts, profileMaps = {}) {
  const analysisResults = [];
  const {
    profileByExerciseName = new Map(),
    userNoteByExerciseName = new Map(),
    // Bug-Fix (User-Report): Das KI-Feedback nannte Katalog-Übungen immer auf Deutsch
    // (exercise.name), obwohl das im KI-Kontext genutzte Label Englisch sein soll. Rein additiv/
    // optional (Null-Annahmen-Prinzip) - ohne Eintrag (z.B. bei selbst angelegten Übungen ohne
    // Katalog-Match) bleibt es beim bisherigen deutschen Namen.
    enNameByExerciseName = new Map()
  } = profileMaps || {};

  for (const [workoutIndex, exercise] of (currentWorkout.exercises || []).entries()) {
    const exerciseName = exercise.name || 'Unknown';
    const lookupKey = exerciseName.toLowerCase();
    // Nur das an die KI gereichte Label wechselt auf Englisch - alle internen Vergleiche/Lookups
    // (vorheriges Workout, Notizen, Profile) bleiben unverändert über den deutschen Namen, da so
    // in der DB gespeichert wird.
    const exerciseNameForAI = enNameByExerciseName.get(lookupKey) || exerciseName;

    try {
      // Finde letzte Session der gleichen Übung
      //
      // WICHTIG: allWorkouts ist nach date DESC sortiert (neueste zuerst). Ein reines
      // .find() ohne Datums-Prüfung liefert bei diesem Sortier-Array das JÜNGSTE andere
      // Workout mit dieser Übung - das kann bei einem älteren currentWorkout ein SPÄTERES
      // (zukünftiges relativ zu currentWorkout) Workout sein statt des tatsächlich
      // vorherigen. Beispiel: 3 Workouts W1(alt)->W2->W3(neu) mit Gewichtssteigerung nur in
      // W2. Beim Analysieren von W1 fand find() fälschlich W3 als "previous" (identisches
      // Gewicht wie W1), wodurch die echte Steigerung in W2 nie sichtbar wurde. Fix: nur
      // Workouts zulassen, die chronologisch VOR currentWorkout liegen (date, bei Gleichstand
      // createdAt als Tiebreaker) - da das Array DESC sortiert ist, liefert find() dann
      // korrekt das nächstgelegene frühere Workout.
      const currentDateMs = new Date(currentWorkout.date).getTime();
      const currentCreatedMs = currentWorkout.createdAt ? new Date(currentWorkout.createdAt).getTime() : 0;

      const isStrictlyBeforeCurrent = (w) => {
        const wDateMs = new Date(w.date).getTime();
        if (wDateMs !== currentDateMs) return wDateMs < currentDateMs;
        // Gleiches Datum (z.B. Testdaten am selben Tag) -> createdAt als Tiebreaker
        const wCreatedMs = w.createdAt ? new Date(w.createdAt).getTime() : 0;
        return wCreatedMs < currentCreatedMs;
      };

      const previousWorkout = allWorkouts.find(w => {
        if (w._id.toString() === currentWorkout._id.toString()) return false;
        if (!isFinishedWorkout(w)) return false;
        if (!isStrictlyBeforeCurrent(w)) return false;
        // Deload-Einheiten (bewusst leichter) sind keine Vergleichsbasis: Basis ist die letzte normale Einheit.
        if (w.deload === true) return false;
        return w.exercises?.some(e => (e.name || '').toLowerCase() === exerciseName.toLowerCase());
      });

      let previousEx = null;
      let daysDiff = 0;

      if (previousWorkout) {
        previousEx = previousWorkout.exercises?.find(
          e => (e.name || '').toLowerCase() === exerciseName.toLowerCase()
        );
        daysDiff = Math.floor(
          (new Date(currentWorkout.date) - new Date(previousWorkout.date)) / (1000 * 60 * 60 * 24)
        );
      }

      const analysis = analyzeExercise(exerciseName, exercise, previousEx, daysDiff, {
        globalProfile: profileByExerciseName.get(lookupKey) || null,
        userNote: userNoteByExerciseName.get(lookupKey) || null
      });
      // Separates Feld statt exercise direkt zu überschreiben: ex.exercise wird auch für die
      // Frontend-Snapshot-Anzeige (Deutsch) und für buildVolumeHistory()-Lookups gegen die
      // (deutsch gespeicherten) Workout-Übungsnamen verwendet - eine Umstellung auf Englisch
      // an dieser Stelle hätte beides kaputt gemacht. Nur structureAnalysisForAI() (baut die
      // KI-Eingabe) liest exerciseNameForAI.
      if (analysis) analysis.exerciseNameForAI = exerciseNameForAI;
      if (analysis) analysis.workoutIndex = workoutIndex;
      // Trainingsziel gegenüber der letzten Einheit gewechselt (z. B. Kraft -> Muskelaufbau)? Dann ist der Vergleich nicht gleichwertig.
      // Nur mit vergleichbarer früherer Einheit (analysis.previous): ohne erledigte Arbeitssätze dort gibt es nichts zu vergleichen.
      if (analysis?.previous && previousWorkout) {
        const goalChange = detectGoalChange({
          exercise, previousExercise: previousEx, currentGoal: currentWorkout.goal, previousGoal: previousWorkout.goal,
          // Wirksames Profil der Übung (inkl. eigener Überschreibung durch den Nutzer), wie bei "Nächstes Mal"
          profileHint: analysis.profileHint || null
        });
        if (goalChange) analysis.goalChange = goalChange;
      }

      if (analysis) {
        analysisResults.push(analysis);
      }

    } catch (error) {
      logger.error('Error analyzing exercise', {
        exercise: exerciseName,
        error: error.message
      });
    }
  }

  return analysisResults;
}

/**
 * Kompakter Volumen-Verlauf einer einzelnen Übung über die letzten paar passenden Sessions
 * (aktuelle Session + bis zu maxPoints-1 vorherige), für eine Mini-Trend-Grafik im Frontend.
 * Bewusst NUR für Übungen mit auffälliger Veränderung aufgerufen (siehe routes/workouts.js) -
 * lädt keine zusätzlichen Daten aus der DB (allWorkouts ist bereits im Speicher), aber es wird
 * nicht für jede Übung ein voller Verlauf ans Frontend geschickt, sondern nur wo es einen
 * nennenswerten Unterschied gab (User-Wunsch: "es müssen nicht alle Werte geladen werden").
 *
 * @param {string} exerciseName
 * @param {Object} currentWorkout
 * @param {Array} allWorkouts - bereits geladen, DESC nach date/createdAt sortiert
 * @param {number} [maxPoints=4] - Gesamtzahl der Datenpunkte inkl. aktueller Session
 * @returns {number[]} Volumen-Werte, chronologisch aufsteigend (älteste zuerst, aktuelle zuletzt)
 */
export function buildVolumeHistory(exerciseName, currentWorkout, allWorkouts, maxPoints = 4) {
  const currentStats = calculateExerciseStats(
    (currentWorkout.exercises || []).find(e => (e.name || '').toLowerCase() === exerciseName.toLowerCase())
  );
  if (!currentStats) return [];

  const currentDateMs = new Date(currentWorkout.date).getTime();
  const currentCreatedMs = currentWorkout.createdAt ? new Date(currentWorkout.createdAt).getTime() : 0;

  const isStrictlyBeforeCurrent = (w) => {
    const wDateMs = new Date(w.date).getTime();
    if (wDateMs !== currentDateMs) return wDateMs < currentDateMs;
    const wCreatedMs = w.createdAt ? new Date(w.createdAt).getTime() : 0;
    return wCreatedMs < currentCreatedMs;
  };

  const priorMatches = (allWorkouts || [])
    .filter(w => w._id.toString() !== currentWorkout._id.toString())
    .filter(isFinishedWorkout)
    .filter(isStrictlyBeforeCurrent)
    // Deload-Einheiten (bewusst leichter) sind keine Datenpunkte des Volumenverlaufs.
    .filter(w => w.deload !== true)
    .filter(w => (w.exercises || []).some(e => (e.name || '').toLowerCase() === exerciseName.toLowerCase()))
    .slice(0, Math.max(0, maxPoints - 1));

  const priorVolumes = priorMatches
    .map(w => calculateExerciseStats((w.exercises || []).find(e => (e.name || '').toLowerCase() === exerciseName.toLowerCase())))
    .filter(Boolean)
    .map(stats => stats.volume)
    .reverse(); // allWorkouts ist DESC sortiert -> älteste zuerst für die Grafik

  return [...priorVolumes, currentStats.volume];
}

/**
 * Körpergewicht-Kraft-Korrelation (rein deterministisch, KEINE AI-Berechnung).
 *
 * Hintergrund (User-Wunsch): langfristig sehen, wie sich Körpergewicht und Kraftentwicklung
 * zueinander verhalten - z.B. "2kg zugenommen, gleichzeitig beim Bankdrücken von 95kg auf
 * 105kg Max-Rep gesteigert". Bewusst NUR eine deterministische Gegenüberstellung zweier
 * Fakten (Gewichtsänderung seit der letzten Session MIT erfasstem Körpergewicht, plus eine
 * knappe Zusammenfassung der Kraftveränderungen dieser Session) - KEINE Kausalaussage, KEINE
 * Korrelationsberechnung (Pearson o.ä.), KEINE Bewertung. Die eigentliche Einordnung
 * ("könnte zusammenhängen, muss aber nicht") bleibt bewusst der AI überlassen (siehe Regel 18
 * in OpenAIProvider.js) - dieses Modul liefert nur die Zahlen, niemals die Interpretation
 * (Regel 1 "Datenwahrheit": die AI darf keine eigenen Zahlen berechnen).
 *
 * Plateau-Erkennung (Körpergewicht als Signal für Trainingsstagnation über einen längeren
 * Zeitraum) ist bewusst NICHT Teil dieser Funktion - erst als möglicher späterer Ausbau, wenn
 * genug echte Nutzungsdaten (mehrere Wochen/Monate erfasstes Gewicht) vorliegen.
 *
 * @param {Object} currentWorkout - aktuelles Workout (benötigt: _id, date, createdAt,
 *   athleteBodyweightKg)
 * @param {Array} allWorkouts - alle Workouts des Users (DESC nach date/createdAt sortiert)
 * @param {Array} exerciseAnalyses - Ergebnis von analyzeWorkoutProgression()/dem Fallback in
 *   routes/workouts.js, für die Kraft-Zusammenfassung dieser Session
 * @returns {Object|null} null, wenn für diese Session kein Körpergewicht erfasst wurde ODER
 *   keine vorherige Session mit erfasstem Körpergewicht existiert (Null-Annahmen-Prinzip: ohne
 *   zwei echte Messpunkte gibt es keine Veränderung zu berichten).
 */
export function resolveBodyweightCorrelation(currentWorkout, allWorkouts, exerciseAnalyses) {
  const currentBodyweightKg = typeof currentWorkout?.athleteBodyweightKg === 'number' && Number.isFinite(currentWorkout.athleteBodyweightKg)
    ? currentWorkout.athleteBodyweightKg
    : null;
  if (currentBodyweightKg == null) return null;

  const currentDateMs = new Date(currentWorkout.date).getTime();
  const currentCreatedMs = currentWorkout.createdAt ? new Date(currentWorkout.createdAt).getTime() : 0;
  const currentIdStr = currentWorkout._id?.toString?.() ?? String(currentWorkout._id);

  // Gleiche chronologische Vorher-Logik wie analyzeWorkoutProgression()/buildVolumeHistory()
  // oben - siehe dortige Kommentare zur Begründung (date, bei Gleichstand createdAt als
  // Tiebreaker; allWorkouts ist DESC sortiert).
  const isStrictlyBeforeCurrent = (w) => {
    const wDateMs = new Date(w.date).getTime();
    if (wDateMs !== currentDateMs) return wDateMs < currentDateMs;
    const wCreatedMs = w.createdAt ? new Date(w.createdAt).getTime() : 0;
    return wCreatedMs < currentCreatedMs;
  };

  const previousWithBodyweight = (allWorkouts || [])
    .filter(w => (w._id?.toString?.() ?? String(w._id)) !== currentIdStr)
    .filter(isFinishedWorkout)
    .filter(isStrictlyBeforeCurrent)
    .find(w => typeof w.athleteBodyweightKg === 'number' && Number.isFinite(w.athleteBodyweightKg));

  if (!previousWithBodyweight) return null;

  const round1 = (n) => Math.round(Number(n) * 10) / 10;
  const bodyweightChangeKg = round1(currentBodyweightKg - previousWithBodyweight.athleteBodyweightKg);
  const periodDays = Math.max(0, Math.floor(
    (currentDateMs - new Date(previousWithBodyweight.date).getTime()) / (1000 * 60 * 60 * 24)
  ));

  // Kraft-Kontext dieser Session: rein deskriptive Zählung, keine Gewichtung/Bewertung -
  // basiert auf denselben changes.weight_change-Werten, die auch sonst an die AI gehen
  // (siehe structureAnalysisForAI). Nur Übungen mit echtem Vorher-Vergleich zählen.
  const comparable = (Array.isArray(exerciseAnalyses) ? exerciseAnalyses : [])
    .filter(e => e && e.previous && e.changes && typeof e.changes.weight_change === 'number');

  const strengthContext = {
    exercises_compared: comparable.length,
    exercises_with_weight_increase: comparable.filter(e => e.changes.weight_change > 0).length,
    exercises_with_weight_decrease: comparable.filter(e => e.changes.weight_change < 0).length,
    exercises_stable: comparable.filter(e => e.changes.weight_change === 0).length
  };

  return {
    current_bodyweight_kg: currentBodyweightKg,
    previous_bodyweight_kg: previousWithBodyweight.athleteBodyweightKg,
    bodyweight_change_kg: bodyweightChangeKg,
    period_days: periodDays,
    strength_context: strengthContext
  };
}

/**
 * Strukturiere Trainingsanalysen für AI-Eingabe
 * Dies ist der "Mini-Datensatz" den das LLM erhält
 *
 * @param {Array} exerciseAnalyses - Array von analyzeExercise() Ergebnissen
 * @param {Object} [options] - Additiv/optional (Phase 2/3, default leer -> altes Verhalten)
 * @param {number|null} [options.athleteBodyweightKg] - Kap. 24: nur ausgeben, wenn tatsächlich
 *   erfasst (Null-Annahmen-Prinzip) - fehlt der Wert, wird das Feld schlicht weggelassen statt
 *   mit einem Platzhalter gefüllt, damit die AI keine Annahme über das Körpergewicht trifft.
 * @param {Object|null} [options.bodyweightCorrelation] - Ergebnis von
 *   resolveBodyweightCorrelation() (siehe dort) - nur ausgeben, wenn vorhanden (Null-Annahmen-
 *   Prinzip: ohne zwei echte Körpergewicht-Messpunkte gibt es nichts zu berichten).
 * @returns {Object} Strukturierte Daten für AI
 */
export function structureAnalysisForAI(exerciseAnalyses, options = {}) {
  if (!Array.isArray(exerciseAnalyses) || exerciseAnalyses.length === 0) {
    return null;
  }

  const { deload = false, athleteBodyweightKg = null, bodyweightCorrelation = null, notDoneExercises = [], progressionStates = null, athleteAnswers = null } = options || {};

  // Statistiken über alle Übungen
  const positiveExercises = exerciseAnalyses.filter(e => e.progression === 'positive');
  const negativeExercises = exerciseAnalyses.filter(e => e.progression === 'negative');
  const stableExercises = exerciseAnalyses.filter(e => e.progression === 'stable');

  // Top-Fortschritte
  // Nur echte Veränderungen: sonst steht eine unveränderte Übung (0 %) in beiden Listen und wird doppelt genannt.
  const topProgress = exerciseAnalyses
    .filter(e => e.changes && e.changes.volume_change_percent > 0)
    .sort((a, b) => (b.changes.volume_change_percent || 0) - (a.changes.volume_change_percent || 0))
    .slice(0, 3);

  // Top-Rückgänge
  const topDeclines = exerciseAnalyses
    .filter(e => e.changes && e.changes.volume_change_percent < 0)
    .sort((a, b) => (a.changes.volume_change_percent || 0) - (b.changes.volume_change_percent || 0))
    .slice(0, 3);

  const structured = {
    analysis_date: new Date().toISOString(),
    total_exercises_analyzed: exerciseAnalyses.length,

    // Deload-Workout (vom Nutzer markiert, Regel 35): weniger Gewicht/Volumen ist Absicht - nur wenn gesetzt.
    ...(deload ? { workout_mode: 'deload' } : {}),

    // Nur ausgegeben, wenn tatsächlich für diese Session erfasst (Null-Annahmen-Prinzip,
    // Kap. 24) - kein Fallback/Platzhalter.
    ...(athleteBodyweightKg != null ? { athlete_bodyweight_kg: athleteBodyweightKg } : {}),

    // Deterministische Gegenüberstellung Körpergewicht/Kraftentwicklung (siehe
    // resolveBodyweightCorrelation) - nur ausgegeben, wenn tatsächlich zwei Messpunkte
    // vorliegen. Bewusst getrennt von athlete_bodyweight_kg oben (das ist nur der reine
    // Session-Wert für die einmalige Erwähnung, siehe Regel 2).
    ...(bodyweightCorrelation ? { bodyweight_correlation: bodyweightCorrelation } : {}),

    // Zusammenfassung Progressionen
    progression_summary: {
      positive: positiveExercises.length,
      stable: stableExercises.length,
      negative: negativeExercises.length
    },

    // Detaillierte Übungs-Analysen (für AI); nicht gemachte Übungen werden danach einsortiert (mergeNotDoneExercises)
    exercises: exerciseAnalyses.map(ex => ({
      // Bug-Fix (User-Report): KI-Feedback nannte Katalog-Übungen immer auf Deutsch statt
      // Englisch - siehe exerciseNameForAI in analyzeWorkoutProgression()/dem Fallback in
      // routes/workouts.js. Fällt ohne Katalog-Match (z.B. eigene Übung) auf ex.exercise zurück.
      exercise: ex.exerciseNameForAI || ex.exercise,
      ...(ex.measureMode ? { measure_mode: ex.measureMode, ...(ex.timeTrend ? { time_trend: ex.timeTrend } : {}) } : {}),
      ...(ex.goalChange ? { training_goal_changed: { from: ex.goalChange.from, to: ex.goalChange.to } } : {}),
      current_weight: ex.current?.weight || 0,
      current_reps: ex.current?.reps || 0,
      current_sets: ex.current?.sets || 0,
      current_volume: ex.current?.volume || 0,

      ...(ex.previous ? {
        previous_weight: ex.previous.weight,
        previous_reps: ex.previous.reps,
        previous_sets: ex.previous.sets,
        previous_volume: ex.previous.volume,
      } : {}),

      // Pro-Satz-Vergleich (siehe buildSetsComparison) - nur wenn tatsächlich vorhanden
      // (vorherige Session mit echten Arbeitssätzen zu dieser Übung).
      ...(Array.isArray(ex.setsComparison) && ex.setsComparison.length > 0
        ? { sets_comparison: ex.setsComparison }
        : (Array.isArray(ex.currentSets) && ex.currentSets.length > 0
          ? { current_sets_list: ex.currentSets.map((set, idx) => ({ set_number: idx + 1, weight: set.weight, reps: set.reps })) }
          : {})),

      // Veränderungen (Fakten)
      changes: {
        weight_change_kg: ex.changes.weight_change,
        reps_change: ex.changes.rep_change,
        sets_change: ex.changes.sets_change || 0,
        volume_change_kg: ex.changes.volume_change,
        volume_change_percent: ex.changes.volume_change_percent,
        ...(typeof ex.changes.top_weight_current === 'number' ? {
          top_set_weight_kg: ex.changes.top_weight_current,
          previous_top_set_weight_kg: ex.changes.top_weight_previous,
          top_set_weight_change_kg: ex.changes.top_weight_change
        } : {})
      },
      // Sätze gegenläufig verändert (z.B. verschobene Pyramide) - siehe Regel 24 im Prompt.
      ...(Array.isArray(ex.setsComparison) && resolveSatzgenauWeightChange(ex.setsComparison, 0).scope === 'mixed'
        ? { set_changes_opposite_directions: true }
        : {}),

      // Antwort des Nutzers auf die Frage nach dem Training (Regel 33) - nur wenn vorhanden.
      ...(athleteAnswers?.get?.(ex.workoutIndex)
        ? { athlete_answer: athleteAnswers.get(ex.workoutIndex) }
        : {}),
      // Fortschrittszustand aus der App-Logik (Regel 29), z.B. "almost_there" - nur wenn vorhanden.
      ...(progressionStates?.get?.(String(ex.exercise || '').trim().toLowerCase())
        ? { progression_state: progressionStates.get(String(ex.exercise || '').trim().toLowerCase()) }
        : {}),

      // Trend (von Backend berechnet)
      progression: ex.progression, // 'positive' | 'negative' | 'stable' | 'first_session'
      period_days: ex.period_days,
      period_description: ex.period || 'first session',

      // Nutzer-Notiz zu dieser Übung (nur wenn vorhanden) - siehe analyzeExercise()
      ...(ex.note ? { note: ex.note } : {}),

      // Vom Nutzer gewählte Trainingsart dieser Übung (nur wenn gesetzt) - Regel 26.
      ...(ex.trainingType ? { training_type: ex.trainingType } : {}),

      // Kap. 25: additiv, gemergte Notiz aus persistenter exerciseNote (Rang 1/2) und
      // sessionNote dieser Session, mit Kennzeichnung von Herkunft/Bestätigung, damit die
      // AI eine bestätigte persistente Einschränkung nicht mit einer einmaligen
      // Session-Bemerkung verwechselt (Prioritätsreihenfolge Kap. 25.1).
      ...(ex.noteContext ? { note_context: ex.noteContext } : {}),

      // Kap. 26: schlanker Übungsprofil-Hinweis (nur wenn vorhanden) - siehe analyzeExercise().
      ...(ex.profileHint ? { profile_hint: ex.profileHint } : {}),

      // Geschätztes 1RM (nur wenn vom Nutzer hinterlegt, siehe analyzeExercise()) - Regel 19.
      ...(ex.oneRepMax ? {
        estimated_1rm_kg: ex.oneRepMax.estimatedOneRepMaxKg,
        current_weight_percent_of_1rm: ex.oneRepMax.currentWeightPercentOf1RM
      } : {})
    })),

    // Top-Übungen für AI-Schwerpunkt - nur Volumen. Bewusst OHNE Gewichtsänderung: das war die
    // Ø-Differenz über alle Sätze (z.B. "+0,5 kg" bei Pull-Ups, obwohl nur Satz 2 und 3 schwerer
    // waren, User-Report 04.10.) - Gewichtsaussagen kommen ausschließlich aus sets_comparison
    // (Regel 3).
    top_improvements: topProgress.map(ex => ({
      exercise: ex.exerciseNameForAI || ex.exercise,
      volume_change_percent: ex.changes.volume_change_percent
    })),

    top_declines: topDeclines.map(ex => ({
      exercise: ex.exerciseNameForAI || ex.exercise,
      volume_change_percent: ex.changes.volume_change_percent
    }))
  };

  // Nicht gemachte Übungen (Absprache Jimmy 13.10.): ohne Zahlen, nur "nicht gemacht" + Notiz, in Workout-Reihenfolge
  // einsortiert. Zählen nicht in total_exercises_analyzed/progression_summary.
  if (Array.isArray(notDoneExercises) && notDoneExercises.length > 0) {
    const entries = structured.exercises.map((entry, i) => ({
      index: Number.isFinite(exerciseAnalyses[i]?.workoutIndex) ? exerciseAnalyses[i].workoutIndex : 1000 + i,
      entry
    }));
    for (const item of notDoneExercises) {
      entries.push({
        index: item.workoutIndex,
        entry: {
          exercise: item.exerciseNameForAI || item.exercise,
          exercise_not_done: true,
          ...(athleteAnswers?.get?.(item.workoutIndex)
            ? { athlete_answer: athleteAnswers.get(item.workoutIndex) }
            : {}),
          ...(item.note ? { note: item.note } : {}),
          ...(item.noteContext ? { note_context: item.noteContext } : {})
        }
      });
    }
    entries.sort((a, b) => a.index - b.index);
    structured.exercises = entries.map(item => item.entry);
  }

  return structured;
}

/**
 * Erstelle einfachen Mini-Datensatz für einzelne Übung
 * (Für ai-progress-feedback Endpunkt)
 */
export function createSimpleExerciseFeedback(trainingData) {
  return {
    exercise: trainingData.exercise || 'Unknown',
    period: trainingData.period || 'unknown',
    weight_change_kg: Number(trainingData.weight_change) || 0,
    reps_change: Number(trainingData.rep_change) || 0,
    volume_change_percent: Number(trainingData.volume_change) || 0,
    progression: trainingData.progression || 'unknown'
  };
}

/**
 * Bestimmt, welche (bereits mit KI-Feedback versehenen) Workouts von der Löschung eines
 * anderen Workouts betroffen sein könnten - weil sie beim Erzeugen ihres zwischengespeicherten
 * ai_feedback/ai_analysis_snapshot möglicherweise gegen das jetzt gelöschte Workout verglichen
 * wurden (gleicher Übungsname, siehe analyzeWorkoutProgression()).
 *
 * Bewusst KONSERVATIV/übervorsichtig: prüft nur "teilt sich mindestens einen Übungsnamen mit
 * dem gelöschten Workout", nicht ob das gelöschte Workout tatsächlich die NÄCHSTGELEGENE
 * vorherige Session für diese Übung war (das exakt zu bestimmen würde eine vollständige
 * Neuberechnung der Vergleichskette erfordern). Ein paar zusätzliche, eigentlich nicht
 * betroffene Workouts mit-zu-invalidieren ist unkritisch (ihr Feedback wird beim nächsten
 * Ansehen einfach kostenlos neu berechnet) - eine tatsächlich stale gebliebene Analyse mit
 * Bezug auf gelöschte Daten wäre dagegen das eigentliche Problem, das vermieden werden soll.
 *
 * @param {Object} deletedWorkout - das gerade gelöschte Workout (mit .exercises)
 * @param {Array} candidateWorkouts - andere Workouts desselben Nutzers, die bereits ein
 *   zwischengespeichertes ai_feedback haben UND chronologisch NACH deletedWorkout liegen
 *   (Vorfilterung übernimmt der Aufrufer per DB-Query, siehe routes/workouts.js)
 * @returns {Array} Teilmenge von candidateWorkouts, deren Cache invalidiert werden sollte
 */
export function findWorkoutsAffectedByDeletion(deletedWorkout, candidateWorkouts) {
  const deletedNames = new Set(
    (deletedWorkout?.exercises || [])
      .map(ex => (ex?.name || '').trim().toLowerCase())
      .filter(Boolean)
  );
  if (deletedNames.size === 0) return [];

  return (candidateWorkouts || []).filter(w =>
    (w?.exercises || []).some(ex => deletedNames.has((ex?.name || '').trim().toLowerCase()))
  );
}

export default {
  calculateExerciseStats,
  determineTrend,
  analyzeExercise,
  analyzeWorkoutProgression,
  structureAnalysisForAI,
  createSimpleExerciseFeedback,
  buildVolumeHistory,
  findWorkoutsAffectedByDeletion,
  resolveBodyweightCorrelation
};

// Hinweis: determineTrend() (rein gewicht-/volumenbasiert) bleibt unverändert exportiert und
// als generischer Fallback erhalten. exerciseAnalysisRules.js repliziert dieselbe Logik
// intern (statt zu importieren), um einen zirkulären Import zwischen beiden Modulen zu
// vermeiden; beide Implementierungen müssen bei künftigen Änderungen synchron gehalten werden.
