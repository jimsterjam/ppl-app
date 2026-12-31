// @vitest-environment happy-dom
// Workout aus Text (Absprache Jimmy 15.12.): derselbe Ablauf wie der Plan-Import, aber EIN Workout mit Wiederholungen, Fokus-Erkennung
// und „Jetzt starten“ / „Als Favorit speichern“. Server-Aufrufe sind gemockt.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'
import { createI18nInstance } from '@/i18n'

const ADMIN = '6zCFJN4TH3eqm470FiLgGBG337r2'
const uid = ref(ADMIN)
const router = { push: vi.fn(), replace: vi.fn() }
const parsePlanText = vi.fn()
const createCustomExercise = vi.fn()
const toastShow = vi.fn()

vi.mock('vue-router', () => ({ useRouter: () => router, useRoute: () => ({ name: 'workout-import', params: {}, query: { type: 'pull' } }) }))
vi.mock('@/composables/usePlanUserId', () => ({ usePlanUserId: () => uid, formatPlanDate: () => '' }))
vi.mock('@/utils/firebaseAuth', () => ({ useFirebaseAuth: () => ({ getIdToken: async () => 'token' }) }))
vi.mock('@/api/planImport', () => ({ parsePlanText: (...args) => parsePlanText(...args), reportUnmappedTerms: vi.fn() }))
vi.mock('@/api/customExercises', () => ({ createCustomExercise: (...args) => createCustomExercise(...args) }))
vi.mock('@/api/favoriteWorkouts', () => ({
  fetchFavoriteWorkoutsRemote: vi.fn().mockResolvedValue([]),
  pushFavoriteWorkoutRemote: vi.fn().mockResolvedValue({}),
  deleteFavoriteWorkoutRemote: vi.fn().mockResolvedValue(true)
}))
vi.mock('@/stores/toastStore', () => ({ useToastStore: () => ({ show: toastShow }) }))
vi.mock('@/utils/exerciseList', () => ({
  getMergedSortedExercises: async () => [
    { _id: 'ex_1', name: 'Bankdrücken', name_en: 'bench press barbell', muscleGroup: 'Brust', category: 'push' },
    { _id: 'ex_7', name: 'Rudern', name_en: 'barbell bent over row', muscleGroup: 'Rücken', category: 'pull' },
    { _id: 'ex_6', name: 'Kabel Gesichtszug', name_en: 'cable face pull', muscleGroup: 'Schultern', category: 'pull' }
  ]
}))
const subscription = vi.hoisted(() => ({ isPremium: false, checkSubscription: vi.fn(async () => {}) }))
vi.mock('@/stores/subscriptionStore', () => ({ useSubscriptionStore: () => subscription }))
vi.mock('@/stores/aiConsentStore', () => ({ useAiConsentStore: () => ({ request: async () => true, noteServerRefusal: vi.fn() }) }))

import WorkoutImportView from '../PlanImportView.vue'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { getFavoritesByType } from '@/utils/workoutFavorites'
import { QUICK_PREFILL_KEY } from '@/utils/workoutBuilderFlow'
import { setActiveUid } from '@/utils/userScopedStorage'

const planOf = (rows, extra = {}) => ({
  name: '', weeksDetected: false, weightsInPercent: false, moreDays: false,
  cut: { days: 0, dayLabels: [], exercises: 0, exerciseNames: [] },
  days: [{ label: '', cutExercises: 0, exercises: rows.map(([name, sets, reps, weightKg = null, timed = false]) => ({ name, sets, reps, weightKg, muscleGroup: 'chest', timed })) }],
  ...extra
})
// Jims Beispiel (15.12.): überwiegend 3-4 Wiederholungen = Kraft
const JIM = planOf([['Bench Press Barbell', 5, 3], ['Barbell Bent Over Row', 4, 4], ['Explosive Pike Push-ups', 3, 3], ['Cable Face Pull', 2, 8]])

let pinia
function mountView() {
  const i18n = createI18nInstance()
  i18n.global.locale.value = 'de'
  return mount(WorkoutImportView, { global: { plugins: [pinia, i18n], stubs: { HeaderBar: true } } })
}
async function submit(wrapper) {
  await wrapper.find('textarea').setValue('Bench Press 5x3\nRow 4x8\nExplosive Pike Push-ups 3x3\nFace Pull 2x8')
  await wrapper.find('button.btn-primary').trigger('click')
  await flushPromises()
}
const tid = (w, id) => w.find(`[data-testid="${id}"]`)
const goalButtons = (w) => w.findAll('.goal-picker-btn')

