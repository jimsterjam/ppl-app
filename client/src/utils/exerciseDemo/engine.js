// Strichfiguren-Demo für Übungen ohne Video (Absprache Jimmy 28.11.): eine Figur in der Seitenansicht (Blick nach rechts),
// gezeichnet aus Gelenkwinkeln. Dieses Modul rechnet nur (keine Vue-Abhängigkeit); die Anzeige macht ExerciseDemo.vue.
// Winkel in Grad: 0 = nach rechts, 90 = nach unten (Bildschirmkoordinaten).

/** Segmentlängen in frei gewählten Einheiten (Körperproportionen). */
export const LIMB = Object.freeze({ torso: 1.25, head: 0.42, headRadius: 0.25, uarm: 0.75, farm: 0.7, thigh: 1.05, shin: 1.0, foot: 0.35 })

export const POSE_KEYS = Object.freeze(['torso', 'head', 'uarm', 'farm', 'thigh', 'shin', 'foot'])
export const DEMO_WIDTH = 320
export const FLOOR_HEIGHT = 150
export const BAR_HEIGHT = 200
/** Höhere Zeichenfläche für stehende Bewegungen am Boden (props.tall), z. B. Clean. */
// tall gilt nur für Demos am Boden; mit Reck/Stange (props.bar) bleibt es bei BAR_HEIGHT
export const TALL_HEIGHT = 230

const rad = (deg) => (deg * Math.PI) / 180
const step = (p, len, deg) => [p[0] + len * Math.cos(rad(deg)), p[1] + len * Math.sin(rad(deg))]
const ease = (x) => x * x * (3 - 2 * x)

/**
 * Zwei-Segment-Arm von der Schulter S zum Ziel T: Ellbogen so, dass der Unterarm nur zum Oberarm hin beugt (nie überstreckt).
 * Ist T weiter weg als beide Segmente lang sind, streckt sich der Arm in Richtung T (Hand erreicht T nicht ganz).
 */
function armTo(S, T, k = 1) {
  const ua = LIMB.uarm * k
  const fa2 = LIMB.farm * k
  const dx = T[0] - S[0]
  const dy = T[1] - S[1]
  const reach = ua + fa2
  const dist = Math.min(Math.hypot(dx, dy), reach - 1e-6)
  const base = Math.atan2(dy, dx)
  if (dist < 1e-6) return { uarm: 0, farm: 0 }
  const cosPhi = (ua * ua + dist * dist - fa2 * fa2) / (2 * ua * dist)
  const phi = Math.acos(Math.max(-1, Math.min(1, cosPhi)))
  let best = null
  for (const sign of [1, -1]) {
    const ang = base + sign * phi
    const E = [S[0] + ua * Math.cos(ang), S[1] + ua * Math.sin(ang)]
    const W = [S[0] + dist * Math.cos(base), S[1] + dist * Math.sin(base)]
    const fa = Math.atan2(W[1] - E[1], W[0] - E[0])
    let flex = (fa - ang) * (180 / Math.PI)
    flex = ((((flex + 180) % 360) + 360) % 360) - 180 // -180..180, negativ = Beugung
    if (flex <= 1e-6 && (!best || flex < best.flex)) best = { uarm: ang * (180 / Math.PI), farm: fa * (180 / Math.PI), flex }
  }
  return best || { uarm: base * (180 / Math.PI), farm: base * (180 / Math.PI) }
}

/**
 * Gelenkpositionen einer Haltung (Hüfte im Ursprung).
 * Hat die Haltung hx/hy (Hand relativ zur Schulter, Einheiten), wird der Arm daraus berechnet (uarm/farm entfallen): die Hand läuft
 * zwischen zwei Haltungen auf einer Geraden zur Schulter statt auf einem Bogen um den Ellbogen (kein Hochcurlen), der Ellbogen folgt.
 * Mit ha/hr (Winkel in Grad und Abstand von der Schulter) läuft die Hand auf einem Kreisbogen um die Schulter: der Abstand bleibt gleich,
 * die Arme bleiben gestreckt (Snatch: Arme sollen an keiner Stelle beugen).
 */
