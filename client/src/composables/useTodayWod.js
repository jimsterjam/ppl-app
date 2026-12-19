// Das Workout für HEUTE: Auswahl aus der Liste (stores/wodTodayStore.js), sonst der Tagesvorschlag. Eine Stelle für die Zeile auf
// dem Dashboard und die Seite "Workout des Tages", damit beide nie verschiedene Workouts oder Tage meinen.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useWodAccess } from '@/composables/useWodAccess'
import { getWodById } from '@/data/wods'
import { useWodTimerStore } from '@/stores/wodTimerStore'
import { useWodTodayStore } from '@/stores/wodTodayStore'
import { wodForDate } from '@/utils/wodDaily'

export function useTodayWod({ isPaused = () => false } = {}) {
  const { canUse, suggestionList } = useWodAccess()
  const timer = useWodTimerStore()
  const todayStore = useWodTodayStore()
  const today = ref(new Date())

  // Ein Timer zu einem gesperrten Workout (Pro, Konto jetzt Free) wird nicht angezeigt: es gilt der normale Vorschlag.
  // Läuft ein Timer oder wartet sein Ergebnis noch (auch über Mitternacht hinaus), gilt dieses Workout statt des heutigen:
  // so bleibt „Ergebnis eintragen“ bzw. „Zurücksetzen“ erreichbar.
  const timerShown = computed(() => timer.status !== 'idle' && !!timer.wod && canUse(timer.wod.id))
  const wod = computed(() => {
    if (timerShown.value) return timer.wod
    const picked = todayStore.pickedFor(today.value)
    // Die Wahl gilt nur, solange das Konto das Workout nutzen darf (Pro abgelaufen -> wieder der Vorschlag)
    // Ein eigenes Workout, das (noch) nicht geladen ist oder nicht mehr existiert, ergibt keinen Treffer: dann der Vorschlag
    const pickedWod = picked && canUse(picked) ? getWodById(picked) : null
    if (pickedWod) return pickedWod
    return wodForDate(today.value, suggestionList.value)
  })

  // Nach Mitternacht (App im Hintergrund) beim Zurückkehren auf das neue Tages-Workout wechseln; ein offenes Fenster bleibt.
  function refreshDay() {
    if (document.visibilityState === 'hidden' || isPaused()) return
    const now = new Date()
    if (now.toDateString() !== today.value.toDateString()) today.value = now
  }
  let dayTimer = null
  onMounted(() => {
    document.addEventListener('visibilitychange', refreshDay)
    // Bleibt die App über Mitternacht offen, wechselt die Anzeige von allein (einmal pro Minute prüfen)
    dayTimer = setInterval(refreshDay, 60 * 1000)
  })
  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', refreshDay)
    if (dayTimer) clearInterval(dayTimer)
  })

  return { wod, today, timerShown, refreshDay }
}
