<template>
  <section class="week-strip" :aria-label="caption">
    <div class="week-days">
      <div v-for="day in days" :key="day.key" class="week-day" :class="{ done: day.done && !day.wod, wod: day.wod && !day.done, both: day.done && day.wod, today: day.isToday }" :aria-current="day.isToday ? 'date' : undefined" role="img" :aria-label="dayAria(day)">
        <span class="week-dot" aria-hidden="true"><RunningManIcon v-if="day.wod && !day.done" :size="14" /><template v-else>{{ day.done ? '✓' : (day.isToday ? '●' : '') }}</template></span>
        <span class="week-label">{{ day.label }}</span>
      </div>
    </div>
    <div class="week-caption-row">
      <p class="week-caption">{{ caption }}</p>
      <TallyMarks :count="doneCount" />
      <p v-if="streak > 0" class="week-streak">{{ t('dashboard.weekStreak', { count: streak }, streak) }}</p>
    </div>
  </section>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import RunningManIcon from '@/components/RunningManIcon.vue'
import { buildWeekDays } from '@/utils/weekStrip'
import TallyMarks from '@/components/TallyMarks.vue'

// Die Woche (Montag bis Sonntag) auf einen Blick: Haken an Tagen, an denen trainiert wurde, heute hervorgehoben.
const props = defineProps({
  workouts: { type: Array, default: () => [] },
  // Einträge des „Workouts des Tages“ (nur für freigeschaltete Konten): markieren den Tag in der zweiten Farbe, zählen aber nicht fürs Wochenziel
  wodLogs: { type: Array, default: () => [] },
  caption: { type: String, default: '' },
  // Wochen in Folge mit erreichtem Wochenziel (0 = nichts anzeigen)
  streak: { type: Number, default: 0 }
})

const { t, locale } = useI18n()
const days = computed(() => buildWeekDays({ workouts: props.workouts, wodLogs: props.wodLogs, locale: String(locale.value || 'de') }))
// Strichliste: Tage mit Workout in dieser Woche (Workout des Tages zählt nicht, wie beim Wochenziel)
const doneCount = computed(() => days.value.filter((d) => d.done).length)
// Ohne Farbe lesbar (Screenreader): Tag und was an dem Tag gemacht wurde; Tage ohne Training nennen nur den Tagesnamen
function dayAria(day) {
  if (day.done && day.wod) return t('dashboard.weekDayBoth', { day: day.label })
  if (day.wod) return t('dashboard.weekDayWod', { day: day.label })
  if (day.done) return t('dashboard.weekDayWorkout', { day: day.label })
  return day.label
}
</script>

<style scoped>
.week-strip {
  flex-shrink: 0;
  display: grid;
  gap: 6px;
  /* Signal-Design (Wunsch Jimmy 26.12.): minimalistisch - keine Karte, kleine Punkte, eine Zeile Text */
  padding: 0 2px;
  border: none;
  background: transparent;
}
.week-days { display: flex; justify-content: space-between; }
.week-day { display: flex; flex-direction: column; align-items: center; gap: 2px; width: 14%; color: var(--muted); font-size: 0.65rem; }
.week-dot {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  border: 1.5px solid var(--line-strong, var(--card-border));
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 0.7rem;
  font-weight: 800;
  color: var(--accent-contrast, #060606);
}
.week-day.done .week-dot { background: var(--accent); border-color: var(--accent); }
.week-day.wod .week-dot { background: var(--wod-color); border-color: var(--wod-color); color: var(--wod-contrast, #06222f); }
/* Workout und Workout des Tages am selben Tag: Kreis zweigeteilt (links Akzent = Workout, rechts zweite Farbe = Workout des Tages) */
/* background-origin/-clip auf border-box: sonst wiederholt sich der Verlauf unter dem transparenten Rand und der Kreis hat an den Seiten falsche Streifen */
.week-day.both .week-dot { border-color: transparent; background: linear-gradient(90deg, var(--accent) 50%, var(--wod-color) 50%) border-box; text-shadow: 0 0 3px rgba(255, 255, 255, 0.6); }
.week-day.today { color: var(--fg); }
.week-day.today .week-dot { border-color: var(--accent); color: var(--accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 16%, transparent); }
.week-day.today.done .week-dot, .week-day.today.both .week-dot { color: var(--accent-contrast, #060606); }
/* Heute + beides: kein Akzent-Rand über dem geteilten Kreis, nur der äußere Ring */
.week-day.today.both .week-dot { border-color: transparent; }
.week-day.today.wod .week-dot { color: var(--wod-contrast, #06222f); border-color: var(--accent); }
.week-caption-row { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: 4px 10px; }
.week-caption { margin: 0; text-align: center; color: var(--fg); font-size: 0.85rem; font-weight: 700; }
.week-streak { margin: 0; text-align: center; color: var(--accent-text, var(--accent)); font-size: 0.8rem; font-weight: 700; }
</style>
