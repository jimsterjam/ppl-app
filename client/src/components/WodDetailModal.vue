<template>
  <AppModal
    :model-value="modelValue"
    :title="title"
    :confirm-text="editLog ? t('wod.saveEdit') : t('wod.save')"
    :cancel-text="t('common.close')"
    type="info"
    modal-class="wod-modal"
    :close-on-confirm="false"
    @update:model-value="$emit('update:modelValue', $event)"
    @confirm="panel?.save()"
  >
    <WodWorkoutPanel
      ref="panel"
      :active="modelValue"
      :wod-id="wodId"
      :edit-log="editLog"
      :hide-history-link="hideHistoryLink"
      @dismiss="$emit('update:modelValue', false)"
      @saved="$emit('saved', $event)"
    />
  </AppModal>
</template>

<script setup>
// Fenster um den Inhalt eines Workouts (Verlauf: ansehen, Eintrag bearbeiten). Der Inhalt selbst steht in WodWorkoutPanel.vue,
// das auch die Seite "Workout des Tages" nutzt.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '@/components/AppModal.vue'
import WodWorkoutPanel from '@/components/WodWorkoutPanel.vue'
import { getWodById } from '@/data/wods'
import { useWodAccess } from '@/composables/useWodAccess'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  wodId: { type: String, default: '' },
  // Bestehender Eintrag, der geändert wird (sonst: neuer Eintrag für heute)
  editLog: { type: Object, default: null },
  // true: Link "Meine Workouts" ausblenden (wenn das Fenster schon aus dieser Ansicht kommt)
  hideHistoryLink: { type: Boolean, default: false }
})
defineEmits(['update:modelValue', 'saved'])

const { t } = useI18n()
const panel = ref(null)
const wodAccess = useWodAccess()
// Gesperrte Workouts (Pro) zeigen nie Übungen, Ablauf oder Timer (Absprache 10.12.)
const title = computed(() => {
  const wod = wodAccess.canUse(props.wodId) ? getWodById(props.wodId) : null
  return wod ? t(`wod.items.${wod.key}.name`) : ''
})
</script>
