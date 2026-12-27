<template>
  <div class="wod-today-view">
    <HeaderBar :title="t('wod.todayPage.title')" />

    <div class="content">
      <button type="button" class="back-btn" @click="router.push({ name: 'dashboard' })">
        <span aria-hidden="true">←</span> {{ t('common.back') }}
      </button>

      <template v-if="wod">
        <!-- Anderes Workout auswählen: öffnet die Liste; gesperrt, solange ein Timer läuft oder sein Ergebnis noch offen ist (sonst verschwände das Workout) -->
        <button type="button" class="pick-btn" :disabled="blocked" data-testid="wod-pick" @click="router.push({ name: 'wod-list' })">
          <span class="pick-label">{{ t('wod.todayPage.pick') }}</span>
          <span v-if="!fullAccess" class="pick-lock"><Lock :size="13" aria-hidden="true" /> {{ t('wod.list.proCount', { n: lockedCount }) }}</span>
          <ChevronRight class="chev" aria-hidden="true" />
        </button>
        <!-- Pro früh sichtbar (Jimmy 27.12.): schon vor dem Tippen auf „Anderes Workout auswählen“ -->
        <p v-if="!fullAccess && proPurchaseEnabled" class="pro-hint" data-testid="wod-today-pro-hint">
          <strong>{{ t('wod.todayPage.proHint', { n: lockedCount }) }}</strong>
          <button type="button" class="link-btn" data-testid="wod-today-pro-hint-btn" @click="showUpgradeHint = true">{{ t('wod.list.proCardButton') }}</button>
        </p>
        <p v-if="blocked" class="hint" data-testid="wod-pick-blocked">{{ t('wod.todayPage.blocked') }}</p>
        <p v-else-if="picked" class="hint" data-testid="wod-picked">
          {{ t('wod.todayPage.picked') }}
          <button type="button" class="link-btn" data-testid="wod-pick-back" @click="todayStore.back()">{{ t('wod.todayPage.back') }}</button>
        </p>

        <h2 class="wod-title" data-testid="wod-today-name">{{ name }}</h2>
        <section class="card" :aria-label="name">
          <WodWorkoutPanel ref="panel" :wod-id="wod.id" @dismiss="onDismiss" />
        </section>
        <button v-if="!timerShown || timer.status === 'done'" type="button" class="save-btn" data-testid="wod-today-save" @click="panel?.save()">{{ t('wod.save') }}</button>
      </template>
    </div>

    <!-- Nach dem Speichern des freien Workouts (nur Free-Konten): derselbe Pro-Hinweis wie in der Liste, nie währenddessen -->
    <AppModal
      v-model="showAfterFree"
      :title="t('wod.afterFree.title', { total: WODS.length })"
      :message="t('wod.list.proPitch', { n: WODS.length - FREE_WODS.length })"
      :confirm-text="proPurchaseEnabled ? t('wod.list.proCardButton') : t('wod.list.proSoon')"
      :confirm-disabled="!proPurchaseEnabled"
      :cancel-text="t('wod.afterFree.later')"
      type="info"
      modal-class="wod-after-free-modal"
      @confirm="goPro"
    />
    <!-- Eigenes Fenster für den Hinweis oben: Schließen lässt die Seite stehen (das andere führt danach zum Dashboard) -->
    <UpgradeModal v-if="proPurchaseEnabled" :show="showUpgradeHint" @close="showUpgradeHint = false" @upgraded="showUpgradeHint = false" />
    <UpgradeModal v-if="proPurchaseEnabled" :show="showUpgrade" @close="leave" @upgraded="leave" />
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ChevronRight, Lock } from 'lucide-vue-next'
import AppModal from '@/components/AppModal.vue'
import HeaderBar from '@/components/HeaderBar.vue'
import UpgradeModal from '@/components/UpgradeModal.vue'
import { usePurchaseEnabled } from '@/composables/usePurchaseEnabled'
import WodWorkoutPanel from '@/components/WodWorkoutPanel.vue'
import { useTodayWod } from '@/composables/useTodayWod'
import { useWodAccess } from '@/composables/useWodAccess'
import { WODS, FREE_WODS, isFreeWod } from '@/data/wods'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { wodDisplayName } from '@/utils/wodDisplay'
import { useWodTodayStore } from '@/stores/wodTodayStore'

