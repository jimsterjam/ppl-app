<template>
  <div class="builder-view">
    <HeaderBar :title="isEdit ? t('wod.builder.titleEdit') : t('wod.builder.title')" />

    <div v-if="draft" class="content">
      <button type="button" class="back-btn" data-testid="builder-back" @click="goBack">
        <span aria-hidden="true">←</span> {{ step === 2 ? t('wod.builder.back') : t('common.back') }}
      </button>
      <p class="muted" data-testid="builder-step">{{ step === 1 ? t('wod.builder.step1') : t('wod.builder.step2') }}</p>

      <!-- Schritt 1: Aufbau -->
      <template v-if="step === 1">
        <label class="field">
          <span class="label">{{ t('wod.builder.nameLabel') }}</span>
          <input v-model="draft.name" class="input" type="text" :maxlength="CUSTOM_LIMITS.nameMax" :placeholder="t('wod.builder.namePlaceholder')" data-testid="builder-name" />
        </label>

        <div class="field">
          <span class="label">{{ t('wod.builder.formatLabel') }}</span>
          <div class="formats" role="group" :aria-label="t('wod.builder.formatLabel')">
            <button v-for="format in CUSTOM_FORMATS" :key="format" type="button" class="format" :class="{ 'format--on': draft.format === format }" :aria-pressed="draft.format === format" :disabled="isEdit && draft.format !== format" :data-testid="`builder-format-${format}`" @click="setFormat(format)">
              <strong>{{ t(`wod.formats.${format}.name`) }}</strong>
              <span>{{ t(`wod.builder.formatHint.${format}`) }}</span>
            </button>
          </div>
          <p class="muted">{{ isEdit ? t('wod.builder.formatLocked') : t('wod.builder.formatHelp') }}</p>
        </div>

        <!-- Dauer, Zeitlimit, Runden je Format -->
        <div v-if="draft.format === 'amrap' || draft.format === 'emom'" class="field">
          <span class="label">{{ t('wod.builder.durationLabel') }}</span>
          <div class="stepper">
            <button type="button" class="step" :aria-label="t('wod.builder.minus')" :disabled="draft.durationMin <= CUSTOM_LIMITS.minDurationMin" data-testid="builder-duration-minus" @click="draft.durationMin -= 1">−</button>
            <p class="stepper-value" data-testid="builder-duration">{{ t('wod.builder.minutesValue', { n: draft.durationMin }) }}</p>
            <button type="button" class="step" :aria-label="t('wod.builder.plus')" :disabled="draft.durationMin >= CUSTOM_LIMITS.maxDurationMin" data-testid="builder-duration-plus" @click="draft.durationMin += 1">+</button>
          </div>
        </div>
        <template v-if="draft.format === 'forTime'">
          <div class="field">
            <span class="label">{{ t('wod.builder.roundsLabel') }}</span>
            <div class="stepper">
              <button type="button" class="step" :aria-label="t('wod.builder.minus')" :disabled="draft.rounds <= 1" data-testid="builder-rounds-minus" @click="draft.rounds -= 1">−</button>
              <p class="stepper-value" data-testid="builder-rounds">{{ draft.rounds }}</p>
              <button type="button" class="step" :aria-label="t('wod.builder.plus')" :disabled="draft.rounds >= CUSTOM_LIMITS.maxRounds" data-testid="builder-rounds-plus" @click="draft.rounds += 1">+</button>
            </div>
          </div>
          <div class="field">
            <span class="label">{{ t('wod.builder.capLabel') }}</span>
            <div class="stepper">
              <button type="button" class="step" :aria-label="t('wod.builder.minus')" :disabled="draft.timeCapMin <= CUSTOM_LIMITS.minDurationMin" data-testid="builder-cap-minus" @click="draft.timeCapMin -= 1">−</button>
              <p class="stepper-value" data-testid="builder-cap">{{ t('wod.builder.minutesValue', { n: draft.timeCapMin }) }}</p>
              <button type="button" class="step" :aria-label="t('wod.builder.plus')" :disabled="draft.timeCapMin >= CUSTOM_LIMITS.maxDurationMin" data-testid="builder-cap-plus" @click="draft.timeCapMin += 1">+</button>
            </div>
          </div>
        </template>
        <p v-if="draft.format === 'tabata'" class="muted" data-testid="builder-tabata-duration">{{ t('wod.builder.tabataDuration', { n: tabataDurationMin(draft.movements.length || 1) }) }}</p>

        <!-- Übungen -->
        <div class="field">
          <span class="label">{{ t('wod.builder.exercisesLabel') }}</span>
          <p v-if="showExampleNote" class="example-note" data-testid="builder-example-note">{{ t('wod.builder.exampleNote') }}</p>
          <p v-if="rows.length > 1" class="muted" data-testid="builder-drag-hint">{{ t('wod.builder.dragHint') }}</p>
          <ul ref="listRef" class="rows">
            <li
              v-for="(row, index) in rows"
              :key="`${row.slot}-${row.index}-${row.mv.exerciseId}`"
              class="row card"
              :class="{ 'row--lift': drag.draggingIndex.value === index, 'row--drop-before': isDropBefore(index), 'row--drop-after': isDropAfter(index) }"
              :style="drag.draggingIndex.value === index ? { transform: `translateY(${drag.offsetY.value}px)` } : null"
              :data-drag-index="index"
              data-testid="builder-row"
            >
              <div class="row-top">
                <button
                  type="button"
                  class="grip"
                  :aria-label="t('wod.builder.dragAria', { name: label(row.mv) })"
                  :data-drag-handle="index"
                  data-testid="builder-grip"
                  @pointerdown="drag.onPointerDown($event, index)"
                  @pointermove="drag.onPointerMove"
                  @pointerup="drag.onPointerUp"
                  @pointercancel="drag.onPointerCancel"
                  @lostpointercapture="drag.onPointerCancel"
                  @keydown="drag.onKeydown($event, index, rows.length)"
                ><GripVertical :size="24" aria-hidden="true" /></button>
                <span class="row-name">
                  <small v-if="draft.format === 'emom'" class="muted">{{ t('wod.emomSlot', { n: row.slot + 1 }) }}</small>
                  <span class="row-name-text" :title="label(row.mv)">{{ label(row.mv) }}</span>
                </span>
                <span class="row-tools">
                  <button type="button" class="swap-btn" :aria-label="t('wod.builder.swapAria', { name: label(row.mv) })" data-testid="builder-swap" @click="openSwap(index)"><ArrowLeftRight :size="16" aria-hidden="true" /><span>{{ t('wod.builder.swap') }}</span></button>
                  <button type="button" class="tool" :aria-label="t('wod.builder.removeAria', { name: label(row.mv) })" data-testid="builder-remove" @click="removeRow(index)"><Trash2 :size="16" aria-hidden="true" /></button>
                </span>
              </div>
              <div v-if="withAmount && unitOf(row.mv)" class="stepper">
                <button type="button" class="step" :aria-label="t('wod.builder.amountMinusAria', { name: label(row.mv) })" :disabled="amountOf(row.mv) <= limitsOf(row.mv).min" data-testid="builder-amount-minus" @click="changeAmount(row.mv, -1)">−</button>
                <p class="stepper-value" data-testid="builder-amount">{{ wodAmountText(row.mv, t) }}</p>
                <button type="button" class="step" :aria-label="t('wod.builder.amountPlusAria', { name: label(row.mv) })" :disabled="amountOf(row.mv) >= limitsOf(row.mv).max" data-testid="builder-amount-plus" @click="changeAmount(row.mv, 1)">+</button>
              </div>
            </li>
          </ul>
          <p v-if="draft.format === 'emom'" class="muted">{{ t('wod.builder.emomRepeat') }}</p>
          <button type="button" class="add-btn" :disabled="!canAdd" data-testid="builder-add" @click="openAdd">＋ {{ draft.format === 'emom' ? t('wod.builder.addMinute') : t('wod.builder.addExercise') }}</button>
        </div>

        <p v-for="problem in problems" :key="problem" class="problem" role="alert" data-testid="builder-problem">{{ t(`wod.builder.problems.${problem}`) }}</p>
        <button type="button" class="primary-btn" :disabled="problems.length > 0" data-testid="builder-next" @click="step = 2">{{ t('wod.builder.next') }}</button>
      </template>

      <!-- Schritt 2: Prüfen -->
      <template v-else>
        <section class="card summary" data-testid="builder-summary">
          <p class="row-name">{{ draft.name }}</p>
          <p class="muted">{{ metaLine }}</p>
          <p class="preview">{{ previewText }}</p>
        </section>

        <section v-if="hints.length" class="hints" data-testid="builder-hints">
          <h2 class="label">{{ t('wod.builder.hintsTitle') }}</h2>
          <p v-for="hint in hints" :key="hint.key + JSON.stringify(hint.params)" class="hint" :class="`hint--${hint.type}`" :data-testid="`builder-hint-${hint.key}`">{{ hintText(hint) }}</p>
          <p class="muted">{{ t('wod.builder.hintsNote') }}</p>
        </section>

        <p v-if="saveError" class="problem" role="alert" data-testid="builder-error">{{ saveError }}</p>
        <button type="button" class="secondary-btn" :disabled="saving" data-testid="builder-save" @click="save(false)">{{ saving ? t('wod.builder.saving') : t('wod.builder.save') }}</button>
        <button type="button" class="primary-btn" :disabled="saving" data-testid="builder-save-start" @click="save(true)">{{ t('wod.builder.saveStart') }}</button>
      </template>
    </div>

    <!-- Übungsauswahl: die ganze Übungsliste der App (mit Suche und Filtern wie im Workout-Builder) -->
    <AppModal v-model="showPicker" :title="swapIndex === null ? t('wod.builder.pickerTitle') : t('wod.builder.pickerSwapTitle')" :show-cancel="false" :confirm-text="t('common.close')" type="info" modal-class="wod-picker-modal">
      <div class="picker" data-testid="builder-picker">
        <ExerciseList :show-title="false" :show-controls="true" :show-custom-filter="false" :selectable="true" @toggle="onPickExercise" />
      </div>
    </AppModal>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeftRight, GripVertical, Trash2 } from 'lucide-vue-next'
