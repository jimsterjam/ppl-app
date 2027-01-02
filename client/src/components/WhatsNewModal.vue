<template>
  <Teleport to="body">
    <div v-if="visible" class="wn-overlay" data-testid="whats-new" role="dialog" aria-modal="true" :aria-label="t('whatsNew.title')">
      <div class="wn-page">
        <!-- Seite 1: Neuerungen als Stichpunkte, unten „Weiter“ (kein Schließen-Kreuz, Jimmy 27.12.) -->
        <template v-if="step === 1">
          <h1 class="wn-title">{{ t('whatsNew.title') }}<span class="wn-dot">.</span></h1>
          <p class="wn-intro">{{ t('whatsNew.intro') }}</p>
          <ul class="wn-list">
            <li v-for="key in WHATS_NEW_ITEM_KEYS" :key="key" class="wn-item">
              <span class="wn-bullet" aria-hidden="true"></span>
              <span>
                <strong>{{ t(`whatsNew.items.${key}.title`) }}</strong>
                <span class="wn-item-text">{{ t(`whatsNew.items.${key}.text`) }}</span>
              </span>
            </li>
          </ul>
          <button v-if="proBlock" type="button" class="wn-cta" data-testid="whats-new-next" @click="step = 2">{{ t('whatsNew.next') }}</button>
          <button v-else type="button" class="wn-cta" data-testid="whats-new-done" @click="finish">{{ t('whatsNew.done') }}</button>
        </template>

        <!-- Seite 2: Pro mit Testphase und Abos; „Später“ führt zum Dashboard -->
        <section v-else class="wn-pro" data-testid="whats-new-pro">
          <h1 class="wn-title">{{ t('upgrade.title') }}<span class="wn-dot">.</span></h1>
          <p class="wn-pro-intro">{{ trialDays ? t('whatsNew.proIntroTrial', { days: trialDays }) : t('whatsNew.proIntro') }}</p>
          <ul class="wn-benefits">
            <li v-for="key in benefitKeys" :key="key">{{ t(`upgrade.features.${key}`, { n: WODS.length }) }}</li>
          </ul>
          <div v-if="offers.length" class="wn-plans" data-testid="whats-new-plans">
            <div v-for="offer in offers" :key="offer.cycle" class="wn-plan" :class="{ 'wn-plan--main': offer.cycle === 'yearly' }">
              <strong>{{ t(`upgrade.${offer.cycle}`) }}</strong>
              <span class="wn-plan-price">{{ offer.priceString }}</span>
              <span class="wn-plan-sub">{{ t(offer.cycle === 'yearly' ? 'upgrade.periodYear' : 'upgrade.periodMonth') }}</span>
            </div>
          </div>
          <p class="wn-legal">{{ t('whatsNew.proLegal') }}</p>
          <button type="button" class="wn-cta" data-testid="whats-new-cta" @click="showUpgrade = true">
            {{ trialDays ? t('upgrade.ctaTrial', { days: trialDays }) : t('proPromo.button') }}
          </button>
          <button type="button" class="wn-later" data-testid="whats-new-later" @click="finish">{{ t('whatsNew.later') }}</button>
        </section>
      </div>
    </div>
    <UpgradeModal v-if="visible && proBlock" :show="showUpgrade" @close="showUpgrade = false" @upgraded="onUpgraded" />
  </Teleport>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import UpgradeModal from '@/components/UpgradeModal.vue'
import { useScrollLock } from '@/composables/useScrollLock'
import { useProPromo } from '@/composables/useProPromo'
import { useAuthStore } from '@/stores/authStore'
import { useOnboardingStore } from '@/stores/onboardingStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { purchases } from '@/utils/purchases'
import { logger } from '@/utils/logger'
import { readPref, writePref } from '@/utils/userScopedStorage'
import { whatsNewDecision } from '@/utils/whatsNew'
import { WHATS_NEW_ID, WHATS_NEW_ITEM_KEYS, WHATS_NEW_PREF } from '@/config/whatsNew'
import { whatsNewOpen } from '@/utils/overlayGate'
import { WODS } from '@/data/wods'

const { t } = useI18n()
const route = useRoute()
const authStore = useAuthStore()
const onboardingStore = useOnboardingStore()
const subscriptionStore = useSubscriptionStore()
const promo = useProPromo()
const { lock, unlock } = useScrollLock()
onBeforeUnmount(unlock)

const benefitKeys = ['wods', 'planImport', 'workoutFromText', 'report', 'ai']
const visible = ref(false)
const showUpgrade = ref(false)
const proBlock = ref(false)
const step = ref(1)
const offers = ref([])
let checking = false

// Der Kaufdialog wählt zuerst das Jahresabo (erstes Angebot) vor: die Testphase muss zu diesem Angebot gehören
const trialDays = computed(() => offers.value[0]?.trialDays || null)

function decide() {
  return whatsNewDecision({
    authenticated: authStore.isAuthenticated,
    uid: authStore.uid,
    statusReady: onboardingStore.statusReady,
    statusKnown: onboardingStore.statusKnown,
    onboardingCompleted: onboardingStore.completed,
    seenId: readPref(WHATS_NEW_PREF, authStore.uid || ''),
    currentId: WHATS_NEW_ID,
    routeName: route.name
  })
}

