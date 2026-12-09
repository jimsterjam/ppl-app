import { describe, it, expect } from 'vitest'
import catalog from '@/data/default-exercises.json'
import { EXERCISE_DEMOS, MEDIA_REPLACING_DEMO_IDS, findExerciseDemo } from '../demos'
import { joints, jointUnits, layout, buildFrame, BOX_HEIGHT, BOX_HALF_WIDTH, PLATE_RADIUS, POSE_KEYS, poseAt, timelineAt, keyPositions } from '../engine'

const byId = new Map(catalog.map((e) => [e.id, e]))
const demo = (id) => EXERCISE_DEMOS.find((d) => d.id === id)

describe('Demos: Abgleich mit dem Katalog', () => {
  it.each(EXERCISE_DEMOS.map((d) => [d.name_en, d]))('"%s" gibt es im Katalog, ohne Foto/Video und als Zeit-Übung', (_n, d) => {
    const entry = byId.get(d.id)
    expect(entry, d.id).toBeTruthy()
    expect(entry.name_en).toBe(d.name_en)
    // Demos nur dort, wo es kein echtes Foto/Video gibt – oder wo es bewusst ersetzt wird, weil die Animation falsch ist (MEDIA_REPLACING_DEMO_IDS)
    if (MEDIA_REPLACING_DEMO_IDS.includes(d.id)) {
      expect(entry.imageUrl, `${d.id} ersetzt ein Foto/Video`).not.toBe('')
    } else {
      expect(entry.imageUrl).toBe('')
      expect(entry.thumbnailUrl).toBe('')
    }
    // Halteübungen werden in Sekunden erfasst, Bewegungen (kind 'dynamic', z. B. Clean) mit Wdh. und kg
    if (d.kind === 'dynamic') expect(entry.measureMode).toBeUndefined()
    else expect(entry.measureMode).toBe('time')
  })

  it('die bewusst ersetzten Katalog-Animationen sind genau die Demos, die ein Foto/Video überdecken', () => {
    const withMedia = EXERCISE_DEMOS.filter((d) => byId.get(d.id)?.imageUrl).map((d) => d.id)
    expect(withMedia.sort()).toEqual([...MEDIA_REPLACING_DEMO_IDS].sort())
  })

  it('jede Demo-ID und jeder Name kommt nur einmal vor', () => {
    expect(new Set(EXERCISE_DEMOS.map((d) => d.id)).size).toBe(EXERCISE_DEMOS.length)
    expect(new Set(EXERCISE_DEMOS.map((d) => d.name_en)).size).toBe(EXERCISE_DEMOS.length)
  })

  it('Ablauf: genau eine Haltephase, Werte 0..1, Anfang und Ende passen zusammen', () => {
    for (const d of EXERCISE_DEMOS.filter((x) => x.phases)) {
      // Bewegungen ohne Halten (kind 'dynamic') laufen als Schleife durch die Haltungen
      expect(d.phases.filter((p) => p.hold)).toHaveLength(d.kind === 'dynamic' ? 0 : 1)
      for (const p of d.phases) { expect(p.from).toBeGreaterThanOrEqual(0); expect(p.to).toBeLessThanOrEqual(1); expect(p.d).toBeGreaterThan(0) }
      expect(d.phases[0].from).toBe(0)
      if (d.kind === 'dynamic') {
        // die Bewegung endet in der Haltung, mit der sie beginnt (Schleife ohne Sprung)
        expect(d.phases.at(-1).to).toBe(1)
        for (const k of POSE_KEYS) expect(d.keys.at(-1)[k], k).toBe(d.keys[0][k])
        expect(d.keys.at(-1).spread ?? 0).toBe(d.keys[0].spread ?? 0)
        continue
      }
      expect(d.phases.at(-1).to).toBe(d.phases[0].from) // Schleife schließt sich
      const hold = d.phases.find((p) => p.hold)
      expect(hold.from).toBe(1); expect(hold.to).toBe(1)
    }
  })
})

describe('Demos: Körperkontakt (Haltung stimmt rechnerisch)', () => {
  it('Plank: Zehen, Ellbogen und Handgelenk liegen auf einer Höhe (am Boden)', () => {
    const d = demo('9019')
    const ys = ['toe', 'elbow', 'wrist'].map((n) => jointUnits(d, 1, n)[1])
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.02)
    // Gegenprobe: Hüfte/Knie schweben über dem Boden
    expect(jointUnits(d, 1, 'hip')[1]).toBeLessThan(ys[0] - 0.3)
  })

  it('Tuck Planche: am Start Füße und Hände am Boden, in der Haltung Füße oben', () => {
    const d = demo('9013')
    const start = ['toe', 'wrist'].map((n) => jointUnits(d, 0, n)[1])
    expect(Math.abs(start[0] - start[1])).toBeLessThan(0.02)
    const wristY = jointUnits(d, 1, 'wrist')[1]
    for (const n of ['toe', 'ankle', 'knee', 'hip']) expect(jointUnits(d, 1, n)[1], n).toBeLessThan(wristY - 0.5)
    // Arme in der Haltung gestreckt (Schulter, Ellbogen, Handgelenk auf einer Linie)
    const [s, e, w] = ['shoulder', 'elbow', 'wrist'].map((n) => jointUnits(d, 1, n))
    const cross = (e[0] - s[0]) * (w[1] - s[1]) - (e[1] - s[1]) * (w[0] - s[0])
    expect(Math.abs(cross)).toBeLessThan(0.01)
  })

  it('Dead Hang: Start auf der Kiste, danach neben der Kiste in der Luft (nie durch die Kiste)', () => {
    const d = demo('9022')
    const lay = layout(d)
    const box = lay.boxRect
    expect(box.h).toBe(BOX_HEIGHT)
    expect(box.w).toBeCloseTo(2 * BOX_HALF_WIDTH)
    const top = box.y, right = box.x + box.w
    // Start: Zehen auf der Kiste
    const t0 = jointUnits(d, 0, 'toe')
    expect(Math.abs(t0[1] - top)).toBeLessThan(0.02)
    expect(t0[0]).toBeGreaterThan(box.x)
    expect(t0[0]).toBeLessThan(right)
    // Ende: frei hängend, Füße hinter der Kistenkante und über dem Boden
    for (const n of ['ankle', 'toe']) expect(jointUnits(d, 1, n)[0], n).toBeGreaterThan(right)
    expect(jointUnits(d, 1, 'toe')[1]).toBeLessThan(lay.floorUnits - 0.1)
    // Hände bleiben an der Stange (Handgelenk = Ankerpunkt) und die Arme sind im Hang gestreckt
    expect(jointUnits(d, 1, 'wrist')).toEqual([0, 0])
    expect(jointUnits(d, 1, 'shoulder')[0]).toBeCloseTo(0, 1)
    // auf dem Weg: Zehen und Knöchel bleiben über der Kistenoberkante, solange sie noch über der Kiste sind.
    // Toleranz 0,02 Einheiten (unter 1 px): kleiner als die Strichdicke, nicht sichtbar.
    for (let i = 0; i <= 100; i++) {
      for (const name of ['toe', 'ankle']) {
        const p = jointUnits(d, i / 100, name)
        if (p[0] > box.x && p[0] < right) expect(p[1], `${name} t=${i / 100}`).toBeLessThanOrEqual(top + 0.02)
      }
    }
  })
})

const J = (id, t, name) => jointUnits(demo(id), t, name)
const FLOOR_DEMOS = EXERCISE_DEMOS.filter((d) => !d.props?.bar)
const BAR_DEMOS = EXERCISE_DEMOS.filter((d) => d.props?.bar)

