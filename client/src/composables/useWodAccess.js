// Zugang zu "Your Workout of the Day" für das aktive Konto (siehe utils/wodAccess.js). Eine Stelle statt je Bildschirm,
// damit Liste, Tagesvorschlag und Fenster dieselbe Antwort geben.
import { computed } from 'vue'
import { useAuthStore } from '@/stores/authStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { canUseWod, wodAccessState, wodFullAccess, wodSuggestionList } from '@/utils/wodAccess'

export function useWodAccess() {
  const authStore = useAuthStore()
  const subscription = useSubscriptionStore()
  const input = () => ({ uid: authStore.uid || '', isPremium: subscription.isPremium })
  return {
    access: computed(() => wodAccessState(input())),
    fullAccess: computed(() => wodFullAccess(input())),
    suggestionList: computed(() => wodSuggestionList(input())),
    canUse: (wodId) => canUseWod(wodId, input())
  }
}
