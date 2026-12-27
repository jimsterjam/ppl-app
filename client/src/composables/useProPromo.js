import { computed } from 'vue'
import { useAuthStore } from '@/stores/authStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { usePurchaseEnabled } from '@/composables/usePurchaseEnabled'
import { proPromoVisible } from '@/utils/whatsNew'

/** Soll die App diesem Konto Pro anbieten (Hinweise vor dem Kauf)? Regel: utils/whatsNew.js (proPromoVisible). */
export function useProPromo() {
  const authStore = useAuthStore()
  const subscriptionStore = useSubscriptionStore()
  const purchaseVisible = usePurchaseEnabled()
  return computed(() => proPromoVisible({
    purchaseVisible: purchaseVisible.value,
    isPremium: subscriptionStore.isPremium,
    uid: authStore.uid
  }))
}
