<template>
  <AppModal
    :model-value="modelValue"
    :title="title"
    :confirm-text="editLog ? t('wod.saveEdit') : t('wod.save')"
    :cancel-text="t('common.close')"
    type="info"
    modal-class="wod-modal"
    :close-on-confirm="false"
    :extra-text="editLog ? t('wod.delete') : ''"
    :close-on-extra="false"
    @update:model-value="$emit('update:modelValue', $event)"
    @confirm="panel?.save()"
    @extra="confirmDelete = true"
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
  <!-- Versehentlich gespeicherte Einträge müssen sich löschen lassen (Jimmy 14.12.); erst nach Rückfrage -->
  <AppModal
    v-model="confirmDelete"
    :title="t('wod.delete')"
    :message="t('wod.deleteConfirm')"
    :confirm-text="t('wod.deleteYes')"
    type="danger"
    @confirm="doDelete"
  />
</template>

<script setup>
// Fenster um den Inhalt eines Workouts (Verlauf: ansehen, Eintrag bearbeiten). Der Inhalt selbst steht in WodWorkoutPanel.vue,
// das auch die Seite "Workout des Tages" nutzt.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '@/components/AppModal.vue'
import WodWorkoutPanel from '@/components/WodWorkoutPanel.vue'
import { getWodById } from '@/data/wods'
import { wodDisplayName } from '@/utils/wodDisplay'
import { useWodAccess } from '@/composables/useWodAccess'
import { useWodStore } from '@/stores/wodStore'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  wodId: { type: String, default: '' },
  // Bestehender Eintrag, der geändert wird (sonst: neuer Eintrag für heute)
  editLog: { type: Object, default: null },
  // true: Link "Meine Workouts" ausblenden (wenn das Fenster schon aus dieser Ansicht kommt)
  hideHistoryLink: { type: Boolean, default: false }
})
const emit = defineEmits(['update:modelValue', 'saved'])

const { t } = useI18n()
const panel = ref(null)
const store = useWodStore()
const confirmDelete = ref(false)
function doDelete() {
  if (props.editLog?.clientId) store.remove(props.editLog.clientId)
  emit('update:modelValue', false)
}
const wodAccess = useWodAccess()
// Gesperrte Workouts (Pro) zeigen nie Übungen, Ablauf oder Timer (Absprache 10.12.)
const title = computed(() => {
  const wod = wodAccess.canUse(props.wodId) ? getWodById(props.wodId) : null
  return wod ? wodDisplayName(wod, t) : ''
})
</script>