export function joints(pose) {
  const hip = [0, 0]
  const shoulder = step(hip, LIMB.torso, pose.torso)
  const head = step(shoulder, LIMB.head, pose.head)
  const knee = step(hip, LIMB.thigh, pose.thigh)
  const ankle = step(knee, LIMB.shin, pose.shin)
  const toe = step(ankle, LIMB.foot, pose.foot)
  // pose.arm: Armlänge als Faktor (Standard 1). Beim Snatch kürzer: der breite Griff verkürzt den Arm in der Seitenansicht (Schulter bis Hüfte = Armlänge)
  const k = Number.isFinite(pose.arm) ? pose.arm : 1
  let uarm = pose.uarm
  let farm = pose.farm
  const polar = Number.isFinite(pose.ha) && Number.isFinite(pose.hr)
  if (polar || (Number.isFinite(pose.hx) && Number.isFinite(pose.hy))) {
    const hx = polar ? pose.hr * Math.cos(rad(pose.ha)) : pose.hx
    const hy = polar ? pose.hr * Math.sin(rad(pose.ha)) : pose.hy
    const arm = armTo(shoulder, [shoulder[0] + hx, shoulder[1] + hy], k)
    uarm = arm.uarm
    farm = arm.farm
  }
  const elbow = step(shoulder, LIMB.uarm * k, uarm)
  const wrist = step(elbow, LIMB.farm * k, farm)
  return { hip, shoulder, head, elbow, wrist, knee, ankle, toe }
}

/** Zwei Haltungen mischen (Winkel linear), t = 0..1. */
export function mixPose(a, b, t) {
  const out = {}
  for (const k of POSE_KEYS) out[k] = a[k] + (b[k] - a[k]) * t
  // Optional: Spreizwinkel des hinteren Beins (Seitenansicht zeigt gespreizte Beine nur angedeutet, z. B. Straddle)
  const sa = a.spread || 0
  const sb = b.spread || 0
  if (sa || sb) out.spread = sa + (sb - sa) * t
  // Optional: Sprung (lift) = Höhe der Figur über dem Ankerpunkt in Einheiten (z. B. Snatch: Füße verlassen kurz den Boden)
  const la = a.lift || 0
  const lb = b.lift || 0
  if (la || lb) out.lift = la + (lb - la) * t
  // Optional: Armlängenfaktor (arm)
  if (Number.isFinite(a.arm) && Number.isFinite(b.arm)) out.arm = a.arm + (b.arm - a.arm) * t
  // Optional: Handziel (hx, hy, relativ zur Schulter) statt Armwinkel, siehe joints()
  if (Number.isFinite(a.ha) && Number.isFinite(b.ha)) {
    out.ha = a.ha + (b.ha - a.ha) * t
    out.hr = a.hr + (b.hr - a.hr) * t
  } else if (Number.isFinite(a.hx) && Number.isFinite(b.hx)) {
    out.hx = a.hx + (b.hx - a.hx) * t
    out.hy = a.hy + (b.hy - a.hy) * t
  }
  return out
}

/** Steigung an Stützstelle i (Fritsch-Carlson, gleichmäßige Abstände): am Richtungswechsel 0, sonst geglättet, überschwingt nie. */
function tangent(values, i, stops) {
  if (stops && stops.includes(i)) return 0 // Schlüsselhaltung mit Pause: die Bewegung läuft sanft aus und wieder an
  const n = values.length
  const dPrev = i > 0 ? values[i] - values[i - 1] : null
  const dNext = i < n - 1 ? values[i + 1] - values[i] : null
  if (dPrev === null || dNext === null) return 0 // Anfang und Ende der Schleife: weich an-/auslaufen
  if (dPrev * dNext <= 0) return 0
  const m = (dPrev + dNext) / 2
  // nie mehr als das Dreifache der kleineren Nachbarsteigung (Monotonie, kein Überschwingen)
  const cap = 3 * Math.min(Math.abs(dPrev), Math.abs(dNext))
  return Math.sign(m) * Math.min(Math.abs(m), cap)
}

/** Weicher Wert zwischen den Stützstellen (kubisch, Geschwindigkeit ohne Sprung an den Schlüsselhaltungen). */
function smoothValue(values, i, f, stops) {
  const a = values[i]
  const b = values[i + 1]
  const ma = tangent(values, i, stops)
  const mb = tangent(values, i + 1, stops)
  const f2 = f * f
  const f3 = f2 * f
  return (2 * f3 - 3 * f2 + 1) * a + (f3 - 2 * f2 + f) * ma + (-2 * f3 + 3 * f2) * b + (f3 - f2) * mb
}

