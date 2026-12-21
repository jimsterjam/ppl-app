<template>
  <div class="wods-view">
    <HeaderBar :title="t('wod.list.title')" />

    <div class="content">
      <button type="button" class="back-btn" @click="router.push({ name: 'wod-today' })">
        <span aria-hidden="true">←</span> {{ t('common.back') }}
      </button>

      <p class="muted" data-testid="wod-list-summary">{{ fullAccess ? t('wod.list.summaryAll', { n: WODS.length }) : t('wod.list.summaryFree', { total: WODS.length, free: FREE_WODS.length, pro: WODS.length - FREE_WODS.length }) }}</p>

      <!-- Pro-Karte (nur Free): dieselbe Botschaft wie im Fenster beim Antippen und nach dem freien Workout -->
      <section v-if="!fullAccess" class="card pro-card" data-testid="wod-list-pro-card">
        <p class="pro-card-title">{{ t('wod.list.proCardTitle', { n: WODS.length - FREE_WODS.length }) }}</p>
        <p class="muted">{{ t('wod.list.proPitch', { n: WODS.length - FREE_WODS.length }) }}</p>
        <button type="button" class="pro-card-btn" data-testid="wod-list-pro-card-btn" @click="openPro(null)">{{ t('wod.list.proCardButton') }}</button>
      </section>

      <!-- Baukasten: nur Pro; Free sieht den Knopf mit PRO-Etikett und bekommt den Pro-Hinweis -->
      <button type="button" class="create-btn" data-testid="wod-list-create" @click="create">
        ＋ {{ t('wod.list.create') }}<span v-if="!fullAccess" class="pro-tag">{{ t('wod.list.proTag') }}</span>
      </button>

      <!-- Erklärung der Formate: immer zugeklappt, der Nutzer entscheidet selbst, ob er sie liest -->
      <section class="card help" data-testid="wod-list-format-help">
        <button type="button" class="help-toggle" :aria-expanded="helpOpen" data-testid="wod-list-format-help-toggle" @click="helpOpen = !helpOpen">
          <span class="help-title">{{ t('wod.list.formatHelpTitle') }}</span>
          <ChevronDown class="chev" :class="{ 'chev--open': helpOpen }" aria-hidden="true" />
        </button>
        <dl v-if="helpOpen" class="help-body" data-testid="wod-list-format-help-body">
          <template v-for="format in WOD_FORMATS" :key="format">
            <dt>{{ t(`wod.formats.${format}.name`) }}</dt>
            <dd>{{ t(`wod.formats.${format}.explain`) }}</dd>
          </template>
        </dl>
      </section>

      <section v-if="!fullAccess && mine.length" data-testid="wod-list-mine-free">
        <h2 class="section-title accent">{{ t('wod.list.mine') }}</h2>
        <div v-for="wod in mine" :key="wod.id" class="card row row--own" :data-testid="`wod-list-own-${wod.id}`">
          <span class="row-main">
            <span class="row-name">{{ wod.name }}</span>
            <span class="muted">{{ t('wod.list.mineLocked') }}</span>
          </span>
          <button type="button" class="tool" :aria-label="t('wod.list.deleteAria', { name: wod.name })" :data-testid="`wod-list-delete-${wod.id}`" @click="deleting = wod"><Trash2 :size="16" aria-hidden="true" /></button>
        </div>
      </section>

      <template v-if="fullAccess">
        <div class="chips" role="group" :aria-label="t('wod.list.filterAria')" data-testid="wod-list-filters">
          <button type="button" class="chip" :class="{ 'chip--on': !formatFilter }" :aria-pressed="!formatFilter" data-testid="wod-filter-all" @click="formatFilter = ''">{{ t('wod.list.filterAll') }}</button>
          <button v-for="format in WOD_FORMATS" :key="format" type="button" class="chip" :class="{ 'chip--on': formatFilter === format }" :aria-pressed="formatFilter === format" :data-testid="`wod-filter-${format}`" @click="formatFilter = format">{{ t(`wod.formats.${format}.name`) }}</button>
          <button type="button" class="chip" :class="{ 'chip--on': noEquipmentOnly }" :aria-pressed="noEquipmentOnly" data-testid="wod-filter-no-equipment" @click="noEquipmentOnly = !noEquipmentOnly">{{ t('wod.list.noEquipment') }}</button>
        </div>
        <template v-if="mine.length">
          <h2 class="section-title accent">{{ t('wod.list.mine') }}</h2>
          <div v-for="wod in mine" :key="wod.id" class="card row row--own" :data-testid="`wod-list-own-${wod.id}`">
            <button type="button" class="row-main row-pick" :data-testid="`wod-list-open-${wod.id}`" @click="pick(wod)">
              <span class="row-name">{{ wod.name }}</span>
              <span class="muted">{{ metaOf(wod) }}</span>
              <span class="preview">{{ wodPreviewText(wod, t) }}</span>
            </button>
            <button type="button" class="tool" :aria-label="t('wod.list.editAria', { name: wod.name })" :data-testid="`wod-list-edit-${wod.id}`" @click="router.push({ name: 'wod-builder-edit', params: { id: wod.id } })"><Pencil :size="16" aria-hidden="true" /></button>
            <button type="button" class="tool" :aria-label="t('wod.list.deleteAria', { name: wod.name })" :data-testid="`wod-list-delete-${wod.id}`" @click="deleting = wod"><Trash2 :size="16" aria-hidden="true" /></button>
          </div>
          <h2 class="section-title">{{ t('wod.list.proTitle') }}</h2>
        </template>
        <p v-if="!visibleWods.length" class="muted" data-testid="wod-list-empty">{{ t('wod.list.filterEmpty') }}</p>
        <button v-for="wod in visibleWods" :key="wod.id" type="button" class="card row" :data-testid="`wod-list-open-${wod.id}`" @click="pick(wod)">
          <span class="row-main">
            <span class="row-name">{{ t(`wod.items.${wod.key}.name`) }}</span>
            <span class="muted">{{ metaOf(wod) }}</span>
            <span class="preview" :data-testid="`wod-list-preview-${wod.id}`">{{ wodPreviewText(wod, t) }}</span>
          </span>
          <ChevronRight class="chev" aria-hidden="true" />
        </button>
      </template>

      <template v-else>
        <h2 class="section-title accent">{{ t('wod.list.freeTitle') }}</h2>
        <button v-for="wod in FREE_WODS" :key="wod.id" type="button" class="card row" :data-testid="`wod-list-open-${wod.id}`" @click="pick(wod)">
          <span class="row-main">
            <span class="row-name">{{ t(`wod.items.${wod.key}.name`) }}</span>
            <span class="muted">{{ metaOf(wod) }}</span>
            <span class="preview" :data-testid="`wod-list-preview-${wod.id}`">{{ wodPreviewText(wod, t) }}</span>
          </span>
          <ChevronRight class="chev" aria-hidden="true" />
        </button>

        <h2 class="section-title">{{ t('wod.list.proTitle') }}</h2>
        <!-- Gesperrt: nur der Name, kein Format, keine Dauer, keine Übungen, kein Timer (Absprache Jimmy 10.12./19.12.) -->
        <button v-for="wod in lockedWods" :key="wod.id" type="button" class="card row row--locked" :aria-label="t('wod.list.lockedAria', { name: t(`wod.items.${wod.key}.name`) })" :data-testid="`wod-list-locked-${wod.id}`" @click="openPro(wod)">
          <span class="lock-ico" aria-hidden="true"><Lock :size="18" /></span>
          <span class="row-main"><span class="row-name">{{ t(`wod.items.${wod.key}.name`) }}</span></span>
          <ChevronRight class="chev" aria-hidden="true" />
        </button>
      </template>
    </div>

    <AppModal
      v-model="showDelete"
      :title="t('wod.list.deleteTitle')"
      :message="deleting ? t('wod.list.deleteText', { name: deleting.name }) : ''"
      :confirm-text="t('wod.list.delete')"
      :cancel-text="t('common.cancel')"
      type="danger"
      modal-class="wod-delete-modal"
      @confirm="confirmDelete"
    />
    <AppModal
      v-model="showPro"
      :title="proTitle"
      :message="t('wod.list.proPitch', { n: WODS.length - FREE_WODS.length })"
      :confirm-text="proPurchaseEnabled ? t('wod.list.proUnlock') : t('wod.list.proSoon')"
      :confirm-disabled="!proPurchaseEnabled"
      :cancel-text="t('common.close')"
      type="info"
      modal-class="wod-pro-modal"
      @confirm="goPro"
    />
    <UpgradeModal v-if="proPurchaseEnabled" :show="showUpgrade" @close="showUpgrade = false" @upgraded="showUpgrade = false" />
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ChevronDown, ChevronRight, Lock, Pencil, Trash2 } from 'lucide-vue-next'
import AppModal from '@/components/AppModal.vue'
import HeaderBar from '@/components/HeaderBar.vue'
import { usePurchaseEnabled } from '@/composables/usePurchaseEnabled'
import UpgradeModal from '@/components/UpgradeModal.vue'
import { useWodAccess } from '@/composables/useWodAccess'
import { FREE_WODS, WODS, WOD_FORMATS, isFreeWod } from '@/data/wods'
import { wodPreviewText } from '@/utils/wodPreview'
import { customWods } from '@/utils/customWodRegistry'
import { useWodCustomStore } from '@/stores/wodCustomStore'
import { useToastStore } from '@/stores/toastStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { useWodTodayStore } from '@/stores/wodTodayStore'