describe('Demos: allgemeine Regeln für alle Haltungen', () => {
  it.each(FLOOR_DEMOS.map((d) => [d.name_en, d]))('Bodenübung "%s": in keinem Bild geht ein Gelenk durch den Boden', (_n, d) => {
    for (let i = 0; i <= 100; i++) {
      for (const name of ['hip', 'shoulder', 'elbow', 'wrist', 'knee', 'ankle', 'toe']) {
        expect(jointUnits(d, i / 100, name)[1], `${name} t=${i / 100}`).toBeLessThanOrEqual(0.03)
      }
    }
  })

  it.each(FLOOR_DEMOS.filter((d) => d.props?.barbell).map((d) => [d.name_en, d]))('Hantel "%s": die Scheibe geht in keinem Bild durch den Boden', (_n, d) => {
    for (let i = 0; i <= 200; i++) expect(jointUnits(d, i / 200, 'wrist')[1] + PLATE_RADIUS, `t=${i / 200}`).toBeLessThanOrEqual(0.03)
  })

  it.each(BAR_DEMOS.map((d) => [d.name_en, d]))('Hang "%s": Hände bleiben an der Stange, Füße in jedem Bild über dem Boden', (_n, d) => {
    const lay = layout(d)
    for (let i = 0; i <= 100; i++) {
      expect(jointUnits(d, i / 100, 'wrist')).toEqual([0, 0])
      for (const name of ['toe', 'ankle', 'knee', 'hip']) expect(jointUnits(d, i / 100, name)[1], `${name} t=${i / 100}`).toBeLessThan(lay.floorUnits - 0.05)
    }
    expect(lay.floorY).toBeLessThanOrEqual(lay.height)
  })
})

describe('Demos: gespreiztes Bein (spread)', () => {
  it('das hintere Bein bleibt in jedem Bild im Zeichenbereich und (bei Hang-Übungen) über dem Boden', () => {
    for (const id of ['9027', '9030']) {
      const d = demo(id)
      const lay = layout(d)
      for (let i = 0; i <= 40; i++) {
        const f = buildFrame(d, lay, i / 40, false)
        for (const l of f.far) {
          for (const [x, y] of [[l.x1, l.y1], [l.x2, l.y2]]) {
            expect(x, `${id} x t=${i / 40}`).toBeGreaterThanOrEqual(0)
            expect(x, `${id} x t=${i / 40}`).toBeLessThanOrEqual(lay.width)
            expect(y, `${id} y t=${i / 40}`).toBeGreaterThanOrEqual(0)
            expect(y, `${id} y t=${i / 40}`).toBeLessThan(lay.floorY)
          }
        }
      }
    }
  })

  it('Layout rechnet das gespreizte Bein mit: ein stark nach oben gespreiztes Bein wird nicht oben abgeschnitten', () => {
    const base = demo('9027')
    // statische Haltung mit Straddle-Pose (waagerechter Körper), das hintere Bein 60 Grad nach oben gespreizt
    const wide = { ...base, phases: undefined, keys: [{ ...base.keys.at(-1), spread: 60 }] }
    const lay = layout(wide)
    const f = buildFrame(wide, lay, 1, false)
    const ys = f.far.flatMap((l) => [l.y1, l.y2])
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0)
    for (const l of f.far) for (const x of [l.x1, l.x2]) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(lay.width) }
  })
})

describe('Demos: Haltungen der weiteren Halteübungen', () => {
  it('Hollow Body Hold: Start flach am Boden, Halten mit abgehobenen Schultern und Beinen, Hüfte bleibt am Boden', () => {
    expect(J('9020', 0, 'shoulder')[1]).toBeCloseTo(0, 1)
    expect(J('9020', 0, 'ankle')[1]).toBeCloseTo(0, 1)
    expect(J('9020', 1, 'hip')).toEqual([0, 0])
    expect(J('9020', 1, 'shoulder')[1]).toBeLessThan(-0.15)
    expect(J('9020', 1, 'ankle')[1]).toBeLessThan(-0.25)
    // Arme in Verlängerung des Körpers über dem Kopf (rechts vom Kopf)
    expect(J('9020', 1, 'wrist')[0]).toBeGreaterThan(J('9020', 1, 'shoulder')[0])
  })

  it('Arch Body Hold: Start flach, Halten mit angehobener Brust, Armen und Beinen; höherer Arm- und Kopfwinkel als beim Hollow Hold', () => {
    expect(J('9021', 0, 'ankle')[1]).toBeCloseTo(0, 1)
    expect(J('9021', 1, 'shoulder')[1]).toBeLessThan(-0.15)
    expect(J('9021', 1, 'ankle')[1]).toBeLessThan(-0.15)
    expect(J('9021', 1, 'wrist')[1]).toBeLessThan(J('9020', 1, 'wrist')[1]) // Arme höher gehoben
    expect(J('9021', 1, 'head')[1]).toBeLessThan(J('9020', 1, 'head')[1])
  })

  it('Wall Sit: Füße am Boden, Hüfte bleibt an der Wand, am Ende Oberschenkel waagerecht und Unterschenkel senkrecht', () => {
    const d = demo('9024')
    expect(layout(d).wallX).not.toBeNull()
    const x0 = J('9024', 0, 'hip')[0]
    for (let i = 0; i <= 100; i++) expect(Math.abs(J('9024', i / 100, 'hip')[0] - x0), `t=${i / 100}`).toBeLessThan(0.2)
    expect(Math.abs(J('9024', 1, 'knee')[1] - J('9024', 1, 'hip')[1])).toBeLessThan(0.05)
    expect(Math.abs(J('9024', 1, 'ankle')[0] - J('9024', 1, 'knee')[0])).toBeLessThan(0.05)
    expect(J('9024', 1, 'hip')[1]).toBeLessThan(J('9024', 0, 'hip')[1] + 0.8) // Hüfte ist abgesunken
    expect(J('9024', 0, 'hip')[1]).toBeLessThan(J('9024', 1, 'hip')[1]) // Start: Hüfte höher (kleineres y)
  })

  it('Crow Pose: Start Hände und Füße am Boden, Haltung Füße oben, Knie auf den Oberarmen, Arme gebeugt', () => {
    const d = demo('9025')
    expect(Math.abs(J('9025', 0, 'toe')[1])).toBeLessThan(0.05)
    for (const n of ['toe', 'ankle']) expect(J('9025', 1, n)[1], n).toBeLessThan(-0.6)
    // Knie nahe am Oberarm (Strecke Ellbogen-Schulter)
    const [e, s, k] = [J('9025', 1, 'elbow'), J('9025', 1, 'shoulder'), J('9025', 1, 'knee')]
    const dx = s[0] - e[0], dy = s[1] - e[1]
    const u = Math.max(0, Math.min(1, ((k[0] - e[0]) * dx + (k[1] - e[1]) * dy) / (dx * dx + dy * dy)))
    expect(Math.hypot(k[0] - (e[0] + u * dx), k[1] - (e[1] + u * dy))).toBeLessThan(0.45)
    // Ellbogen gebeugt: Schulter-Handgelenk kürzer als beide Armsegmente zusammen
    const w = J('9025', 1, 'wrist')
    expect(Math.hypot(w[0] - s[0], w[1] - s[1])).toBeLessThan(1.35)
    expect(d.keys).toHaveLength(2)
  })

  it('Barren-Stütz: Arme gestreckt neben dem Körper, Beine hängen frei', () => {
    const [s, e, w] = ['shoulder', 'elbow', 'wrist'].map((n) => J('9026', 1, n))
    expect(Math.abs((e[0] - s[0]) * (w[1] - s[1]) - (e[1] - s[1]) * (w[0] - s[0]))).toBeLessThan(0.01) // gestreckt
    expect(s[1]).toBeLessThan(0) // Schultern über den Händen
    expect(J('9026', 1, 'hip')[1]).toBeGreaterThan(s[1])
    // Fund Jimmy 28.11.: Oberkörper nach VORN geneigt (Schulter vor der Hüfte, Blickrichtung nach rechts), nicht nach hinten
    expect(s[0]).toBeGreaterThan(J('9026', 1, 'hip')[0] + 0.15)
    expect(J('9026', 1, 'head')[0]).toBeGreaterThan(s[0])
    // Arm und Rumpf liegen nicht aufeinander (sonst unleserlich)
    expect(Math.abs(w[0] - J('9026', 1, 'hip')[0])).toBeGreaterThan(0.12)
  })

  it('Flexed Arm Hang: Start gestreckter Hang, Ende Kinn über der Stange mit gebeugten Armen', () => {
    expect(J('9023', 0, 'shoulder')[1]).toBeGreaterThan(1.3)
    // Kopfmitte plus Radius (Kinn) liegt über der Stange (y < 0)
    expect(J('9023', 1, 'head')[1] + 0.25).toBeLessThan(0)
    expect(J('9023', 1, 'shoulder')[1]).toBeLessThan(0.6)
    const s = J('9023', 1, 'shoulder'), w = J('9023', 1, 'wrist')
    expect(Math.hypot(w[0] - s[0], w[1] - s[1])).toBeLessThan(1.1) // Arme stark gebeugt
  })

  it('Straddle Front Lever: Körper waagerecht auf Schulterhöhe, Arme senkrecht gestreckt, Beine gestreckt und gespreizt', () => {
    expect(Math.abs(J('9027', 1, 'hip')[1] - J('9027', 1, 'shoulder')[1])).toBeLessThan(0.02)
    expect(Math.abs(J('9027', 1, 'shoulder')[0])).toBeLessThan(0.02)
    expect(Math.abs(J('9027', 1, 'ankle')[1] - J('9027', 1, 'hip')[1])).toBeLessThan(0.02)
    expect(demo('9027').keys.at(-1).spread).toBeGreaterThan(0)
    expect(J('9027', 1, 'head')[1]).toBeLessThan(J('9027', 1, 'shoulder')[1]) // Gesicht nach oben
  })

  it('Back-Lever-Stufen: Körper waagerecht; Tuck angezogen, Advanced Tuck Oberschenkel senkrecht, Straddle gestreckt (Beinlänge nimmt zu)', () => {
    const reach = (id) => Math.abs(J(id, 1, 'ankle')[0] - J(id, 1, 'hip')[0])
    for (const id of ['9028', '9029', '9030']) {
      expect(Math.abs(J(id, 1, 'hip')[1] - J(id, 1, 'shoulder')[1]), id).toBeLessThan(0.02)
      expect(J(id, 1, 'head')[1], id).toBeGreaterThan(J(id, 1, 'shoulder')[1]) // Gesicht nach unten
    }
    expect(reach('9028')).toBeLessThan(reach('9029'))
    expect(reach('9029')).toBeLessThan(reach('9030'))
    expect(Math.abs(J('9029', 1, 'knee')[0] - J('9029', 1, 'hip')[0])).toBeLessThan(0.05) // Oberschenkel senkrecht
    expect(demo('9030').keys.at(-1).spread).toBeGreaterThan(0)
  })
})

