import mongoose from 'mongoose';
import { textSetter, TEXT_LIMITS } from '../utils/textLimits.js';
import { WOD_CUSTOM_FORMATS } from '../utils/wodCustom.js';

// Eigenes Tages-Workout aus dem Baukasten (Pro). Der Aufbau wird beim Speichern in utils/wodCustom.js geprüft und
// bereinigt (nur bekannte Übungen aus den festen Werten oder dem Katalog, begrenzte Mengen); die Übungslisten liegen deshalb als Mixed im Dokument.
// Ergebnisse dazu stehen wie bei den fertigen Workouts in WodLog (wodId = id dieses Dokuments).
const wodCustomSchema = new mongoose.Schema({
  userId: { type: String, required: true },
  // "cwod_…", vom Client erzeugt, je Konto eindeutig (Upsert nach (userId, wodId))
  wodId: { type: String, required: true },
  name: { type: String, required: true, set: textSetter(TEXT_LIMITS.wodCustomName), maxlength: TEXT_LIMITS.wodCustomName },
  format: { type: String, required: true, enum: WOD_CUSTOM_FORMATS },
  resultType: { type: String, required: true, enum: ['rounds', 'time', 'none'] },
  durationMin: { type: Number, min: 1, max: 60 },
  timeCapMin: { type: Number, min: 1, max: 60 },
  rounds: { type: Number, min: 1, max: 20 },
  movements: { type: mongoose.Schema.Types.Mixed },
  minutes: { type: mongoose.Schema.Types.Mixed }
}, { timestamps: true });

wodCustomSchema.index({ userId: 1, wodId: 1 }, { unique: true });

export default mongoose.model('WodCustom', wodCustomSchema);