// Höchstens 3 s auf den Serverstatus warten. Gibt true zurück, wenn der Status aktuell ist; sonst (Zeitüberschreitung,
// offline) bleibt der Pro-Block weg, damit ein Abonnent mit altem gespeicherten Stand kein Angebot sieht.
async function refreshPlan() {
  const before = subscriptionStore.serverConfirmationCount()
  try {
    // force: ein kurz zuvor gelesener Stand zählt nicht; checkSubscription gibt bei einem Netzwerkfehler den gespeicherten Stand zurück,
    // darum entscheidet der Zähler der Serverantworten, ob der Status wirklich frisch ist.
    await Promise.race([
      subscriptionStore.checkSubscription(null, { force: true }),
      new Promise((resolve) => setTimeout(resolve, 3000))
    ])
    return subscriptionStore.serverConfirmationCount() > before
  } catch (error) {
    logger.warn('[WhatsNew] Abo-Status nicht aktuell', error?.message)
    return false
  }
}

async function loadOffers(uid) {
  if (!purchases.isAvailable()) return
  try {
    const result = await purchases.loadPackages(uid)
    offers.value = [result.yearly, result.monthly].filter(Boolean)
  } catch (error) {
    logger.warn('[WhatsNew] Preise nicht geladen', error?.message)
  }
}

async function evaluate() {
  // Offenes Fenster, aber die App ist nicht mehr auf dem Dashboard (Wiederherstellung, externe Navigation): schließen
  if (visible.value && route.name !== 'dashboard') { close(); return }
  if (visible.value || checking) return
  const uid = authStore.uid || ''
  const decision = decide()
  if (decision === 'mark') { writePref(WHATS_NEW_PREF, WHATS_NEW_ID, uid); return }
  if (decision !== 'show') return
  checking = true
  try {
    const planFresh = await refreshPlan()
    // Während des Wartens kann sich Konto oder Seite geändert haben
    if (authStore.uid !== uid || decide() !== 'show') return
    proBlock.value = planFresh && promo.value
    if (proBlock.value) await loadOffers(uid)
    if (authStore.uid !== uid || decide() !== 'show') return
    writePref(WHATS_NEW_PREF, WHATS_NEW_ID, uid) // gleich beim Anzeigen: erscheint nie ein zweites Mal
    step.value = 1
    visible.value = true
  } finally {
    checking = false
  }
}
// Hat sich während der Prüfung Konto oder Seite geändert, einmal neu entscheiden (der Watcher war währenddessen gesperrt)
let rerun = false
async function evaluateAgain() {
  await evaluate()
  if (!visible.value && !checking && !rerun) { rerun = true; try { await evaluate() } finally { rerun = false } }
}

watch(
  () => [authStore.isAuthenticated, authStore.uid, onboardingStore.statusReady, onboardingStore.statusKnown, onboardingStore.completed, route.name],
  () => { evaluateAgain() },
  { immediate: true }
)

// Konto abgemeldet oder gewechselt: Seite schließen
watch(() => authStore.uid, () => { if (visible.value) close() })
watch(visible, (open) => { whatsNewOpen.value = open; if (open) lock(); else unlock() })
onBeforeUnmount(() => { whatsNewOpen.value = false })

function close() {
  visible.value = false
  showUpgrade.value = false
  offers.value = []
}
function finish() { close() }
function onUpgraded() { close() }
</script>

<style scoped>
.wn-overlay { position: fixed; inset: 0; z-index: 9000; background: var(--bg); color: var(--fg); overflow-y: auto; -webkit-overflow-scrolling: touch; display: flex; justify-content: center; }
.wn-page { position: relative; width: 100%; max-width: 560px; padding: calc(env(safe-area-inset-top, 0px) + 56px) 22px calc(env(safe-area-inset-bottom, 0px) + 32px); }
.wn-title { margin: 0; font-size: 2.6rem; line-height: 0.92; letter-spacing: -0.03em; }
.wn-dot { color: var(--accent); }
.wn-intro { margin: 12px 0 18px; color: var(--muted); font-size: 0.95rem; line-height: 1.4; }
.wn-list { list-style: none; margin: 0; padding: 0; }
.wn-item { display: flex; gap: 14px; padding: 12px 0; border-bottom: 1px solid var(--card-border); }
.wn-bullet { flex: 0 0 auto; width: 10px; height: 10px; border-radius: 50%; background: var(--accent); margin-top: 7px; }
.wn-item strong { display: block; font-size: 1rem; }
.wn-item-text { display: block; margin-top: 2px; color: var(--muted); font-size: 0.88rem; line-height: 1.4; }
.wn-pro-intro { margin: 8px 0 10px; color: var(--accent-text, var(--accent)); font-weight: 700; font-size: 0.95rem; }
.wn-benefits { list-style: none; margin: 0 0 14px; padding: 0; display: grid; gap: 6px; font-size: 0.9rem; }
.wn-benefits li::before { content: '✓ '; color: var(--accent); font-weight: 700; }
.wn-plans { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 12px; }
.wn-plan { display: grid; gap: 2px; padding: 12px; border-radius: 14px; border: 2px solid var(--card-border); font-size: 0.85rem; }
.wn-plan--main { border-color: var(--accent); }
.wn-plan-price { font-size: 1.4rem; font-weight: 800; }
.wn-plan-sub { color: var(--muted); font-size: 0.78rem; }
.wn-legal { margin: 0 0 14px; color: var(--muted); font-size: 0.78rem; line-height: 1.4; }
.wn-cta { width: 100%; min-height: 52px; border: none; border-radius: 14px; background: var(--accent); color: var(--accent-contrast, #111); font: inherit; font-weight: 800; font-size: 1rem; cursor: pointer; }
.wn-page > .wn-cta { margin-top: 24px; }
.wn-pro { margin: 0; padding: 0; border: none; background: transparent; }
.wn-later { display: block; width: 100%; min-height: 48px; margin-top: 6px; border: none; background: transparent; color: var(--muted); font: inherit; text-decoration: underline; cursor: pointer; }
</style>