import AppModal from '@/components/AppModal.vue'
import HeaderBar from '@/components/HeaderBar.vue'
import { useWodAccess } from '@/composables/useWodAccess'
import { WOD_AMOUNT_LIMITS, builderExerciseById } from '@/data/wodBuilderExercises'
import '@/utils/wodBuilderCatalog'
import ExerciseList from '@/components/ExerciseList.vue'
import { useDragReorder } from '@/composables/useDragReorder'
import { normalizeCatalogId } from '@/utils/wodExerciseInfo'
import { useWodCustomStore } from '@/stores/wodCustomStore'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { useWodTodayStore } from '@/stores/wodTodayStore'
import { useToastStore } from '@/stores/toastStore'
import { customWodDefinitions } from '@/utils/customWodRegistry'
import { wodBuilderHints } from '@/utils/wodBuilderHints'
import { CUSTOM_FORMATS, CUSTOM_LIMITS, buildCustomWod, draftFromDefinition, draftProblems, emptyDraft, isCustomWodId, newMovement, tabataDurationMin } from '@/utils/wodCustomBuild'
import { wodAmountText, wodExerciseLabel, wodMetaLine } from '@/utils/wodDisplay'
import { wodPreviewText } from '@/utils/wodPreview'

const { t } = useI18n()
const router = useRouter()
const route = useRoute()
const toast = useToastStore()
const customStore = useWodCustomStore()
const todayStore = useWodTodayStore()
const timer = useWodTimerStore()
const { access, fullAccess } = useWodAccess()

