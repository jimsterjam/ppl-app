// @vitest-environment happy-dom
// Einstieg „Neuer Plan“ mit benannten Wegen, Hinweis im Onboarding und in den FAQs (Absprache Jimmy 12.12.).
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { reactive, ref } from 'vue'

const ADMIN = '6zCFJN4TH3eqm470FiLgGBG337r2'
const uid = ref(ADMIN)
const route = reactive({ params: {}, query: {} })
const router = { push: vi.fn(), replace: vi.fn() }

vi.mock('vue-router', async (importOriginal) => ({ ...(await importOriginal()), useRouter: () => router, useRoute: () => route }))
vi.mock('@/composables/usePlanUserId', () => ({ usePlanUserId: () => uid, formatPlanDate: () => '' }))
vi.mock('@/utils/firebaseAuth', () => ({ useFirebaseAuth: () => ({ getIdToken: async () => 'token' }), getCurrentUser: () => null }))

import PlanNewView from '../PlanNewView.vue'
import FaqsView from '../FaqsView.vue'
import OnboardingFlow from '@/components/OnboardingFlow.vue'
import { createI18nInstance } from '@/i18n'
import { useSettingsStore } from '@/stores/settingsStore'

function plugins(locale = 'de', pinia = createPinia()) {
  const i18n = createI18nInstance()
  i18n.global.locale.value = locale
  return { global: { plugins: [pinia, i18n], stubs: { HeaderBar: true, Teleport: true } } }
}

describe('PlanNewView: drei Wege', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    uid.value = ADMIN
    route.query = {}
    router.push.mockClear()
  })

  it('Einstieg zeigt Vorlage, selbst bauen und Text übernehmen (Admin); Vorlagenliste erst nach Tippen', async () => {
    const w = mount(PlanNewView, plugins())
    await flushPromises()
    const titles = w.findAll('.card-title').map((n) => n.text())
    expect(titles).toEqual(['Aus einer Vorlage', 'Eigenen Plan bauen', 'Plan aus Text übernehmen'])
    expect(w.text()).not.toContain('Mit Vorlage starten')
    await w.findAll('.template-card')[0].trigger('click')
    expect(router.push).toHaveBeenCalledWith({ name: 'plan-new', query: { way: 'templates' } })
    await w.findAll('.template-card')[2].trigger('click')
    expect(router.push).toHaveBeenCalledWith({ name: 'plan-import' })
  })

  it('Gegenannahme: anderes Konto sieht den Import-Weg nicht', async () => {
    uid.value = 'someone-else'
    const w = mount(PlanNewView, plugins())
    await flushPromises()
    expect(w.findAll('.card-title').map((n) => n.text())).toEqual(['Aus einer Vorlage', 'Eigenen Plan bauen'])
    expect(w.text()).not.toContain('Plan aus Text übernehmen')
  })

  it('Ansicht „Vorlagen“ (?way=templates): Liste sichtbar, Zurück führt zum Einstieg; Einstieg: Zurück zu den Plänen', async () => {
    route.query = { way: 'templates' }
    const w = mount(PlanNewView, plugins())
    await flushPromises()
    expect(w.text()).toContain('Mit Vorlage starten')
    await w.find('.back-btn').trigger('click')
    expect(router.push).toHaveBeenLastCalledWith({ name: 'plan-new' })
    route.query = {}
    const w2 = mount(PlanNewView, plugins())
    await flushPromises()
    await w2.find('.back-btn').trigger('click')
    expect(router.push).toHaveBeenLastCalledWith({ name: 'plans' })
  })

  it('englischer Text', async () => {
    const w = mount(PlanNewView, plugins('en'))
    await flushPromises()
    expect(w.findAll('.card-title').map((n) => n.text())).toEqual(['From a template', 'Build your own plan', 'Import a plan from text'])
  })
})

describe('Onboarding und FAQ: Hinweis auf den Plan-Import nur für Konten, die ihn nutzen können', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    route.query = {}
  })

  async function onboardingStep4(user) {
    uid.value = user
    const pinia = createPinia()
    setActivePinia(pinia)
    const opts = plugins('de', pinia)
    useSettingsStore().language = 'de' // Sprachauswahl nur beim allerersten Start
    const w = mount(OnboardingFlow, opts)
    await flushPromises()
    for (let i = 0; i < 3; i += 1) {
      await w.find('.onboarding-footer button').trigger('click')
      await flushPromises()
    }
    return w.text()
  }

  it('Onboarding-Seite „Trainingspläne“ nennt den Import für Admin, nicht für andere Konten', async () => {
    const admin = await onboardingStep4(ADMIN)
    expect(admin).toContain('Plan aus Text übernehmen')
    const other = await onboardingStep4('someone-else')
    expect(other).toContain('Trainingspläne')
    expect(other).not.toContain('Plan aus Text übernehmen')
  })

  async function faqText(user) {
    uid.value = user
    const w = mount(FaqsView, plugins())
    await flushPromises()
    await w.findAll('button').find((b) => b.text() === 'Trainingsplan').trigger('click')
    await flushPromises()
    return w.text()
  }

  it('FAQ „Trainingsplan“: Absatz zum Import nur für Admin; der Satz zu Workouts per Beschreibung nennt klar „in dieser Version noch nicht möglich“', async () => {
    const admin = await faqText(ADMIN)
    expect(admin).toContain('Plan aus Text übernehmen: Hast du schon einen Plan')
    expect(admin).toContain('in dieser Version noch nicht möglich')
    const other = await faqText('someone-else')
    expect(other).not.toContain('Plan aus Text übernehmen: Hast du schon einen Plan')
  })
})
