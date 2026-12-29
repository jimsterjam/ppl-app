<template>
  <Teleport to="body">
    <!-- Pflicht-Update: Vollbild, kein „Später“ (nur wenn der Server eine Mindestversion verlangt) -->
    <div v-if="mode === 'force'" class="un-force" data-testid="update-force" role="alertdialog" aria-modal="true" :aria-label="t('appUpdate.forceTitle')">
      <div class="un-force-page">
        <h1 class="un-force-title">{{ t('appUpdate.forceTitle') }}<span class="un-dot">.</span></h1>
        <p class="un-text">{{ t('appUpdate.forceText') }}</p>
        <a class="un-cta" :href="APP_STORE_URL" data-testid="update-force-store">{{ t('appUpdate.button') }}</a>
      </div>
    </div>

    <!-- Hinweis: zentriertes Fenster, „Später“ blendet ihn für diese Version aus -->
    <div v-else-if="mode === 'optional'" class="un-overlay" data-testid="update-notice" role="presentation">
      <div class="un-dialog" role="dialog" aria-modal="true" :aria-label="t('appUpdate.title')">
        <h2 class="un-title">{{ t('appUpdate.title') }}<span class="un-dot">.</span></h2>
        <p class="un-text">{{ t('appUpdate.text') }}</p>
        <a class="un-cta" :href="APP_STORE_URL" data-testid="update-store">{{ t('appUpdate.button') }}</a>
        <button type="button" class="un-later" data-testid="update-later" @click="later">{{ t('appUpdate.later') }}</button>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { App as CapacitorApp } from '@capacitor/app'
import { useScrollLock } from '@/composables/useScrollLock'
import { useAuthStore } from '@/stores/authStore'
import { useOnboardingStore } from '@/stores/onboardingStore'
import { fetchAppUpdateInfo } from '@/api/appUpdate'
import { readPref, writePref } from '@/utils/userScopedStorage'
import { logger } from '@/utils/logger'
import { APP_STORE_URL, UPDATE_DISMISS_PREF, encodeDismissal, updateDecision } from '@/utils/appUpdate'
import { WHATS_NEW_ID, WHATS_NEW_PREF } from '@/config/whatsNew'

const { t } = useI18n()
const route = useRoute()
const authStore = useAuthStore()
const onboardingStore = useOnboardingStore()
const { lock, unlock } = useScrollLock()
onBeforeUnmount(() => { if (locked) { locked = false; unlock() } })

const CHECK_EVERY_MS = 60 * 60 * 1000
const installed = ref('')
const info = ref({ latestVersion: null, minVersion: null })
const tick = ref(0) // macht die gespeicherte Auswahl („Später“) reaktiv
let lastCheck = 0
let listener = null

const mode = computed(() => {
  void tick.value
  const uid = authStore.uid || ''
  const settled = onboardingStore.statusReady && onboardingStore.completed &&
    readPref(WHATS_NEW_PREF, uid) === WHATS_NEW_ID
  const result = updateDecision({
    installed: installed.value,
    latest: info.value.latestVersion,
    min: info.value.minVersion,
    dismissedRaw: uid ? readPref(UPDATE_DISMISS_PREF, uid) : '',
    nowMs: Date.now(),
    authenticated: authStore.isAuthenticated && !!uid,
    routeName: route.name,
    settled
  })
  return result === 'force' || result === 'optional' ? result : ''
})

let locked = false
watch(mode, (value) => {
  if (value && !locked) { locked = true; lock() }
  else if (!value && locked) { locked = false; unlock() }
}, { immediate: true })

async function check() {
  if (!installed.value) return
  lastCheck = Date.now()
  try {
    info.value = await fetchAppUpdateInfo()
  } catch (error) {
    // Offline oder Serverfehler: kein Hinweis, nie ein Zwang. Beim nächsten Start/Zurückkehren neu versuchen.
    lastCheck = 0
    logger.warn('[AppUpdate] Prüfung nicht möglich', error?.message)
  }
}

function later() {
  const uid = authStore.uid || ''
  if (uid && info.value.latestVersion) writePref(UPDATE_DISMISS_PREF, encodeDismissal(info.value.latestVersion, Date.now()), uid)
  tick.value += 1
}

onMounted(async () => {
  try {
    const app = await CapacitorApp.getInfo()
    installed.value = String(app?.version || '')
  } catch {
    return // Browser/Entwicklung: keine installierte Version, kein Hinweis
  }
  await check()
  try {
    listener = await CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive && Date.now() - lastCheck > CHECK_EVERY_MS) check()
    })
  } catch { /* Web: nicht nötig */ }
})
onBeforeUnmount(() => { try { listener?.remove?.() } catch {} })
</script>

<style scoped>
.un-overlay { position: fixed; inset: 0; z-index: 8900; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(0, 0, 0, 0.72); }
.un-dialog { width: 100%; max-width: 420px; padding: 22px; border-radius: 22px; border: 1px solid var(--card-border); background: var(--card-bg, var(--bg)); color: var(--fg); }
.un-title { margin: 0; font-size: 1.9rem; line-height: 0.95; letter-spacing: -0.03em; }
.un-dot { color: var(--accent); }
.un-text { margin: 12px 0 18px; color: var(--muted); font-size: 0.95rem; line-height: 1.4; }
.un-cta { display: flex; align-items: center; justify-content: center; min-height: 52px; border-radius: 14px; background: var(--accent); color: var(--accent-contrast, #111); font-weight: 800; font-size: 1rem; text-align: center; text-decoration: none; }
.un-later { display: block; width: 100%; min-height: 48px; margin-top: 6px; border: none; background: transparent; color: var(--muted); font: inherit; text-decoration: underline; cursor: pointer; }
.un-force { position: fixed; inset: 0; z-index: 9500; display: flex; justify-content: center; background: var(--bg); color: var(--fg); overflow-y: auto; }
.un-force-page { width: 100%; max-width: 560px; display: flex; flex-direction: column; justify-content: center; padding: calc(env(safe-area-inset-top, 0px) + 32px) 22px calc(env(safe-area-inset-bottom, 0px) + 32px); }
.un-force-title { margin: 0; font-size: 2.8rem; line-height: 0.92; letter-spacing: -0.03em; }
.un-force-page .un-text { margin: 16px 0 26px; font-size: 1.05rem; }
</style>
