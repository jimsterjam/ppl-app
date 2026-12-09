// Einträge des „Workouts des Tages“ für den Wochenstreifen im Dashboard: nur für freigeschaltete Konten, und beim Konto- oder
// Zugangswechsel neu laden (die WOD-Zeile ist nicht immer sichtbar und lädt deshalb nicht verlässlich).
import { computed, watch } from 'vue'
import { useAuthStore } from '@/stores/authStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { useWodStore } from '@/stores/wodStore'
import { wodAccessState, wodLogsForAccess } from '@/utils/wodAccess'

export function useWeekWodLogs() {
  const authStore = useAuthStore()
  const subscription = useSubscriptionStore()
  const store = useWodStore()
  const access = computed(() => wodAccessState({ uid: authStore.uid || '', isPremium: subscription.isPremium }))
  const weekWodLogs = computed(() => wodLogsForAccess(access.value, store.logs))
  // Auch bei Kontowechsel mit gleichem Zugang (Konto A -> B): der Speicher wird dabei geleert und muss neu geladen werden
  watch([access, () => authStore.uid], ([state]) => { if (state === 'enabled') store.refresh().catch(() => {}) }, { immediate: true })
  return { weekWodLogs }
}