const editId = String(route.params.id || '')
const isEdit = isCustomWodId(editId)
const draft = ref(null)
const step = ref(1)
const showPicker = ref(false)
// Zeile, deren Übung gerade getauscht wird (null = neue Übung hinzufügen)
const swapIndex = ref(null)
watch(showPicker, (open) => { if (!open) swapIndex.value = null })
const saving = ref(false)
const saveError = ref('')

// Nur für Pro: sonst zurück zur Liste (dort steht der Pro-Hinweis). Beim Bearbeiten muss das Workout existieren.
watch([access, fullAccess], ([state, full]) => {
  if (state !== 'enabled' || !full) router.replace({ name: 'wod-list' })
}, { immediate: true })

if (isEdit) {
  const def = customWodDefinitions().find((d) => d.wodId === editId)
  if (def) draft.value = draftFromDefinition(def)
  else router.replace({ name: 'wod-list' })
} else {
  draft.value = emptyDraft('amrap')
}
// Hinweis „nur ein Beispiel“: solange die Vorgabe-Übungen und das Format unverändert sind
const exampleKey = () => JSON.stringify([draft.value?.format, draft.value?.movements, draft.value?.minutes])
const initialExampleKey = isEdit ? '' : exampleKey()
const showExampleNote = computed(() => !isEdit && exampleKey() === initialExampleKey)