describe('Demos: Clean (Langhantel)', () => {
  const clean = () => demo('9009')
  const at = (i) => i / (clean().keys.length - 1) // Schlüsselhaltung i

  it('Start: Hantel liegt am Boden (Scheibe berührt den Boden), Füße flach, Arme gestreckt, Rücken geneigt', () => {
    expect(J('9009', 0, 'wrist')[1]).toBeCloseTo(-PLATE_RADIUS, 1)
    expect(J('9009', 0, 'ankle')[1]).toBeCloseTo(0, 1)
    const [s, w] = [J('9009', 0, 'shoulder'), J('9009', 0, 'wrist')]
    expect(Math.hypot(s[0] - w[0], s[1] - w[1])).toBeGreaterThan(1.3) // Arme gestreckt
    expect(s[0]).toBeGreaterThan(w[0]) // Schultern vor der Hantel
  })

  it('Füße bleiben die ganze Bewegung am Boden (nur die Ferse hebt sich bei der Streckung)', () => {
    let heel = 0
    for (let i = 0; i <= 200; i++) {
      expect(J('9009', i / 200, 'toe')[1]).toBeCloseTo(0, 5)
      heel = Math.min(heel, J('9009', i / 200, 'ankle')[1])
    }
    expect(heel).toBeLessThan(-0.15) // bei der Streckung auf den Zehen
  })

  it('Hantel bleibt nah am Körper: über dem Fuß beim Anheben, nie weiter als 1,0 Einheiten vor den Zehen', () => {
    for (let i = 0; i <= 200; i++) {
      const w = J('9009', i / 200, 'wrist')
      expect(w[0], `t=${i / 200}`).toBeLessThan(1.0)
      expect(w[0], `t=${i / 200}`).toBeGreaterThan(-1.0)
    }
    // erster Zug und Hang: Hantel vor dem Knie, nicht dahinter durch die Beine
    for (const i of [1, 2, 3]) expect(J('9009', at(i), 'wrist')[0]).toBeGreaterThan(J('9009', at(i), 'knee')[0] - 0.7)
  })

  it('Hantel steigt in der Reihenfolge Boden < Knie < Oberschenkel < Brust und liegt beim Fangen auf den Schultern', () => {
    const y = (i) => J('9009', at(i), 'wrist')[1]
    expect(y(0)).toBeGreaterThan(y(1)) // höher = kleineres y
    expect(y(1)).toBeGreaterThan(y(2))
    expect(y(2)).toBeGreaterThan(y(3))
    expect(y(3)).toBeGreaterThan(y(4))
    for (const i of [5, 6]) {
      const [s, w] = [J('9009', at(i), 'shoulder'), J('9009', at(i), 'wrist')]
      expect(Math.hypot(s[0] - w[0], s[1] - w[1]), `Haltung ${i}`).toBeLessThan(0.7)
    }
  })

  it('Fangen: tiefe Hocke (Hüfte tiefer als beim Aufstehen), Oberkörper aufrecht; Streckung: Beine gestreckt', () => {
    expect(J('9009', at(5), 'hip')[1]).toBeGreaterThan(J('9009', at(6), 'hip')[1] + 0.6)
    const [h, s] = [J('9009', at(5), 'hip'), J('9009', at(5), 'shoulder')]
    expect(Math.abs(s[0] - h[0])).toBeLessThan(0.5) // Oberkörper aufrecht bis leicht nach vorn
    const reach = Math.hypot(J('9009', at(3), 'hip')[0] - J('9009', at(3), 'ankle')[0], J('9009', at(3), 'hip')[1] - J('9009', at(3), 'ankle')[1])
    expect(reach).toBeGreaterThan(1.9) // Hüfte und Knöchel fast so weit auseinander wie die Beinlänge
  })

  it('Setup: Hüfte etwas höher als die Knie, Schultern vor der Stange, Hantel über dem Mittelfuß (Stange über den Zehen)', () => {
    const [hip, knee, ankle, wrist, sh] = ['hip', 'knee', 'ankle', 'wrist', 'shoulder'].map((n) => J('9009', 0, n))
    expect(hip[1]).toBeLessThan(knee[1]) // höher = kleineres y
    expect(knee[1] - hip[1]).toBeLessThan(0.4) // nur etwas höher
    expect(sh[0]).toBeGreaterThan(wrist[0])
    expect(Math.abs(wrist[0] - ankle[0])).toBeLessThan(0.6) // Hantel nahe über dem Fuß
  })

  it('Erster Zug: Rückenwinkel bleibt gleich, Hüfte und Schultern steigen, Arme gestreckt', () => {
    const d = clean()
    expect(d.keys[1].torso).toBe(d.keys[0].torso)
    expect(J('9009', at(1), 'hip')[1]).toBeLessThan(J('9009', 0, 'hip')[1] - 0.3) // sichtbarer Anstieg: mindestens 0,3 Einheiten (Hüfte, Schulter)
    expect(J('9009', at(1), 'shoulder')[1]).toBeLessThan(J('9009', 0, 'shoulder')[1] - 0.3)
    const [s, w] = [J('9009', at(1), 'shoulder'), J('9009', at(1), 'wrist')]
    expect(Math.hypot(s[0] - w[0], s[1] - w[1])).toBeGreaterThan(1.3)
  })

  it('Zweiter Zug: Streckung auf den Fußballen mit noch gestreckten Armen, erst danach beugen die Arme', () => {
    const len = (i) => { const [s, w] = [J('9009', at(i), 'shoulder'), J('9009', at(i), 'wrist')]; return Math.hypot(s[0] - w[0], s[1] - w[1]) }
    expect(J('9009', at(3), 'ankle')[1]).toBeLessThan(-0.15) // Ferse oben
    expect(len(2)).toBeGreaterThan(1.43) // Power Position: Arme voll gestreckt
    expect(len(3)).toBeGreaterThan(1.3) // Arme vor der vollen Streckung nicht gebeugt
    expect(len(4)).toBeLessThan(1.25) // jetzt beugen sie
    expect(Math.abs(J('9009', at(3), 'wrist')[1] - J('9009', at(3), 'hip')[1])).toBeLessThan(0.3) // Stange etwa an der Hüfte
  })

  it('Fangen: Füße flach, Stange liegt auf den Schultern (Ellbogen vorn, hoch), Oberkörper leicht nach vorn geneigt', () => {
    expect(J('9009', at(5), 'ankle')[1]).toBeCloseTo(0, 1)
    const [h, sh, el, w] = ['hip', 'shoulder', 'elbow', 'wrist'].map((n) => J('9009', at(5), n))
    expect(Math.hypot(sh[0] - w[0], sh[1] - w[1])).toBeLessThan(0.6) // Stange an den Schultern
    expect(el[0]).toBeGreaterThan(sh[0]) // Ellbogen nach vorn
    expect(Math.abs(el[1] - sh[1])).toBeLessThan(0.05) // Ellbogen und Schultergelenk auf gleicher Höhe, wenn die Stange abgelegt ist (Jimmy 29.11.)
    expect(w[1]).toBeLessThan(sh[1] + 0.1) // Stange nicht unterhalb der Schulter
    expect(sh[1] - w[1]).toBeLessThan(0.3) // aber auch nicht darüber: sie liegt auf den Schultern und steht nicht über ihnen
    expect(w[0] - sh[0]).toBeLessThan(0.45) // und nicht weit vor dem Körper
    // auch beim Aufstehen mit der Stange im Rack bleibt der Ellbogen auf Schulterhöhe
    expect(Math.abs(J('9009', at(6), 'elbow')[1] - J('9009', at(6), 'shoulder')[1])).toBeLessThan(0.05)
    expect(sh[0] - h[0]).toBeGreaterThan(0.1) // Oberkörper leicht nach vorn (Gegenprobe: nicht nach hinten)
    expect(sh[0] - h[0]).toBeLessThan(0.5)
  })

  it('Gleichgewicht: beim Untertauchen und Fangen steht die Hüfte annähernd über dem Fußgelenk (Person kippt nicht nach hinten)', () => {
    for (const i of [3, 4, 5, 6]) {
      const dx = J('9009', at(i), 'hip')[0] - J('9009', at(i), 'ankle')[0]
      expect(Math.abs(dx), `Haltung ${i}`).toBeLessThan(0.3)
    }
    // Gegenprobe: im Setup liegt die Hüfte bewusst hinter den Füßen (Gewicht über dem Mittelfuß durch die Hantel)
    expect(Math.abs(J('9009', 0, 'hip')[0] - J('9009', 0, 'ankle')[0])).toBeGreaterThan(0.5)
  })

  it('Anatomie: der Ellbogen beugt nie in die falsche Richtung (Unterarm dreht nur zum Oberarm hin, nie überstreckt) und die Stange wird nicht gecurlt', () => {
    const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180
    for (let i = 0; i <= 400; i++) {
      const p = poseAt(clean().keys, i / 400, clean().smooth)
      const flex = wrap(p.farm - p.uarm) // negativ = Beugung, positiv = Überstreckung
      expect(flex, `t=${i / 400}`).toBeLessThanOrEqual(2)
    }
    expect(clean().smooth).toBe(true) // geprüft wird der tatsächlich gezeigte (geglättete) Verlauf
    // Gegenprobe: die Prüfung erkennt eine Überstreckung
    expect(wrap(108 - 82)).toBeGreaterThan(2)
    // Zug und Streckung laufen mit gestreckten Armen, die Stange steigt nicht über den Fangpunkt (kein Hochcurlen über die Schulter)
    for (let i = 0; i <= 400; i++) {
      const t = i / 400
      if (t > at(3) && t < at(6)) expect(J('9009', t, 'wrist')[1], `t=${t}`).toBeGreaterThan(J('9009', at(6), 'shoulder')[1] - 0.9)
    }
  })

  it('Fließend: ab dem Beugen des Ellbogens bis zum Aufstehen mit der Stange gibt es keinen Knick in der Geschwindigkeit', () => {
    const d = clean()
    expect(d.smooth).toBe(true)
    const e = 1e-4
    const speed = (k, t) => (poseAt(d.keys, t + e, true)[k] - poseAt(d.keys, t - e, true)[k]) / (2 * e)
    const n = d.keys.length - 1
    // an jeder inneren Schlüsselhaltung: Geschwindigkeit davor = danach (nur wenn sich das Gelenk bewegt)
    for (let i = 1; i < n; i++) {
      for (const k of ['uarm', 'farm', 'thigh', 'shin', 'torso']) {
        const before = speed(k, i / n - 2 * e)
        const after = speed(k, i / n + 2 * e)
        expect(Math.abs(before - after), `Haltung ${i} ${k}`).toBeLessThan(25)
      }
    }
    // Gegenprobe: ohne Glättung hat der Unterarm an der Haltung 4 einen deutlichen Geschwindigkeitssprung
    const lin = (k, t) => (poseAt(d.keys, t + e)[k] - poseAt(d.keys, t - e)[k]) / (2 * e)
    expect(Math.abs(lin('farm', 4 / n - 2 * e) - lin('farm', 4 / n + 2 * e))).toBeGreaterThan(50)
    // Die Glättung überschwingt nie über die Schlüsselhaltungen hinaus (Gelenke bleiben zwischen ihren Nachbarwerten)
    for (let i = 0; i <= 600; i++) {
      const p = poseAt(d.keys, i / 600, true)
      const idx = Math.min(n - 1, Math.floor((i / 600) * n))
      for (const k of POSE_KEYS) {
        const [lo, hi] = [Math.min(d.keys[idx][k], d.keys[idx + 1][k]), Math.max(d.keys[idx][k], d.keys[idx + 1][k])]
        expect(p[k], `t=${i / 600} ${k}`).toBeGreaterThanOrEqual(lo - 0.5)
        expect(p[k], `t=${i / 600} ${k}`).toBeLessThanOrEqual(hi + 0.5)
      }
    }
  })

  it('restT zeigt beim Clean das Fangen (Schlüsselhaltung 5) und liegt bei allen Demos zwischen 0 und 1', () => {
    const d = clean()
    const p = poseAt(d.keys, d.restT, d.smooth)
    for (const k of POSE_KEYS) expect(p[k], k).toBeCloseTo(d.keys[5][k], 5)
    for (const x of EXERCISE_DEMOS.filter((e) => e.restT != null)) { expect(x.restT).toBeGreaterThanOrEqual(0); expect(x.restT).toBeLessThanOrEqual(1) }
  })

  it('Pause oben: Stehen mit gestreckten Beinen und Stange auf den Schultern wird 1 Sekunde gehalten, bevor abgelegt wird (Jimmy 29.11.)', () => {
    const d = clean()
    const top = 6 / 9
    // Zeitpunkt, an dem die Pause beginnt: Pause am Anfang + Weg bis zur Haltung 6
    const start = d.phases[0].d + d.phases[1].d
    const frame = (sec) => timelineAt(d.phases, sec).t
    expect(frame(start - 0.01)).toBeLessThan(top)
    for (const dt of [0, 0.25, 0.5, 0.75, 0.99]) expect(frame(start + dt), `+${dt}s`).toBeCloseTo(top, 9)
    expect(frame(start + 1.01)).toBeGreaterThan(top)
    expect(d.phases.find((p) => p.from === top && p.to === top).d).toBe(1)
    // in der Pause: Beine gestreckt, Stange liegt auf den Schultern
    const hip = J('9009', top, 'hip'), ankle = J('9009', top, 'ankle')
    expect(Math.hypot(hip[0] - ankle[0], hip[1] - ankle[1])).toBeGreaterThan(1.9)
    const [sh, w] = [J('9009', top, 'shoulder'), J('9009', top, 'wrist')]
    expect(Math.hypot(sh[0] - w[0], sh[1] - w[1])).toBeLessThan(0.6)
    // die Pause liegt genau auf der Schlüsselhaltung Aufstehen (Index 6) und die Bewegung läuft dort ohne Geschwindigkeit aus und an
    expect(d.stops).toEqual([6])
    expect(d.keys.length - 1).toBe(9)
    const e = 1e-4
    const speed = (k, t) => (poseAt(d.keys, t + e, true, d.stops)[k] - poseAt(d.keys, t - e, true, d.stops)[k]) / (2 * e)
    for (const k of ['thigh', 'shin', 'torso', 'uarm', 'farm']) { expect(Math.abs(speed(k, top - 1e-5)), k).toBeLessThan(5); expect(Math.abs(speed(k, top + 1e-5)), k).toBeLessThan(5) }
    // Gegenprobe: ohne Pause-Haltung (stops) läuft ein Gelenk mit Geschwindigkeit durch diese Haltung
    const free = (k, t) => (poseAt(d.keys, t + e, true)[k] - poseAt(d.keys, t - e, true)[k]) / (2 * e)
    expect(['thigh', 'shin', 'torso', 'uarm', 'farm'].some((k) => Math.abs(free(k, top - 1e-5)) > 10)).toBe(true)
    // übrige Phasen bleiben lückenlos: Ende der Bewegung = Ende des Zyklus
    expect(d.phases.at(-1).to).toBe(1)
    expect(d.phases.reduce((a, p) => a + p.d, 0)).toBeCloseTo(0.8 + 8 + 1, 9)
  })

  it('Kontakt: beim Anheben vom Boden bis zur Streckung wird die Stange an Schienbein, Knie und Oberschenkel entlang geführt und verliert nie den Kontakt (Jimmy 29.11.)', () => {
    const near = (p, a, b) => {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
      const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy)))
      const q = [a[0] + u * dx, a[1] + u * dy]
      return { d: Math.hypot(p[0] - q[0], p[1] - q[1]), front: p[0] >= q[0] - 0.02 }
    }
    const end = at(3) // Streckung
    for (let i = 0; i <= 300; i++) {
      const t = (end * i) / 300
      const w = J('9009', t, 'wrist'), a = J('9009', t, 'ankle'), k = J('9009', t, 'knee'), h = J('9009', t, 'hip')
      const c = [near(w, a, k), near(w, k, h)].sort((x, y) => x.d - y.d)[0]
      expect(c.d, `t=${t.toFixed(3)} Abstand Stange-Bein`).toBeLessThan(0.22)
      expect(c.front, `t=${t.toFixed(3)} Stange vor dem Bein, nicht dahinter`).toBe(true)
    }
    // Gegenprobe: die Prüfung erkennt eine Stange, die vom Bein wegschwingt (Punkt 0,5 vor dem Oberschenkel)
    expect(near([0.2, -1.5], [-0.28, -1.0], [-0.5, -2.0]).d).toBeGreaterThan(0.22)
  })

  it('Review: stops gehören nur zu Demos mit smooth und verweisen auf innere Schlüsselhaltungen', () => {
    for (const d of EXERCISE_DEMOS.filter((x) => x.stops)) {
      expect(d.smooth, d.name_en).toBe(true)
      for (const i of d.stops) { expect(Number.isInteger(i)).toBe(true); expect(i).toBeGreaterThanOrEqual(1); expect(i).toBeLessThanOrEqual(d.keys.length - 2) }
      // jede Pause-Phase (from = to, nicht am Anfang) liegt genau auf einer Stopp-Haltung
      for (const p of d.phases.slice(1).filter((q) => q.from === q.to && !q.hold)) {
        expect(d.stops.map((i) => keyPositions(d)[i]).some((x) => Math.abs(x - p.from) < 1e-9), `${d.name_en}: Pause ohne Stopp-Haltung`).toBe(true)
      }
    }
    expect(clean().stops).toEqual([6])
  })

  it('Arme überstrecken nie: Schulter-Handgelenk ist höchstens so lang wie beide Armsegmente', () => {
    for (let i = 0; i <= 200; i++) {
      const [s, w] = [J('9009', i / 200, 'shoulder'), J('9009', i / 200, 'wrist')]
      expect(Math.hypot(s[0] - w[0], s[1] - w[1]), `t=${i / 200}`).toBeLessThanOrEqual(1.46)
    }
  })
})