const proPurchaseEnabled = usePurchaseEnabled()

const { t } = useI18n()
const router = useRouter()
const { access, fullAccess, canUse } = useWodAccess()
const timer = useWodTimerStore()
const customStore = useWodCustomStore()
const toast = useToastStore()
const todayStore = useWodTodayStore()

const lockedWods = WODS.filter((w) => !isFreeWod(w.id))
// Pro-Fenster: beim Antippen eines gesperrten Workouts (Titel = sein Name) oder über die Pro-Karte (Titel = Pro-Karte)
const showPro = ref(false)
const lockedWod = ref(null)
const proTitle = computed(() => (lockedWod.value ? t(`wod.items.${lockedWod.value.key}.name`) : t('wod.list.proCardTitle', { n: WODS.length - FREE_WODS.length })))
function openPro(wod) {
  lockedWod.value = wod
  showPro.value = true
}

// Erklär-Karte und Filter (Filter nur mit vollem Zugang: bei gesperrten Workouts wären Format und Dauer verraten)
const helpOpen = ref(false)
const formatFilter = ref('')
const noEquipmentOnly = ref(false)
const visibleWods = computed(() => WODS.filter((w) => (!formatFilter.value || w.format === formatFilter.value) && (!noEquipmentOnly.value || w.equipment.includes('none'))))

