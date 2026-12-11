<template>
  <div class="wods-view">
    <HeaderBar :title="t('wod.list.title')" />

    <div class="content">
      <button type="button" class="back-btn" @click="router.push({ name: 'dashboard' })">
        <span aria-hidden="true">←</span> {{ t('common.back') }}
      </button>

      <p class="muted" data-testid="wod-list-summary">{{ fullAccess ? t('wod.list.summaryAll', { n: WODS.length }) : t('wod.list.summaryFree', { total: WODS.length, free: FREE_WODS.length, pro: WODS.length - FREE_WODS.length }) }}</p>

      <template v-if="fullAccess">
        <button v-for="wod in WODS" :key="wod.id" type="button" class="card row" :data-testid="`wod-list-open-${wod.id}`" @click="openFree(wod)">
          <span class="row-main">
            <span class="row-name">{{ t(`wod.items.${wod.key}.name`) }}</span>
            <span class="muted">{{ metaOf(wod) }}</span>
          </span>
          <ChevronRight class="chev" aria-hidden="true" />
        </button>
      </template>

      <template v-else>
        <h2 class="section-title accent">{{ t('wod.list.freeTitle') }}</h2>
        <button v-for="wod in FREE_WODS" :key="wod.id" type="button" class="card row" :data-testid="`wod-list-open-${wod.id}`" @click="openFree(wod)">
          <span class="row-main">
            <span class="row-name">{{ t(`wod.items.${wod.key}.name`) }}</span>
            <span class="muted">{{ metaOf(wod) }}</span>
          </span>
          <ChevronRight class="chev" aria-hidden="true" />
        </button>

        <h2 class="section-title">{{ t('wod.list.proTitle') }}</h2>
        <!-- Gesperrt: nur der Titel, keine Übungen, kein Ablauf, kein Timer (Absprache Jimmy 10.12.) -->
        <button v-for="wod in lockedWods" :key="wod.id" type="button" class="card row row--locked" :aria-label="t('wod.list.lockedAria', { name: t(`wod.items.${wod.key}.name`) })" :data-testid="`wod-list-locked-${wod.id}`" @click="lockedWod = wod">
          <span class="lock-ico" aria-hidden="true"><Lock :size="18" /></span>
          <span class="row-main"><span class="row-name">{{ t(`wod.items.${wod.key}.name`) }}</span></span>
          <ChevronRight class="chev" aria-hidden="true" />
        </button>
      </template>
    </div>

    <WodDetailModal v-if="openId" v-model="showDetail" :wod-id="openId" />

    <AppModal
      v-model="showPro"
      :title="lockedWod ? t(`wod.items.${lockedWod.key}.name`) : ''"
      :message="t('wod.list.proText', { n: WODS.length })"
      :confirm-text="PRO_PURCHASE_ENABLED ? t('wod.list.proUnlock') : t('wod.list.proSoon')"
      :confirm-disabled="!PRO_PURCHASE_ENABLED"
      :cancel-text="t('common.close')"
      type="info"
      modal-class="wod-pro-modal"
      @confirm="goPro"
    />
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ChevronRight, Lock } from 'lucide-vue-next'
import AppModal from '@/components/AppModal.vue'
import HeaderBar from '@/components/HeaderBar.vue'
import WodDetailModal from '@/components/WodDetailModal.vue'
import { PRO_PURCHASE_ENABLED } from '@/config/features'
import { useWodAccess } from '@/composables/useWodAccess'
import { FREE_WODS, WODS, isFreeWod } from '@/data/wods'

const { t } = useI18n()
const router = useRouter()
const { access, fullAccess, canUse } = useWodAccess()

const lockedWods = WODS.filter((w) => !isFreeWod(w.id))
const openId = ref('')
const showDetail = ref(false)
const lockedWod = ref(null)
const showPro = computed({
  get: () => lockedWod.value !== null,
  set: (open) => { if (!open) lockedWod.value = null }
})

watch(access, (state) => { if (state !== 'enabled') router.replace({ name: 'dashboard' }) }, { immediate: true })

function openFree(wod) {
  // Doppelte Absicherung: gesperrte Workouts öffnen nie das Fenster mit Übungen
  if (!canUse(wod.id)) { lockedWod.value = wod; return }
  openId.value = wod.id
  showDetail.value = true
}
function metaOf(wod) {
  const size = wod.durationMin ? t('wod.unitMin', { n: wod.durationMin }) : t('wod.timeCap', { n: wod.timeCapMin })
  const gear = wod.equipment.includes('none') ? ` · ${t('wod.list.noEquipment')}` : ''
  return `${t(`wod.formats.${wod.format}.name`)} · ${size}${gear}`
}
// Nur erreichbar, wenn Pro kaufbar ist (sonst ist der Knopf ausgegraut)
function goPro() {
  if (PRO_PURCHASE_ENABLED) router.push({ name: 'settings' })
}
</script>

<style scoped>
.wods-view { min-height: 100vh; background: var(--bg); color: var(--fg); padding-bottom: 70px; }
.content { padding: 20px; padding-bottom: 90px; max-width: 920px; margin: 0 auto; display: grid; gap: 10px; }
.back-btn { justify-self: start; display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 6px 14px; border-radius: 999px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); font: inherit; font-weight: 600; cursor: pointer; }
.muted { color: var(--muted); margin: 0; font-size: 0.85rem; }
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