const label = (mv) => wodExerciseLabel(mv.exercise)
const unitOf = (mv) => builderExerciseById(mv.exerciseId)?.unit || ''
const limitsOf = (mv) => WOD_AMOUNT_LIMITS[unitOf(mv)]
const amountOf = (mv) => mv[unitOf(mv)]
const withAmount = computed(() => draft.value?.format !== 'tabata')

// Übungsliste einheitlich als Zeilen (bei EMOM je Minute eine Aufgabe)
const rows = computed(() => {
  const d = draft.value
  if (!d) return []
  if (d.format === 'emom') return d.minutes.flatMap((slot, slotIndex) => slot.map((mv, index) => ({ mv, slot: slotIndex, index })))
  return d.movements.map((mv, index) => ({ mv, slot: 0, index }))
})
const maxCount = computed(() => (draft.value?.format === 'emom' ? CUSTOM_LIMITS.maxEmomSlots : draft.value?.format === 'tabata' ? CUSTOM_LIMITS.maxTabataMovements : CUSTOM_LIMITS.maxMovements))
const canAdd = computed(() => rows.value.length < maxCount.value)
const problems = computed(() => draftProblems(draft.value))

function setFormat(format) {
  const d = draft.value
  if (d.format === format) return
  // Übungen mitnehmen, soweit das neue Format sie braucht (EMOM: je Minute eine; Tabata: nur Übungen ohne Menge)
  const flat = rows.value.map((r) => r.mv)
  const defaults = emptyDraft(format, d.wodId)
  d.format = format
  if (!flat.length) { d.movements = defaults.movements; d.minutes = defaults.minutes; return }
  const limit = format === 'emom' ? CUSTOM_LIMITS.maxEmomSlots : format === 'tabata' ? CUSTOM_LIMITS.maxTabataMovements : CUSTOM_LIMITS.maxMovements
  const kept = flat.slice(0, limit)
  if (format === 'emom') { d.minutes = kept.map((mv) => [withAmountOf(mv)]); d.movements = [] }
  else {
    d.movements = kept.map((mv) => (format === 'tabata' ? { exerciseId: mv.exerciseId, exercise: mv.exercise } : withAmountOf(mv)))
    d.minutes = []
  }
}
// Menge einer Übung beim Formatwechsel: vorhandene behalten, sonst Startmenge
function withAmountOf(mv) {
  const unit = unitOf(mv)
  return unit && Number.isInteger(mv[unit]) ? { ...mv } : newMovement(mv.exerciseId)
}