// Eigene Workouts (Pro): aus dem Gerätespeicher sofort da, der Server bringt Änderungen von anderen Geräten
// Auch ohne vollen Zugang sichtbar (nur Löschen): der Server erlaubt Ansehen und Löschen immer
const mine = computed(() => customWods())
customStore.refresh().catch(() => {})
function create() {
  if (fullAccess.value) router.push({ name: 'wod-builder' })
  else openPro(null)
}
const deleting = ref(null)
const showDelete = computed({ get: () => deleting.value !== null, set: (open) => { if (!open) deleting.value = null } })
async function confirmDelete() {
  const wod = deleting.value
  if (!wod) return
  const res = await customStore.remove(wod.id)
  if (res === 'ok') toast.show(t('wod.list.deleted'), { type: 'success', duration: 2000 })
  else if (res !== 'account') toast.show(t('wod.list.deleteError'), { type: 'error', duration: 3000 })
}

watch(access, (state) => { if (state !== 'enabled') router.replace({ name: 'dashboard' }) }, { immediate: true })
// Läuft ein Timer oder wartet sein Ergebnis, bleibt das Workout von heute (sonst verschwände es)
watch(() => timer.status, (status) => { if (status !== 'idle') router.replace({ name: 'wod-today' }) }, { immediate: true })

