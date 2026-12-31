import mongoose from "mongoose";

// Unbekannte Übungsbegriffe aus dem Plan-Import (siehe utils/unmappedTerms.js). Bewusst ohne Konto-Bezug:
// nur Begriff, Zähler, letzter Zeitpunkt und die (höchstens 5) am häufigsten gewählten Katalog-IDs.
const schema = new mongoose.Schema({
  term: { type: String, required: true, unique: true, maxlength: 60 },
  count: { type: Number, default: 0 },
  lastSeenAt: { type: Date, default: Date.now },
  targets: {
    type: [new mongoose.Schema({ id: { type: String, maxlength: 64 }, count: { type: Number, default: 0 } }, { _id: false })],
    default: []
  }
});

export default mongoose.models.UnmappedExerciseTerm || mongoose.model("UnmappedExerciseTerm", schema);
