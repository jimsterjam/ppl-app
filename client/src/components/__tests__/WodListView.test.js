// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount, flushPromises } from '@vue/test-utils'

const api = vi.hoisted(() => ({ listWodLogs: vi.fn(), saveWodLog: vi.fn(), deleteWodLog: vi.fn() }))
const customApi = vi.hoisted(() => ({ listWodCustom: vi.fn(), saveWodCustom: vi.fn(), deleteWodCustom: vi.fn() }))
vi.mock('@/api/wodCustom', () => customApi)
vi.mock('@/api/wodLogs', () => api)
vi.mock('@/utils/authToken', () => ({ getAuthToken: vi.fn().mockResolvedValue('token-1') }))
vi.mock('@/components/HeaderBar.vue', () => ({ default: { props: ['title'], template: '<header class="header-stub">{{ title }}</header>' } }))

import WodListView from '../../views/WodListView.vue'
import { makeEnv, mountOptions } from './wodTestHelpers'
import { FREE_WODS, FREE_WOD_IDS, WODS } from '@/data/wods'
import { PRO_PURCHASE_ADMIN_ONLY } from '@/config/features'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { useWodTodayStore } from '@/stores/wodTodayStore'
import { setActiveUid, __resetUserScopedStorageForTests } from '@/utils/userScopedStorage'
import { resetCustomWodRegistry, setCustomWodDefinitions } from '@/utils/customWodRegistry'