function openAdd() {
  swapIndex.value = null
  showPicker.value = true
}
function openSwap(index) {
  swapIndex.value = index
  showPicker.value = true
}
function onPickExercise(exercise) {
  const id = normalizeCatalogId(exercise?.id ?? exercise?.exerciseId ?? exercise?._id)
  if (!builderExerciseById(id)) return
  chooseExercise(id)
}
function chooseExercise(exerciseId) {
  if (swapIndex.value === null) addExercise(exerciseId)
  else swapExercise(swapIndex.value, exerciseId)
}
// Übung einer Zeile austauschen: Platz und Minute bleiben, die Menge beginnt mit der Startmenge der neuen Übung
function swapExercise(index, exerciseId) {
  const row = rows.value[index]
  const mv = newMovement(exerciseId, { withAmount: withAmount.value })
  if (!row || !mv) return
  const d = draft.value
  if (d.format === 'emom') d.minutes[row.slot][row.index] = mv
  else d.movements[index] = mv
  showPicker.value = false
}
function addExercise(exerciseId) {
  const mv = newMovement(exerciseId, { withAmount: withAmount.value })
  if (!mv || !canAdd.value) return
  if (draft.value.format === 'emom') draft.value.minutes.push([mv])
  else draft.value.movements.push(mv)
  showPicker.value = false
}
function removeRow(index) {
  const d = draft.value
  if (d.format === 'emom') {
    // Die Zeile kennt ihre Minute und ihre Stelle darin (eine Minute kann mehrere Aufgaben haben)
    const row = rows.value[index]
    if (!row) return
    d.minutes[row.slot].splice(row.index, 1)
    if (!d.minutes[row.slot].length) d.minutes.splice(row.slot, 1)
  } else d.movements.splice(index, 1)
}
// Eine Übung von Platz `from` auf Platz `to` setzen. Bei EMOM gehört die Minute zum Platz: die Aufgaben wandern durch die
// festen Plätze, die Aufteilung auf Minuten bleibt.
function moveRow(from, to) {
  const d = draft.value
  const count = rows.value.length
  if (from === to || from < 0 || to < 0 || from >= count || to >= count) return
  if (d.format === 'emom') {
    const sizes = d.minutes.map((slot) => slot.length)
    const flat = d.minutes.flat()
    const [item] = flat.splice(from, 1)
    flat.splice(to, 0, item)
    let at = 0
    d.minutes = sizes.map((size) => { const slot = flat.slice(at, at + size); at += size; return slot })
    return
  }
  const [item] = d.movements.splice(from, 1)
  d.movements.splice(to, 0, item)
}
const listRef = ref(null)
const drag = useDragReorder({ listRef, onMove: moveRow })
// Linie an der Zielstelle: beim Nachuntenziehen unter der Zielzeile, beim Nachobenziehen darüber
const isDropBefore = (index) => drag.draggingIndex.value !== null && drag.dropIndex.value === index && drag.draggingIndex.value > index
const isDropAfter = (index) => drag.draggingIndex.value !== null && drag.dropIndex.value === index && drag.draggingIndex.value < index
function changeAmount(mv, direction) {
  const unit = unitOf(mv)
  const { min, max, step: stepSize } = WOD_AMOUNT_LIMITS[unit]
  mv[unit] = Math.max(min, Math.min(max, mv[unit] + direction * stepSize))
}

const built = computed(() => (draft.value && !draftProblems(draft.value).length ? buildCustomWod(draft.value) : null))
const metaLine = computed(() => (built.value ? wodMetaLine(built.value, t) : ''))
const previewText = computed(() => (built.value ? wodPreviewText(built.value, t) : ''))
const hints = computed(() => wodBuilderHints(draft.value))
function hintText(hint) {
  const p = hint.params
  if (hint.key === 'equipment') return t('wod.builder.hintEquipment', { list: p.list.map((e) => t(`wod.equipment.${e}`)).join(', ') })
  const key = { emomHigh: 'hintEmomHigh', emomSlots: 'hintEmomSlots', roundHigh: 'hintRoundHigh' }[hint.key]
  return t(`wod.builder.${key}`, { ...p, exercise: p.exercise ? wodExerciseLabel(p.exercise) : '' })
}

function goBack() {
  if (step.value === 2) { step.value = 1; return }
  router.push({ name: 'wod-list' })
}

