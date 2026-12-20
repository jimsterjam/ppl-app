import mongoose from 'mongoose';
import { textSetter, TEXT_LIMITS } from '../utils/textLimits.js';
import { WOD_IDS, isCustomWodId } from '../utils/wodCatalog.js';

// Ergebnis eines Tages-Workouts ("Your Workout of the Day"). Bewusst NICHT im Workout-Modell: Diese Einträge
// haben keine Sätze/Wiederholungen/Gewichte, laufen nicht durch Offline-Sync, Statistik, Fortschritts-Engine
// oder KI-Feedback und werden nie an die KI gegeben.
//
// `clientId` kommt vom Client (einmal je Eintrag), damit wiederholtes Senden (Netzfehler, Offline-Nachsenden)
// keinen Doppel-Eintrag erzeugt – Upsert nach (userId, clientId), wie bei den Favoriten.
const wodLogSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  clientId: { type: String, required: true },
  // Fertiges Workout (feste Liste) oder eigenes aus dem Baukasten ("cwod_…", Routen prüfen, dass es dem Konto gehört)
  wodId: { type: String, required: true, validate: { validator: (v) => WOD_IDS.includes(v) || isCustomWodId(v), message: 'invalid wodId' } },
  // Kalendertag (lokal auf dem Gerät), Format YYYY-MM-DD
  date: { type: String, required: true },
  // AMRAP: geschaffte Runden (null = nicht eingetragen)
  rounds: { type: Number, default: null, min: 0, max: 999 },
  // Auf Zeit: Zeit in Sekunden (null = nicht eingetragen)
  timeSeconds: { type: Number, default: null, min: 1, max: 21600 },
  note: { type: String, default: '', set: textSetter(TEXT_LIMITS.wodNote, { multiline: true }), maxlength: TEXT_LIMITS.wodNote }
}, { timestamps: true });

wodLogSchema.index({ userId: 1, clientId: 1 }, { unique: true });
wodLogSchema.index({ userId: 1, wodId: 1, date: -1 });
wodLogSchema.index({ userId: 1, date: -1 });

export default mongoose.model('WodLog', wodLogSchema);
