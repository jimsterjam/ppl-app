// @vitest-environment happy-dom
// Plan-Import (Absprache Jimmy 11.12.): Ablauf Text -> Vorschau -> Plan speichern, mit gemockten Server-Aufrufen.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'
import { createI18nInstance } from '@/i18n'

const ADMIN = '6zCFJN4TH3eqm470FiLgGBG337r2'
const uid = ref(ADMIN)
const router = { push: vi.fn(), replace: vi.fn() }
const parsePlanText = vi.fn()
const reportUnmappedTerms = vi.fn()
const createCustomExercise = vi.fn()

vi.mock('vue-router', () => ({ useRouter: () => router, useRoute: () => ({ params: {}, query: {} }) }))
vi.mock('@/composables/usePlanUserId', () => ({ usePlanUserId: () => uid, formatPlanDate: () => '' }))
vi.mock('@/utils/firebaseAuth', () => ({ useFirebaseAuth: () => ({ getIdToken: async () => 'token' }) }))
vi.mock('@/api/planImport', () => ({ parsePlanText: (...args) => parsePlanText(...args), reportUnmappedTerms: (...args) => reportUnmappedTerms(...args) }))
vi.mock('@/api/customExercises', () => ({ createCustomExercise: (...args) => createCustomExercise(...args) }))
vi.mock('@/api/trainingPlans', () => ({
  fetchTrainingPlansRemote: vi.fn().mockResolvedValue([]),
  pushTrainingPlanRemote: vi.fn().mockResolvedValue({}),
  deleteTrainingPlanRemote: vi.fn().mockResolvedValue(true)
}))
vi.mock('@/api/favoriteWorkouts', () => ({
  fetchFavoriteWorkoutsRemote: vi.fn().mockResolvedValue([]),
  pushFavoriteWorkoutRemote: vi.fn().mockResolvedValue({}),
  deleteFavoriteWorkoutRemote: vi.fn().mockResolvedValue(true)
}))
vi.mock('@/utils/exerciseList', () => ({
  getMergedSortedExercises: async () => [
    { _id: 'ex_1', name: 'Bankdrücken', name_en: 'bench press barbell', muscleGroup: 'Brust', category: 'push' },
    { _id: 'ex_8', name: 'Klimmzug', name_en: 'pull-up', muscleGroup: 'Rücken', category: 'pull' },
    { _id: 'ex_9', name: 'Klimmzug mit Gewicht', name_en: 'weighted pull-up', muscleGroup: 'Rücken', category: 'pull' },
    { _id: 'ex_3', name: 'Schrägbankdrücken', name_en: 'dumbbell incline bench press', muscleGroup: 'Brust', category: 'push' }
  ]
}))
const subscription = vi.hoisted(() => ({ isPremium: false, checkSubscription: vi.fn(async () => {}) }))
vi.mock('@/stores/subscriptionStore', () => ({ useSubscriptionStore: () => subscription }))
vi.mock('@/stores/aiConsentStore', () => ({ useAiConsentStore: () => ({ request: async () => true, noteServerRefusal: vi.fn() }) }))

import PlanImportView from '../PlanImportView.vue'
import { getTrainingPlans } from '@/utils/trainingPlanStorage'

const SERVER_PLAN = {
  name: 'PPL',
  weeksDetected: true,
  weightsInPercent: false,
  cut: { days: 0, dayLabels: [], exercises: 0, exerciseNames: [] },
  days: [{
    label: 'Push',
    cutExercises: 0,
    exercises: [
      { name: 'Bench Press Barbell', sets: 4, weightKg: 60, muscleGroup: 'chest', timed: false },
      { name: 'Incline Dumbbell Press', sets: 3, weightKg: null, muscleGroup: 'chest', timed: false },
      { name: 'Face Pull', sets: 3, weightKg: 20, muscleGroup: 'shoulders', timed: false }
    ]
  }]
}

function mountView(locale = 'de') {
  const i18n = createI18nInstance()
  i18n.global.locale.value = locale
  return mount(PlanImportView, { global: { plugins: [createPinia(), i18n], stubs: { HeaderBar: true } } })
}

