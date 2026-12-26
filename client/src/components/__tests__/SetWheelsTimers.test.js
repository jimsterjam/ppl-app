// @vitest-environment happy-dom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'

vi.mock('@/utils/timerAudio', () => ({ emitTimerSignal: vi.fn(), ensureAudioUnlocked: vi.fn(), clearSignalHistory: vi.fn() }))
vi.mock('@/utils/restEndSignal', () => ({
  buildRestNotification: vi.fn(),
  NOTIFICATION_DELAY_MS: 0,
  scheduleRestEndSignal: vi.fn().mockResolvedValue(undefined),
  cancelRestEndSignal: vi.fn().mockResolvedValue(undefined)
}))
vi.mock('@/utils/nativeTimerSound', () => ({
  isNativeTimerSoundReady: () => false,
  probeNativeTimerSound: () => Promise.resolve(false),
  scheduleNativeTimerSounds: () => Promise.resolve(false),
  cancelNativeTimerSounds: () => Promise.resolve(),
  getMediaVolume: () => Promise.resolve(null),
  onMediaVolumeChange: () => () => {}
}))

import SetWheels from '../SetWheels.vue'
import RestTimerBar from '../timer/RestTimerBar.vue'
import TransitionTimer from '../timer/TransitionTimer.vue'
import { createI18nInstance } from '@/i18n'
import { useRestTimerStore } from '@/stores/restTimerStore'
import { useTransitionTimerStore } from '@/stores/transitionTimerStore'

const tick = (ms = 200) => new Promise((r) => setTimeout(r, ms))
function plugins(pinia, lang = 'de') {
  const i18n = createI18nInstance()
  i18n.global.locale.value = lang
  return { global: { plugins: [pinia, i18n] } }
}
// Pause/Übergang liegen per Teleport im body (echter Teleport statt Stub: der Stub baut den Inhalt bei jedem Tick neu).
const inBody = (selector) => document.body.querySelector(selector)
async function scrollWheel(w, selector, index) {
  await tick(200) // Rad ignoriert eigene Start-Scrolls kurz
  const el = w.find ? (w.find(selector).exists() ? w.find(selector).element : inBody(selector)) : inBody(selector)
  el.scrollTop = index * 40
  el.dispatchEvent(new Event('scroll'))
  await tick(140)
}
const next = (mode, extra = {}) => ({ name: 'Bench Press', setNumber: 3, mode, reps: 10, weight: 62.5, exIndex: 0, rowIndex: 2, ...extra })

describe('SetWheels (kompakt, 3 Zeilen)', () => {
  let pinia
  beforeEach(() => { pinia = createPinia(); setActivePinia(pinia) })

  it('zeigt Wdh. und Gewicht; sendet nur nach Bewegen, gerundet wird nichts', async () => {
    const w = mount(SetWheels, { props: { reps: 10, weight: 62.3, setKey: 'a' }, ...plugins(pinia) })
    await tick(200)
    expect(w.emitted('set')).toBeUndefined() // Gegenfall: Anzeige allein sendet nichts
    expect(w.find('.sw-dec .is-on').text()).toBe('25') // Anzeige: nächster Schritt, gespeichert bleibt 62,3
    await scrollWheel(w, '.sw-whole', 70)
    expect(w.emitted('set')).toContainEqual(['weight', 70.3])
    await scrollWheel(w, '.sw-reps', 11)
    expect(w.emitted('set')).toContainEqual(['reps', 12])
  })

  it('nur Wdh.: kein Gewichtsrad', () => {
    const w = mount(SetWheels, { props: { reps: 12, showWeight: false, setKey: 'a' }, ...plugins(pinia) })
    expect(w.find('.sw-whole').exists()).toBe(false)
    expect(w.find('.sw-reps').exists()).toBe(true)
  })

  it('leeres Wdh.-Feld löst Vorbelegung aus, gefülltes nicht; Gewichtsfeld wird nie vorbelegt', () => {
    const empty = mount(SetWheels, { props: { reps: '', weight: 0, setKey: 'a' }, ...plugins(pinia) })
    expect(empty.emitted('prefill-reps')).toHaveLength(1)
    expect(empty.emitted('set')).toBeUndefined()
    const filled = mount(SetWheels, { props: { reps: 8, weight: 20, setKey: 'a' }, ...plugins(pinia) })
    expect(filled.emitted('prefill-reps')).toBeUndefined()
  })
})