describe('Liste der Workouts des Tages (Free: 1 frei, Rest nur mit Namen)', () => {
  beforeEach(() => {
    localStorage.clear()
    __resetUserScopedStorageForTests()
    setActiveUid('irgendein-konto')
    api.listWodLogs.mockReset().mockResolvedValue({ status: 'ok', data: [] })
    api.saveWodLog.mockReset()
    resetCustomWodRegistry()
    customApi.listWodCustom.mockReset().mockResolvedValue({ status: 'ok', data: [] })
    customApi.deleteWodCustom.mockReset().mockResolvedValue({ status: 'ok', data: { success: true } })
  })

  it('Free: 1 offene Zeile mit Kurzinhalt, 29 gesperrte nur mit Namen', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    expect(w.findAll('[data-testid^="wod-list-open-"]')).toHaveLength(FREE_WODS.length)
    const locked = w.findAll('[data-testid^="wod-list-locked-"]')
    expect(locked).toHaveLength(WODS.length - FREE_WODS.length)
    // Gesperrt: nur der Titel – weder Format/Dauer noch Gerät
    const lockedWod = WODS.filter((x) => !FREE_WOD_IDS.includes(x.id))[0]
    expect(locked[0].text()).toBe(env.i18n.global.t(`wod.items.${lockedWod.key}.name`))
    expect(w.find('[data-testid="wod-list-summary"]').text()).toContain('1 gratis, 29 mit Pro')
  })

  it('Gesperrtes antippen: nur Pro-Hinweis, keine Übungen, kein Timer, Knopf ausgegraut („Pro kommt bald“)', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    const lockedId = WODS.find((x) => !FREE_WOD_IDS.includes(x.id)).id
    await w.find(`[data-testid="wod-list-locked-${lockedId}"]`).trigger('click')
    await flushPromises()
    expect(w.find('.wod-pro-modal').exists()).toBe(true)
    expect(w.find('.wod-pro-modal').text()).toContain('29 weitere Workouts')
    expect(w.find('.wod-modal').exists()).toBe(false) // das normale Workout-Fenster bleibt zu
    expect(w.text()).not.toContain('Aufgabe')
    const confirm = w.find('.wod-pro-modal .btn.primary')
    // Kauf nur für Admin-Konten: normales Konto sieht „Pro kommt bald“; nach dem Ausrollen den Weg zur Kaufseite.
    expect(confirm.text()).toBe(PRO_PURCHASE_ADMIN_ONLY ? 'Pro kommt bald' : 'Mit Pro freischalten')
    expect(confirm.attributes('disabled') !== undefined).toBe(PRO_PURCHASE_ADMIN_ONLY)
    expect(api.saveWodLog).not.toHaveBeenCalled()
  })

  it('Freies Workout antippen: wählt es für heute und führt zurück auf die Seite „Workout des Tages“', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    await w.find(`[data-testid="wod-list-open-${FREE_WOD_IDS[0]}"]`).trigger('click')
    await flushPromises()
    expect(useWodTodayStore().pickedFor(new Date())).toBe(FREE_WOD_IDS[0])
    expect(env.router.currentRoute.value.name).toBe('wod-today')
    expect(w.find('.wod-modal').exists()).toBe(false)
    expect(w.find('.wod-pro-modal').exists()).toBe(false)
  })

  it('Gegenfall: gesperrtes Workout antippen wählt nichts, nur der Pro-Hinweis erscheint', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    await w.find('[data-testid^="wod-list-locked-"]').trigger('click')
    await flushPromises()
    expect(useWodTodayStore().pickedFor(new Date())).toBe('')
    expect(env.router.currentRoute.value.name).toBe('dashboard')
    expect(w.find('.wod-pro-modal').exists()).toBe(true)
  })

  it('Gegenfall: läuft ein Timer, bleibt es beim Workout von heute (Rückkehr auf die Seite, keine Auswahl)', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    useWodTimerStore().start(FREE_WOD_IDS[0], 600)
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    expect(env.router.currentRoute.value.name).toBe('wod-today')
    expect(useWodTodayStore().pickedFor(new Date())).toBe('')
    useWodTimerStore().clear()
    w.unmount()
  })

  it('Gegenfall: Pro sieht alle 30 offen, nichts gesperrt', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    useSubscriptionStore().subscription.plan = 'pro'
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    expect(w.findAll('[data-testid^="wod-list-open-"]')).toHaveLength(WODS.length)
    expect(w.findAll('[data-testid^="wod-list-locked-"]')).toHaveLength(0)
  })

  it('Free: Vorschau nur beim freien Workout; gesperrte zeigen weder Format noch Dauer noch Übungen', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    expect(w.find(`[data-testid="wod-list-preview-${FREE_WOD_IDS[0]}"]`).text()).toBe('15× Star Jump · 8× Push-up · 16× Mountain Climber')
    expect(w.findAll('[data-testid^="wod-list-preview-"]')).toHaveLength(1)
    for (const row of w.findAll('[data-testid^="wod-list-locked-"]')) {
      const wod = WODS.find((x) => row.attributes('data-testid') === `wod-list-locked-${x.id}`)
      expect(row.text()).toBe(env.i18n.global.t(`wod.items.${wod.key}.name`)) // nur der Name, sonst nichts
    }
  })

  it('Free: Pro-Karte oben, tippen öffnet das Pro-Fenster mit demselben Text; kein Filter', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    const card = w.find('[data-testid="wod-list-pro-card"]')
    expect(card.text()).toContain('Mit Pro: 29 weitere Workouts')
    expect(w.find('[data-testid="wod-list-filters"]').exists()).toBe(false)
    await w.find('[data-testid="wod-list-pro-card-btn"]').trigger('click')
    await flushPromises()
    expect(w.find('.wod-pro-modal').text()).toContain('29 weitere Workouts in allen Formaten')
  })

  it('Gegenfall: Pro sieht keine Pro-Karte', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    useSubscriptionStore().subscription.plan = 'pro'
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    expect(w.find('[data-testid="wod-list-pro-card"]').exists()).toBe(false)
  })

  it('Erklär-Karte ist zugeklappt und lässt sich öffnen', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    expect(w.find('[data-testid="wod-list-format-help-body"]').exists()).toBe(false)
    await w.find('[data-testid="wod-list-format-help-toggle"]').trigger('click')
    const body = w.find('[data-testid="wod-list-format-help-body"]')
    expect(body.text()).toContain('EMOM')
    expect(body.text()).toContain('Tabata')
    await w.find('[data-testid="wod-list-format-help-toggle"]').trigger('click')
    expect(w.find('[data-testid="wod-list-format-help-body"]').exists()).toBe(false)
  })

  it('Pro: Filter nach Format und „ohne Equipment“, Kurzinhalt an jeder Zeile', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    useSubscriptionStore().subscription.plan = 'pro'
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    expect(w.findAll('[data-testid^="wod-list-preview-"]')).toHaveLength(WODS.length)
    await w.find('[data-testid="wod-filter-tabata"]').trigger('click')
    const tabata = WODS.filter((x) => x.format === 'tabata')
    expect(w.findAll('[data-testid^="wod-list-open-"]')).toHaveLength(tabata.length)
    await w.find('[data-testid="wod-filter-no-equipment"]').trigger('click')
    const bare = tabata.filter((x) => x.equipment.includes('none'))
    expect(w.findAll('[data-testid^="wod-list-open-"]')).toHaveLength(bare.length)
    expect(w.find('[data-testid="wod-filter-no-equipment"]').text()).toBe('ohne Equipment')
    await w.find('[data-testid="wod-filter-all"]').trigger('click')
    await w.find('[data-testid="wod-filter-no-equipment"]').trigger('click')
    expect(w.findAll('[data-testid^="wod-list-open-"]')).toHaveLength(WODS.length)
  })

  const OWN = { wodId: 'cwod_abcdefghij12', name: 'Mein Burner', format: 'amrap', resultType: 'rounds', durationMin: 10, movements: [{ exerciseId: '1160', exercise: 'burpee', reps: 8 }] }
  async function proList(defs = [OWN]) {
    const env = makeEnv({ uid: 'irgendein-konto' })
    useSubscriptionStore().subscription.plan = 'pro'
    setCustomWodDefinitions(defs)
    customApi.listWodCustom.mockResolvedValue({ status: 'ok', data: defs })
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    return { env, w }
  }

  it('Pro: „Eigenes Workout erstellen“ führt in den Baukasten', async () => {
    const { env, w } = await proList([])
    expect(w.find('[data-testid="wod-list-create"]').text()).not.toContain('PRO')
    await w.find('[data-testid="wod-list-create"]').trigger('click')
    await flushPromises()
    expect(env.router.currentRoute.value.name).toBe('wod-builder')
  })

  it('Gegenfall: Free sieht den Knopf mit PRO-Etikett, es öffnet sich der Pro-Hinweis und nicht der Baukasten', async () => {
    const env = makeEnv({ uid: 'irgendein-konto' })
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    const btn = w.find('[data-testid="wod-list-create"]')
    expect(btn.text()).toContain('PRO')
    await btn.trigger('click')
    await flushPromises()
    expect(w.find('.wod-pro-modal').exists()).toBe(true)
    expect(env.router.currentRoute.value.name).toBe('dashboard')
    expect(w.find('[data-testid^="wod-list-own-"]').exists()).toBe(false)
  })

  it('Gegenfall: Free sieht eigene Workouts aus früherer Pro-Zeit nur zum Löschen (kein Antippen, kein Bearbeiten)', async () => {
    setCustomWodDefinitions([OWN])
    customApi.listWodCustom.mockResolvedValue({ status: 'ok', data: [OWN] })
    const env = makeEnv({ uid: 'irgendein-konto' })
    const w = mount(WodListView, mountOptions(env))
    await flushPromises()
    const row = w.find('[data-testid="wod-list-own-cwod_abcdefghij12"]')
    expect(row.text()).toContain('Mein Burner')
    expect(row.text()).toContain('Mit Pro wieder nutzbar')
    expect(w.find('[data-testid="wod-list-open-cwod_abcdefghij12"]').exists()).toBe(false)
    expect(w.find('[data-testid="wod-list-edit-cwod_abcdefghij12"]').exists()).toBe(false)
    expect(w.find('[data-testid="wod-list-delete-cwod_abcdefghij12"]').exists()).toBe(true)
  })

  it('Pro: „Meine Workouts“ mit Name, Kurzinhalt; Antippen wählt es für heute, Stift öffnet die Bearbeitung', async () => {
    const { env, w } = await proList()
    const row = w.find('[data-testid="wod-list-own-cwod_abcdefghij12"]')
    expect(row.text()).toContain('Mein Burner')
    expect(row.text()).toContain('8× Burpee')
    await w.find('[data-testid="wod-list-edit-cwod_abcdefghij12"]').trigger('click')
    await flushPromises()
    expect(env.router.currentRoute.value.name).toBe('wod-builder-edit')
    expect(env.router.currentRoute.value.params.id).toBe('cwod_abcdefghij12')
    await env.router.replace('/dashboard')
    await w.find('[data-testid="wod-list-open-cwod_abcdefghij12"]').trigger('click')
    await flushPromises()
    expect(useWodTodayStore().pickedFor(new Date())).toBe('cwod_abcdefghij12')
    expect(env.router.currentRoute.value.name).toBe('wod-today')
  })

  it('Löschen: erst Rückfrage mit Hinweis auf die Ergebnisse; „Abbrechen“ löscht nichts, „Löschen“ ruft den Server und entfernt es', async () => {
    const { w } = await proList()
    await w.find('[data-testid="wod-list-delete-cwod_abcdefghij12"]').trigger('click')
    await flushPromises()
    const modal = w.find('.wod-delete-modal')
    expect(modal.text()).toContain('alle Ergebnisse dazu')
    await modal.find('.btn.secondary').trigger('click')
    await flushPromises()
    expect(customApi.deleteWodCustom).not.toHaveBeenCalled()
    expect(w.text()).toContain('Mein Burner')
    await w.find('[data-testid="wod-list-delete-cwod_abcdefghij12"]').trigger('click')
    await flushPromises()
    await w.find('.wod-delete-modal .btn.primary').trigger('click')
    await flushPromises()
    expect(customApi.deleteWodCustom).toHaveBeenCalledTimes(1)
    expect(customApi.deleteWodCustom.mock.calls[0][1]).toBe('cwod_abcdefghij12')
    expect(w.find('[data-testid="wod-list-own-cwod_abcdefghij12"]').exists()).toBe(false)
  })

  it('Gegenfall: Löschen schlägt fehl (Netz) → das Workout bleibt in der Liste', async () => {
    const { w } = await proList()
    customApi.deleteWodCustom.mockResolvedValueOnce({ status: 'error' })
    await w.find('[data-testid="wod-list-delete-cwod_abcdefghij12"]').trigger('click')
    await flushPromises()
    await w.find('.wod-delete-modal .btn.primary').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="wod-list-own-cwod_abcdefghij12"]').exists()).toBe(true)
  })
})