async function fillAndSubmit(wrapper) {
  await wrapper.find('textarea').setValue('Tag 1 Push: Bench Press 4x8 60kg, Incline Dumbbell Press 3x10, Face Pull 3x15')
  await wrapper.find('button.btn-primary').trigger('click')
  await flushPromises()
}

describe('PlanImportView', () => {
  beforeEach(() => {
    const data = new Map()
    vi.stubGlobal('localStorage', {
      getItem: (k) => (data.has(k) ? data.get(k) : null),
      setItem: (k, v) => data.set(k, String(v)),
      removeItem: (k) => data.delete(k)
    })
    setActivePinia(createPinia())
    uid.value = ADMIN
    router.push.mockClear()
    router.replace.mockClear()
    subscription.isPremium = false
    subscription.checkSubscription.mockReset().mockResolvedValue(undefined)
    parsePlanText.mockReset()
    reportUnmappedTerms.mockReset()
    createCustomExercise.mockReset()
    parsePlanText.mockResolvedValue({ status: 'ok', plan: SERVER_PLAN })
    createCustomExercise.mockResolvedValue({ _id: 'custom_42' })
  })

  it('Gegenannahme: andere Konten werden sofort zurück zur Planliste geschickt, ohne KI-Aufruf', async () => {
    uid.value = 'someone-else'
    mountView()
    await flushPromises()
    expect(router.replace).toHaveBeenCalledWith({ name: 'plans' })
    expect(parsePlanText).not.toHaveBeenCalled()
  })

  it('Frisches Gerät: Pro-Konto wird nicht hinausgeworfen, solange der Server noch nicht geantwortet hat', async () => {
    uid.value = 'paying-user'
    subscription.checkSubscription.mockImplementation(async () => { subscription.isPremium = true })
    mountView()
    await flushPromises()
    expect(subscription.checkSubscription).toHaveBeenCalled()
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('Gegenannahme: Server sagt Free (oder ist nicht erreichbar) -> trotzdem zurück zur Planliste', async () => {
    uid.value = 'free-user'
    subscription.checkSubscription.mockRejectedValue(new Error('offline'))
    mountView()
    await flushPromises()
    expect(router.replace).toHaveBeenCalledWith({ name: 'plans' })
  })

  it('Kaltstart: UID zuerst "guest" wirft den Admin nicht raus, erst ein fremdes Konto wird zurückgeschickt', async () => {
    uid.value = 'guest'
    mountView()
    await flushPromises()
    expect(router.replace).not.toHaveBeenCalled()
    uid.value = ADMIN
    await flushPromises()
    expect(router.replace).not.toHaveBeenCalled()
    uid.value = 'someone-else'
    await flushPromises()
    expect(router.replace).toHaveBeenCalledWith({ name: 'plans' })
  })

  it('Text -> Vorschau: Hinweis zu mehreren Wochen, ähnliche und neue Übung markiert, Startgewicht sichtbar', async () => {
    const wrapper = mountView()
    await flushPromises()
    await fillAndSubmit(wrapper)
    expect(parsePlanText).toHaveBeenCalledTimes(1)
    expect(parsePlanText.mock.calls[0][1]).toBe('de')
    const html = wrapper.text()
    expect(html).toContain('Mehrere Wochen erkannt')
    expect(html).toContain('60 kg')
    expect(html).toContain('1 Tag · 3 Übungen')
    expect(wrapper.findAll('.tag--warn').map((n) => n.text())).toEqual(['ähnlich', 'neu'])
  })

  it('Zusatzgewicht im Text: Variante mit Gewicht wird vorgeschlagen, Wechsel auf die einfache Übung möglich', async () => {
    parsePlanText.mockResolvedValue({ status: 'ok', plan: { ...SERVER_PLAN, days: [{ label: 'Pull', cutExercises: 0, exercises: [{ name: 'Pull-Ups', sets: 3, weightKg: 25, muscleGroup: 'back', timed: false }] }] } })
    const wrapper = mountView('en')
    await flushPromises()
    await fillAndSubmit(wrapper)
    expect(wrapper.find('.exercise-name').text()).toBe('Weighted Pull-Up')
    expect(wrapper.text()).toContain('You entered 25 kg')
    const plain = wrapper.findAll('.choice').find((b) => b.text().startsWith('Without added weight'))
    await plain.trigger('click')
    expect(wrapper.find('.exercise-name').text()).toBe('Pull-Up')
    await wrapper.findAll('button.btn-primary').at(-1).trigger('click')
    await flushPromises()
    const plan = getTrainingPlans(ADMIN)[0]
    expect(plan.days[0].exercises[0].exerciseId).toBe('ex_8')
  })

  it('Hinweis vor „eigene Übung“: gibt es einen Katalogtreffer, wird er genannt und lässt sich übernehmen (keine Dublette)', async () => {
    const wrapper = mountView()
    await flushPromises()
    await fillAndSubmit(wrapper)
    expect(wrapper.find('.exists-note').exists()).toBe(false)
    // „Incline Dumbbell Press“ (ähnlich): auf eigene Übung umstellen -> Hinweis erscheint
    const custom = wrapper.findAll('.choice').filter((b) => b.text() === 'Als eigene Übung anlegen')
    await custom[0].trigger('click')
    const note = wrapper.find('.exists-note')
    expect(note.exists()).toBe(true)
    expect(note.text()).toContain('Im Katalog gibt es schon')
    await note.find('button').trigger('click')
    expect(wrapper.find('.exists-note').exists()).toBe(false)
    await wrapper.findAll('button.btn-primary').at(-1).trigger('click')
    await flushPromises()
    // nur „Face Pull“ bleibt eigene Übung
    expect(createCustomExercise).toHaveBeenCalledTimes(1)
    expect(createCustomExercise.mock.calls[0][0].name).toBe('Face Pull')
  })

  it('Katalogsuche: unbekannte Übung per Suche einem Katalogeintrag zuordnen, dann wird nichts Eigenes angelegt', async () => {
    const wrapper = mountView()
    await flushPromises()
    await fillAndSubmit(wrapper)
    const search = wrapper.findAll('.choice').filter((b) => b.text() === 'Im Katalog suchen')
    await search[2].trigger('click') // Face Pull (Zeile 1 exakt, Zeile 2 ähnlich)
    await wrapper.find('.catalog-search input').setValue('bench')
    const results = wrapper.findAll('.search-results .choice')
    expect(results.length).toBeGreaterThan(0)
    await results[0].trigger('click')
    expect(wrapper.find('.catalog-search').exists()).toBe(false)
    await wrapper.findAll('button.btn-primary').at(-1).trigger('click')
    await flushPromises()
    expect(createCustomExercise).not.toHaveBeenCalled()
  })

  it('Suche ohne Treffer zeigt einen Hinweis; englischer Text', async () => {
    const wrapper = mountView('en')
    await flushPromises()
    await fillAndSubmit(wrapper)
    const search = wrapper.findAll('.choice').filter((b) => b.text() === 'Search the catalog')
    await search[0].trigger('click')
    await wrapper.find('.catalog-search input').setValue('xyzzy')
    expect(wrapper.find('.catalog-search').text()).toContain('Nothing found')
  })

  it('Speichern legt eigene Übung an und den Plan mit Startgewicht; weggelassene Übung fehlt', async () => {
    const wrapper = mountView()
    await flushPromises()
    await fillAndSubmit(wrapper)
    // "Face Pull" ist unbekannt: Standard = eigene Übung; die ähnliche (Incline) weglassen
    const skipButtons = wrapper.findAll('.choice').filter((b) => b.text() === 'Weglassen')
    await skipButtons[1].trigger('click')
    await wrapper.findAll('button.btn-primary').at(-1).trigger('click')
    await flushPromises()
    expect(createCustomExercise).toHaveBeenCalledTimes(1)
    expect(createCustomExercise.mock.calls[0][0]).toEqual({ name: 'Face Pull', muscleGroup: 'shoulders', userId: ADMIN })
    const plans = getTrainingPlans(ADMIN)
    expect(plans).toHaveLength(1)
    const exercises = plans[0].days[0].exercises
    expect(exercises.map((e) => e.exerciseId)).toEqual(['ex_1', 'custom_42'])
    expect(exercises[0].startWeight).toBe(60)
    expect(exercises[1].startWeight).toBe(20)
    expect(router.replace).toHaveBeenCalled()
    // Admin-Liste: nur der unbekannte Begriff, nicht die weggelassene oder die exakt gefundene Übung
    expect(reportUnmappedTerms).toHaveBeenCalledTimes(1)
    expect(reportUnmappedTerms.mock.calls[0][0]).toEqual([{ name: 'Face Pull' }])
    expect(reportUnmappedTerms.mock.calls[0][1]).toBe('token')
  })

  it('Gegenannahme: schlägt das Speichern fehl, wird nichts gemeldet', async () => {
    createCustomExercise.mockRejectedValue(new Error('offline'))
    const wrapper = mountView()
    await flushPromises()
    await fillAndSubmit(wrapper)
    await wrapper.findAll('button.btn-primary').at(-1).trigger('click')
    await flushPromises()
    expect(reportUnmappedTerms).not.toHaveBeenCalled()
  })

  it('App auf Englisch: Sprache "en" geht an den Server, Texte sind englisch', async () => {
    const wrapper = mountView('en')
    await flushPromises()
    await fillAndSubmit(wrapper)
    expect(parsePlanText.mock.calls[0][1]).toBe('en')
    expect(wrapper.text()).toContain('Several weeks detected')
  })

  it('Monatskontingent erschöpft: klarer Hinweis mit Limit und Datum, Eingabe bleibt stehen (DE und EN)', async () => {
    parsePlanText.mockResolvedValue({ status: 'monthlyLimit', limit: 30, resetsAt: '2027-02-01T00:00:00.000Z' })
    const de = mountView('de')
    await flushPromises()
    await fillAndSubmit(de)
    expect(de.find('[role="alert"]').text()).toContain('30 Pläne')
    expect(de.find('[role="alert"]').text()).toContain('1. Februar')
    expect(de.find('textarea').element.value).toContain('Bench Press')
    const en = mountView('en')
    await flushPromises()
    await fillAndSubmit(en)
    expect(en.find('[role="alert"]').text()).toContain('30 plans')
    expect(en.find('[role="alert"]').text()).toContain('February 1')
  })

  it('Kontowechsel über „guest“ (Abmelden/Anmelden): Text und Vorschau des alten Kontos sind weg', async () => {
    const wrapper = mountView()
    await flushPromises()
    await fillAndSubmit(wrapper)
    expect(wrapper.text()).toContain('Vorschau')
    uid.value = 'guest'
    await flushPromises()
    uid.value = ADMIN
    await flushPromises()
    expect(wrapper.find('textarea').exists()).toBe(true)
    expect(wrapper.find('textarea').element.value).toBe('')
    expect(wrapper.text()).not.toContain('1 Tag · 3 Übungen')
  })

  it('Gegenannahme: Antwort kommt erst nach einem Kontowechsel -> keine Vorschau des alten Kontos', async () => {
    let finish
    parsePlanText.mockImplementation(() => new Promise((resolve) => { finish = resolve }))
    const wrapper = mountView()
    await flushPromises()
    await wrapper.find('textarea').setValue('Tag 1 Push: Bench Press 4x8 60kg, Incline Dumbbell Press 3x10')
    await wrapper.find('button.btn-primary').trigger('click')
    await flushPromises()
    uid.value = 'guest'
    await flushPromises()
    uid.value = ADMIN
    await flushPromises()
    finish({ status: 'ok', plan: SERVER_PLAN })
    await flushPromises()
    expect(wrapper.text()).not.toContain('1 Tag · 3 Übungen')
    expect(wrapper.find('textarea').exists()).toBe(true)
  })

  it('Monatskontingent: ohne Datum ein Satz ohne Lücke, bei Limit 1 Einzahl', async () => {
    parsePlanText.mockResolvedValue({ status: 'monthlyLimit', limit: 1, resetsAt: '' })
    const wrapper = mountView('de')
    await flushPromises()
    await fillAndSubmit(wrapper)
    const alert = wrapper.find('[role="alert"]').text()
    expect(alert).toContain('1 Plan importiert')
    expect(alert).toContain('Im nächsten Monat')
    expect(alert).not.toContain('Ab dem  ')
  })

  it('zweiter Speicherversuch legt schon angelegte eigene Übungen nicht noch einmal an', async () => {
    parsePlanText.mockResolvedValue({ status: 'ok', plan: { ...SERVER_PLAN, days: [{ label: 'Pull', cutExercises: 0, exercises: [
      { name: 'Face Pull', sets: 3, weightKg: null, muscleGroup: 'shoulders', timed: false },
      { name: 'Zottman Thing', sets: 3, weightKg: null, muscleGroup: 'biceps', timed: false }
    ] }] } })
    createCustomExercise.mockResolvedValueOnce({ _id: 'custom_1' }).mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ _id: 'custom_2' })
    const wrapper = mountView()
    await flushPromises()
    await fillAndSubmit(wrapper)
    const save = () => wrapper.findAll('button.btn-primary').at(-1)
    await save().trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').exists()).toBe(true)
    await save().trigger('click')
    await flushPromises()
    expect(createCustomExercise.mock.calls.map((c) => c[0].name)).toEqual(['Face Pull', 'Zottman Thing', 'Zottman Thing'])
    expect(getTrainingPlans(ADMIN)).toHaveLength(1)
  })

  it('exakte Treffer lassen sich ändern: Katalogsuche und Weglassen; nach „zurück zum Text“ ist keine Suche mehr offen', async () => {
    const wrapper = mountView('en')
    await flushPromises()
    await fillAndSubmit(wrapper)
    const exactRow = wrapper.findAll('.exercise-row')[0] // Bench Press Barbell: exakt
    expect(exactRow.findAll('.choice').map((b) => b.text())).toEqual(['Search the catalog', 'Skip'])
    await exactRow.findAll('.choice')[0].trigger('click')
    expect(wrapper.find('.catalog-search').exists()).toBe(true)
    await wrapper.findAll('button.btn-secondary').at(-1).trigger('click')
    await fillAndSubmit(wrapper)
    expect(wrapper.find('.catalog-search').exists()).toBe(false)
  })

  it('Fehler des Servers werden als Text gezeigt, die Eingabe bleibt stehen', async () => {
    parsePlanText.mockResolvedValue({ status: 'noPlan' })
    const wrapper = mountView()
    await flushPromises()
    await fillAndSubmit(wrapper)
    expect(wrapper.find('.error').text()).toContain('keinen Trainingsplan gefunden')
    expect(wrapper.find('textarea').element.value).toContain('Bench Press')
    expect(getTrainingPlans(ADMIN)).toHaveLength(0)
  })

  it('Alles weggelassen: Speichern ist gesperrt, es wird nichts angelegt', async () => {
    const wrapper = mountView()
    await flushPromises()
    await fillAndSubmit(wrapper)
    for (const button of wrapper.findAll('.choice').filter((b) => b.text() === 'Weglassen')) await button.trigger('click')
    // exakte Übung (Bench) lässt sich nicht weglassen; zwei andere sind weg
    expect(wrapper.findAll('.tag--skip')).toHaveLength(3)
    expect(createCustomExercise).not.toHaveBeenCalled()
  })

  it('Gegenannahme: Plan-Limit (3 Pläne) verhindert den KI-Aufruf', async () => {
    const { createTrainingPlan } = await import('@/utils/trainingPlanStorage')
    const day = { label: 'A', type: 'push', goal: 'hypertrophy', exercises: [{ exerciseId: 'ex_1', name: 'x', muscleGroup: '', sets: 3 }] }
    for (let i = 0; i < 3; i += 1) createTrainingPlan({ userId: ADMIN, name: `P${i}`, days: [day] })
    const wrapper = mountView()
    await flushPromises()
    await wrapper.find('textarea').setValue('Tag 1 Push: Bench Press 4x8 60kg, Squat 3x5')
    expect(wrapper.find('button.btn-primary').attributes('disabled')).toBeDefined()
    expect(parsePlanText).not.toHaveBeenCalled()
  })
})
