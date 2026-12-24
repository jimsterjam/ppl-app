// Echte iOS-Tab-Leiste - Brücke zum eigenen Swift-Plugin NativeTabBar
// (client/ios/App/App/NativeTabBarPlugin.swift, registriert in MainViewController.swift).
//
// Warum: Der Liquid-Glass-Effekt (iOS 26) mit greifbarem, ziehbarem Auswahlkreis kommt nur von einer echten UITabBar,
// ein CSS-Nachbau fühlt sich anders an (Jim 24.12.). Web und Android behalten die Vue-Leiste (BottomNav.vue).
//
// Ist das Plugin nicht da (Browser, Android, alter iOS-Build ohne Plugin) oder schlägt ein Aufruf fehl, bleibt
// nativeTabBarReady auf false, und BottomNav.vue zeigt weiter die Vue-Leiste. Alle Aufrufe fangen Fehler ab.
//
// Das Plugin-Objekt wird nie aus einer async-Funktion zurückgegeben (iOS-Proxy, siehe utils/capacitorPlugin.js).
import { ref } from 'vue'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { logDiagnostic } from '@/utils/diagnosticsLog'

const NativeTabBar = registerPlugin('NativeTabBar')

/** true, sobald das Plugin geprüft ist und die native Leiste die Vue-Leiste ersetzt. */
export const nativeTabBarReady = ref(false)

// null = noch nicht geprüft
let probed = null
let probing = null
let selectListener = null
let listenerPromise = null
let barHidden = false

// Alle gerade eingehängten BottomNav-Instanzen (auf der Builder-Seite gibt es zwei). Die zuletzt eingehängte bekommt
// die Auswahl; die native Leiste gibt es nur einmal und wird erst entfernt, wenn keine Instanz mehr da ist.
const consumers = []

function isIos() {
  try { return Capacitor.getPlatform() === 'ios' } catch { return false }
}

function setClearance(value) {
  if (typeof document === 'undefined') return
  const px = Number.isFinite(value) && value > 0 ? Math.round(value) : 0
  if (px > 0) document.documentElement.style.setProperty('--native-tab-bar-clearance', `${px}px`)
  else document.documentElement.style.removeProperty('--native-tab-bar-clearance')
}

function fallBackToWebBar(reason, error) {
  logDiagnostic('native-tab-bar-failed', { reason, message: String(error?.message || error || '') })
  nativeTabBarReady.value = false
  // Nicht noch einmal versuchen: sonst schaltet ein späterer BottomNav-Start wieder auf die defekte Leiste um.
  probed = false
  setClearance(0)
  try {
    Promise.resolve(NativeTabBar.remove()).catch(() => {})
  } catch {
    // Plugin weg: nichts zu entfernen
  }
}

/** Einmal aufrufen (BottomNav.vue beim Einhängen); danach zeigt nativeTabBarReady die Antwort. */
export function probeNativeTabBar() {
  if (probed !== null) return Promise.resolve(probed)
  if (probing) return probing
  if (!isIos()) {
    probed = false
    return Promise.resolve(false)
  }
  // Aufruf in ein Promise packen: fehlt das Plugin, kann der Aufruf auch sofort werfen statt abzulehnen
  probing = new Promise((resolve) => resolve(NativeTabBar.isAvailable()))
    .then((result) => result?.available === true)
    .catch(() => false)
    .then((ok) => {
      probed = ok
      probing = null
      logDiagnostic('native-tab-bar', { available: ok })
      return ok
    })
  return probing
}

// Gibt true zurück, wenn der Listener steht. Läufe überlappen (Builder-Seite hat zwei BottomNav), daher das Promise merken,
// sonst entstünden zwei Listener und jede Auswahl käme doppelt an.
function ensureSelectListener() {
  if (selectListener) return Promise.resolve(true)
  if (listenerPromise) return listenerPromise
  listenerPromise = Promise.resolve()
    .then(() => NativeTabBar.addListener('tabSelected', (event) => {
      const id = String(event?.id || '')
      const target = consumers[consumers.length - 1]
      if (id && target) target.onSelect(id)
    }))
    .then((handle) => {
      selectListener = handle || {}
      return true
    })
    .catch((error) => {
      fallBackToWebBar('listener', error)
      return false
    })
    .finally(() => { listenerPromise = null })
  return listenerPromise
}

/**
 * BottomNav-Instanz anmelden. Gibt die Abmeldefunktion zurück.
 * @param {(id: string) => void} onSelect wird mit der Tab-Kennung aufgerufen, wenn der Nutzer in der nativen Leiste wählt
 */
export function registerNativeTabBarConsumer(onSelect) {
  const entry = { onSelect }
  consumers.push(entry)
  return () => {
    const index = consumers.indexOf(entry)
    if (index !== -1) consumers.splice(index, 1)
    if (consumers.length === 0) removeNativeTabBar()
  }
}