async function save(startToday) {
  if (saving.value || problems.value.length) return
  saving.value = true
  saveError.value = ''
  try {
    const res = await customStore.save(draft.value)
    if (res.status === 'ok') {
      toast.show(t('wod.builder.saved'), { type: 'success', duration: 2000 })
      // Läuft ein Timer oder wartet sein Ergebnis, bleibt das Workout von heute (sonst verschwände es)
      if (startToday && timer.status === 'idle') {
        todayStore.pick(res.wod.id)
        router.replace({ name: 'wod-today' })
      } else {
        router.replace({ name: 'wod-list' })
      }
      return
    }
    if (res.status === 'account') return
    const key = { locked: 'locked', limit: 'limit', formatLocked: 'formatLocked', invalid: 'invalid' }[res.status] || 'error'
    saveError.value = t(`wod.builder.errors.${key}`, { n: CUSTOM_LIMITS.maxPerUser })
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.builder-view { min-height: 100vh; background: var(--bg); color: var(--fg); padding-bottom: 70px; }
.content { padding: 20px; padding-bottom: 90px; max-width: 920px; margin: 0 auto; display: grid; gap: 14px; }
.back-btn { justify-self: start; display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 6px 14px; border-radius: 999px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); font: inherit; font-weight: 600; cursor: pointer; }
.muted { color: var(--muted); margin: 0; font-size: 0.85rem; line-height: 1.4; }
.field { display: grid; gap: 8px; }
.label { margin: 0; font-size: 0.7rem; letter-spacing: 0.09em; text-transform: uppercase; color: var(--muted); font-weight: 700; }
.input { min-height: 48px; padding: 8px 12px; border-radius: 12px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); font: inherit; width: 100%; box-sizing: border-box; }
.formats { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.format { display: grid; gap: 3px; min-height: 64px; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--card-border); background: var(--card-bg); color: var(--fg); font: inherit; text-align: left; cursor: pointer; }
.format span { color: var(--muted); font-size: 0.8rem; }
.format--on { border-color: var(--accent); }
.stepper { display: flex; align-items: center; gap: 10px; }
.step { min-width: 48px; min-height: 48px; border-radius: 12px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); font: inherit; font-size: 1.3rem; font-weight: 700; cursor: pointer; }
.step:disabled { opacity: 0.4; cursor: default; }
.stepper-value { margin: 0; min-width: 72px; text-align: center; font-weight: 700; }
.rows { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.row { display: grid; gap: 8px; padding: 10px 12px; }
.row-top { display: flex; align-items: center; gap: 6px; flex-wrap: nowrap; }
.row-name { flex: 1 1 0; min-width: 0; display: grid; gap: 2px; font-weight: 700; text-align: left; overflow-wrap: anywhere; line-height: 1.25; }
/* Name höchstens zwei Zeilen: die Karte bleibt bei langen Namen so hoch wie bei kurzen */
.row-name-text { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; }
.grip { flex: 0 0 auto; width: 36px; min-height: 44px; display: grid; place-items: center; border: none; background: transparent; color: var(--fg); opacity: 0.7; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.grip:focus-visible { outline: 2px solid var(--accent); border-radius: 8px; }
.row--lift { position: relative; z-index: 2; border-color: var(--accent); box-shadow: 0 10px 24px rgba(0, 0, 0, 0.45); opacity: 0.95; }
.row--drop-before { box-shadow: 0 -3px 0 0 var(--accent); }
.row--drop-after { box-shadow: 0 3px 0 0 var(--accent); }
.row-tools { display: inline-flex; gap: 4px; flex: 0 0 auto; flex-wrap: nowrap; }
.tool { min-width: 44px; min-height: 44px; display: grid; place-items: center; border-radius: 10px; border: 1px solid var(--card-border); background: var(--surface); color: var(--fg); cursor: pointer; }
.swap-btn { min-height: 44px; display: inline-flex; align-items: center; gap: 6px; padding: 0 10px; border-radius: 10px; border: 1px solid var(--accent); background: var(--accent); color: var(--accent-contrast, #000); font: inherit; font-weight: 600; font-size: 0.85rem; cursor: pointer; }
.example-note { margin: 0; padding: 10px 12px; border-radius: 12px; border: 1px dashed var(--accent); color: var(--fg); font-size: 0.85rem; line-height: 1.4; }
.tool:disabled { opacity: 0.35; cursor: default; }
.add-btn, .secondary-btn { min-height: 48px; border-radius: 12px; border: 1px solid var(--accent); background: transparent; color: var(--accent-text, var(--accent)); font: inherit; font-weight: 700; cursor: pointer; }
.add-btn:disabled, .secondary-btn:disabled, .primary-btn:disabled { opacity: 0.45; cursor: default; }
.primary-btn { min-height: 48px; border: none; border-radius: 12px; background: var(--accent); color: var(--accent-contrast, #000); font: inherit; font-weight: 700; cursor: pointer; }
.problem { margin: 0; color: var(--danger, #ff6b6b); font-size: 0.85rem; }
.summary { display: grid; gap: 6px; padding: 12px 14px; }
.preview { margin: 0; font-size: 0.9rem; line-height: 1.4; overflow-wrap: anywhere; }
.hints { display: grid; gap: 8px; }
.hint { margin: 0; padding: 10px 12px; border-radius: 12px; font-size: 0.85rem; line-height: 1.4; border: 1px solid var(--card-border); }
.hint--warn { border-color: var(--warning, #d9a21f); }
.picker { max-height: 60vh; overflow-y: auto; }
</style>
