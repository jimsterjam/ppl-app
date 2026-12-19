<template>
  <Teleport to="body">
    <div v-if="show" class="upgrade-modal-overlay" data-testid="upgrade-modal" @click.self="close">
      <div class="upgrade-modal" role="dialog" aria-modal="true" :aria-label="t('upgrade.title')">
        <div class="modal-header">
          <h2>{{ t('upgrade.title') }}</h2>
          <button type="button" class="close-btn" :aria-label="t('common.close')" @click="close">×</button>
        </div>

        <div class="modal-content">
          <p class="intro">{{ t('upgrade.intro') }}</p>
          <ul class="benefits">
            <li v-for="key in benefitKeys" :key="key">{{ t(`upgrade.features.${key}`, { n: WODS.length }) }}</li>
          </ul>

          <p v-if="!purchasesAvailable" class="notice" data-testid="upgrade-unavailable">{{ t('upgrade.unavailable') }}</p>
          <p v-else-if="loading" class="notice">{{ t('upgrade.loading') }}</p>
          <div v-else-if="loadFailed || !offers.length" class="notice" data-testid="upgrade-load-error">
            <p>{{ t('upgrade.loadError') }}</p>
            <button type="button" class="link-btn" @click="loadOffers">{{ t('upgrade.retry') }}</button>
          </div>

          <template v-else>
            <div class="plans" role="radiogroup">
              <button
                v-for="offer in offers"
                :key="offer.cycle"
                type="button"
                role="radio"
                :aria-checked="selected?.cycle === offer.cycle"
                class="plan"
                :class="{ selected: selected?.cycle === offer.cycle }"
                :data-testid="`upgrade-plan-${offer.cycle}`"
                @click="selectedCycle = offer.cycle"
              >
                <span class="plan-main">
                  <strong>{{ t(`upgrade.${offer.cycle}`) }}</strong>
                  <span class="plan-sub">{{ planSubline(offer) }}</span>
                  <span v-if="saveBadge(offer)" class="badge">{{ saveBadge(offer) }}</span>
                </span>
                <!-- Apple (Richtlinie 3.1.2): Der tatsächlich abgebuchte Betrag steht am deutlichsten; der Monatspreis des Jahresabos nur klein darunter. -->
                <span class="plan-price">
                  <strong>{{ offer.priceString }}</strong>
                  <span class="plan-sub">{{ periodLabel(offer) }}</span>
                  <span v-if="offer.cycle === 'yearly'" class="plan-sub" data-testid="upgrade-per-month">{{ t('upgrade.equalsPerMonth', { price: formatPerMonth(offer) }) }}</span>
                </span>
              </button>
            </div>

            <button type="button" class="cta" :disabled="busy" data-testid="upgrade-cta" @click="buy">
              {{ ctaLabel }}
            </button>
            <p class="legal" data-testid="upgrade-legal">{{ legalText }}</p>
          </template>

          <p class="links">
            <button v-if="purchasesAvailable" type="button" class="link-btn" :disabled="busy" data-testid="upgrade-restore" @click="restore">{{ t('upgrade.restore') }}</button>
            <a class="link-btn" :href="TERMS_OF_USE_URL" target="_blank" rel="noopener">{{ t('upgrade.terms') }}</a>
            <button type="button" class="link-btn" @click="openPrivacy">{{ t('upgrade.privacy') }}</button>
          </p>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { useToastStore } from '@/stores/toastStore'
import { logger } from '@/utils/logger'
import { useScrollLock } from '@/composables/useScrollLock'
import { purchases } from '@/utils/purchases'
import { getActiveUid } from '@/utils/userScopedStorage'
import { TERMS_OF_USE_URL } from '@/config/purchases'
import { WODS } from '@/data/wods'

const props = defineProps({
  show: Boolean,
  // Nur noch aus Kompatibilität mit den Aufrufern: Es gibt keine Workout-/Übungs-Limits mehr.
  limitType: { type: String, default: 'general' }
})
const emit = defineEmits(['close', 'continue-free', 'upgraded'])

const { lock: lockBodyScroll, unlock: unlockBodyScroll } = useScrollLock()
onBeforeUnmount(unlockBodyScroll)

