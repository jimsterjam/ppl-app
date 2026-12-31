
import express from "express";
import helmet from "helmet";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import workoutRoutes from "./routes/workouts.js";
import customExerciseRoutes from "./routes/customExercises.js";
import exerciseRoutes from "./routes/exercises.js";
import subscriptionRoutes from "./routes/subscription.js";
import revenueCatWebhookRoutes from "./routes/revenueCatWebhook.js";
import accountRoutes from "./routes/account.js";
import authRoutes from "./routes/auth.js";
import favoriteWorkoutRoutes from "./routes/favoriteWorkouts.js";
import trainingPlanRoutes from "./routes/trainingPlans.js";
import feedbackRoutes from "./routes/feedback.js";
import adminFeedbackInsightsRoutes from "./routes/adminFeedbackInsights.js";
import adminVerifierAuditRoutes from "./routes/adminVerifierAudit.js";
import adminPlanImportTermsRoutes from "./routes/adminPlanImportTerms.js";
import coachRoutes from "./routes/coach.js";
import monthlyReportRoutes from "./routes/monthlyReports.js";
import wodLogRoutes from "./routes/wodLogs.js";
import wodCustomRoutes from "./routes/wodCustom.js";
import planImportRoutes from "./routes/planImport.js";
import { logger } from './utils/logger.js';
import UserProfile from './models/UserProfile.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

// Standard-HTTP-Security-Header (X-Content-Type-Options, X-Frame-Options, HSTS, etc.).
// CSP bewusst deaktiviert: dieser Server liefert keine eigene HTML-Seite aus (public/ enthält
// nur hochgeladene Bilder, siehe express.static unten) - er ist reine JSON-API für die
// Vue-SPA/Capacitor-App. Eine Content-Security-Policy ist daher hier ohne Nutzen und könnte bei
// künftigen statischen Inhalten (z.B. Debug-Seiten) unerwartet etwas blockieren, ohne dass
// bewusst eine passende Policy dafür entworfen wurde - crossOriginEmbedderPolicy aus dem
// gleichen Grund (kann sonst das Laden hochgeladener Bilder aus anderen Origins stören).
//
// Bug-Fix (User-Report + Safari-Web-Inspector-Log: "Cancelled load ... because it violates the
// resource's Cross-Origin-Resource-Policy response header" beim Laden eines Avatar-Bilds aus
// public/uploads/avatars/ in der Capacitor-App): Helmets Default für crossOriginResourcePolicy
// ist 'same-origin' - blockiert damit genau den Fall, den der Kommentar oben schon für
// crossOriginEmbedderPolicy beschreibt (Laden hochgeladener Bilder von einer anderen Origin,
// hier: der App-Origin capacitor://localhost bzw. https://ppl-app-client.onrender.com lädt Bilder
// von https://ppl-app-server.onrender.com). 'cross-origin' erlaubt das explizit, ändert nichts
// an der Zugriffskontrolle selbst (die läuft weiterhin über CORS oben in dieser Datei).
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' }
}));

const isProd = process.env.NODE_ENV === 'production'
const envOrigins = String(process.env.CORS_ALLOWED_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean)

// CORS
// Capacitor-App-Scheme aus client/capacitor.config.ts (ios.scheme)
const CAP_APP_SCHEMES = ['capacitor://localhost', 'com.pushpulllegs.com://localhost']

const allowedOrigins = new Set([
  ...CAP_APP_SCHEMES,
  ...(!isProd ? ['http://localhost:5173', 'http://localhost:5174', 'http://localhost'] : []),
  ...envOrigins
])

const allowLanInDev = !isProd && String(process.env.CORS_ALLOW_LAN || '1').trim() !== '0'

app.use(cors({
  origin: (origin, cb) => {
    // Kein Origin-Header (mobile/server-to-server) → erlaubt
    if (!origin) return cb(null, true);
    // String "null" (WKWebView Custom Scheme verhält sich wie file://) → erlaubt
    if (origin === 'null') { logger.info('[CORS] null-origin erlaubt (WKWebView custom scheme)'); return cb(null, true); }
    // Jeder Non-HTTP-Scheme (capacitor://, com.pushpulllegs.com://, ionic://, etc.) → erlaubt
    // Datenzugriff ist durch Firebase Auth Token gesichert, nicht durch CORS
    if (!origin.startsWith('http://') && !origin.startsWith('https://')) {
      logger.info('[CORS] custom-scheme erlaubt:', origin);
      return cb(null, true);
    }
    if (allowedOrigins.has(origin)) return cb(null, true);
    if (allowLanInDev && /^http:\/\/192\.168\.[0-9]{1,3}\.[0-9]{1,3}(?::\d+)?$/.test(origin)) {
      return cb(null, true)
    }
    logger.warn('[CORS] blockiert:', origin)
    return cb(null, false);
  },
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  credentials: true
}));

// JSON
app.use(express.json());