/**
 * Zeitpunkte der Schlüsselhaltungen (0..1). Standard: gleichmäßig verteilt.
 * demo.keyTimes (optional) = relative Dauer jedes Schritts (Länge = Haltungen - 1): kurze Schritte laufen schnell, z. B. der Sprung beim Snatch.
 */
export function keyPositions(demo) {
  const n = demo.keys.length
  const w = Array.isArray(demo.keyTimes) && demo.keyTimes.length === n - 1 ? demo.keyTimes : null
  if (!w) return Array.from({ length: n }, (_, i) => (n === 1 ? 0 : i / (n - 1)))
  const sum = w.reduce((a, b) => a + b, 0)
  const out = [0]
  for (const x of w) out.push(out[out.length - 1] + x / sum)
  out[n - 1] = 1
  return out
}

/** Steigung bei ungleichen Schrittweiten (Fritsch-Butland: nie Überschwingen); Richtungswechsel und Stopp-Haltungen: 0. */
function tangentUneven(values, pos, i, stops, flow = 0) {
  const n = values.length
  if (i === 0 || i === n - 1 || (stops && stops.includes(i))) return 0
  const h0 = pos[i] - pos[i - 1]
  const h1 = pos[i + 1] - pos[i]
  const d0 = (values[i] - values[i - 1]) / h0
  const d1 = (values[i + 1] - values[i]) / h1
  // flow (0..1): an Richtungswechseln (Umkehrpunkt einer Haltung) bleibt ein Teil der Bewegung erhalten statt Stillstand: das Gelenk läuft weich durch
  if (d0 * d1 <= 0) return flow ? flow * ((h1 * d0 + h0 * d1) / (h0 + h1)) : 0
  const w0 = 2 * h1 + h0
  const w1 = h1 + 2 * h0
  return (w0 + w1) / (w0 / d0 + w1 / d1)
}

function smoothUneven(values, pos, i, f, stops, flow = 0) {
  const h = pos[i + 1] - pos[i]
  const ma = tangentUneven(values, pos, i, stops, flow)
  const mb = tangentUneven(values, pos, i + 1, stops, flow)
  const f2 = f * f
  const f3 = f2 * f
  return (2 * f3 - 3 * f2 + 1) * values[i] + (f3 - 2 * f2 + f) * h * ma + (-2 * f3 + 3 * f2) * values[i + 1] + (f3 - f2) * h * mb
}

/**
 * Haltung zum Zeitpunkt t (0..1) über mehrere Schlüsselhaltungen (gleichmäßig verteilt oder nach pos).
 * stops: Indizes von Schlüsselhaltungen, an denen die Bewegung anhält (Geschwindigkeit 0), z. B. vor einer Pause.
 * smooth: fließende Bewegung ohne Knick in der Geschwindigkeit an den Schlüsselhaltungen (für Bewegungen wie den Clean).
 * pos: Zeitpunkte der Schlüsselhaltungen (keyPositions); nur sinnvoll mit smooth.
 * flow: 0..1, Anteil der Bewegung, der an Umkehrpunkten erhalten bleibt (nur mit pos); 0 = Gelenk hält dort kurz an
 */