const proPurchaseEnabled = usePurchaseEnabled()

const { t } = useI18n()
const router = useRouter()
const { access, fullAccess } = useWodAccess()
const timer = useWodTimerStore()
const todayStore = useWodTodayStore()
const { wod, today, timerShown } = useTodayWod()
const panel = ref(null)
const lockedCount = WODS.length - FREE_WODS.length

const name = computed(() => (wod.value ? wodDisplayName(wod.value, t) : ''))
const blocked = computed(() => timer.status !== 'idle')
// Hinweis nur, wenn die Auswahl auch gilt (ein Pro-Workout bei einem Konto ohne Pro wird ignoriert)
const picked = computed(() => !timerShown.value && !!wod.value && todayStore.pickedFor(today.value) === wod.value.id)

watch(access, (state) => { if (state !== 'enabled') router.replace({ name: 'dashboard' }) }, { immediate: true })

// Gespeichert oder Konto gewechselt: zurück zum Dashboard. Der Start des Timers (Großansicht) und der Link „Meine Workouts“ lassen die Seite stehen bzw. wechseln selbst.
// Ausnahme: Ein Free-Konto hat gerade das freie Workout gespeichert – dann erst der Pro-Hinweis, danach Dashboard.
const showAfterFree = ref(false)
const showUpgrade = ref(false)
const showUpgradeHint = ref(false)
let leaving = false
function leave() {
  if (leaving) return
  leaving = true
  router.replace({ name: 'dashboard' })
}
function onDismiss(reason) {
  if (reason === 'saved' && !fullAccess.value && wod.value && isFreeWod(wod.value.id)) { showAfterFree.value = true; return }
  if (reason === 'saved' || reason === 'account') leave()
}
// Hinweis geschlossen („Später“, ✕, Tippen daneben): weiter zum Dashboard – außer die Kaufseite übernimmt
watch(showAfterFree, (open) => { if (!open && !showUpgrade.value) leave() })
function goPro() {
  if (proPurchaseEnabled.value) showUpgrade.value = true
}
</script>

<style scoped>
.wod-today-view { min-height: 100vh; background: var(--bg); color: var(--fg); padding-bottom: 70px; }
.content { padding: 20px; padding-bottom: 90px; max-width: 920px; margin: 0 auto; display: grid; gap: 12px; }
.back-btn { justify-self: start; display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 6px 14px; border-radius: 999px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); font: inherit; font-weight: 600; cursor: pointer; }
.pick-btn { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 8px 12px; border-radius: var(--card-radius); border: 1px solid var(--card-border); background: var(--card-bg); color: var(--fg); font: inherit; text-align: left; cursor: pointer; }
.pick-btn:disabled { opacity: 0.45; cursor: default; }
.pick-label { flex: 1 1 auto; min-width: 0; font-weight: 700; font-size: 0.92rem; }
.pick-lock { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 4px; padding: 4px 9px; border-radius: 999px; border: 1px solid var(--card-border); font-size: 0.72rem; font-weight: 700; color: var(--muted); }
.chev { flex: 0 0 auto; width: 22px; height: 22px; color: var(--muted); }
.wod-title { margin: 4px 2px 0; font-size: 1.3rem; line-height: 1.25; overflow-wrap: anywhere; }
.hint { margin: 0; font-size: 0.8rem; color: var(--muted); line-height: 1.4; }
.pro-hint { margin: 0; padding: 10px 12px; border-radius: var(--card-radius); border: 1px solid var(--card-border); font-size: 0.85rem; line-height: 1.4; color: var(--muted); }
.pro-hint strong { color: var(--fg); margin-right: 6px; }
.pro-hint .link-btn { color: var(--accent-text, var(--accent)); min-height: 32px; }
.link-btn { min-height: 44px; padding: 0 6px; border: none; background: transparent; color: var(--muted); font: inherit; font-weight: 600; text-decoration: underline; cursor: pointer; }
.save-btn { min-height: 48px; padding: 0 18px; border-radius: 12px; border: none; background: var(--accent); color: var(--accent-contrast, #000); font: inherit; font-weight: 700; cursor: pointer; }
</style>
