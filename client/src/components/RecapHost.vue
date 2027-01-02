<template>
  <!-- Dashboard: Overlay und Diashow des Rückblicks. Das "!" in der Kopfzeile ist RecapBang.vue (teilt den Zustand über den Store). -->
  <RecapOverlay
    :model-value="store.overlayMonths !== null && !!store.overlayRecap && onDashboard"
    :recap="store.overlayRecap"
    @update:model-value="store.closeOverlay()"
    @watch="store.openSlideshow(store.overlayMonths)"
  />
  <RecapSlideshow
    :model-value="store.slideshowMonths !== null && !!store.slideshowRecap && onDashboard"
    :recap="store.slideshowRecap"
    @update:model-value="store.closeSlideshow()"
    @watched="store.markWatched($event)"
  />
</template>

<script setup>
import { computed, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import RecapOverlay from '@/components/RecapOverlay.vue'
import RecapSlideshow from '@/components/RecapSlideshow.vue'
import { useAuthStore } from '@/stores/authStore'
import { useRecapStore } from '@/stores/recapStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { whatsNewOpen } from '@/utils/overlayGate'
import { overlayAllowed } from '@/utils/recapState'

const props = defineProps({
  // Laufendes Workout (Entwurf): den Rückblick nicht darüberlegen, das "!" bleibt
  hasDraft: { type: Boolean, default: false }
})

const route = useRoute()
const authStore = useAuthStore()
const store = useRecapStore()
const subscriptionStore = useSubscriptionStore()

const onDashboard = computed(() => route.name === 'dashboard')

async function refresh(force = false) {
  if (!subscriptionStore.isPremium || !authStore.uid) return
  await store.refresh({ force })
}

// Von selbst anbieten: einmal je Zeitpunkt. Sofort als angeboten merken, damit es nach einem App-Neustart nicht erneut kommt.
function maybeOffer() {
  const target = store.offer
  if (!target || store.overlayMonths !== null || store.slideshowMonths !== null) return
  if (!overlayAllowed({
    premium: subscriptionStore.isPremium,
    loaded: store.loaded,
    whatsNewOpen: whatsNewOpen.value,
    hasDraft: props.hasDraft,
    onDashboard: onDashboard.value
  })) return
  store.markOffered(target.months)
  store.openOverlay(target.months)
}

onMounted(async () => { await refresh(); maybeOffer() })
watch(
  () => [store.loaded, store.recaps, whatsNewOpen.value, props.hasDraft, onDashboard.value, subscriptionStore.isPremium, authStore.uid],
  () => { maybeOffer() }
)
watch(() => subscriptionStore.isPremium, (premium) => { if (premium) refresh(true) })
// Seite verlassen: offene Fenster schließen (sie liegen per Teleport über jeder Seite)
watch(onDashboard, (on) => { if (!on) { store.closeOverlay(); store.closeSlideshow() } })
// Anderes Konto in derselben Sitzung: nichts vom Vorgänger behalten
watch(() => authStore.uid, () => { store.reset(); refresh(true) })
</script>
