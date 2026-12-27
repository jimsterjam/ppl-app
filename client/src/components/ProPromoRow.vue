<template>
  <!-- Schmale, ruhige Pro-Zeile im Dashboard (Mockup 27.12.): grau, ohne zweite Lime-Fläche, schließbar -->
  <div v-if="visible" class="pro-promo" data-testid="pro-promo">
    <button type="button" class="pro-promo-main" data-testid="pro-promo-open" @click="showUpgrade = true">
      <span class="pro-promo-title">{{ t('proPromo.title') }}</span>
      <span class="pro-promo-text">{{ t('proPromo.text') }}</span>
    </button>
    <button type="button" class="pro-promo-close" data-testid="pro-promo-close" :aria-label="t('proPromo.dismissAria')" :title="t('proPromo.dismissAria')" @click="dismiss">×</button>
    <UpgradeModal :show="showUpgrade" @close="showUpgrade = false" @upgraded="showUpgrade = false" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import UpgradeModal from '@/components/UpgradeModal.vue'
import { useProPromo } from '@/composables/useProPromo'
import { useAuthStore } from '@/stores/authStore'
import { readPref, writePref } from '@/utils/userScopedStorage'
import { PRO_PROMO_DISMISSED_PREF } from '@/config/whatsNew'

const { t } = useI18n()
const authStore = useAuthStore()
const promo = useProPromo()
const showUpgrade = ref(false)
// Pro Konto gemerkt (Schlüssel <name>:<UID>); der Zähler macht die Anzeige nach dem Schließen reaktiv
const dismissTick = ref(0)
const visible = computed(() => {
  void dismissTick.value
  return promo.value && readPref(PRO_PROMO_DISMISSED_PREF, authStore.uid || '') !== '1'
})

function dismiss() {
  writePref(PRO_PROMO_DISMISSED_PREF, '1', authStore.uid || '')
  dismissTick.value += 1
}
</script>

<style scoped>
.pro-promo { display: flex; align-items: stretch; margin: 0 0 12px; border-radius: var(--card-radius); border: 1px solid var(--card-border); background: var(--card-bg); }
.pro-promo-main { flex: 1 1 auto; min-width: 0; display: grid; gap: 2px; padding: 10px 12px; border: none; background: transparent; color: var(--fg); font: inherit; text-align: left; cursor: pointer; }
.pro-promo-title { font-weight: 700; font-size: 0.95rem; color: var(--accent-text, var(--accent)); }
.pro-promo-text { font-size: 0.8rem; color: var(--muted); line-height: 1.35; }
.pro-promo-close { flex: 0 0 auto; min-width: 44px; min-height: 44px; border: none; background: transparent; color: var(--muted); font-size: 1.5rem; cursor: pointer; }
</style>
