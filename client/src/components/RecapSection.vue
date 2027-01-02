<template>
  <!-- Statistik: die Rückblicke (3/6/12 Monate) jederzeit wieder ansehen. Pro: fällige Rückblicke + nächster Zeitpunkt gesperrt.
       Ohne Pro (nur wenn Kauf sichtbar): eine gesperrte Zeile mit Pro-Hinweis. -->
  <section v-if="rows.length" class="recap-section" data-testid="recap-section">
    <h3 class="recap-title">{{ t('recap.sectionTitle') }}</h3>
    <ul class="recap-list">
      <li v-for="row in rows" :key="row.key">
        <button type="button" class="recap-item" :class="{ locked: row.locked }" :data-testid="`recap-row-${row.key}`" @click="row.action">
          <span class="recap-item-text">
            <strong>{{ row.title }}</strong>
            <small>{{ row.subtitle }}</small>
          </span>
          <span v-if="row.badge" class="recap-badge">{{ row.badge }}</span>
          <Lock v-if="row.locked" class="recap-icon" aria-hidden="true" />
          <ChevronRight v-else class="recap-icon" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </section>

  <RecapSlideshow v-model="showSlideshow" :recap="selected" @watched="store.markWatched($event)" />

  <UpgradeModal
    v-if="proPurchaseEnabled"
    :show="showUpgrade"
    limit-type="general"
    @close="showUpgrade = false"
    @continue-free="showUpgrade = false"
    @upgraded="onUpgraded"
  />
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ChevronRight, Lock } from 'lucide-vue-next'
import RecapSlideshow from '@/components/RecapSlideshow.vue'
import UpgradeModal from '@/components/UpgradeModal.vue'
import { usePurchaseEnabled } from '@/composables/usePurchaseEnabled'
import { useRecapStore } from '@/stores/recapStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'

const { t, locale } = useI18n()
const proPurchaseEnabled = usePurchaseEnabled()
const subscriptionStore = useSubscriptionStore()
const store = useRecapStore()

const showSlideshow = ref(false)
const showUpgrade = ref(false)
const selectedMonths = ref(null)
const selected = computed(() => store.recaps.find((r) => r.months === selectedMonths.value) || null)

const dateText = (iso) => {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat(String(locale.value).toLowerCase().startsWith('de') ? 'de-DE' : 'en-US', { day: 'numeric', month: 'short' }).format(date)
}

function openRecap(months) {
  selectedMonths.value = months
  showSlideshow.value = true
}

const rows = computed(() => {
  if (!subscriptionStore.isPremium) {
    // Ohne Pro: eine gesperrte Zeile (nur wenn der Kauf sichtbar ist), Tippen öffnet die Pro-Seite
    if (!proPurchaseEnabled.value) return []
    return [{ key: 'pro', title: t('recap.rowProTitle'), subtitle: t('recap.rowProSub'), badge: t('recap.badgePro'), locked: true, action: () => { showUpgrade.value = true } }]
  }
  const list = store.recaps
    .slice()
    .sort((a, b) => b.months - a.months)
    .map((recap) => ({
      key: String(recap.months),
      title: t('recap.rowTitle', { n: recap.months }),
      subtitle: t('recap.rowSub'),
      badge: store.state[recap.months] === 'pending' ? t('recap.badgeNew') : '',
      locked: false,
      action: () => openRecap(recap.months)
    }))
  if (store.next) {
    list.push({
      key: `next-${store.next.months}`,
      title: t('recap.rowTitle', { n: store.next.months }),
      subtitle: t('recap.rowFrom', { date: dateText(store.next.dueAt) }),
      badge: '',
      locked: true,
      action: () => {}
    })
  }
  return list
})

async function onUpgraded() {
  showUpgrade.value = false
  await store.refresh({ force: true })
}

onMounted(() => { if (subscriptionStore.isPremium) store.refresh() })
</script>

<style scoped>
.recap-section { display: grid; gap: 8px; }
.recap-title { margin: 0; font-size: 1.35rem; }
.recap-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.recap-item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 10px 12px; border-radius: 12px; border: 1px solid var(--line-strong); background: var(--bg-panel); color: var(--fg); text-align: left; cursor: pointer; }
.recap-item.locked { color: var(--muted); }
.recap-item-text { display: flex; flex-direction: column; flex: 1; min-width: 0; }
.recap-item-text small { color: var(--muted); }
.recap-badge { flex: 0 0 auto; padding: 2px 8px; border-radius: 999px; font-size: 0.72rem; font-weight: 700; background: color-mix(in srgb, var(--accent) 18%, transparent); color: var(--accent-text); }
.recap-icon { width: 18px; height: 18px; flex: 0 0 auto; color: var(--muted); }
</style>