describe('Workout aus Text (PlanImportView im Modus workout)', () => {
  beforeEach(() => {
    const data = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (k) => (data.has(k) ? data.get(k) : null),
      setItem: (k, v) => data.set(k, String(v)),
      removeItem: (k) => data.delete(k)
    })
    sessionStorage.clear()
    pinia = createPinia()
    setActivePinia(pinia)
    uid.value = ADMIN
    router.push.mockClear()
    router.replace.mockClear()
    toastShow.mockClear()
    parsePlanText.mockReset()
    createCustomExercise.mockReset()
    parsePlanText.mockResolvedValue({ status: 'ok', plan: JIM })
    createCustomExercise.mockResolvedValue({ _id: 'custom_42' })
  })

  it('Gegenannahme: andere Konten werden zum Dashboard geschickt, ohne KI-Aufruf', async () => {
    uid.value = 'someone-else'
    mountView()
    await flushPromises()
    expect(router.replace).toHaveBeenCalledWith({ name: 'dashboard' })
    expect(parsePlanText).not.toHaveBeenCalled()
  })

  it('Text -> Vorschau: Modus workout geht an den Server, Sätze und Wiederholungen sind änderbar, Fokus „Kraft“ erkannt', async () => {
    const w = mountView()
    await flushPromises()
    expect(w.text()).toContain('einzelnes Workout')
    await submit(w)
    expect(parsePlanText).toHaveBeenCalledTimes(1)
    expect(parsePlanText.mock.calls[0][3]).toBe('workout')
    expect(tid(w, 'workout-summary').text()).toContain('4 Übungen')
    expect(tid(w, 'workout-summary').text()).toContain('14 Sätze')
    const sets = w.findAll('[data-testid="workout-sets"]').map((i) => i.element.value)
    const reps = w.findAll('[data-testid="workout-reps"]').map((i) => i.element.value)
    expect(sets).toEqual(['5', '4', '3', '2'])
    expect(reps).toEqual(['3', '4', '3', '8'])
    expect(tid(w, 'workout-focus-note').text()).toContain('erkannt')
    const active = goalButtons(w).filter((b) => b.classes().includes('active'))
    expect(active).toHaveLength(1)
    expect(active[0].text()).toContain('Kraft')
    expect(w.find('.day-title').exists()).toBe(false) // ein Workout hat keine Tagesüberschrift
  })

  it('Wiederholungen ändern: der erkannte Fokus folgt (Kraft -> Muskelaufbau); Gegenfall: eine eigene Wahl bleibt', async () => {
    const w = mountView()
    await flushPromises()
    await submit(w)
    const setReps = async (value) => {
      for (const input of w.findAll('[data-testid="workout-reps"]')) { await input.setValue(value); await input.trigger('change') }
      await flushPromises()
    }
    await setReps('10')
    expect(goalButtons(w).find((b) => b.classes().includes('active')).text()).toContain('Muskelaufbau')
    await setReps('3')
    expect(goalButtons(w).find((b) => b.classes().includes('active')).text()).toContain('Kraft')
    // eigene Wahl: Muskelaufbau; danach ändert eine Wiederholungs-Änderung die Wahl nicht mehr
    await goalButtons(w).find((b) => b.text().includes('Muskelaufbau')).trigger('click')
    await setReps('3')
    expect(goalButtons(w).find((b) => b.classes().includes('active')).text()).toContain('Muskelaufbau')
    expect(tid(w, 'workout-focus-note').text()).toBe('')
  })

  it('Gegenfall: ungültige Zahlen werden begrenzt (Sätze 1-10, Wiederholungen 1-100)', async () => {
    const w = mountView()
    await flushPromises()
    await submit(w)
    const sets = w.findAll('[data-testid="workout-sets"]')[0]
    await sets.setValue('99'); await sets.trigger('change'); await flushPromises()
    expect(w.findAll('[data-testid="workout-sets"]')[0].element.value).toBe('10')
    const reps = w.findAll('[data-testid="workout-reps"]')[0]
    await reps.setValue('0'); await reps.trigger('change'); await flushPromises()
    expect(w.findAll('[data-testid="workout-reps"]')[0].element.value).toBe('1')
  })

  it('Gegenfall: bleibt der gespeicherte Wert gleich (schon am Maximum), zeigt das Feld trotzdem den echten Wert', async () => {
    const w = mountView()
    await flushPromises()
    await submit(w)
    const sets = w.findAll('[data-testid="workout-sets"]')[0]
    await sets.setValue('99'); await sets.trigger('change'); await flushPromises()
    await sets.setValue('99'); await sets.trigger('change'); await flushPromises()
    expect(w.findAll('[data-testid="workout-sets"]')[0].element.value).toBe('10')
    const reps = w.findAll('[data-testid="workout-reps"]')[0]
    await reps.setValue('150'); await reps.trigger('change'); await flushPromises()
    await reps.setValue('150'); await reps.trigger('change'); await flushPromises()
    expect(w.findAll('[data-testid="workout-reps"]')[0].element.value).toBe('100')
  })

  it('ohne Wiederholungen im Text: kein erkannter Fokus, Hinweis, Starten ohne Wahl wird abgelehnt', async () => {
    parsePlanText.mockResolvedValue({ status: 'ok', plan: planOf([['Bench Press Barbell', 3, null], ['Barbell Bent Over Row', 3, null]]) })
    const w = mountView()
    await flushPromises()
    await submit(w)
    expect(tid(w, 'workout-focus-note').text()).toContain('keine Wiederholungen')
    expect(goalButtons(w).some((b) => b.classes().includes('active'))).toBe(false)
    await tid(w, 'workout-start').trigger('click')
    await flushPromises()
    expect(router.push).not.toHaveBeenCalled()
    expect(w.find('.goal-picker-error').exists()).toBe(true)
    // nach der Wahl geht es: Standard-Wiederholungen des Ziels (Kraft 5)
    await goalButtons(w).find((b) => b.text().includes('Kraft')).trigger('click')
    await tid(w, 'workout-start').trigger('click')
    await flushPromises()
    expect(router.push).toHaveBeenCalledTimes(1)
    const prefill = JSON.parse(sessionStorage.getItem(QUICK_PREFILL_KEY))
    expect(prefill.exercises[0].setDetails.map((s) => s.reps)).toEqual([5, 5, 5])
  })

  it('Jetzt starten: eigene Übung wird angelegt, Builder bekommt Sätze und Wiederholungen aus dem Text, Route mit Typ, Autostart und Ziel', async () => {
    const w = mountView()
    await flushPromises()
    await submit(w)
    await tid(w, 'workout-start').trigger('click')
    await flushPromises()
    expect(createCustomExercise).toHaveBeenCalledTimes(1) // „Explosive Pike Push-ups“ gibt es nicht im Katalog
    expect(createCustomExercise.mock.calls[0][0].name).toBe('Explosive Pike Push-ups')
    const prefill = JSON.parse(sessionStorage.getItem(QUICK_PREFILL_KEY))
    expect(prefill.type).toBe('pull')
    expect(prefill.favoriteSource).toBeUndefined() // kein Favorit: die Favorit-Frage kommt beim Speichern wie bei Manuell
    expect(prefill.exercises.map((e) => [e.exerciseId, e.sets, e.reps])).toEqual([['ex_1', 5, 3], ['ex_7', 4, 4], ['custom_42', 3, 3], ['ex_6', 2, 8]])
    expect(prefill.exercises[0].setDetails).toHaveLength(5)
    expect(router.push).toHaveBeenCalledWith({ name: 'workout-builder', query: { type: 'pull', quick: '1', favoriteStart: '1', goal: 'strength' } })
  })

  it('Jetzt starten mit gewähltem Ziel: das Ziel der Wahl geht an den Builder', async () => {
    const w = mountView()
    await flushPromises()
    await submit(w)
    await goalButtons(w).find((b) => b.text().includes('Muskelaufbau')).trigger('click')
    await tid(w, 'workout-start').trigger('click')
    await flushPromises()
    expect(router.push.mock.calls[0][0].query.goal).toBe('hypertrophy')
  })

  it('Als Favorit speichern: Favorit mit Ziel und Wiederholungen, dann zurück zum Dashboard', async () => {
    const w = mountView()
    await flushPromises()
    await submit(w)
    await w.find('input[type="text"]').setValue('Explosiv Oberkörper')
    await tid(w, 'workout-favorite').trigger('click')
    await flushPromises()
    const favorites = getFavoritesByType(ADMIN, 'pull')
    expect(favorites).toHaveLength(1)
    expect(favorites[0].name).toBe('Explosiv Oberkörper')
    expect(favorites[0].workout.goal).toBe('strength')
    expect(favorites[0].workout.exercises.map((e) => e.reps)).toEqual([3, 4, 3, 8])
    expect(favorites[0].workout.exercises[0].setDetails.map((s) => s.reps)).toEqual([3, 3, 3, 3, 3])
    expect(toastShow).toHaveBeenCalled()
    expect(router.replace).toHaveBeenCalledWith({ name: 'dashboard' })
    expect(router.push).not.toHaveBeenCalled() // gespeichert, nicht gestartet
  })

  it('Gegenfall Favorit: ungültiger Name speichert nichts und legt keine eigene Übung an', async () => {
    const w = mountView()
    await flushPromises()
    await submit(w)
    await w.find('input[type="text"]').setValue('Böse <b>Name</b>!')
    await tid(w, 'workout-favorite').trigger('click')
    await flushPromises()
    expect(getFavoritesByType(ADMIN, 'pull')).toHaveLength(0)
    expect(createCustomExercise).not.toHaveBeenCalled()
    expect(w.find('.error').text()).toContain('Favorit')
  })

  it('Gegenfall Favorit: Limit erreicht zeigt eine Meldung statt zu speichern', async () => {
    const w = mountView()
    await flushPromises()
    await submit(w)
    for (let i = 0; i < 10; i += 1) {
      await w.find('input[type="text"]').setValue(`Alt ${i}`)
      await tid(w, 'workout-favorite').trigger('click')
      await flushPromises()
      router.replace.mockClear()
    }
    await w.find('input[type="text"]').setValue('Elftes')
    await tid(w, 'workout-favorite').trigger('click')
    await flushPromises()
    expect(getFavoritesByType(ADMIN, 'pull').length).toBeLessThanOrEqual(10)
    expect(w.find('.error').text()).toContain('höchste Zahl')
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('Gegenfall: läuft ein Workout-des-Tages-Timer, startet nichts', async () => {
    const w = mountView()
    await flushPromises()
    await submit(w)
    setActiveUid(ADMIN)
    expect(useWodTimerStore().start('wod-01', 600)).toBeTruthy()
    await tid(w, 'workout-start').trigger('click')
    await flushPromises()
    expect(router.push).not.toHaveBeenCalled()
    expect(sessionStorage.getItem(QUICK_PREFILL_KEY)).toBeNull()
    useWodTimerStore().clear()
  })

  it('mehrere Tage im Text: Hinweis, übernommen ist der erste', async () => {
    parsePlanText.mockResolvedValue({ status: 'ok', plan: planOf([['Bench Press Barbell', 3, 8]], { moreDays: true }) })
    const w = mountView()
    await flushPromises()
    await submit(w)
    expect(tid(w, 'workout-more-days').exists()).toBe(true)
    parsePlanText.mockResolvedValue({ status: 'ok', plan: planOf([['Bench Press Barbell', 3, 8]]) })
    await w.findAll('button.btn-secondary').pop().trigger('click')
    await flushPromises()
    await submit(w)
    expect(tid(w, 'workout-more-days').exists()).toBe(false)
  })

  it('Fehler und Monatslimit sprechen vom Workout, nicht vom Plan', async () => {
    parsePlanText.mockResolvedValue({ status: 'noPlan' })
    const w = mountView()
    await flushPromises()
    await submit(w)
    expect(w.find('.error').text()).toContain('kein Workout gefunden')
    parsePlanText.mockResolvedValue({ status: 'monthlyLimit', limit: 30, resetsAt: '2027-01-01T00:00:00.000Z' })
    await w.find('button.btn-primary').trigger('click')
    await flushPromises()
    expect(w.find('.error').text()).toContain('30')
    expect(w.find('.error').text()).toContain('zählen zusammen')
  })

  it('Gegenfall: Wechsel des Kontos verwirft die Vorschau, es wird nichts gestartet', async () => {
    const w = mountView()
    await flushPromises()
    await submit(w)
    uid.value = 'someone-else'
    await flushPromises()
    expect(tid(w, 'workout-start').exists()).toBe(false)
    expect(router.push).not.toHaveBeenCalled()
  })
})