const { t, locale } = useI18n()
const router = useRouter()
const subscriptionStore = useSubscriptionStore()
const toast = useToastStore()

const benefitKeys = ['wods', 'planImport', 'workoutFromText', 'report', 'ai']
const purchasesAvailable = purchases.isAvailable()
const loading = ref(false)
const loadFailed = ref(false)
const packages = ref({ monthly: null, yearly: null })
const selectedCycle = ref('yearly')
const busy = ref(false)
const busyKind = ref('')

// Jährlich zuerst und vorgewählt (Mockup 11.12.), Monatlich darunter.
const offers = computed(() => [packages.value.yearly, packages.value.monthly].filter(Boolean))
const selected = computed(() => offers.value.find((offer) => offer.cycle === selectedCycle.value) || offers.value[0] || null)

function periodLabel(offer) {
  return t(offer.cycle === 'yearly' ? 'upgrade.periodYear' : 'upgrade.periodMonth')
}
function formatPerMonth(offer) {
  const value = offer.price / 12
  try {
    return new Intl.NumberFormat(locale.value, { style: 'currency', currency: offer.currencyCode || 'EUR' }).format(value)
  } catch {
    return offer.priceString
  }
}
function planSubline(offer) {
  const params = { price: offer.priceString, period: periodLabel(offer), days: offer.trialDays }
  return offer.trialDays ? t('upgrade.trialThen', params) : t('upgrade.priceOnly', params)
}
function saveBadge(offer) {
  const monthly = packages.value.monthly
  if (offer.cycle !== 'yearly' || !monthly?.price) return ''
  const percent = Math.round((1 - offer.price / (monthly.price * 12)) * 100)
  return percent > 0 ? t('upgrade.save', { percent }) : ''
}

const ctaLabel = computed(() => {
  if (busyKind.value === 'activating') return t('upgrade.activating')
  if (busy.value) return t('upgrade.processing')
  return selected.value?.trialDays ? t('upgrade.ctaTrial', { days: selected.value.trialDays }) : t('upgrade.ctaBuy')
})
const legalText = computed(() => {
  const offer = selected.value
  if (!offer) return ''
  const params = { price: offer.priceString, period: periodLabel(offer) }
  if (!offer.trialDays) return t('upgrade.legalNoTrial', params)
  const end = new Date(Date.now() + offer.trialDays * 24 * 60 * 60 * 1000)
  return t('upgrade.legalTrial', { ...params, date: end.toLocaleDateString(locale.value, { day: 'numeric', month: 'long' }) })
})

let loadEpoch = 0
async function loadOffers() {
  const epoch = ++loadEpoch
  loading.value = true
  loadFailed.value = false
  try {
    const result = await purchases.loadPackages(getActiveUid())
    if (epoch !== loadEpoch) return
    packages.value = result
  } catch (error) {
    if (epoch !== loadEpoch) return
    logger.warn('[UpgradeModal] Preise konnten nicht geladen werden', error?.message)
    loadFailed.value = true
  } finally {
    if (epoch === loadEpoch) loading.value = false
  }
}

watch(() => props.show, (open) => {
  if (open) {
    lockBodyScroll()
    if (purchasesAvailable) loadOffers()
  } else {
    unlockBodyScroll()
  }
}, { immediate: true })

function close() {
  // Während Apple den Kauf verarbeitet, bleibt das Fenster offen (sonst sieht man das Ergebnis nicht).
  if (busy.value) return
  emit('close')
}

async function finish(status, doneKey) {
  if (status === 'active') {
    toast.success(t(doneKey))
    emit('upgraded')
    emit('close')
  } else if (status === 'pending') {
    toast.info(t('upgrade.pending'))
    emit('upgraded')
    emit('close')
  }
}

async function buy() {
  if (busy.value || !selected.value) return
  busy.value = true
  busyKind.value = 'purchasing'
  try {
    // Sobald Apple bezahlt hat, wartet die App auf die Freischaltung durch den Server.
    const started = subscriptionStore.purchasePro(selected.value)
    const timer = setTimeout(() => { busyKind.value = 'activating' }, 4000)
    let result
    try { result = await started } finally { clearTimeout(timer) }
    await finish(result.status, 'upgrade.success')
  } catch (error) {
    logger.error('[UpgradeModal] Kauf fehlgeschlagen', error?.message)
    toast.error(t('upgrade.purchaseError'))
  } finally {
    busy.value = false
    busyKind.value = ''
  }
}