describe('findExerciseDemo', () => {
  it('findet über ID (auch mit ex_ und exerciseId) und über den englischen Namen', () => {
    expect(findExerciseDemo({ id: '9019' })?.name_en).toBe('plank')
    expect(findExerciseDemo({ _id: 'ex_9013' })?.name_en).toBe('tuck planche')
    expect(findExerciseDemo({ exerciseId: 'ex_9022' })?.name_en).toBe('dead hang')
    expect(findExerciseDemo({ name: 'Plank' })?.name_en).toBe('plank')
    expect(findExerciseDemo({ name: 'x', name_en: 'Dead Hang' })?.name_en).toBe('dead hang')
    expect(findExerciseDemo({ displayName: ' tuck planche ' })?.name_en).toBe('tuck planche')
  })

  it('Gegenprobe: ähnlich benannte oder unbekannte Übungen und eigene Übungen bekommen keine Demo', () => {
    expect(findExerciseDemo(null)).toBeNull()
    expect(findExerciseDemo(undefined)).toBeNull()
    expect(findExerciseDemo('plank')).toBeNull()
    expect(findExerciseDemo({})).toBeNull()
    expect(findExerciseDemo({ name: 'Weighted Front Plank' })).toBeNull()
    expect(findExerciseDemo({ name: 'Plank with twist' })).toBeNull()
    expect(findExerciseDemo({ id: '0025' })).toBeNull()
    expect(findExerciseDemo({ name: 'Plank', _isCustom: true })).toBeNull()
    expect(findExerciseDemo({ id: '9019', _isCustom: true })).toBeNull()
  })

  it('Review 28.11.: die ID ist maßgeblich - eigene Übung mit gleichem Namen und eigener ID bekommt keine Demo', () => {
    // Übung im Workout (nicht als _isCustom markiert), eigene ID, Name wie im Katalog
    expect(findExerciseDemo({ exerciseId: 'custom_abc123', name: 'Plank', name_en: 'plank' })).toBeNull()
    expect(findExerciseDemo({ exerciseId: '65f1c2a9e4b0a1d2c3e4f5a6', name: 'Dead Hang' })).toBeNull()
    // Katalog-ID ohne Demo, aber Name einer Demo-Übung: ebenfalls keine Demo
    expect(findExerciseDemo({ id: '0025', name: 'Plank', name_en: 'plank' })).toBeNull()
    expect(findExerciseDemo({ _id: 'ex_0025', exerciseId: 'ex_0025', name_en: 'tuck planche' })).toBeNull()
  })

  it('Review 28.11.: ohne jede ID entscheidet der Name (ältere Workouts), mit Demo-ID gewinnt die ID', () => {
    expect(findExerciseDemo({ name: 'Plank' })?.id).toBe('9019')
    expect(findExerciseDemo({ exerciseId: 'ex_9013', name: 'Etwas anderes' })?.id).toBe('9013')
    expect(findExerciseDemo({ exerciseId: 'custom_x', _id: 'ex_9022' })?.id).toBe('9022')
  })

  it('keine Übung mit echtem Foto/Video bekommt eine Demo (ID- oder Namenstreffer nur bei den Demo-Übungen selbst, plus die bewusst ersetzten)', () => {
    const demoIds = new Set(EXERCISE_DEMOS.map((d) => d.id))
    for (const e of catalog) {
      const found = findExerciseDemo(e)
      // Ausnahme: bewusst ersetzte Katalog-Animationen (MEDIA_REPLACING_DEMO_IDS), sonst nur Übungen ohne Foto/Video
      if (found) expect(demoIds.has(e.id) && (e.imageUrl === '' || MEDIA_REPLACING_DEMO_IDS.includes(e.id)), `${e.id} ${e.name_en}`).toBe(true)
    }
  })
})

