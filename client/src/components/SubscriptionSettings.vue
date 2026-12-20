<template>
  <div class="sub-card" data-testid="subscription-settings">
    <p class="hint">{{ t('subscriptionSettings.intro') }}</p>

    <div v-if="view.kind === 'paid'" class="status" data-testid="subscription-paid">
      <div class="status-head">
        <strong>{{ t('subscriptionSettings.planPro') }}<template v-if="view.cycle"> · {{ t(view.cycle === 'yearly' ? 'subscriptionSettings.cycleYearly' : 'subscriptionSettings.cycleMonthly') }}</template></strong>
        <span v-if="view.badge" class="badge" :class="`badge--${view.badge}`">{{ t(`subscriptionSettings.badge${badgeName}`) }}</span>
      </div>
      <p v-if="view.textKey" class="status-text">{{ t(`subscriptionSettings.${view.textKey}`, textParams) }}</p>
    </div>

    <div v-else-if="isAdmin" class="status" data-testid="subscription-admin">
      <p class="status-text">{{ t('subscriptionSettings.adminAccess') }}</p>
    </div>

    <div v-else class="status" data-testid="subscription-none">
      <strong>{{ view.kind === 'expired' ? t('subscriptionSettings.expired') : t('subscriptionSettings.noneTitle') }}</strong>
      <p v-if="view.kind === 'none'" class="status-text">{{ t('subscriptionSettings.noneText') }}</p>
      <button type="button" class="action action--primary" data-testid="subscription-see-pro" @click="showUpgrade = true">
        {{ view.kind === 'expired' ? t('subscriptionSettings.resubscribe') : t('subscriptionSettings.seePro') }}
      </button>
    </div>

    <template v-if="view.kind === 'paid'">
      <a class="action" :href="MANAGE_SUBSCRIPTIONS_URL" data-testid="subscription-manage">{{ t('subscriptionSettings.manage') }}</a>
      <p class="hint">{{ t('subscriptionSettings.manageHint') }}</p>
    </template>
    <button v-if="purchasesAvailable" type="button" class="action" :disabled="restoring" data-testid="subscription-restore" @click="restore">
      {{ t('subscriptionSettings.restore') }}
    </button>
    <p v-if="purchasesAvailable" class="hint">{{ t('subscriptionSettings.restoreHint') }}</p>

    <UpgradeModal :show="showUpgrade" @close="showUpgrade = false" @upgraded="showUpgrade = false" />
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { useToastStore } from '@/stores/toastStore'
import { useAuthStore } from '@/stores/authStore'
import { isAdminUid } from '@/config/admin'
import { purchases } from '@/utils/purchases'
import { logger } from '@/utils/logger'
import { describeSubscription } from '@/utils/subscriptionView'
import { MANAGE_SUBSCRIPTIONS_URL } from '@/config/purchases'
import UpgradeModal from '@/components/UpgradeModal.vue'

const { t, locale } = useI18n()
const subscriptionStore = useSubscriptionStore()
const toast = useToastStore()
const authStore = useAuthStore()

const purchasesAvailable = purchases.isAvailable()
const showUpgrade = ref(false)
const restoring = ref(false)

const view = computed(() => describeSubscription(subscriptionStore.subscription))
const isAdmin = computed(() => isAdminUid(authStore.uid))
const badgeName = computed(() => ({ trial: 'Trial', canceled: 'Canceled', pastDue: 'PastDue' })[view.value.badge])
const textParams = computed(() => ({
  ...view.value.params,
  date: new Date(view.value.params?.date).toLocaleDateString(locale.value, { day: 'numeric', month: 'long' })
}))

async function restore() {
  if (restoring.value) return
  restoring.value = true
  try {
    const result = await subscriptionStore.restorePro()
    const key = result.status === 'active' ? 'upgrade.restoreDone' : result.status === 'pending' ? 'upgrade.restorePending' : 'upgrade.restoreNone'
    toast[result.status === 'active' ? 'success' : 'info'](t(key))
  } catch (error) {
    logger.error('[SubscriptionSettings] Wiederherstellen fehlgeschlagen', error?.message)
    toast.error(t('upgrade.restoreError'))
  } finally {
    restoring.value = false
  }
}
</script>

<style scoped>
.sub-card { display: grid; gap: 10px; }
.hint { margin: 0; color: var(--muted); font-size: 0.82rem; }
.status { display: grid; gap: 6px; padding: 12px 14px; border-radius: 14px; border: 1px solid var(--card-border); background: var(--card-soft, var(--surface)); }
.status-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; }
.status-text { margin: 0; color: var(--muted); font-size: 0.85rem; }
.badge { background: var(--accent); color: var(--accent-contrast, #111); border-radius: 8px; font-size: 0.7rem; font-weight: 700; padding: 2px 8px; }
.badge--canceled, .badge--pastDue { background: var(--surface-strong, var(--surface)); color: var(--fg); border: 1px solid var(--card-border); }
.action { display: flex; align-items: center; justify-content: center; min-height: 48px; padding: 10px 14px; border-radius: 14px; border: 1px solid var(--card-border); background: transparent; color: var(--fg); font: inherit; text-decoration: none; cursor: pointer; }
.action--primary { background: var(--accent); color: var(--accent-contrast, #111); border-color: transparent; font-weight: 700; }
.action:disabled { opacity: 0.6; cursor: default; }
</style>