async function restore() {
  if (busy.value) return
  busy.value = true
  try {
    const result = await subscriptionStore.restorePro()
    if (result.status === 'active') await finish('active', 'upgrade.restoreDone')
    else toast.info(t(result.status === 'pending' ? 'upgrade.restorePending' : 'upgrade.restoreNone'))
  } catch (error) {
    logger.error('[UpgradeModal] Wiederherstellen fehlgeschlagen', error?.message)
    toast.error(t('upgrade.restoreError'))
  } finally {
    busy.value = false
  }
}

function openPrivacy() {
  if (busy.value) return
  emit('close')
  router.push('/privacy')
}
</script>

<style scoped>
.upgrade-modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 10000;
  padding: 20px;
}

.upgrade-modal {
  /* War var(--bg-primary)/var(--border-color) - beide Variablen existieren im Design-System
     nicht (siehe style.css: --surface/--card-border), color-mix() mit einer undefinierten
     Variable ist ungültig und die gesamte Deklaration wurde ignoriert - Hintergrund/Rahmen
     kamen dadurch nie zur Anwendung. */
  background: color-mix(in srgb, var(--surface) 85%, transparent);
  backdrop-filter: blur(20px) saturate(180%);
  border-radius: 24px;
  border: 1px solid var(--card-border);
  max-width: 500px;
  width: 100%;
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 25px 50px rgba(0, 0, 0, 0.25);
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 24px 24px 16px;
  border-bottom: 1px solid var(--card-border);
}

.modal-header h2 {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 700;
  background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}

.close-btn {
  background: none;
  border: none;
  font-size: 1.5rem;
  color: var(--muted);
  cursor: pointer;
  padding: 4px;
  border-radius: 50%;
  transition: background-color 0.2s;
}

.close-btn:hover {
  background: color-mix(in srgb, var(--surface-strong) 50%, transparent);
}

.modal-content {
  padding: 24px;
}

.intro { margin: 0 0 10px; color: var(--muted); font-size: 0.95rem; }
.benefits { list-style: none; margin: 0 0 16px; padding: 12px 14px; display: grid; gap: 8px; border-radius: 14px; background: var(--card-soft, var(--surface)); border: 1px solid var(--card-border); font-size: 0.9rem; }
.benefits li::before { content: '✓ '; color: var(--accent); font-weight: 700; }
.notice { margin: 0 0 14px; color: var(--muted); font-size: 0.9rem; }
.plans { display: grid; gap: 10px; margin-bottom: 14px; }
.plan { display: flex; justify-content: space-between; align-items: center; gap: 12px; text-align: left; width: 100%; min-height: 56px; padding: 12px 14px; border-radius: 14px; border: 2px solid var(--card-border); background: var(--card-soft, var(--surface)); color: var(--fg); font: inherit; cursor: pointer; }
.plan.selected { border-color: var(--accent); }
.plan-main, .plan-price { display: grid; gap: 3px; }
.plan-price { text-align: right; font-size: 1.15rem; }
.plan-sub { color: var(--muted); font-size: 0.78rem; font-weight: 400; }
.badge { justify-self: start; background: var(--accent); color: var(--accent-contrast, #111); border-radius: 8px; font-size: 0.7rem; font-weight: 700; padding: 2px 7px; }
.cta { width: 100%; min-height: 52px; border: 0; border-radius: 14px; background: var(--accent); color: var(--accent-contrast, #111); font: inherit; font-weight: 700; font-size: 1rem; cursor: pointer; }
.cta:disabled { opacity: 0.6; cursor: default; }
.legal { margin: 10px 0 0; color: var(--muted); font-size: 0.72rem; line-height: 1.45; text-align: center; }
.links { display: flex; flex-wrap: wrap; justify-content: center; gap: 4px 14px; margin: 14px 0 0; }
.link-btn { background: none; border: 0; padding: 8px 0; min-height: 44px; color: var(--muted); font: inherit; font-size: 0.78rem; text-decoration: underline; cursor: pointer; display: inline-flex; align-items: center; }
</style>
