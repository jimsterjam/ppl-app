// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const api = vi.hoisted(() => ({ listWodCustom: vi.fn(), saveWodCustom: vi.fn(), deleteWodCustom: vi.fn() }))
vi.mock('@/api/wodCustom', () => api)
vi.mock('@/api/wodLogs', () => ({ listWodLogs: vi.fn().mockResolvedValue({ status: 'ok', data: [] }), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
// Übungsliste der App: Stub mit ein paar Katalog-IDs (die echte Liste hat Filter und Bilder, die hier nichts prüfen)
vi.mock('@/components/ExerciseList.vue', () => ({
  default: {
    emits: ['toggle'],
    template: '<div><button v-for="id in [\'1160\', \'0662\', \'0549\', \'0514\', \'0002\', \'3297\', \'0007\']" :key="id" type="button" :data-testid="`builder-pick-${id}`" @click="$emit(\'toggle\', { _id: `ex_${id}`, id })">{{ id }}</button><button type="button" data-testid="builder-pick-unbekannt" @click="$emit(\'toggle\', { _id: \'ex_zzz\', id: \'zzz\' })">x</button></div>'
  }
}))
vi.mock('@/components/HeaderBar.vue', () => ({ default: { props: ['title'], template: '<header class="header-stub">{{ title }}</header>' } }))

import WodBuilderView from '../../views/WodBuilderView.vue'
import { makeEnv, mountOptions } from './wodTestHelpers'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { useWodTodayStore } from '@/stores/wodTodayStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { customWods, resetCustomWodRegistry, setCustomWodDefinitions } from '@/utils/customWodRegistry'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'

const tid = (w, id) => w.find(`[data-testid="${id}"]`)
const okSave = async (_t, id, payload) => ({ status: 'ok', data: { wodId: id, resultType: 'rounds', ...payload, movements: (payload.movements || []).map((m) => ({ ...m, exercise: 'burpee' })), minutes: payload.minutes?.map((s) => s.map((m) => ({ ...m, exercise: 'kettlebell swing' }))) } })

async function open({ pro = true, path = '/wods/builder' } = {}) {
  const env = makeEnv({ uid: 'irgendein-konto' })
  if (pro) useSubscriptionStore().subscription.plan = 'pro'
  useWodTimerStore().clear()
  await env.router.push(path)
  const w = mount(WodBuilderView, mountOptions(env))
  await flushPromises()
  return { env, w }
}

describe('Baukasten „Eigenes Workout“', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid('irgendein-konto')
    resetCustomWodRegistry()
    api.listWodCustom.mockReset().mockResolvedValue({ status: 'ok', data: [] })
    api.saveWodCustom.mockReset().mockImplementation(okSave)
  })

  it('Gegenfall: ein Free-Konto kommt nicht hinein, es geht zurück zur Liste', async () => {
    const { env } = await open({ pro: false })
    expect(env.router.currentRoute.value.name).toBe('wod-list')
  })

  it('Schritt 1: ohne Namen kein „Weiter“, mit Namen geht es zu Schritt 2 mit Zusammenfassung', async () => {
    const { w } = await open()
    expect(tid(w, 'builder-next').attributes('disabled')).toBeDefined()
    expect(w.find('[data-testid="builder-problem"]').text()).toContain('Namen')
    await tid(w, 'builder-name').setValue('Mein Burner')
    expect(tid(w, 'builder-next').attributes('disabled')).toBeUndefined()
    await tid(w, 'builder-next').trigger('click')
    expect(tid(w, 'builder-step').text()).toContain('Schritt 2')
    expect(tid(w, 'builder-summary').text()).toContain('Mein Burner')
    expect(tid(w, 'builder-summary').text()).toContain('8× Burpee')
  })

  it('Name ist auf 40 Zeichen begrenzt (maxlength am Feld)', async () => {
    const { w } = await open()
    expect(tid(w, 'builder-name').attributes('maxlength')).toBe('40')
  })

  it('Übungen: hinzufügen aus der Liste, Menge ändern, verschieben, entfernen', async () => {
    const { w } = await open()
    expect(w.findAll('[data-testid="builder-row"]')).toHaveLength(3)
    await tid(w, 'builder-add').trigger('click')
    await flushPromises()
    await tid(w, 'builder-pick-0662').trigger('click') // Push-up
    await flushPromises()
    const rows = () => w.findAll('[data-testid="builder-row"]')
    expect(rows()).toHaveLength(4)
    expect(rows()[3].text()).toContain('Push-up')
    await rows()[3].find('[data-testid="builder-amount-plus"]').trigger('click')
    expect(rows()[3].find('[data-testid="builder-amount"]').text()).toBe('11×')
    await rows()[3].find('[data-testid="builder-grip"]').trigger('keydown', { key: 'ArrowUp' })
    await flushPromises()
    expect(rows()[2].text()).toContain('Push-up')
    await rows()[2].find('[data-testid="builder-remove"]').trigger('click')
    expect(rows()).toHaveLength(3)
  })

  it('Gegenfall: Mengen bleiben in den Grenzen (Knopf ausgegraut an der Grenze), Übungsanzahl begrenzt', async () => {
    const { w } = await open()
    const first = () => w.findAll('[data-testid="builder-row"]')[0]
    for (let i = 0; i < 10; i++) await first().find('[data-testid="builder-amount-minus"]').trigger('click')
    expect(first().find('[data-testid="builder-amount"]').text()).toBe('1×')
    expect(first().find('[data-testid="builder-amount-minus"]').attributes('disabled')).toBeDefined()
    for (let i = 0; i < 5; i++) {
      await tid(w, 'builder-add').trigger('click'); await flushPromises()
      await tid(w, 'builder-pick-1160').trigger('click'); await flushPromises()
    }
    expect(w.findAll('[data-testid="builder-row"]')).toHaveLength(8)
    expect(tid(w, 'builder-add').attributes('disabled')).toBeDefined()
  })

  // Ziehen am Griff (Pointer Events). happy-dom rechnet kein Layout: jede Zeile bekommt ein festes Rechteck (100 px hoch).
  describe('Reihenfolge per Ziehen', () => {
    const labels = (w) => w.findAll('[data-testid="builder-row"]').map((r) => r.find('.row-name').text())
    const grip = (w, i) => w.findAll('[data-testid="builder-grip"]')[i]
    async function dragTo(w, from, y, { end = 'pointerup' } = {}) {
      const g = grip(w, from)
      await g.trigger('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientY: from * 100 + 50 })
      // Zwei Bewegungen mit Neuzeichnen dazwischen, wie im Browser: erst danach liegt die gezogene Zeile verschoben unter dem Finger
      await g.trigger('pointermove', { pointerId: 1, pointerType: 'touch', clientY: from * 100 + 50 + (y - from * 100 - 50) / 2 })
      await flushPromises()
      await g.trigger('pointermove', { pointerId: 1, pointerType: 'touch', clientY: y })
      await g.trigger(end, { pointerId: 1, pointerType: 'touch', clientY: y })
      await flushPromises()
    }
    beforeEach(() => {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function rect() {
        const i = this.dataset?.dragIndex
        // wie im Browser: ein gesetztes translateY (gezogene Zeile) verschiebt auch das Rechteck
        const shift = Number(/translateY\((-?[\d.]+)px\)/.exec(this.style?.transform || '')?.[1] || 0)
        const top = i === undefined ? 0 : Number(i) * 100 + shift
        return { top, bottom: top + 100, left: 0, right: 300, width: 300, height: 100, x: 0, y: top, toJSON() {} }
      })
    })

    it('Es gibt keine Pfeil-Knöpfe mehr, dafür an jeder Zeile einen Griff und einen Hinweis', async () => {
      const { w } = await open()
      expect(w.find('[data-testid="builder-up"]').exists()).toBe(false)
      expect(w.find('[data-testid="builder-down"]').exists()).toBe(false)
      expect(w.findAll('[data-testid="builder-grip"]')).toHaveLength(3)
      expect(tid(w, 'builder-drag-hint').text()).toContain('am Griff')
    })

    it('Erste Zeile nach unten auf die dritte ziehen: sie landet am Ende, die anderen rücken nach', async () => {
      const { w } = await open()
      const before = labels(w)
      await dragTo(w, 0, 250)
      expect(labels(w)).toEqual([before[1], before[2], before[0]])
    })

    it('Nach unten auf eine MITTLERE Stelle ziehen: Zeile 1 auf Platz 2 (Fund aus dem Self-Review: die gezogene Zeile lag unter dem Finger)', async () => {
      const { w } = await open()
      const before = labels(w)
      await dragTo(w, 0, 150)
      expect(labels(w)).toEqual([before[1], before[0], before[2]])
    })

    it('Zug zurück auf den eigenen Platz (erst weg, dann wieder zurück) ändert nichts', async () => {
      const { w } = await open()
      const before = labels(w)
      const g = grip(w, 0)
      await g.trigger('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientY: 50 })
      await g.trigger('pointermove', { pointerId: 1, pointerType: 'touch', clientY: 250 })
      await g.trigger('pointermove', { pointerId: 1, pointerType: 'touch', clientY: 60 })
      await g.trigger('pointerup', { pointerId: 1, pointerType: 'touch', clientY: 60 })
      await flushPromises()
      expect(labels(w)).toEqual(before)
    })

    it('Verlorene Erfassung bricht den Zug ab, ein neuer Zug geht danach wieder', async () => {
      const { w } = await open()
      const before = labels(w)
      const g = grip(w, 0)
      await g.trigger('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientY: 50 })
      await g.trigger('pointermove', { pointerId: 1, pointerType: 'touch', clientY: 250 })
      await g.trigger('lostpointercapture', { pointerId: 1 })
      await flushPromises()
      expect(labels(w)).toEqual(before)
      await dragTo(w, 0, 250)
      expect(labels(w)).toEqual([before[1], before[2], before[0]])
    })

    it('Ein hängender Zug (nie losgelassen) blockiert den nächsten nicht', async () => {
      const { w } = await open()
      const before = labels(w)
      await grip(w, 1).trigger('pointerdown', { pointerId: 7, pointerType: 'touch', button: 0, clientY: 150 })
      await dragTo(w, 0, 250)
      expect(labels(w)).toEqual([before[1], before[2], before[0]])
    })

    it('Der Hinweis zum Ziehen erscheint nur, wenn es etwas zu verschieben gibt (mindestens 2 Übungen)', async () => {
      const { w } = await open()
      expect(w.find('[data-testid="builder-drag-hint"]').exists()).toBe(true)
      await w.findAll('[data-testid="builder-remove"]')[0].trigger('click')
      await w.findAll('[data-testid="builder-remove"]')[0].trigger('click')
      expect(w.findAll('[data-testid="builder-row"]')).toHaveLength(1)
      expect(w.find('[data-testid="builder-drag-hint"]').exists()).toBe(false)
    })

    it('Letzte Zeile nach oben ziehen (über die erste Zeile hinaus) setzt sie an den Anfang', async () => {
      const { w } = await open()
      const before = labels(w)
      await dragTo(w, 2, -40)
      expect(labels(w)).toEqual([before[2], before[0], before[1]])
    })

    it('Gegenfall: Loslassen auf der eigenen Zeile oder Abbruch (pointercancel) ändert nichts', async () => {
      const { w } = await open()
      const before = labels(w)
      await dragTo(w, 1, 150)
      expect(labels(w)).toEqual(before)
      await dragTo(w, 0, 250, { end: 'pointercancel' })
      expect(labels(w)).toEqual(before)
    })

    it('Gegenfall: Bewegungen eines anderen Fingers (andere pointerId) ziehen nichts', async () => {
      const { w } = await open()
      const before = labels(w)
      const g = grip(w, 0)
      await g.trigger('pointerdown', { pointerId: 1, pointerType: 'touch', button: 0, clientY: 50 })
      await g.trigger('pointerup', { pointerId: 2, pointerType: 'touch', clientY: 250 })
      expect(labels(w)).toEqual(before)
      await g.trigger('pointercancel', { pointerId: 1 })
    })

    it('Tastatur: Pfeil runter verschiebt um eine Stelle, am Ende passiert nichts', async () => {
      const { w } = await open()
      const before = labels(w)
      await grip(w, 0).trigger('keydown', { key: 'ArrowDown' })
      await flushPromises()
      expect(labels(w)).toEqual([before[1], before[0], before[2]])
      await grip(w, 2).trigger('keydown', { key: 'ArrowDown' })
      await flushPromises()
      expect(labels(w)).toEqual([before[1], before[0], before[2]])
    })

    it('EMOM: die Aufgabe wandert, die Minuten-Aufteilung bleibt (Minute mit zwei Aufgaben bleibt eine Minute mit zwei)', async () => {
      setCustomWodDefinitions([{ wodId: 'cwod_emomdrag0001', name: 'E', format: 'emom', resultType: 'none', durationMin: 6, minutes: [[{ exerciseId: '1160', exercise: 'burpee', reps: 5 }, { exerciseId: '0662', exercise: 'push-up', reps: 8 }], [{ exerciseId: '0549', exercise: 'kettlebell swing', reps: 10 }]] }])
      const { w } = await open({ path: '/wods/builder/cwod_emomdrag0001' })
      await dragTo(w, 0, 250)
      const rows = w.findAll('[data-testid="builder-row"]')
      expect(rows.map((r) => `${r.find('.row-name small').text()} ${r.find('.row-name-text').text()}`)).toEqual(['Minute 1 Push-up', 'Minute 1 Kettlebell Swing', 'Minute 2 Burpee'])
    })
  })

  it('Austauschen: die gewählte Zeile bekommt die neue Übung an derselben Stelle, Anzahl bleibt; „Hinzufügen“ danach hängt wieder an', async () => {
    const { w } = await open()
    const rows = () => w.findAll('[data-testid="builder-row"]')
    const before = rows().map((r) => r.text())
    await w.findAll('[data-testid="builder-swap"]')[1].trigger('click')
    await flushPromises()
    await tid(w, 'builder-pick-0662').trigger('click') // Push-up
    await flushPromises()
    expect(rows()).toHaveLength(3)
    expect(rows()[1].text()).toContain('Push-up')
    expect(rows()[1].text()).not.toBe(before[1])
    expect(rows()[0].text()).toBe(before[0])
    expect(rows()[2].text()).toBe(before[2])
    await tid(w, 'builder-add').trigger('click')
    await flushPromises()
    await tid(w, 'builder-pick-0662').trigger('click')
    await flushPromises()
    expect(rows()).toHaveLength(4)
  })

  it('Ganze Übungsliste: eine Katalog-Übung außerhalb der fertigen Workouts lässt sich hinzufügen (Wdh.), eine Zeit-Übung bekommt Sekunden, Kabelzug zählt als weiteres Equipment', async () => {
    const { w } = await open()
    const rows = () => w.findAll('[data-testid="builder-row"]')
    await tid(w, 'builder-add').trigger('click'); await flushPromises()
    await tid(w, 'builder-pick-0002').trigger('click'); await flushPromises() // 45° side bend
    expect(rows()).toHaveLength(4)
    expect(rows()[3].text()).toContain('45° Side Bend')
    expect(rows()[3].find('[data-testid="builder-amount"]').text()).toBe('10×')
    await tid(w, 'builder-add').trigger('click'); await flushPromises()
    await tid(w, 'builder-pick-3297').trigger('click'); await flushPromises() // back lever (Zeit)
    expect(rows()[4].find('[data-testid="builder-amount"]').text()).toMatch(/30/)
    await tid(w, 'builder-add').trigger('click'); await flushPromises()
    await tid(w, 'builder-pick-0007').trigger('click'); await flushPromises() // Kabelzug
    await tid(w, 'builder-name').setValue('Alles')
    await tid(w, 'builder-next').trigger('click'); await flushPromises()
    expect(tid(w, 'builder-hint-equipment').text()).toContain('Weiteres Equipment')
  })

  it('Gegenfall: eine Übung, die es im Katalog nicht gibt, wird nicht hinzugefügt', async () => {
    const { w } = await open()
    await tid(w, 'builder-add').trigger('click'); await flushPromises()
    await tid(w, 'builder-pick-unbekannt').trigger('click'); await flushPromises()
    expect(w.findAll('[data-testid="builder-row"]')).toHaveLength(3)
  })

  it('Neuer Entwurf: Hinweis, dass die Vorgabe nur ein Beispiel ist; beim Bearbeiten nicht', async () => {
    const fresh = await open()
    expect(tid(fresh.w, 'builder-example-note').text()).toContain('nur ein Beispiel')
    setCustomWodDefinitions([{ wodId: 'cwod_abcdefghij12', name: 'Alt', format: 'forTime', resultType: 'time', timeCapMin: 12, rounds: 4, movements: [{ exerciseId: '0662', exercise: 'push-up', reps: 10 }] }])
    const edit = await open({ path: '/wods/builder/cwod_abcdefghij12' })
    expect(edit.w.find('[data-testid="builder-example-note"]').exists()).toBe(false)
  })

  it('Der Beispiel-Hinweis verschwindet, sobald etwas an der Vorgabe geändert wird (Tauschen, Menge, Format)', async () => {
    const { w } = await open()
    expect(tid(w, 'builder-example-note').exists()).toBe(true)
    await w.findAll('[data-testid="builder-swap"]')[0].trigger('click'); await flushPromises()
    await tid(w, 'builder-pick-0662').trigger('click'); await flushPromises()
    expect(w.find('[data-testid="builder-example-note"]').exists()).toBe(false)
  })

  it('Austauschen bei EMOM mit zwei Aufgaben in einer Minute ersetzt nur diese Aufgabe', async () => {
    setCustomWodDefinitions([{ wodId: 'cwod_emomswap0001', name: 'E', format: 'emom', resultType: 'none', durationMin: 6, minutes: [[{ exerciseId: '1160', exercise: 'burpee', reps: 5 }, { exerciseId: '0514', exercise: 'kettlebell swing', reps: 8 }], [{ exerciseId: '0662', exercise: 'push-up', reps: 10 }]] }])
    const { w } = await open({ path: '/wods/builder/cwod_emomswap0001' })
    await w.findAll('[data-testid="builder-swap"]')[1].trigger('click')
    await flushPromises()
    await tid(w, 'builder-pick-0662').trigger('click')
    await flushPromises()
    const rows = w.findAll('[data-testid="builder-row"]')
    expect(rows).toHaveLength(3)
    expect(rows[0].text()).toContain('Burpee')
    expect(rows[1].text()).toContain('Push-up')
    expect(rows[1].text()).not.toMatch(/Kettlebell/i)
  })

  it('Formatwechsel nimmt die Übungen mit: EMOM = eine Aufgabe je Minute, Tabata = ohne Menge', async () => {
    const { w } = await open()
    await tid(w, 'builder-format-emom').trigger('click')
    expect(w.findAll('[data-testid="builder-row"]')).toHaveLength(3)
    expect(w.findAll('[data-testid="builder-row"]')[1].text()).toContain('Minute 2')
    await tid(w, 'builder-format-tabata').trigger('click')
    expect(w.findAll('[data-testid="builder-row"]')).toHaveLength(3)
    expect(w.find('[data-testid="builder-amount"]').exists()).toBe(false)
    expect(tid(w, 'builder-tabata-duration').text()).toContain('14 Min') // 3 Übungen
  })

  it('Hinweise sind nur Empfehlungen: sie erscheinen in Schritt 2, „Speichern“ bleibt möglich', async () => {
    const { w } = await open()
    await tid(w, 'builder-format-emom').trigger('click')
    // 20 Burpees in einer Minute: deutlich über dem, was die fertigen Workouts nutzen (höchstens 6)
    const rows = w.findAll('[data-testid="builder-row"]')
    await tid(w, 'builder-name').setValue('Hart')
    for (let i = 0; i < 12; i++) await rows[0].find('[data-testid="builder-amount-plus"]').trigger('click') // Burpee 8 → 20
    await tid(w, 'builder-next').trigger('click')
    const hint = tid(w, 'builder-hint-emomHigh')
    expect(hint.exists()).toBe(true)
    expect(hint.text()).toContain('20× Burpee')
    expect(hint.text()).toContain('höchstens 6')
    expect(tid(w, 'builder-hint-equipment').exists()).toBe(false) // nur Übungen ohne Equipment
    expect(tid(w, 'builder-save').attributes('disabled')).toBeUndefined()
  })

  it('Speichern: schickt den Entwurf, danach ist das Workout da und es geht zurück zur Liste', async () => {
    const { env, w } = await open()
    await tid(w, 'builder-name').setValue('Mein Burner')
    await tid(w, 'builder-next').trigger('click')
    await tid(w, 'builder-save').trigger('click')
    await flushPromises()
    expect(api.saveWodCustom).toHaveBeenCalledTimes(1)
    const [, id, payload] = api.saveWodCustom.mock.calls[0]
    expect(id).toMatch(/^cwod_[A-Za-z0-9]{10,40}$/)
    expect(payload).toMatchObject({ name: 'Mein Burner', format: 'amrap', durationMin: 10 })
    expect(customWods().map((x) => x.name)).toEqual(['Mein Burner'])
    expect(env.router.currentRoute.value.name).toBe('wod-list')
    expect(useWodTodayStore().pickedFor(new Date())).toBe('')
  })

  it('„Als Workout für heute starten“ wählt das neue Workout für heute und führt auf die Seite „Workout des Tages“', async () => {
    const { env, w } = await open()
    await tid(w, 'builder-name').setValue('Heute')
    await tid(w, 'builder-next').trigger('click')
    await tid(w, 'builder-save-start').trigger('click')
    await flushPromises()
    expect(env.router.currentRoute.value.name).toBe('wod-today')
    expect(useWodTodayStore().pickedFor(new Date())).toBe(customWods()[0].id)
  })

  it('Gegenfall: läuft ein Timer, bleibt das Workout von heute (keine Auswahl), das neue wird nur gespeichert', async () => {
    const { env, w } = await open()
    useWodTimerStore().start('wod-13', 600)
    await tid(w, 'builder-name').setValue('Später')
    await tid(w, 'builder-next').trigger('click')
    await tid(w, 'builder-save-start').trigger('click')
    await flushPromises()
    expect(customWods()).toHaveLength(1)
    expect(useWodTodayStore().pickedFor(new Date())).toBe('')
    expect(env.router.currentRoute.value.name).toBe('wod-list')
    useWodTimerStore().clear()
  })

  it('Gegenfall: Server lehnt ab → Meldung, Seite bleibt, nichts lokal gespeichert', async () => {
    const { w } = await open()
    await tid(w, 'builder-name').setValue('X')
    await tid(w, 'builder-next').trigger('click')
    for (const [status, text] of [['limit', 'schon 30'], ['formatLocked', 'Format dieses Workouts'], ['locked', 'mit Pro'], ['invalid', 'Prüfe deine Angaben'], ['error', 'Verbindung']]) {
      api.saveWodCustom.mockResolvedValueOnce({ status })
      await tid(w, 'builder-save').trigger('click')
      await flushPromises()
      expect(tid(w, 'builder-error').text(), status).toContain(text)
    }
    expect(customWods()).toEqual([])
    expect(tid(w, 'builder-step').text()).toContain('Schritt 2')
  })

  it('Bearbeiten: lädt das vorhandene Workout, speichert unter derselben ID', async () => {
    setCustomWodDefinitions([{ wodId: 'cwod_abcdefghij12', name: 'Alt', format: 'forTime', resultType: 'time', timeCapMin: 12, rounds: 4, movements: [{ exerciseId: '0662', exercise: 'push-up', reps: 10 }] }])
    const { w } = await open({ path: '/wods/builder/cwod_abcdefghij12' })
    expect(tid(w, 'builder-name').element.value).toBe('Alt')
    expect(tid(w, 'builder-rounds').text()).toBe('4')
    await tid(w, 'builder-name').setValue('Neu')
    await tid(w, 'builder-next').trigger('click')
    await tid(w, 'builder-save').trigger('click')
    await flushPromises()
    expect(api.saveWodCustom.mock.calls[0][1]).toBe('cwod_abcdefghij12')
    expect(customWods().map((x) => x.name)).toEqual(['Neu'])
  })

  it('Gegenfall: beim Bearbeiten ist das Format gesperrt (Ergebnisse passen sonst nicht mehr), im neuen Entwurf nicht', async () => {
    setCustomWodDefinitions([{ wodId: 'cwod_abcdefghij12', name: 'Alt', format: 'forTime', resultType: 'time', timeCapMin: 12, rounds: 4, movements: [{ exerciseId: '0662', exercise: 'push-up', reps: 10 }] }])
    const edit = await open({ path: '/wods/builder/cwod_abcdefghij12' })
    expect(tid(edit.w, 'builder-format-amrap').attributes('disabled')).toBeDefined()
    expect(tid(edit.w, 'builder-format-forTime').attributes('disabled')).toBeUndefined()
    const fresh = await open({ path: '/wods/builder' })
    expect(tid(fresh.w, 'builder-format-amrap').attributes('disabled')).toBeUndefined()
  })

  it('EMOM mit zwei Aufgaben in einer Minute: Entfernen der zweiten Zeile nimmt nur diese Aufgabe, nicht die zweite Minute', async () => {
    setCustomWodDefinitions([{ wodId: 'cwod_emomemomem1', name: 'E', format: 'emom', resultType: 'none', durationMin: 6, minutes: [[{ exerciseId: '1160', exercise: 'burpee', reps: 5 }, { exerciseId: '0662', exercise: 'push-up', reps: 8 }], [{ exerciseId: '0514', exercise: 'kettlebell swing', reps: 10 }]] }])
    const { w } = await open({ path: '/wods/builder/cwod_emomemomem1' })
    expect(w.findAll('[data-testid="builder-row"]').length).toBe(3)
    await w.findAll('[data-testid="builder-remove"]')[1].trigger('click')
    const rows = w.findAll('[data-testid="builder-row"]')
    expect(rows.length).toBe(2)
    expect(rows[0].text()).toContain('Burpee')
    expect(rows[1].text()).toMatch(/Kettlebell/i)
    expect(w.text()).not.toMatch(/Push-up/i)
  })

  it('Gegenfall: Bearbeiten eines unbekannten Workouts führt zurück zur Liste', async () => {
    const { env } = await open({ path: '/wods/builder/cwod_unbekannt12345' })
    expect(env.router.currentRoute.value.name).toBe('wod-list')
  })
})
