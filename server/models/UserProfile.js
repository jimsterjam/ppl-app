import mongoose from 'mongoose'

const userProfileSchema = new mongoose.Schema({
  uid: {
    type: String,
    required: true,
    unique: true,
    index: true
  },
  username: {
    type: String,
    default: ''
  },
  avatarUrl: {
    // Stored as relative path under /uploads (e.g. /uploads/avatars/<uid>.jpg) - wird von
    // GET /uploads/avatars/:filename in app.js ausgeliefert, siehe avatarImage unten.
    type: String,
    default: ''
  },
  // Bug-Fix: Avatare wurden bisher als Datei auf der lokalen Festplatte des Servers gespeichert
  // (server/public/uploads/avatars/<uid>.jpg, siehe früher routes/account.js). Render-Web-Services
  // haben (ohne kostenpflichtiges Persistent-Disk-Add-on) ein FLÜCHTIGES Dateisystem: bei jedem
  // Deploy/Neustart bekommt der Container ein frisches Dateisystem, wodurch hochgeladene Avatare
  // nach dem nächsten Deploy spurlos verschwanden (404 beim Laden, obwohl avatarUrl in der DB noch
  // korrekt gesetzt war). Fix: Bild-Binärdaten direkt in MongoDB speichern (256x256 JPEG, ~20-60KB
  // durch das bestehende sharp-Resizing in routes/account.js - weit unter dem 16MB-Dokumentlimit,
  // GridFS wäre hier unnötiger Overhead) statt auf Festplatte. Bleibt damit über Deploys hinweg
  // erhalten, genau wie die restrichen Profildaten in diesem Dokument.
  avatarImage: {
    data: { type: Buffer, default: null },
    contentType: { type: String, default: '' }
  },
  subscription: {
    plan: {
      type: String,
      enum: ['free', 'pro', 'elite'],
      default: 'free'
    },
    status: {
      type: String,
      enum: ['active', 'canceled', 'past_due'],
      default: 'active'
    },
    billingCycle: {
      type: String,
      enum: ['monthly', 'yearly', null],
      default: null
    },
    expiresAt: {
      type: Date,
      default: null
    },
    // Herkunft des bezahlten Plans: 'revenuecat' = echtes App-Store-Abo (Webhook, utils/revenueCat.js). Nur dafür gilt
    // das Ablaufdatum (utils/entitlements.js storedPlanOf). Geschrieben ausschließlich vom Webhook.
    source: { type: String, enum: ['revenuecat', null], default: null },
    // Testphase läuft (für die Anzeige „Testphase“ in der App).
    trial: { type: Boolean, default: false },
    // Zuletzt verarbeitetes Ereignis: Reihenfolge und doppelte Zustellung (siehe routes/revenueCatWebhook.js).
    lastEventId: { type: String, default: null },
    lastEventAtMs: { type: Number, default: null }
  },
  // Umgestellt von wöchentlichem auf monatliches Kontingent-Fenster (Feld hieß vorher
  // weekWindowStart/weeklyCount) - bestehende Dokumente mit den alten Feldnamen starten dadurch
  // einmalig wieder bei 0 Aufrufen in diesem Monat, was unkritisch ist (reine Nutzungszählung,
  // keine Trainingsdaten).
  // Registrierungszeitpunkt des Firebase-Kontos (einmalig übernommen, siehe utils/accountCreation.js). Grundlage für das
  // Willkommenskontingent (utils/aiQuota.js). Fehlt bei Altdaten, bis er beim nächsten Aufruf nachgetragen wird.
  accountCreatedAt: {
    type: Date,
    default: undefined
  },
  aiUsage: {
    monthWindowStart: {
      type: Date,
      default: null
    },
    monthlyCount: {
      type: Number,
      default: 0,
      min: 0
    },
    // Willkommenskontingent der ersten Tage nach der Registrierung (utils/aiQuota.js): eigener Topf, wird nicht
    // zurückgesetzt. Bestehende Dokumente ohne Feld starten bei 0.
    welcomeCount: {
      type: Number,
      default: 0,
      min: 0
    }
  },
  // Plan-Import (utils/planImportQuota.js): Zähler je Kalendermonat, getrennt vom KI-Feedback-Kontingent.
  planImportUsage: {
    monthWindowStart: { type: Date, default: null },
    count: { type: Number, default: 0, min: 0 }
  },
  analyticsEnabled: {
    type: Boolean,
    default: false
  },
  // Stillstand-Diagnose: "Ist so geplant" je Übung und Ursache (siehe utils/stagnationDiagnosis.js,
  // routes/coach.js). Bis "until" ausgeblendet, danach fragt die App erneut nach. Nur Werte, die
  // der Server selbst geprüft hat (Schlüssel aus der aktuellen Diagnose, Ursache aus fester Liste).
  coachDiagnosisAcks: {
    type: [{
      _id: false,
      key: { type: String, maxlength: 160 },
      cause: { type: String, enum: ['insufficient_data', 'low_frequency', 'repeating', 'plateau', 'plateau_long'] },
      until: { type: Date }
    }],
    default: []
  },
  // Onboarding-Flow (5-seitige Einführung nach erstem Login, siehe OnboardingFlow.vue) +
  // einmalige kontextuelle Hinweise (siehe OneTimeHint.vue). Server-seitig statt nur lokal
  // gespeichert, damit der Status geräteübergreifend konsistent ist (z.B. Login auf neuem
  // iPhone zeigt den Flow nicht erneut) - orientiert sich an derselben
  // getOrCreateUserProfile()-Architektur wie subscription/aiUsage oben. completedAt und
  // skippedAt sind beide additiv (kein Enum-Status), damit unterscheidbar bleibt, ob der
  // Nutzer den Flow bewusst durchlaufen oder übersprungen hat, ohne das Kern-Verhalten
  // ("nicht erneut automatisch zeigen") zu verkomplizieren - beide zählen gleichwertig als
  // "erledigt" (siehe hasCompletedOnboarding in routes/account.js).
  // Einwilligung zur Weitergabe von Trainingsdaten an den KI-Dienst (OpenAI), siehe
  // utils/aiConsent.js. Ohne granted=true (und aktuelle version) lehnen die KI-Routen ab.
  aiConsent: {
    granted: { type: Boolean, default: false },
    version: { type: Number, default: 0 },
    grantedAt: { type: Date, default: null },
    revokedAt: { type: Date, default: null }
  },
  onboarding: {
    completedAt: {
      type: Date,
      default: null
    },
    skippedAt: {
      type: Date,
      default: null
    },
    // IDs der einzeln dauerhaft ausgeblendeten kontextuellen Hinweise (z.B. 'first-workout-open',
    // 'first-exercise-note', 'first-workout-saved') - freie Strings statt Enum, damit neue
    // Hinweise ohne Schema-Migration ergänzt werden können.
    dismissedHints: {
      type: [String],
      default: []
    }
  }
  // Hinweis: es gab hier zwischenzeitlich ein "personalData"-Unterobjekt (Alter/Geschlecht/
  // Größe/Gewicht als Profilangaben). Zurückgebaut zugunsten einer Körpergewicht-Erfassung PRO
  // Workout (siehe Workout.athleteBodyweightKg) - ein einzelner, gelegentlich aktualisierter
  // Profilwert ergab keine echte Zeitreihe, die sich sinnvoll mit der Kraftentwicklung
  // korrelieren lässt. Absichtlich komplett entfernt statt nur ungenutzt liegengelassen.
}, {
  timestamps: true
})

const UserProfile = mongoose.model('UserProfile', userProfileSchema)

export default UserProfile