describe('Demos: Snatch (Langhantel über den Kopf)', () => {
  const sn = () => demo('9010')
  const pos = () => keyPositions(sn())
  const at = (i) => pos()[i]
  const len = (t) => { const [s, w] = [J('9010', t, 'shoulder'), J('9010', t, 'wrist')]; return Math.hypot(s[0] - w[0], s[1] - w[1]) }
  const K = { SETUP: 0, FP: 1, HIP_A: 2, HIP_C: 4, EXT: 5, PULL: 6, JUMP: 7, CATCH: 8, STAND: 9 }

  it('Zug wie beim Clean: Stange liegt am Boden und wird an Schienbein, Knie und Oberschenkel entlang geführt (Kontakt, vor dem Bein)', () => {
    expect(J('9010', 0, 'wrist')[1]).toBeCloseTo(-PLATE_RADIUS, 1)
    for (let i = 0; i <= 200; i++) {
      const t = (at(K.EXT) * i) / 200
      const [w, a, k, h] = ['wrist', 'ankle', 'knee', 'hip'].map((n) => J('9010', t, n))
      const dist = (p, x, y) => { const [dx, dy] = [y[0] - x[0], y[1] - x[1]]; const u = Math.max(0, Math.min(1, ((p[0] - x[0]) * dx + (p[1] - x[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(p[0] - x[0] - u * dx, p[1] - x[1] - u * dy) }
      expect(Math.min(dist(w, a, k), dist(w, k, h)), `t=${t.toFixed(3)}`).toBeLessThan(0.22)
    }
  })

  it('Fließend über den ganzen Ablauf (Jimmy 30.11.): keine Wackelbewegungen im Oberkörper, Geschwindigkeit schwillt stetig an und ab', () => {
    const d = sn()
    // Oberkörper richtet sich vom ersten Zug bis zur Streckung stetig auf (kein Hin und Her wie -44, -37, -44)
    const torso = d.keys.slice(K.FP, K.EXT + 1).map((k) => k.torso)
    for (let i = 1; i < torso.length; i++) expect(torso[i], `Haltung ${K.FP + i}`).toBeLessThanOrEqual(torso[i - 1])
    // Beschleunigung der Gelenke über den ganzen Zyklus begrenzt (Einheiten pro s²), Messung in 20-ms-Schritten
    const total = d.phases.reduce((a, p) => a + p.d, 0)
    const dt = 0.02
    const limits = { wrist: 60, hip: 35, head: 45, shoulder: 45 }
    for (const [n, limit] of Object.entries(limits)) {
      let prev = null
      let max = 0
      for (let i = 0; i <= Math.floor(total / dt); i++) {
        const { t } = timelineAt(d.phases, i * dt)
        const p = jointUnits(d, t, n)
        const v = prev ? Math.hypot(p[0] - prev.p[0], p[1] - prev.p[1]) / dt : null
        if (v !== null && prev.v !== null) max = Math.max(max, Math.abs(v - prev.v) / dt)
        prev = { p, v }
      }
      expect(max, `${n}: größte Beschleunigung`).toBeLessThan(limit)
    }
    // Gegenprobe: ohne die Dehnung der Zeitschritte (alle Schritte gleich lang) ist die größte Beschleunigung des Kopfes mindestens 25 % höher
    const uniform = { ...d, keyTimes: d.keys.slice(1).map(() => 1), flow: 0 }
    const peak = (demoObj) => {
      let prev = null
      let max = 0
      for (let i = 0; i <= Math.floor(total / dt); i++) {
        const p = jointUnits(demoObj, timelineAt(demoObj.phases, i * dt).t, 'head')
        const v = prev ? Math.hypot(p[0] - prev.p[0], p[1] - prev.p[1]) / dt : null
        if (v !== null && prev.v !== null) max = Math.max(max, Math.abs(v - prev.v) / dt)
        prev = { p, v }
      }
      return max
    }
    expect(peak(d)).toBeLessThan(peak(uniform) * 0.8)
  })

  it('Endposition (Jimmy 30.11.): Oberkörper ca. 10° nach vorn geneigt, Arme senkrecht zum Boden, der Kopf steht vor den Schultern', () => {
    const t = at(K.STAND)
    const [hip, sh, w, head, ankle, toe] = ['hip', 'shoulder', 'wrist', 'head', 'ankle', 'toe'].map((n) => J('9010', t, n))
    // Oberkörper: Winkel zur Senkrechten zwischen 7° und 13° nach vorn (Schulter vor der Hüfte)
    const lean = (Math.atan2(sh[0] - hip[0], hip[1] - sh[1]) * 180) / Math.PI
    expect(lean).toBeGreaterThan(7)
    expect(lean).toBeLessThan(13)
    // Arme senkrecht: Hand genau über der Schulter
    expect(Math.abs(w[0] - sh[0])).toBeLessThan(0.03)
    expect(w[1]).toBeLessThan(sh[1] - 1.15)
    // Kopf vor den Schultern (und damit vor den Armen)
    expect(head[0] - sh[0]).toBeGreaterThan(0.1)
    // Gleichgewicht: Stange über dem Mittelfuß (zwischen Fußgelenk und Zehen), Beine gestreckt
    expect(w[0]).toBeGreaterThan(ankle[0])
    expect(w[0]).toBeLessThan(toe[0])
    expect(Math.hypot(hip[0] - ankle[0], hip[1] - ankle[1])).toBeGreaterThan(1.95)
  })

  it('Review: Handziel, Zeitschritte und ruhende Gelenke sind gültig', () => {
    // alle Haltungen mit Handziel haben endliche ha/hr, aufeinanderfolgende ha unterscheiden sich um höchstens 180° (kein Umbruch bei ±180°)
    for (const d of EXERCISE_DEMOS.filter((x) => x.keys.some((k) => k.ha !== undefined))) {
      d.keys.forEach((k, i) => {
        expect(Number.isFinite(k.ha) && Number.isFinite(k.hr), `${d.name_en} Haltung ${i}`).toBe(true)
        if (i > 0) expect(Math.abs(k.ha - d.keys[i - 1].ha), `${d.name_en} Haltung ${i}`).toBeLessThanOrEqual(180)
      })
    }
    // keyTimes: passende Länge und nur Werte > 0 (sonst fiele die Zeitachse stillschweigend auf gleichmäßig zurück)
    for (const d of EXERCISE_DEMOS.filter((x) => x.keyTimes)) {
      expect(d.keyTimes, d.name_en).toHaveLength(d.keys.length - 1)
      expect(d.keyTimes.every((x) => Number.isFinite(x) && x > 0), d.name_en).toBe(true)
      expect(keyPositions(d).at(-1)).toBe(1)
    }
    // Gegenprobe: ungültige Dauer (0) wird nicht verwendet, kein NaN
    const bad = { ...sn(), keyTimes: sn().keyTimes.map((x, i) => (i === 3 ? 0 : x)) }
    expect(keyPositions(bad).every(Number.isFinite)).toBe(true)
    // ein ruhendes Gelenk (Fuß 0, 0, dann 38) bewegt sich nicht vor seinem Schritt: nie unter 0 (kein Vorschwingen), Sprunghöhe nie negativ
    let minFoot = 9
    let minLift = 9
    for (let i = 0; i <= 800; i++) {
      const p = poseAt(sn().keys, i / 800, true, sn().stops, keyPositions(sn()), sn().flow)
      minFoot = Math.min(minFoot, p.foot)
      minLift = Math.min(minLift, p.lift || 0)
    }
    expect(minFoot).toBeGreaterThanOrEqual(-1e-6)
    expect(minLift).toBeGreaterThanOrEqual(0)
  })

  it('Review: die Armwinkel der Haltungen bleiben erhalten, wenn die Hand als Weg (ha/hr) berechnet wird', () => {
    // handNow rechnet aus den Armwinkeln ein Handziel; das Ergebnis darf davon nur wenig abweichen (außer Bild 5, dort ist das Handziel vorgegeben)
    sn().keys.forEach((k, i) => {
      if (i === K.PULL) return
      const authored = joints({ ...k, ha: undefined, hr: undefined })
      const built = joints(k)
      expect(Math.hypot(authored.wrist[0] - built.wrist[0], authored.wrist[1] - built.wrist[1]), `Haltung ${i}`).toBeLessThan(0.05)
    })
  })

  it('Start (Jimmy 30.11.): Knie deutlich vor den Zehen, Schultern deutlich vor der Stange, Arme gestreckt, Stange berührt das Schienbein knapp unter der Mitte', () => {
    const [sh, w, knee, ankle, toe] = ['shoulder', 'wrist', 'knee', 'ankle', 'toe'].map((n) => J('9010', 0, n))
    expect(knee[0] - toe[0]).toBeGreaterThan(0.15) // Knie vor den Zehen
    expect(sh[0] - w[0]).toBeGreaterThan(0.15) // Schultern vor der Stange
    expect(Math.hypot(sh[0] - w[0], sh[1] - w[1])).toBeGreaterThan(1.19) // Arme gestreckt (Länge 1,25)
    // Berührpunkt am Schienbein: Anteil von Knöchel (0) bis Knie (1), knapp unter der Mitte
    const [dx, dy] = [knee[0] - ankle[0], knee[1] - ankle[1]]
    const u = ((w[0] - ankle[0]) * dx + (w[1] - ankle[1]) * dy) / (dx * dx + dy * dy)
    expect(u).toBeGreaterThan(0.4)
    expect(u).toBeLessThan(0.5)
    // Scheiben nicht zu groß: Radius höchstens 0,4 (Stange sitzt am Knöchel knapp über dem unteren Drittel des Schienbeins)
    expect(PLATE_RADIUS).toBeLessThanOrEqual(0.4)
    expect(w[1]).toBeCloseTo(-PLATE_RADIUS, 1) // Scheibe liegt auf dem Boden
  })

  it('Hüfte schiebt sich unter die Stange (Jimmy 30.11.): ab dem Knie bleibt die Stange nahe senkrecht, Hüfte und Knie kommen nach vorn, Kontakt bleibt', () => {
    const x = (t, n) => J('9010', t, n)[0]
    // Hüfte kommt ab dem Knie stetig nach vorn
    let prev = x(at(K.FP), 'hip')
    for (let i = 1; i <= 200; i++) {
      const t = at(K.FP) + ((at(K.EXT) - at(K.FP)) * i) / 200
      expect(x(t, 'hip'), `t=${t.toFixed(3)}`).toBeGreaterThanOrEqual(prev - 0.02)
      prev = x(t, 'hip')
      // die Stange wandert nicht zur Hüfte zurück: höchstens 0,2 hinter ihrer Lage am Knie
      expect(x(t, 'wrist'), `t=${t.toFixed(3)} Stange`).toBeGreaterThan(x(at(K.FP), 'wrist') - 0.2)
    }
    expect(x(at(K.EXT), 'hip') - x(at(K.FP), 'hip')).toBeGreaterThan(0.7)
    // Knie gehen nach vorn (mindestens 0,2) und kommen bis vor die Zehen
    expect(x(at(K.HIP_C), 'knee') - x(at(K.FP), 'knee')).toBeGreaterThan(0.2)
    expect(x(at(K.HIP_C), 'knee')).toBeGreaterThan(x(at(K.HIP_C), 'toe'))
    // Gegenprobe: die frühere Fassung (Stange bis 0,5 hinter dem Knie) ist damit ausgeschlossen
    let minBar = 9
    for (let i = 0; i <= 200; i++) minBar = Math.min(minBar, x(at(K.FP) + ((at(K.EXT) - at(K.FP)) * i) / 200, 'wrist'))
    expect(minBar).toBeGreaterThan(-0.3)
  })

  it('Kopf und Griff: im Setup und Zug blickt die Figur neutral nach vorn, der breite Griff verkürzt den Arm, die Hüfte liegt etwa auf Kniehöhe', () => {
    const [s, c] = [sn().keys[0], demo('9009').keys[0]]
    expect(Math.abs(s.head)).toBeGreaterThan(Math.abs(c.head) + 4)
    // breiter Griff (Jimmy 30.11.): Arm von der Seite so lang wie der Rumpf (Schulter bis Hüfte), in allen Haltungen
    expect(sn().keys.every((k) => k.arm === 0.86)).toBe(true)
    expect(0.86 * 1.45).toBeCloseTo(1.25, 1)
    // Setup: Hüfte etwa auf Kniehöhe (höchstens 0,15 darüber), tiefer als beim Clean
    const hk = (id) => J(id, 0, 'knee')[1] - J(id, 0, 'hip')[1]
    expect(hk('9010')).toBeLessThan(0.15)
    expect(hk('9010')).toBeLessThan(hk('9009'))
    expect(sn().keys.at(-1)).toEqual(s) // Schleife schließt sich
  })

  it('Hantel geht nach der Hüfte flüssig nach oben bis zum höchsten Punkt im Sprung und sinkt dann beim Fangen', () => {
    const y = (t) => J('9010', t, 'wrist')[1] // kleiner = höher
    // die Stange steigt ohne Rückschritt bis zu ihrem höchsten Punkt; der liegt zwischen Zug nach oben und Fangen
    let prev = y(at(K.EXT))
    let peakT = at(K.EXT)
    for (let i = 1; i <= 400; i++) {
      const t = at(K.EXT) + ((at(K.CATCH) - at(K.EXT)) * i) / 400
      if (y(t) < y(peakT)) peakT = t
      if (t <= peakT) expect(y(t), `t=${t.toFixed(3)} Stange steigt`).toBeLessThanOrEqual(prev + 1e-6)
      prev = y(t)
    }
    expect(peakT).toBeGreaterThan(at(K.EXT))
    expect(peakT).toBeLessThanOrEqual(at(K.CATCH))
    expect(y(at(K.JUMP))).toBeLessThan(y(at(K.CATCH)) - 0.2) // höchster Punkt über dem Fangpunkt
  })

  it('Arme bleiben von der Streckung bis zum Fangen nahezu gestreckt (Beugen ist beim Snatch an keiner Stelle gewollt); Bar-Path über dem Körper (Jimmy 30.11.)', () => {
    for (let i = 0; i <= 600; i++) {
      const t = at(K.EXT) + ((at(K.CATCH) - at(K.EXT)) * i) / 600
      const [w, sh] = [J('9010', t, 'wrist'), J('9010', t, 'shoulder')]
      // Abstand Schulter-Hand = Armlänge (1,25 bei Armfaktor 0,86): höchstens 0,06 darunter (winzige Beuge)
      expect(Math.hypot(w[0] - sh[0], w[1] - sh[1]), `t=${t.toFixed(3)} Arm gestreckt`).toBeGreaterThan(1.19)
      expect(w[0], `t=${t.toFixed(3)} Stange nicht weit vor den Zehen`).toBeLessThan(0.35)
    }
    // Bild 5: Oberkörper weit zurückgelehnt (mindestens 30° hinter der Senkrechten), Stange auf Bauchhöhe zwischen Hüfte und Schulter
    const k = sn().keys[K.PULL]
    expect(k.torso).toBeLessThanOrEqual(-120)
    const [hip, sh, w] = ['hip', 'shoulder', 'wrist'].map((n) => J('9010', at(K.PULL), n))
    expect(w[1]).toBeLessThan(hip[1]) // Stange über der Hüfte
    expect(w[1]).toBeGreaterThan(sh[1]) // aber unter der Schulter
    // Gegenprobe: im Setup und beim Zug am Bein ist der Oberkörper nicht zurückgelehnt
    expect(sn().keys[K.SETUP].torso).toBeGreaterThan(-60)
  })

  it('Fließend: zwischen Streckung und Fangen gibt es keinen Ruck in der Handbewegung (Beschleunigung der Stange begrenzt)', () => {
    const [a, b] = [at(K.EXT), at(K.CATCH)]
    const N = 400
    const dt = (b - a) / N
    let prev = null
    let m = 0
    for (let i = 0; i <= N; i++) {
      const w = jointUnits(sn(), a + dt * i, 'wrist')
      const v = prev ? [(w[0] - prev.w[0]) / dt, (w[1] - prev.w[1]) / dt] : null
      if (v && prev.v) m = Math.max(m, Math.hypot(v[0] - prev.v[0], v[1] - prev.v[1]) / dt)
      prev = { w, v }
    }
    expect(m).toBeLessThan(7000) // Spitze am höchsten Punkt der Stange (Umkehr), sonst deutlich darunter
  })

  it('Sprung: im Sprung sind die Füße kurz in der Luft, sonst immer am Boden; Fangen und Zug am Boden', () => {
    const d = sn()
    expect(d.keys[K.JUMP].lift).toBeGreaterThan(0.1)
    d.keys.forEach((k, i) => { if (i !== K.JUMP) expect(k.lift || 0, `Haltung ${i}`).toBe(0) })
    let air = 0
    for (let i = 0; i <= 600; i++) {
      const t = i / 600
      const toe = J('9010', t, 'toe')[1]
      expect(toe, `t=${t}`).toBeLessThanOrEqual(1e-9) // nie im Boden
      if (toe < -0.02) { air++; expect(t).toBeGreaterThan(at(K.EXT)); expect(t).toBeLessThan(at(K.CATCH)) } // Luft nur zwischen Streckung und Fangen
    }
    expect(air).toBeGreaterThan(0)
    expect(J('9010', at(K.JUMP), 'toe')[1]).toBeLessThan(-0.15)
    expect(J('9010', at(K.CATCH), 'toe')[1]).toBeCloseTo(0, 5) // gelandet
    // Gegenprobe: der Clean hat keinen Sprung
    expect(demo('9009').keys.some((k) => k.lift)).toBe(false)
  })

  it('Tempo: Zug nach oben, Sprung und Fangen laufen schneller als der Rest (keyTimes)', () => {
    const d = sn()
    const seg = (i) => pos()[i + 1] - pos()[i]
    expect(seg(K.EXT)).toBeLessThan(seg(0))
    expect(seg(K.JUMP)).toBeLessThan(seg(0))
    expect(seg(K.CATCH - 1)).toBeLessThan(seg(0))
    expect(pos().at(-1)).toBe(1)
    expect(d.keyTimes).toHaveLength(d.keys.length - 1)
  })

  it('Fangen: tiefe Hocke, Arme gestreckt senkrecht über dem Kopf, Stange über dem Mittelfuß, Hüfte hinter dem Fußgelenk aber nicht weit', () => {
    const t = at(K.CATCH)
    const [sh, w, hip, knee, ankle, toe] = ['shoulder', 'wrist', 'hip', 'knee', 'ankle', 'toe'].map((n) => J('9010', t, n))
    expect(len(t)).toBeGreaterThan(1.2) // Arme gestreckt
    expect(w[1]).toBeLessThan(sh[1] - 1.15)
    expect(Math.abs(w[0] - sh[0])).toBeLessThan(0.25)
    expect(w[0]).toBeGreaterThan(ankle[0] - 0.1)
    expect(w[0]).toBeLessThan(toe[0] + 0.1) // Stange zwischen Fußgelenk und Zehen
    // nicht ganz so tief: die Hüfte liegt etwa auf Kniehöhe (höchstens 0,2 darunter), aber fast auf den Fersen (höchstens 0,15 hinter dem Fußgelenk)
    expect(hip[1]).toBeLessThan(knee[1] + 0.2)
    expect(hip[0]).toBeLessThan(ankle[0] + 0.01)
    expect(ankle[0] - hip[0]).toBeLessThan(0.15)
    expect(knee[0]).toBeGreaterThan(toe[0]) // Knie weit vorn
    expect(ankle[1]).toBeCloseTo(0, 1)
    // auch im Sprung sind die Arme schon gestreckt über dem Kopf (Fangen mit gestreckten Armen)
    expect(len(at(K.JUMP))).toBeGreaterThan(1.2)
    expect(J('9010', at(K.JUMP), 'wrist')[1]).toBeLessThan(J('9010', at(K.JUMP), 'shoulder')[1] - 1.15)
  })

  it('Aufstehen: Beine gestreckt, Arme gestreckt über dem Kopf, 1 s Pause genau dort', () => {
    const d = sn()
    expect(d.stops).toEqual([K.STAND])
    const t = at(K.STAND)
    const [hip, ankle] = [J('9010', t, 'hip'), J('9010', t, 'ankle')]
    expect(Math.hypot(hip[0] - ankle[0], hip[1] - ankle[1])).toBeGreaterThan(1.9)
    expect(len(t)).toBeGreaterThan(1.2)
    expect(J('9010', t, 'wrist')[1]).toBeLessThan(J('9010', t, 'shoulder')[1] - 1.15)
    const start = d.phases[0].d + d.phases[1].d
    for (const dt of [0, 0.5, 0.99]) expect(timelineAt(d.phases, start + dt).t, `+${dt}s`).toBeCloseTo(t, 9)
    expect(timelineAt(d.phases, start + 1.01).t).toBeGreaterThan(t)
    expect(d.phases.reduce((a, p) => a + p.d, 0)).toBeCloseTo(9.8, 9)
  })

  it('Ellbogen beugt nie in die falsche Richtung, Arme überstrecken nie, Stange nie unter dem Boden', () => {
    const wrap = (a) => ((((a + 180) % 360) + 360) % 360) - 180
    for (let i = 0; i <= 600; i++) {
      const t = i / 600
      const [sh, el, w] = ['shoulder', 'elbow', 'wrist'].map((n) => J('9010', t, n))
      const ang = (p, q) => (Math.atan2(q[1] - p[1], q[0] - p[0]) * 180) / Math.PI
      expect(wrap(ang(el, w) - ang(sh, el)), `t=${t}`).toBeLessThanOrEqual(2) // Beugung negativ, nie überstreckt
      const p = poseAt(sn().keys, t, true, sn().stops, pos())
      expect(len(t), `t=${t}`).toBeLessThanOrEqual(1.46)
      expect(J('9010', t, 'wrist')[1] + PLATE_RADIUS, `t=${t}`).toBeLessThanOrEqual(0.03 - (p.lift || 0))
    }
  })

  it('Ruhebild/Standbild zeigt das Fangen über dem Kopf; Gegenprobe: der Clean zeigt sein Fangen (Rack) an anderer Stelle', () => {
    const d = sn()
    expect(d.restT).toBeCloseTo(at(K.CATCH), 9)
    const rest = jointUnits(d, d.restT, 'wrist')
    expect(rest[1]).toBeLessThan(-2.5)
    expect(jointUnits(demo('9009'), demo('9009').restT, 'wrist')[1]).toBeGreaterThan(rest[1])
  })
})

describe('Demo Flutter Kicks (Rückenlage statt Bauchlage auf der Bank)', () => {
  const d = demo('0459')
  const legToe = (pose, far) => {
    const shift = far ? (pose.spread || 0) : 0
    return joints({ ...pose, thigh: pose.thigh + shift, shin: pose.shin + shift, foot: pose.foot + shift }).toe
  }

  it('ersetzt das Katalog-Video: die Demo wird für die Übung gefunden (ID und Name), eigene Übungen bekommen sie nie', () => {
    expect(findExerciseDemo({ id: '0459' })?.id).toBe('0459')
    expect(findExerciseDemo({ _id: 'ex_0459', name_en: 'flutter kicks' })?.id).toBe('0459')
    expect(findExerciseDemo({ id: '0459', _isCustom: true })).toBe(null) // Gegenfall
    expect(MEDIA_REPLACING_DEMO_IDS).toContain('0459')
  })

  it('liegt auf dem Rücken am Boden ohne Bank oder Stange: Rumpf waagerecht, Kopf und Hände am Körper, Hüfte am Boden', () => {
    expect(d.props).toBeUndefined() // keine Bank, Stange, Wand
    for (const pose of d.keys) {
      expect(pose.torso).toBe(0) // Rumpf waagerecht (Kopf rechts, Füße links)
      const j = joints(pose)
      expect(j.shoulder[1]).toBeCloseTo(0, 5) // Schulter auf Bodenhöhe: auf dem Rücken, nicht in der Luft
      expect(j.wrist[0]).toBeLessThan(j.shoulder[0]) // Hände neben dem Körper, nicht über dem Kopf
      expect(j.head[1]).toBeLessThanOrEqual(0.03) // Kopf liegt auf dem Boden
      expect(jointUnits(d, 0, 'hip')[1]).toBe(0)
    }
  })

  it('beide Beine sind gestreckt und gehoben, und sie tauschen die Höhe (abwechselnd, eins höher als das andere)', () => {
    const [a, b] = d.keys
    for (const pose of [a, b]) {
      expect(pose.thigh).toBe(pose.shin)
      expect(pose.shin).toBe(pose.foot) // gestreckt
      for (const far of [false, true]) expect(legToe(pose, far)[1], 'Beine über dem Boden').toBeLessThan(-0.1)
    }
    // A: vorderes Bein höher als das hintere; B: umgekehrt
    expect(legToe(a, false)[1]).toBeLessThan(legToe(a, true)[1])
    expect(legToe(b, false)[1]).toBeGreaterThan(legToe(b, true)[1])
    // Gegenfall: nie Beine auf gleicher Höhe in den Endhaltungen
    expect(Math.abs(legToe(a, false)[1] - legToe(a, true)[1])).toBeGreaterThan(0.3)
  })

  it('Schleife: zwei Kicks, Anfang gleich Ende, Beine in keinem Bild unter dem Boden und im Zeichenbereich', () => {
    expect(d.kind).toBe('dynamic')
    const lay = layout(d)
    for (let i = 0; i <= 80; i++) {
      const f = buildFrame(d, lay, i / 80, false)
      for (const l of [...f.near, ...f.far]) {
        for (const [x, y] of [[l.x1, l.y1], [l.x2, l.y2]]) {
          expect(x).toBeGreaterThanOrEqual(0)
          expect(x).toBeLessThanOrEqual(lay.width)
          expect(y).toBeGreaterThanOrEqual(0)
          expect(y).toBeLessThanOrEqual(lay.floorY + 6)
        }
      }
    }
  })
})