export function poseAt(keys, t, smooth = false, stops = null, pos = null, flow = 0) {
  if (!Array.isArray(keys) || keys.length === 0) return null
  if (keys.length === 1) return keys[0]
  const tt = Math.min(1, Math.max(0, t))
  let i
  let f
  if (pos) {
    i = 0
    while (i < keys.length - 2 && tt >= pos[i + 1]) i++
    f = (tt - pos[i]) / (pos[i + 1] - pos[i])
  } else {
    const x = tt * (keys.length - 1)
    i = Math.min(keys.length - 2, Math.floor(x))
    f = x - i
  }
  if (!smooth || keys.length < 3) return mixPose(keys[i], keys[i + 1], f)
  const sm = (values) => (pos ? smoothUneven(values, pos, i, f, stops, flow) : smoothValue(values, i, f, stops))
  const out = {}
  for (const k of POSE_KEYS) {
    if (k === 'farm') continue
    out[k] = sm(keys.map((p) => p[k]))
  }
  // Der Unterarm wird als Beugung zum Oberarm (farm - uarm) geglättet: so bleibt der Ellbogen in jeder Phase auf der Seite der Schlüsselhaltungen
  // (keine Überstreckung) und Ober- und Unterarm haben dieselbe weiche Geschwindigkeit, wo sie sich gemeinsam bewegen
  out.farm = out.uarm + sm(keys.map((p) => p.farm - p.uarm))
  const spreads = keys.map((p) => p.spread || 0)
  if (spreads.some(Boolean)) out.spread = sm(spreads)
  if (keys.every((p) => Number.isFinite(p.arm))) out.arm = sm(keys.map((p) => p.arm))
  if (keys.every((p) => Number.isFinite(p.ha))) {
    out.ha = sm(keys.map((p) => p.ha))
    out.hr = sm(keys.map((p) => p.hr))
  } else if (keys.every((p) => Number.isFinite(p.hx))) {
    out.hx = sm(keys.map((p) => p.hx))
    out.hy = sm(keys.map((p) => p.hy))
  }
  const lifts = keys.map((p) => p.lift || 0)
  if (lifts.some(Boolean)) out.lift = Math.max(0, sm(lifts))
  return out
}

/** Haltung einer Demo zum Zeitpunkt t (berücksichtigt smooth, stops und keyTimes). */
export function poseOf(demo, t) {
  return poseAt(demo.keys, t, demo.smooth, demo.stops, Array.isArray(demo.keyTimes) ? keyPositions(demo) : null, demo.flow || 0)
}

export function cycleDuration(phases) {
  return (phases || []).reduce((sum, p) => sum + p.d, 0)
}

/**
 * Ablauf: Phasen mit Dauer d (Sekunden), von/bis (t) und hold = am Endpunkt wird gehalten.
 * Ohne Phasen (statische Übung) ist immer die letzte Haltung zu sehen und "holding" wahr.
 */
export function timelineAt(phases, seconds) {
  const total = cycleDuration(phases)
  if (!total) return { t: 1, holding: true }
  let x = ((Number(seconds) || 0) % total + total) % total
  for (const p of phases) {
    if (x < p.d) return { t: p.from + (p.to - p.from) * (p.linear ? x / p.d : ease(x / p.d)), holding: !!p.hold }
    x -= p.d
  }
  return { t: phases[0].from, holding: false }
}

const anchorOf = (demo) => demo.anchor || 'wrist'

/** Hilfsfunktion: alle Gelenke so verschieben, dass der Ankerpunkt (Einheiten) an (0,0) liegt. */
function relativeToAnchor(pose, anchor) {
  const j = joints(pose)
  const a = j[anchor]
  const out = {}
  const lift = pose.lift || 0
  for (const [k, p] of Object.entries(j)) out[k] = [p[0] - a[0], p[1] - a[1] - lift]
  return out
}

/** Radius der Hantelscheibe in Einheiten (Hantel folgt dem Handgelenk, props.barbell). */
export const PLATE_RADIUS = 0.33
/** Höhe der Kiste (Einheiten) bei Hang-Übungen mit Einstiegskiste. */
export const BOX_HEIGHT = 0.5
export const BOX_HALF_WIDTH = 0.55

/**
 * Maßstab und Lage der Szene. Bodenübungen: Ankerpunkt (Handgelenk) liegt auf dem Boden.
 * Hang-Übungen: Ankerpunkt (Handgelenk) liegt an der Stange oben; der Boden liegt unter der Kiste.
 */