describe('Vorbelegung leerer Wdh.', () => {
  it('Rad zeigt nach der Vorbelegung das Ziel (nicht 1), auch wenn sie knapp nach dem Einhängen eintrifft', async () => {
    const pinia = createPinia(); setActivePinia(pinia)
    const Parent = {
      components: { SetWheels },
      data: () => ({ reps: '' }),
      template: '<SetWheels :reps="reps" :show-weight="false" set-key="k" @prefill-reps="reps = 10" />'
    }
    const w = mount(Parent, plugins(pinia))
    await tick(500)
    const el = w.find('.sw-reps').element
    expect(w.find('.sw-reps .is-on').text()).toBe('10')
    expect(el.scrollTop).toBe(9 * 40)
  })
})

describe('Pause und Übergang: Drehräder statt Plus/Minus', () => {
  let pinia
  beforeEach(() => { pinia = createPinia(); setActivePinia(pinia); document.body.innerHTML = '' })

  it('Pause: Kraftsatz hat Räder, kein +/− für Wdh./Gewicht, ±15 s bleiben', async () => {
    useRestTimerStore().start({ seconds: 60 })
    const w = mount(RestTimerBar, { props: { nextSet: next('weight') }, ...plugins(pinia) })
    expect(inBody('.sets-wheels')).not.toBeNull()
    expect(document.body.querySelectorAll('.ro-adjust-btn')).toHaveLength(0)
    await scrollWheel(w, '.sw-reps', 11)
    expect(w.emitted('set-next')).toContainEqual(['reps', 12])
    await scrollWheel(w, '.sw-whole', 80)
    expect(w.emitted('set-next')).toContainEqual(['weight', 80.5])
    // Gegenfall: gedrehtes Wdh.-Rad ändert das Gewicht nicht und umgekehrt
    expect(w.emitted('set-next').filter(([f]) => f === 'reps')).toEqual([['reps', 12]])
  })

  it('Pause: Zeit-Satz behält nur die Zeit-Knöpfe, Wdh. in fester Zeit bekommt nur das Wdh.-Rad', () => {
    useRestTimerStore().start({ seconds: 60 })
    mount(RestTimerBar, { props: { nextSet: next('time', { durationSeconds: 60 }) }, ...plugins(pinia) })
    expect(inBody('.sets-wheels')).toBeNull()
    expect(document.body.querySelectorAll('.ro-adjust-btn')).toHaveLength(2)
    document.body.innerHTML = ''
    mount(RestTimerBar, { props: { nextSet: next('repsTime', { durationSeconds: 60 }) }, ...plugins(pinia) })
    expect(inBody('.sw-reps')).not.toBeNull()
    expect(inBody('.sw-whole')).toBeNull()
  })

  it('Pause: leeres Wdh.-Feld im nächsten Satz wird über adjust-next auf das Ziel gesetzt', () => {
    useRestTimerStore().start({ seconds: 60 })
    const w = mount(RestTimerBar, { props: { nextSet: next('weight', { reps: '' }) }, ...plugins(pinia) })
    expect(w.emitted('adjust-next')).toContainEqual(['reps', 1])
  })

  it('Übergang: Räder für den nächsten Satz, kein +/− für Wdh./Gewicht', async () => {
    useTransitionTimerStore().start(0)
    const w = mount(TransitionTimer, { props: { nextSet: next('weight') }, ...plugins(pinia) })
    expect(inBody('.sets-wheels')).not.toBeNull()
    expect(document.body.querySelectorAll('.tt-adjust-btn')).toHaveLength(0)
    await scrollWheel(w, '.sw-reps', 11)
    expect(w.emitted('set-next')).toContainEqual(['reps', 12])
  })
})
