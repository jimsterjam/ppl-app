import { computed } from 'vue'
import { useAuthStore } from '@/stores/authStore'
import { proPurchaseVisibleFor } from '@/config/features'

// Zeigt die App für das gerade angemeldete Konto den Pro-Kauf (Kaufseite, Abo-Karte, Kaufknöpfe)?
// Regel steht in config/features.js (proPurchaseVisibleFor): Schalter an, und solange PRO_PURCHASE_ADMIN_ONLY gilt, nur für Admin-Konten.
export function usePurchaseEnabled() {
  const authStore = useAuthStore()
  return computed(() => proPurchaseVisibleFor(authStore.user?.uid || authStore.uid))
}