export function layout(demo) {
  const anchor = anchorOf(demo)
  const bar = !!demo.props?.bar
  const wall = !!demo.props?.wall
  const keys = demo.keys
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  let wallUnits = null
  // gleichmäßig verteilte Zeitpunkte plus jede Schlüsselhaltung exakt (dort liegen die Extreme)
  const samples = keys.length === 1 ? [0] : [...Array.from({ length: 21 }, (_, i) => i / 20), ...keyPositions(demo)]
  for (const t of samples) {
    const pose = poseOf(demo, t)
    const j = relativeToAnchor(pose, anchor)
    const points = Object.values(j)
    // gespreiztes hinteres Bein (spread) gehört ebenfalls in die Zeichenfläche und zum Bodenabstand
    if (pose.spread) {
      const base = joints(pose)[anchor]
      const far = joints({ ...pose, thigh: pose.thigh + pose.spread, shin: pose.shin + pose.spread, foot: pose.foot + pose.spread })
      points.push(...['knee', 'ankle', 'toe'].map((k) => [far[k][0] - base[0], far[k][1] - base[1]]))
    }
    // Hantel: die Scheibe sitzt am Handgelenk und gehört in die Zeichenfläche
    if (demo.props?.barbell) {
      const w = j.wrist
      points.push([w[0] - PLATE_RADIUS, w[1] - PLATE_RADIUS], [w[0] + PLATE_RADIUS, w[1] + PLATE_RADIUS])
    }
    for (const p of points) {
      minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minY = Math.min(minY, p[1]); maxY = Math.max(maxY, p[1])
    }
    // Wand: hinter dem Rücken (kleinster x-Wert von Hüfte und Schulter) in allen Bildern
    wallUnits = Math.min(wallUnits ?? Infinity, j.hip[0], j.shoulder[0])
  }
  let floorUnits = 0
  let boxRect = null
  if (bar) {
    if (demo.props.box) {
      const start = relativeToAnchor(keys[0], anchor)
      const top = start.toe[1]
      floorUnits = top + BOX_HEIGHT
      boxRect = { x: start.ankle[0] - BOX_HALF_WIDTH, y: top, w: 2 * BOX_HALF_WIDTH, h: BOX_HEIGHT }
      minX = Math.min(minX, boxRect.x)
      maxX += 1.4 // Platz für die Wandhalterung rechts
    } else {
      floorUnits = maxY + 0.45 // Boden unter den Füßen
      maxX += 1.4
    }
    maxY = Math.max(maxY, floorUnits)
  }
  if (wall) {
    wallUnits -= 0.12
    minX = Math.min(minX, wallUnits - 0.15)
  }
  minX -= 0.3; maxX += 0.3; minY -= 0.3
  const width = DEMO_WIDTH
  const height = bar ? BAR_HEIGHT : demo.props?.tall ? TALL_HEIGHT : FLOOR_HEIGHT
  const bw = maxX - minX
  const bh = maxY - minY
  const topPad = bar ? 10 : 0
  const availH = bar ? height - 8 - topPad : height - 14 - 14
  const scale = Math.min((width - 56) / bw, availH / (bar ? bh : bh + 0.1))
  // Stange: Handgelenk liegt an der Stange; die Figur wird senkrecht so verschoben, dass sie in den Zeichenbereich passt
  const originY = bar ? topPad + -minY * scale : height - 14 - 0.02 * scale
  const origin = [width / 2 - ((minX + maxX) / 2) * scale, originY]
  const floorY = bar ? originY + floorUnits * scale : height - 14
  return { width, height, scale, origin, floorY, bar, boxRect, floorUnits, wallX: wall ? origin[0] + wallUnits * scale : null }
}

const toPx = (p, lay) => [lay.origin[0] + p[0] * lay.scale, lay.origin[1] + p[1] * lay.scale]