/**
 * Tabs und Auswahl setzen (idempotent).
 * @param {{ tabs: {id: string, title: string, symbol: string}[], selected: string|null }} state
 */
export async function setNativeTabBarTabs(state) {
  if (!nativeTabBarReady.value) return
  try {
    // Ohne Listener keine native Leiste: Taps kämen nie an, und die Vue-Leiste ist schon wieder da.
    if (!(await ensureSelectListener())) return
    if (!nativeTabBarReady.value) return
    const result = await NativeTabBar.setTabs({ tabs: state.tabs, selected: state.selected ?? null })
    // Ausgeblendete Leiste (Fenster, Vollbild) schiebt nichts hoch
    setClearance(barHidden ? 0 : result?.clearance)
  } catch (error) {
    fallBackToWebBar('setTabs', error)
  }
}

export async function setNativeTabBarSelected(id) {
  if (!nativeTabBarReady.value || !id) return
  try {
    await NativeTabBar.setSelected({ id })
  } catch (error) {
    fallBackToWebBar('setSelected', error)
  }
}

export async function setNativeTabBarHidden(hidden) {
  if (!nativeTabBarReady.value) return
  try {
    barHidden = hidden === true
    if (barHidden) setClearance(0)
    await NativeTabBar.setHidden({ hidden: barHidden })
  } catch (error) {
    fallBackToWebBar('setHidden', error)
  }
}

export async function setNativeTabBarStyle(style) {
  if (!nativeTabBarReady.value) return
  try {
    await NativeTabBar.setStyle({ dark: style.dark, tint: style.tint })
  } catch (error) {
    fallBackToWebBar('setStyle', error)
  }
}

/** Leiste entfernen (letzte BottomNav-Instanz ausgehängt, z.B. Abmeldung). */
export function removeNativeTabBar() {
  setClearance(0)
  if (probed !== true) return
  try {
    Promise.resolve(NativeTabBar.remove()).catch(() => {})
  } catch {
    // Plugin weg: nichts zu entfernen
  }
}

/** Nur für Tests: Zustand zurücksetzen. */
export function __resetNativeTabBarForTests() {
  probed = null
  probing = null
  selectListener = null
  listenerPromise = null
  barHidden = false
  consumers.length = 0
  nativeTabBarReady.value = false
  setClearance(0)
}

/**
 * Tab-Liste für das Plugin. Reihenfolge und Auswahl kommen aus BottomNav.vue; hier nur die Zuordnung zu SF-Symbolen.
 * Ein unbekanntes Symbol zeigt das Plugin als Kreis, die Leiste bleibt benutzbar.
 */
const WORKOUT_TAB_KEY = '__workout__'
const WORKOUT_TAB_COLOR = '#34C759'

export const NATIVE_TAB_SYMBOLS = {
  '/dashboard': 'house',
  '/stats': 'chart.bar',
  '/exercises': 'dumbbell',
  '/faqs': 'questionmark.circle',
  '/settings': 'gearshape',
  __workout__: 'timer'
}

/**
 * @param {{ key: string, label: string }[]} items Einträge in Anzeigereihenfolge (key = Pfad bzw. Workout-Schlüssel)
 * @param {string|null} selectedKey
 */
export function buildNativeTabsState(items, selectedKey) {
  const tabs = items.map((item) => ({
    id: item.key,
    title: item.label,
    symbol: NATIVE_TAB_SYMBOLS[item.key] || 'circle',
    // Fest grün (Absprache Jim 24.12.): zeigt, dass ein Workout läuft, auch wenn ein anderer Tab gewählt ist
    ...(item.key === WORKOUT_TAB_KEY ? { color: WORKOUT_TAB_COLOR } : {})
  }))
  const selected = tabs.some((tab) => tab.id === selectedKey) ? selectedKey : (tabs[0]?.id ?? null)
  return { tabs, selected }
}

/** Soll die native Leiste weg? Fenster offen oder Vollbild-Timer (die Vue-Leiste wird dort ebenfalls verdeckt bzw. ausgeblendet). */
export function shouldHideNativeTabBar({ scrollLocked, landscapeFullscreen }) {
  return scrollLocked === true || landscapeFullscreen === true
}

/** Akzentfarbe als vom Browser aufgelöster Wert (rgb()/color(srgb ...)), oder null. */
export function resolveTintColor(cssColor) {
  if (typeof document === 'undefined' || !document.body) return null
  const probe = document.createElement('span')
  probe.style.color = cssColor
  probe.style.display = 'none'
  document.body.appendChild(probe)
  const value = window.getComputedStyle(probe).color
  probe.remove()
  return value || null
}