// API-Antworten nie cachen: ohne expliziten Cache-Control-Header cacht der WKWebView
// (iOS-App) GET-Requests heuristisch selbst und liefert sie später aus dem Disk-Cache
// aus (Status 304, "Quelle: Speichercache" in den DevTools) — OHNE überhaupt eine
// Anfrage an den Server zu schicken. Dadurch sah die Übersicht ("Feedbacks") frisch
// generiertes AI-Feedback nicht, obwohl der Server es korrekt erzeugt und gespeichert
// hatte. Betrifft nur /api/*, nicht die statischen Assets darunter.
app.use('/api', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Avatar-Auslieferung aus MongoDB statt Festplatte (Bug-Fix: Render-Web-Services haben ein
// flüchtiges Dateisystem, das bei jedem Deploy/Neustart zurückgesetzt wird - hochgeladene
// Avatare unter public/uploads/avatars/ verschwanden dadurch nach dem nächsten Deploy und
// lieferten 404. Siehe models/UserProfile.js (avatarImage) und routes/account.js
// (POST /profile/avatar) für die Speicherseite. MUSS vor express.static stehen, damit diese
// Route Vorrang vor eventuell noch vorhandenen alten Dateien im public-Verzeichnis hat.
// Bewusst ohne Auth (wie zuvor über express.static) - Avatare sind keine sensiblen Daten und
// werden clientseitig direkt als <img src> geladen, ohne Firebase-Token mitzusenden.
app.get('/uploads/avatars/:filename', async (req, res, next) => {
  try {
    const filename = String(req.params.filename || '');
    const match = filename.match(/^([^./]+)\.jpg$/);
    if (!match) return next();

    const uid = match[1];
    const profile = await UserProfile.findOne({ uid }, { avatarImage: 1 }).lean();
    const image = profile?.avatarImage;
    if (!image?.data) {
      return res.status(404).json({ error: 'Not Found', path: req.originalUrl });
    }

    res.set('Content-Type', image.contentType || 'image/jpeg');
    // Moderat cachebar: Avatare ändern sich selten, aber die URL bleibt bei einem Update gleich
    // (kein Cache-Busting-Suffix) - kurze max-age statt "immutable", damit ein neu hochgeladenes
    // Bild nicht tagelang aus dem Cache ausgeliefert wird.
    res.set('Cache-Control', 'public, max-age=300');
    res.send(Buffer.isBuffer(image.data) ? image.data : Buffer.from(image.data.buffer || image.data));
  } catch (error) {
    logger.error('❌ Avatar-Auslieferung fehlgeschlagen', { error: error.message, filename: req.params.filename });
    res.status(500).json({ error: 'Failed to load avatar' });
  }
});

// Statische Dateien (Rollback: gesamtes public-Verzeichnis)
app.use(express.static(path.join(__dirname, 'public')));

// Routen einbinden
app.use("/api/workouts", workoutRoutes);
app.use("/api/custom-exercises", customExerciseRoutes);
app.use("/api/exercises", exerciseRoutes);
app.use("/api/subscription", subscriptionRoutes);
app.use("/api/revenuecat", revenueCatWebhookRoutes);
app.use("/api/account", accountRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/favorite-workouts", favoriteWorkoutRoutes);
app.use("/api/training-plans", trainingPlanRoutes);
app.use("/api/feedback", feedbackRoutes);
app.use("/api/admin/feedback-insights", adminFeedbackInsightsRoutes);
app.use("/api/admin/verifier-audit", adminVerifierAuditRoutes);
app.use("/api/admin/plan-import-terms", adminPlanImportTermsRoutes);
app.use("/api/coach", coachRoutes);
app.use("/api/reports", monthlyReportRoutes);
app.use("/api/wod-logs", wodLogRoutes);
app.use("/api/wod-custom", wodCustomRoutes);
app.use("/api/plan-import", planImportRoutes);

// Healthcheck
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Temporärer CORS-Diagnose-Endpunkt – kann nach Debugging entfernt werden
app.get('/api/debug/origin', (req, res) => {
  const origin = req.headers.origin || null;
  const ua = (req.headers['user-agent'] || '').slice(0, 120);
  logger.info('[debug/origin]', { origin, ua });
  res.json({ origin, ua });
});

// 404 Not Found - muss nach allen Routen stehen (Express v5)
app.use((req, res) => {
  res.status(404).json({ error: 'Not Found', path: req.originalUrl });
});

// Zentraler Error-Handler (Schritt 4)
app.use((err, req, res, _next) => {
  const isDev = process.env.NODE_ENV !== 'production';
  if (err && (err.message === "Unauthenticated" || err.status === 401 || err.code === "unauthenticated")) {
    logger.warn("401 Unauthenticated", { url: req.originalUrl, user: req.auth?.userId, error: err.message });
    return res.status(401).json({
      error: "Unauthenticated",
      ...(isDev && err.stack ? { stack: err.stack } : {})
    });
  }
  logger.error("500 Internal Server Error", {
    url: req.originalUrl,
    user: req.auth?.userId,
    error: err.message,
    stack: isDev ? err.stack : undefined
  });
  res.status(500).json({
    error: "Internal Server Error",
    ...(isDev && err.stack ? { stack: err.stack } : {})
  });
});

export default app;