/** Ein Bild der Animation als reine Zeichendaten (Linien, Kopf, Gelenke, Szenenteile). */
export function buildFrame(demo, lay, t, holding = false) {
  const anchor = anchorOf(demo)
  const pose = poseOf(demo, t)
  const rel = relativeToAnchor(pose, anchor)
  const P = Object.fromEntries(Object.entries(rel).map(([k, p]) => [k, toPx(p, lay)]))
  const hot = new Set(demo.hot || [])
  const farDx = 0.14 * lay.scale
  const seg = (a, b, kind, hotPart) => ({ x1: P[a][0], y1: P[a][1], x2: P[b][0], y2: P[b][1], kind, hot: hotPart })
  const arms = hot.has('arms'), legs = hot.has('legs'), torso = hot.has('torso')
  const near = [
    seg('hip', 'shoulder', 'torso', torso),
    seg('hip', 'knee', 'limb', legs), seg('knee', 'ankle', 'limb', legs), seg('ankle', 'toe', 'limb', false),
    seg('shoulder', 'elbow', 'limb', arms), seg('elbow', 'wrist', 'limb', arms)
  ]
  const farLine = (a, b, src) => ({ x1: src[a][0] + farDx, y1: src[a][1], x2: src[b][0] + farDx, y2: src[b][1], kind: 'far', hot: false })
  const far = [['shoulder', 'elbow'], ['elbow', 'wrist']].map(([a, b]) => farLine(a, b, P))
  // hinteres Bein: bei Spreizwinkel (spread) leicht abweichend, sonst deckungsgleich
  let legSrc = P
  if (pose.spread) {
    const spreadJoints = joints({ ...pose, thigh: pose.thigh + pose.spread, shin: pose.shin + pose.spread, foot: pose.foot + pose.spread })
    const base = joints(pose)[anchor]
    legSrc = Object.fromEntries(Object.entries(spreadJoints).map(([k, p]) => [k, toPx([p[0] - base[0], p[1] - base[1]], lay)]))
  }
  far.push(...[['hip', 'knee'], ['knee', 'ankle'], ['ankle', 'toe']].map(([a, b]) => farLine(a, b, legSrc)))
  const scene = { lines: [], rects: [], circles: [] }
  if (lay.bar) {
    const wx = lay.origin[0]
    scene.lines.push({ cls: 'floor', x1: 20, y1: lay.floorY, x2: lay.width - 20, y2: lay.floorY })
    scene.lines.push({ cls: 'wall', x1: wx + 52, y1: 6, x2: wx + 52, y2: lay.floorY })
    scene.lines.push({ cls: 'bar', x1: wx, y1: lay.origin[1], x2: wx + 52, y2: lay.origin[1] })
    scene.circles.push({ cls: 'bar-end', cx: wx, cy: lay.origin[1], r: 5 })
    if (lay.boxRect) {
      const r = lay.boxRect
      scene.rects.push({ cls: 'box', x: lay.origin[0] + r.x * lay.scale, y: lay.origin[1] + r.y * lay.scale, w: r.w * lay.scale, h: r.h * lay.scale })
    }
  } else {
    scene.lines.push({ cls: 'floor', x1: 20, y1: lay.floorY + 4, x2: lay.width - 20, y2: lay.floorY + 4 })
    if (lay.wallX != null) scene.lines.push({ cls: 'wall', x1: lay.wallX, y1: 6, x2: lay.wallX, y2: lay.floorY + 4 })
  }
  // Hantel: Scheibe am Handgelenk (für alle Szenen, auch mit Stange)
  if (demo.props?.barbell) {
    scene.circles.push({ cls: 'plate', cx: P.wrist[0], cy: P.wrist[1], r: PLATE_RADIUS * lay.scale })
    scene.circles.push({ cls: 'plate-hub', cx: P.wrist[0], cy: P.wrist[1], r: 0.09 * lay.scale })
  }
  return {
    far, near,
    head: { cx: P.head[0], cy: P.head[1], r: LIMB.headRadius * lay.scale },
    joints: ['shoulder', 'elbow', 'wrist', 'hip', 'knee', 'ankle'].map((k) => ({ cx: P[k][0], cy: P[k][1], r: 0.06 * lay.scale })),
    scene, holding: !!holding, t
  }
}

/** Lage eines Gelenks relativ zum Ankerpunkt in Einheiten (für Tests: Bodenkontakt, Kistenabstand). */
export function jointUnits(demo, t, name) {
  return relativeToAnchor(poseOf(demo, t), anchorOf(demo))[name]
}

/**
 * Quadratischer Ausschnitt (viewBox) um die Figur für das kleine Standbild: nur Figur und Kopf, nicht die ganze Szene.
 * margin: Rand in Zeicheneinheiten.
 */
export function frameBounds(frame, margin = 12) {
  const xs = []
  const ys = []
  for (const s of [...frame.near, ...frame.far]) { xs.push(s.x1, s.x2); ys.push(s.y1, s.y2) }
  xs.push(frame.head.cx - frame.head.r, frame.head.cx + frame.head.r)
  ys.push(frame.head.cy - frame.head.r, frame.head.cy + frame.head.r)
  for (const c of frame.scene.circles) {
    if (c.cls === 'plate') { xs.push(c.cx - c.r, c.cx + c.r); ys.push(c.cy - c.r, c.cy + c.r) }
  }
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys)
  const size = Math.max(maxX - minX, maxY - minY) + 2 * margin
  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2
  return { x: cx - size / 2, y: cy - size / 2, size }
}