// Auswahl: gilt für heute, dann zurück auf die Seite „Workout des Tages“
function pick(wod) {
  // Doppelte Absicherung: gesperrte Workouts werden nie ausgewählt, nur der Pro-Hinweis erscheint
  if (!canUse(wod.id)) { openPro(wod); return }
  if (timer.status !== 'idle') return
  todayStore.pick(wod.id)
  router.replace({ name: 'wod-today' })
}
function metaOf(wod) {
  const size = wod.durationMin ? t('wod.unitMin', { n: wod.durationMin }) : t('wod.timeCap', { n: wod.timeCapMin })
  const gear = wod.equipment.includes('none') ? ` · ${t('wod.list.noEquipment')}` : ''
  return `${t(`wod.formats.${wod.format}.name`)} · ${size}${gear}`
}
// Nur erreichbar, wenn Pro kaufbar ist (sonst ist der Knopf ausgegraut): öffnet die Kaufseite
const showUpgrade = ref(false)
function goPro() {
  if (proPurchaseEnabled.value) showUpgrade.value = true
}
</script>

<style scoped>
.wods-view { min-height: 100vh; background: var(--bg); color: var(--fg); padding-bottom: 70px; }
.content { padding: 20px; padding-bottom: 90px; max-width: 920px; margin: 0 auto; display: grid; gap: 10px; }
.back-btn { justify-self: start; display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 6px 14px; border-radius: 999px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); font: inherit; font-weight: 600; cursor: pointer; }
.muted { color: var(--muted); margin: 0; font-size: 0.85rem; }
.create-btn { min-height: 48px; border-radius: 12px; border: 1px solid var(--accent); background: transparent; color: var(--accent-text, var(--accent)); font: inherit; font-weight: 700; cursor: pointer; }
.pro-tag { margin-left: 8px; padding: 2px 6px; border-radius: 6px; background: var(--accent); color: var(--accent-contrast, #000); font-size: 0.7rem; font-weight: 800; }
.row--own { padding-right: 8px; }
.row-pick { border: none; background: transparent; color: var(--fg); font: inherit; text-align: left; cursor: pointer; padding: 0; }
.tool { flex: 0 0 auto; min-width: 44px; min-height: 44px; display: grid; place-items: center; border-radius: 10px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); cursor: pointer; }
.preview { color: var(--fg); font-size: 0.85rem; line-height: 1.35; opacity: 0.85; overflow-wrap: anywhere; }
.pro-card { display: grid; gap: 8px; border-color: var(--accent); }
.pro-card-title { margin: 0; font-weight: 700; }
.pro-card-btn { min-height: 48px; border: none; border-radius: 12px; background: var(--accent); color: var(--accent-contrast, #000); font: inherit; font-weight: 700; cursor: pointer; }
.help { padding: 0; }
.help-toggle { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 48px; padding: 8px 14px; border: none; background: transparent; color: var(--fg); font: inherit; font-weight: 700; text-align: left; cursor: pointer; }
.help-title { flex: 1; font-size: 0.92rem; }
.chev--open { transform: rotate(180deg); }
.help-body { margin: 0; padding: 0 14px 12px; display: grid; gap: 4px; }
.help-body dt { font-weight: 700; font-size: 0.85rem; margin-top: 6px; }
.help-body dd { margin: 0; color: var(--muted); font-size: 0.85rem; line-height: 1.4; }
.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chip { min-height: 44px; padding: 6px 14px; border-radius: 999px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); font: inherit; font-size: 0.85rem; cursor: pointer; }
.chip--on { border-color: var(--accent); color: var(--accent-text, var(--accent)); font-weight: 700; }
.section-title { margin: 8px 2px 0; font-size: 0.7rem; letter-spacing: 0.09em; text-transform: uppercase; color: var(--muted); font-weight: 700; }
.section-title.accent { color: var(--accent-text, var(--accent)); }
.row { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 64px; color: var(--fg); font: inherit; text-align: left; cursor: pointer; }
.row-main { display: grid; gap: 3px; flex: 1; min-width: 0; }
.row-name { font-weight: 700; font-size: 1.02rem; overflow-wrap: anywhere; }
.row--locked { opacity: 0.8; }
.row--locked .row-name { color: var(--muted); }
.lock-ico { flex: 0 0 auto; display: grid; place-items: center; width: 36px; height: 36px; border-radius: 12px; border: 1px solid var(--card-border); background: var(--surface); color: var(--muted); }
.chev { flex: 0 0 auto; width: 22px; height: 22px; color: var(--muted); }
</style>
