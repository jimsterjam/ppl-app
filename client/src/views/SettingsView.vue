<template>
  <div class="settings-view">
    <HeaderBar :title="$t('settings.title')" />
    
    <div class="settings-content">
      <SettingsSectionCard v-slot="{ close }" class="card" :title="$t('onboarding.restartTitle')">
        <p class="hint">{{ $t('onboarding.restartSubtitle') }}</p>
        <button class="legal-btn" :disabled="restartingOnboarding" @click="handleRestartOnboarding(close)">
          <span v-if="restartingOnboarding" class="spinner spin-indicator" aria-hidden="true"></span>
          <span v-else>🔄</span>
          <span>{{ $t('onboarding.restartTitle') }}</span>
        </button>
      </SettingsSectionCard>

      <SettingsSectionCard class="card" :title="$t('coach.settingsTitle')">
        <p class="hint">{{ $t('coach.settingsHint') }}</p>
        <ToggleSwitch :model-value="coachMarks.enabled" @update:model-value="coachMarks.setEnabled">
          {{ $t('coach.settingsToggle') }}
        </ToggleSwitch>
        <button class="legal-btn" type="button" @click="resetCoachMarks">
          <span>💬</span>
          <span>{{ $t('coach.settingsReset') }}</span>
        </button>
      </SettingsSectionCard>

      <!-- Nur für Gratis-Nutzer: verbleibende KI-Anfragen. Deep-Link ?open=aiQuota (Chip in Feedback/Generator). -->
      <SettingsSectionCard v-if="!subscriptionStore.isPremium" class="card" :initial-open="route.query.open === 'aiQuota'" :title="$t('aiQuota.title')">
        <AiQuotaCard />
      </SettingsSectionCard>

      <!-- Abo: erst sichtbar, wenn Pro kaufbar ist (config/features.js). -->
      <SettingsSectionCard v-if="proPurchaseEnabled" class="card" :title="$t('subscriptionSettings.title')">
        <SubscriptionSettings />
      </SettingsSectionCard>

      <SettingsSectionCard class="card" :title="$t('aiConsent.settingsTitle')">
        <p class="hint">{{ $t('aiConsent.settingsHint') }}</p>
        <ToggleSwitch :model-value="aiConsent.granted" @update:model-value="toggleAiConsent">
          {{ $t('aiConsent.settingsToggle') }}
        </ToggleSwitch>
      </SettingsSectionCard>

      <SettingsSectionCard class="card" :title="$t('postQuestions.settingsTitle')">
        <p class="hint">{{ $t('postQuestions.settingsHint') }}</p>
        <ToggleSwitch :model-value="postQuestionsEnabled" @update:model-value="togglePostQuestions">
          {{ $t('postQuestions.settingsToggle') }}
        </ToggleSwitch>
      </SettingsSectionCard>

      <SettingsSectionCard class="card" :title="$t('settings.progressRulesTitle')">
        <p class="hint">{{ $t('settings.progressRulesSubtitle') }}</p>
        <button class="legal-btn" @click="$router.push({ name: 'faqs', query: { open: 'progressRules' } })">
          <span>📈</span>
          <span>{{ $t('settings.progressRulesTitle') }}</span>
        </button>
      </SettingsSectionCard>

      <h2 class="section-title">{{ $t('settings.app') }}</h2>

      <SettingsSectionCard class="card card--app" :title="$t('settings.theme')">
        <p class="hint">{{ $t('settings.themeHint') }}</p>
        <div class="theme-options">
          <label class="opt">
            <input type="radio" name="theme" value="light" :checked="theme === 'light'" @change="set('light')" />
            <span>{{ $t('settings.light') }}</span>
          </label>
          <label class="opt">
            <input type="radio" name="theme" value="dark" :checked="theme === 'dark'" @change="set('dark')" />
            <span>{{ $t('settings.dark') }}</span>
          </label>
        </div>
      </SettingsSectionCard>

      <SettingsSectionCard class="card card--app" :title="$t('settings.colorMode')">
        <p class="hint">{{ $t('settings.colorModeHint') }}</p>
        <div class="theme-options">
          <label v-for="mode in colorModeOptions" :key="mode.value" class="opt">
            <input
              type="radio"
              name="color-mode"
              :value="mode.value"
              :checked="colorMode === mode.value"
              @change="setColorMode(mode.value)"
            />
            <span>{{ mode.label }}</span>
          </label>
        </div>
      </SettingsSectionCard>

      <SettingsSectionCard class="card card--app" :title="$t('settings.cardTone')">
        <p class="hint">{{ $t('settings.cardToneHint') }}</p>
        <div class="theme-options">
          <label v-for="tone in cardToneOptions" :key="tone.value" class="opt">
            <input
              type="radio"
              name="card-tone"
              :value="tone.value"
              :checked="cardTone === tone.value"
              @change="setCardTone(tone.value)"
            />
            <span class="tone-dot" :style="{ background: tone.swatch }" aria-hidden="true"></span>
            <span>{{ tone.label }}</span>
          </label>
        </div>
      </SettingsSectionCard>

      <SettingsSectionCard class="card card--app" :title="$t('trainingReminder.settingsTitle')">
        <TrainingReminderSettings />
      </SettingsSectionCard>

      <SettingsSectionCard class="card card--app" :title="$t('settings.weeklyGoal')">
        <p class="hint">{{ $t('settings.weeklyGoalHint') }}</p>
        <div class="goal-stepper">
          <button type="button" class="goal-step" :aria-label="$t('trainingReminder.askDecrease')" :disabled="weeklyGoal <= GOAL_MIN" @click="dec">−</button>
          <p class="goal-value" role="status" aria-live="polite">
            <strong>{{ weeklyGoal }}</strong><small>{{ $t('settings.perWeek') }}</small>
          </p>
          <button type="button" class="goal-step" :aria-label="$t('trainingReminder.askIncrease')" :disabled="weeklyGoal >= GOAL_MAX" @click="inc">+</button>
        </div>
      </SettingsSectionCard>

      <SettingsSectionCard class="card card--app" :title="$t('settings.keepAwakeTitle')">
        <p class="hint">{{ $t('settings.keepAwakeHint') }}</p>
        <div class="theme-options">
          <label v-for="mode in KEEP_AWAKE_MODES" :key="mode" class="opt">
            <input type="radio" name="keep-awake" :value="mode" :checked="keepAwakeMode === mode" @change="chooseKeepAwakeMode(mode)" />
            <span>{{ $t(`settings.keepAwake_${mode}`) }}</span>
          </label>
        </div>
      </SettingsSectionCard>

      <SettingsSectionCard class="card card--app" :title="$t('settings.language')">
        <div class="theme-options">
          <label class="opt">
            <input type="radio" name="lang" value="de" :checked="lang === 'de'" @change="setLang('de')" />
            <span>{{ $t('settings.german') }}</span>
          </label>
          <label class="opt">
            <input type="radio" name="lang" value="en" :checked="lang === 'en'" @change="setLang('en')" />
            <span>{{ $t('settings.english') }}</span>
          </label>
        </div>
      </SettingsSectionCard>

      <h2 class="section-title">{{ $t('settings.profileSection') }}</h2>

      <SettingsSectionCard v-if="accountEmail || accountProviderLabel" class="card card--profile account-info-card" :title="$t('settings.accountInfoTitle')">
        <p class="account-email">{{ accountEmail || '—' }}</p>
        <p v-if="accountProviderLabel" class="hint">{{ $t('settings.accountInfoProvider', { provider: accountProviderLabel }) }}</p>
        <p class="hint account-info-note">
          {{ $t('settings.accountInfoNote') }}
        </p>
        <div v-if="accountUid" class="account-uid-row">
          <code class="account-uid">{{ accountUid }}</code>
          <button type="button" class="uid-copy-btn" @click="copyAccountUid">{{ $t('common.copy') }}</button>
        </div>
      </SettingsSectionCard>

      <!-- Profilbild und Benutzername werden jetzt direkt im Dashboard bearbeitet (Klick auf
           Avatar bzw. Namen im Header, siehe AvatarEditor.vue/NameEditModal.vue in
           DashboardView.vue) - hier bewusst entfernt, um Settings aufzuräumen (User-Feedback:
           "so könnte man den Bereich Einstellungen aufräumen, weil dort Profilfoto und
           Profilname nicht mehr benötigt werden würden"). -->

      <!-- Development Tools Section - nur im lokalen `npm run dev` sichtbar (import.meta.env.DEV),
           NICHT in gebauten Builds (TestFlight/App Store). Vorher gab es hier zusätzlich einen
           Fünffach-Tap-Unlock, der über localStorage auch in Produktions-Builds funktionierte -
           damit konnte jeder TestFlight-Tester die QA-Tools freischalten. Jetzt komplett aus dem
           Build-Output entfernt statt nur "versteckt". -->
      <!-- data-i18n-ignore: Entwickler-Werkzeuge, nur in Dev-Builds enthalten (nicht TestFlight/App Store) -->
      <template v-if="isDevBuild">
        <SettingsSectionCard v-if="isDevelopment" class="card dev-tools" data-i18n-ignore title="🧪 Developer Tools">
          <p class="hint">Features testing and debugging tools</p>
          <button class="dev-btn" @click="goToFeatureTest">
            🚀 Open Features Test Dashboard
          </button>
          <button class="dev-btn" @click="copyIdToken">
            {{ $t('settings.copyTokenDev') }}
          </button>
          <button class="dev-btn" @click="clearDraftDebugLog">
            🧹 Draft-Debug-Log leeren (vor Reproduce antippen)
          </button>
          <button class="dev-btn" @click="copyDraftDebugLog">
            🩺 Draft-Debug-Log kopieren
          </button>
          <div class="dev-plan-toggle">
            <div class="plan-status">
              <div>
                <span>Current plan:</span>
                <strong>{{ subscription.plan }}</strong>
              </div>
              <span v-if="devPlanOverride" class="override-chip">Override: {{ devPlanOverride }}</span>
              <span v-else class="override-chip ghost">Override inactive</span>
            </div>
            <div class="dev-plan-buttons">
              <button
                v-for="plan in devPlanOptions"
                :key="plan"
                class="dev-plan-btn"
                :class="{ active: (devPlanOverride || subscription.plan) === plan }"
                @click="forcePlan(plan)"
              >
                {{ planLabels[plan] }}
              </button>
              <button
                class="dev-plan-btn ghost"
                :disabled="!devPlanOverride"
                @click="clearDevPlan"
              >
                Clear Override
              </button>
              <button
                class="dev-plan-btn ghost danger"
                @click="disableDevTools"
              >
                Hide Dev Tools
              </button>
            </div>
            <p class="hint tiny">Local-only override. Clear storage to reset.</p>
          </div>
        </SettingsSectionCard>
        <SettingsSectionCard v-else class="card dev-unlock" data-i18n-ignore title="🔒 Developer Tools">
          <p class="hint">Tap the badge below five times to unlock QA controls on this device.</p>
          <button class="dev-unlock-badge" @click="handleDevUnlockTap">
            <span v-if="devTapCount === 0">Tap 5x to unlock</span>
            <span v-else>{{ tapsRemaining }} more tap{{ tapsRemaining === 1 ? '' : 's' }}</span>
          </button>
          <p class="hint tiny">Unlock state lives in localStorage and never syncs to production users.</p>
        </SettingsSectionCard>
      </template>

      <h2 class="section-title">{{ $t('appFeedback.entryTitle') }}</h2>

      <SettingsSectionCard class="card" :title="$t('appFeedback.entryTitle')">
        <p class="hint">{{ $t('appFeedback.entrySubtitle', { email: FEEDBACK_EMAIL }) }}</p>
        <button class="legal-btn" @click="writeFeedbackMail">
          <span>✉️</span>
          <span>{{ $t('appFeedback.mailButton') }}</span>
        </button>
      </SettingsSectionCard>

      <SettingsSectionCard class="card" :title="$t('settings.legalTitle')">
        <p class="hint">{{ $t('settings.legalHint') }}</p>
        <p class="hint">{{ $t('settings.notesPrivacyHint') }}</p>
        <button class="legal-btn" @click="$router.push('/legal')">
          <span>ℹ️</span>
          <span>{{ $t('settings.legalLink') }}</span>
        </button>
        <button class="legal-btn" @click="$router.push('/privacy')">
          <span>🔒</span>
          <span>{{ $t('settings.privacyLink') }}</span>
        </button>
      </SettingsSectionCard>

      <SettingsSectionCard class="card" :title="$t('settings.exportDataTitle')">
        <p class="hint">{{ $t('settings.exportDataHint') }}</p>
        <button class="legal-btn" :disabled="isExporting" @click="handleExportData">
          <span v-if="isExporting" class="spinner spin-indicator" aria-hidden="true"></span>
          <span v-else>⬇️</span>
          <span>{{ isExporting ? $t('settings.exportDataInProgress') : $t('settings.exportDataTitle') }}</span>
        </button>
      </SettingsSectionCard>

      <SettingsSectionCard class="card danger-zone" :title="$t('settings.dangerZone')">
        <p class="hint">{{ $t('settings.dangerZoneHint') }}</p>
        <button class="danger-btn" :disabled="isDeleting" @click="showDeleteConfirm = true">
          <span v-if="isDeleting" class="spinner spin-indicator" aria-hidden="true"></span>
          <span v-else>🗑️</span>
          {{ isDeleting ? $t('settings.deleting') : $t('settings.deleteAllData') }}
        </button>
      </SettingsSectionCard>

      <SettingsSectionCard class="card danger-zone account-danger" :title="$t('settings.dangerZoneAccountTitle')">
        <p class="hint">{{ $t('settings.dangerZoneHint') }}</p>
        <button class="danger-btn account-delete-btn" :disabled="isDeletingAccount" @click="showDeleteAccountConfirm = true">
          <span v-if="isDeletingAccount" class="spinner spin-indicator" aria-hidden="true"></span>
          <span v-else>🗑️</span>
          {{ isDeletingAccount ? $t('settings.deletingAccount') : $t('settings.deleteAccount') }}
        </button>
      </SettingsSectionCard>

      <div class="app-about">
        <BrandLockup size="sm" />
        <small v-if="appVersion">{{ $t('settings.versionLine', { version: appVersion }) }}</small>
      </div>

      <!-- Nur für den Admin-Testaccount (client/src/config/admin.js). Nur Sichtbarkeit - die
           Daten gibt der Server ausschließlich mit Admin-Schlüssel + passender UID heraus.
           Bewusst nicht übersetzt (data-i18n-ignore), da nur Jimmy diesen Bereich sieht. -->
      <SettingsSectionCard v-if="showVerifierAudit" class="card" data-i18n-ignore title="Verifier-Protokoll (Admin)">
        <p class="hint">Ergebnisse der automatischen Prüfung des KI-Feedbacks (Zahlen und Regeln), letzte 30 Tage.</p>
        <VerifierAuditPanel />
      </SettingsSectionCard>
      <SettingsSectionCard v-if="showVerifierAudit" class="card" data-i18n-ignore title="Trainings-Erinnerung (Admin-Diagnose)">
        <p class="hint">Was ist geplant und warum (oder warum nicht)? Test-Mitteilung prüft die Zustellung durch iOS.</p>
        <TrainingReminderAdminPanel />
      </SettingsSectionCard>
    </div>

    <!-- Bestätigungs-Dialog. Teleport + Scroll-Lock (Modal-Muster der App, siehe CLAUDE.md):
         vorher hing das Overlay im Seiten-DOM, der Hintergrund blieb scrollbar. -->
    <Teleport to="body">
    <div v-if="showDeleteConfirm" class="modal-overlay" @click.self="!isDeleting && (showDeleteConfirm = false)">
      <div class="modal-content danger-modal">
        <div class="modal-header">
          <h3>⚠️ {{ $t('settings.confirmDelete') }}</h3>
          <button v-if="!isDeleting" class="close-btn" :aria-label="$t('common.close')" @click="showDeleteConfirm = false">×</button>
        </div>
        
        <div class="modal-body">
          <p class="warning-text">{{ $t('settings.confirmDeleteMsg') }}</p>
          
          <div class="warning-list">
            <div class="warning-item">
              <span class="warning-icon">🗄️</span>
              <span>{{ $t('settings.deleteWarning1') }}</span>
            </div>
            <div class="warning-item">
              <span class="warning-icon">📊</span>
              <span>{{ $t('settings.deleteWarning2') }}</span>
            </div>
            <div class="warning-item">
              <span class="warning-icon">⚙️</span>
              <span>{{ $t('settings.deleteWarning3') }}</span>
            </div>
          </div>
          
          <div class="confirm-input">
            <label>{{ $t('settings.typeToConfirm') }}</label>
            <input 
              v-model="confirmText" 
              type="text" 
              :placeholder="$t('settings.deletePlaceholder')"
              :disabled="isDeleting"
              autocomplete="off"
              @keyup.enter="confirmDelete"
            />
          </div>
        </div>
        
        <div class="modal-actions">
          <button class="cancel-btn" :disabled="isDeleting" @click="showDeleteConfirm = false">
            {{ $t('common.cancel') }}
          </button>
          <button 
            class="confirm-danger-btn" 
            :disabled="confirmText.toLowerCase() !== $t('settings.deletePlaceholder').toLowerCase() || isDeleting"
            @click="confirmDelete"
          >
            <span v-if="isDeleting" class="spinner spin-indicator" aria-hidden="true"></span>
            <span v-else>🗑️</span>
            {{ isDeleting ? $t('settings.deleting') : $t('settings.deleteForever') }}
          </button>
        </div>
      </div>
    </div>
    </Teleport>

    <!-- Account-Lösch-Dialog (Teleport + Scroll-Lock wie oben) -->
    <Teleport to="body">
    <div v-if="showDeleteAccountConfirm" class="modal-overlay" @click.self="!isDeletingAccount && (showDeleteAccountConfirm = false)">
      <div class="modal-content danger-modal">
        <div class="modal-header">
          <h3>⚠️ {{ $t('settings.confirmDeleteAccount') }}</h3>
          <button v-if="!isDeletingAccount" class="close-btn" :aria-label="$t('common.close')" @click="showDeleteAccountConfirm = false">×</button>
        </div>
        
        <div class="modal-body">
          <p class="warning-text">{{ $t('settings.confirmDeleteAccountMsg') }}</p>
          
          <div class="warning-list">
            <div class="warning-item">
              <span class="warning-icon">🗄️</span>
              <span>{{ $t('settings.deleteAccountWarning1') }}</span>
            </div>
            <div class="warning-item">
              <span class="warning-icon">📊</span>
              <span>{{ $t('settings.deleteAccountWarning2') }}</span>
            </div>
            <div class="warning-item">
              <span class="warning-icon">⚙️</span>
              <span>{{ $t('settings.deleteAccountWarning3') }}</span>
            </div>
            <div class="warning-item">
              <span class="warning-icon">🚫</span>
              <span>{{ $t('settings.deleteAccountWarning4') }}</span>
            </div>
          </div>
          
          <div class="confirm-input">
            <label>{{ $t('settings.typeToConfirmAccount') }}</label>
            <input 
              v-model="confirmAccountText" 
              type="text" 
              :placeholder="$t('settings.deleteAccountPlaceholder')"
              :disabled="isDeletingAccount"
              autocomplete="off"
              @keyup.enter="confirmDeleteAccount"
            />
          </div>
        </div>
        
        <div class="modal-actions">
          <button class="cancel-btn" :disabled="isDeletingAccount" @click="showDeleteAccountConfirm = false">
            {{ $t('common.cancel') }}
          </button>
          <button 
            class="confirm-danger-btn" 
            :disabled="confirmAccountText.toLowerCase() !== $t('settings.deleteAccountPlaceholder').toLowerCase() || isDeletingAccount"
            @click="confirmDeleteAccount"
          >
            <span v-if="isDeletingAccount" class="spinner spin-indicator" aria-hidden="true"></span>
            <span v-else>🗑️</span>
            {{ isDeletingAccount ? $t('settings.deletingAccount') : $t('settings.deleteAccountForever') }}
          </button>
        </div>
      </div>
    </div>
    </Teleport>

  </div>
</template>

<script setup>
import HeaderBar from '../components/HeaderBar.vue'
import { sendFeedbackMail, FEEDBACK_EMAIL } from '../utils/feedbackMail'
import { storeToRefs } from 'pinia'
import { useThemeStore, ACCENT_MODES } from '@/stores/themeStore'
import { CARD_TONES, CARD_TONE_COLORS } from '@/config/cardTones'
import { useSettingsStore } from '@/stores/settingsStore'
import { useUserStore } from '@/stores/userStore'
import { useSubscriptionStore } from '@/stores/subscriptionStore'
import { useOnboardingStore } from '@/stores/onboardingStore'
import { useCoachMarkStore } from '@/stores/coachMarkStore'
import { useToastStore } from '@/stores/toastStore'
import { useAiConsentStore } from '@/stores/aiConsentStore'
import { isQuestionsEnabled, setQuestionsEnabled } from '@/utils/postWorkoutQuestionPrefs'
import { useAuthStore } from '@/stores/authStore'
import { useI18n } from 'vue-i18n'
import { computed, ref, watch, onBeforeUnmount, onMounted } from 'vue'
import { useScrollLock } from '@/composables/useScrollLock'
import { useRouter, useRoute } from 'vue-router'
import { initFirebaseAuth, useFirebaseAuth } from '@/utils/firebaseAuth'
import { logger } from '@/utils/logger'
import { removePref } from '@/utils/userScopedStorage'
import { deleteAllWorkouts } from '@/api/workouts'
import { isOnline, db } from '@/utils/offlineStorage'
import { exportAccountData } from '@/api/account'
import { isAdminUid } from '@/config/admin'
import SettingsSectionCard from '../components/SettingsSectionCard.vue'
import SubscriptionSettings from '../components/SubscriptionSettings.vue'
import { usePurchaseEnabled } from '@/composables/usePurchaseEnabled'
import ToggleSwitch from '../components/ToggleSwitch.vue'
import TrainingReminderSettings from '../components/TrainingReminderSettings.vue'
import { getTrainingReminderDiagnostics } from '@/utils/trainingReminder'
import TrainingReminderAdminPanel from '../components/TrainingReminderAdminPanel.vue'
import BrandLockup from '../components/BrandLockup.vue'
import { App as CapacitorApp } from '@capacitor/app'
import AiQuotaCard from '../components/AiQuotaCard.vue'
import VerifierAuditPanel from '../components/VerifierAuditPanel.vue'
import { KEEP_AWAKE_MODES, getKeepAwakeMode, setKeepAwakeMode } from '../utils/keepAwakeGuard'

const proPurchaseEnabled = usePurchaseEnabled()

const themeStore = useThemeStore()
const { theme, colorMode, cardTone } = storeToRefs(themeStore)
const set = (t) => themeStore.setTheme(t)
const setColorMode = (mode) => themeStore.setColorMode(mode)
const setCardTone = (tone) => themeStore.setCardTone(tone)
// Kartenfarben (config/cardTones.js): eine Farbe mehr dort = eine Option mehr hier (Name: settings.cardTone<Name>).
// Der Farbpunkt zeigt den Ton des gerade aktiven Modus.
const cardToneOptions = computed(() => CARD_TONES.map((value) => ({
  value,
  label: $t(`settings.cardTone${value[0].toUpperCase()}${value.slice(1)}`),
  swatch: CARD_TONE_COLORS[value][theme.value === 'light' ? 'light' : 'dark'].card
})))
// Die Liste kommt aus dem Store (ACCENT_MODES): eine Farbe mehr dort = eine Option mehr hier (Name: settings.colorMode<Name>)
const colorModeOptions = computed(() => ACCENT_MODES.map((value) => ({
  value,
  label: $t(`settings.colorMode${value[0].toUpperCase()}${value.slice(1)}`)
})))

// Konto-Info: zeigt an, mit welcher E-Mail/Anbieter man gerade eingeloggt ist. Wichtig, weil
// E-Mail/Passwort-, Google- und Apple-Logins bei Firebase eigenständige Konten ohne
// automatische Verknüpfung sind - ohne diese Anzeige war für Nutzer nicht erkennbar, dass ein
// "leeres" Konto nach Login mit einem anderen Anbieter schlicht ein anderes Konto ist.
const authStore = useAuthStore()
const accountEmail = computed(() => authStore.user?.email || '')
const accountUid = computed(() => authStore.user?.uid || '')
const showVerifierAudit = computed(() => isAdminUid(accountUid.value))
const accountProviderLabel = computed(() => {
  const providerId = authStore.user?.providerId || ''
  if (providerId === 'apple.com') return 'Apple'
  if (providerId === 'google.com') return 'Google'
  if (providerId === 'password') return $t('settings.accountProviderPassword')
  return ''
})

// Allgemeiner Feedback-Bereich (per E-Mail, siehe utils/feedbackMail.js) + "Einführungsguide erneut
// starten" (setzt nur completedAt/skippedAt zurück, siehe onboardingStore.js/restartFlow).
const onboardingStore = useOnboardingStore()
// Sprechblasen (Hinweise): ein-/ausschalten und erneut anzeigen.
const coachMarks = useCoachMarkStore()
function resetCoachMarks() {
  coachMarks.resetAll()
  toast.show($t('coach.resetDone'), { type: 'success', duration: 2200 })
}
function writeFeedbackMail() { sendFeedbackMail({ t: $t, toast }) }
const restartingOnboarding = ref(false)

async function handleRestartOnboarding(closeSection) {
  if (restartingOnboarding.value) return
  restartingOnboarding.value = true
  // Das Einstellungs-Fenster mit dem Knopf muss zu sein, sonst bleibt es nach dem Guide offen stehen.
  closeSection?.()
  try {
    const token = await getIdTokenSafe()
    await onboardingStore.restartFlow(token)
    // Kein Erfolgs-Toast hier: das Öffnen des Einführungsguide-Overlays direkt danach ist
    // selbst schon die sichtbare Bestätigung - ein zusätzlicher "Aktualisiert"-Toast war
    // redundant und wirkte irritierend (Rückmeldung: "unnötig").
  } catch (e) {
    toast.show(e?.message || $t('common.error'), { type: 'error', duration: 2200 })
  } finally {
    restartingOnboarding.value = false
  }
}

// Praktisch fürs Support-/Debugging (z.B. um zwei Konten für eine Migration eindeutig zu
// identifizieren, siehe scripts/migrateUserId.js) - die UID selbst ist keine geheime
// Information, sie steht ohnehin in jedem Server-Log und jedem ID-Token.
async function copyAccountUid() {
  if (!accountUid.value) return
  try {
    await navigator.clipboard.writeText(accountUid.value)
    toast.show($t('settings.accountUidCopied'), { type: 'success', duration: 2000 })
  } catch (err) {
    logger.warn('[Settings] UID konnte nicht kopiert werden', err?.message)
  }
}

// Wochenziel
const settings = useSettingsStore()
const { weeklyGoal } = storeToRefs(settings)

// Profilbild und Benutzername werden jetzt direkt im Dashboard bearbeitet (siehe
// components/AvatarEditor.vue, components/NameEditModal.vue, DashboardView.vue) - die komplette
// bisherige Avatar-/Crop-/Username-Logik wurde von hier dorthin verschoben, nicht dupliziert.

const GOAL_MIN = 1
const GOAL_MAX = 14
function setGoal(v) { settings.setWeeklyGoal(v) }
function inc() { setGoal((weeklyGoal.value || 4) + 1) }
function dec() { setGoal((weeklyGoal.value || 4) - 1) }

// Display im Training (Akku)
const keepAwakeMode = ref(getKeepAwakeMode())
function chooseKeepAwakeMode(mode) {
  keepAwakeMode.value = mode
  setKeepAwakeMode(mode)
}

// Sprache
const { locale, t: $t } = useI18n()
const lang = computed(() => locale.value)
function setLang(l) {
  locale.value = l
  settings.setLanguage(l)
}

// Subscription testing helpers
const subscriptionStore = useSubscriptionStore()
const { subscription, devPlanOverride } = storeToRefs(subscriptionStore)
const devPlanOptions = ['free', 'pro', 'elite']
const planLabels = {
  free: 'Free',
  pro: 'Pro',
  elite: 'Elite'
}

const router = useRouter()
const route = useRoute()
const toast = useToastStore()

// App-Version für die Fußzeile (nur in der nativen App verfügbar; im Browser bleibt sie leer).
const appVersion = ref('')
onMounted(async () => {
  try {
    const info = await CapacitorApp.getInfo()
    appVersion.value = info?.version ? `${info.version}${info.build ? ` (${info.build})` : ''}` : ''
  } catch { /* Web/Dev: nicht implementiert */ }
})
const aiConsent = useAiConsentStore()

// Fragen nach dem Training (Backlog F16): pro Konto, Standard an.
const postQuestionsEnabled = ref(isQuestionsEnabled())
function togglePostQuestions(next) {
  postQuestionsEnabled.value = !!next
  setQuestionsEnabled(!!next)
}

async function toggleAiConsent(next) {
  if (next) {
    // Fenster mit dem Einwilligungstext; bei "Nicht jetzt" bleibt der Schalter aus (Zustand kommt aus dem Store).
    await aiConsent.request()
    return
  }
  const ok = await aiConsent.revoke()
  toast.show(ok ? $t('aiConsent.settingsRevoked') : $t('aiConsent.settingsError'), { type: ok ? 'info' : 'error' })
}
const userStore = useUserStore()

const readDevToolsFlag = () => {
  try {
    return localStorage.getItem('enableDevTools') === 'true'
  } catch {
    return false
  }
}

const devToolsUnlocked = ref(readDevToolsFlag())
const devTapCount = ref(0)
const DEV_UNLOCK_TAPS = 5
const tapsRemaining = computed(() => Math.max(0, DEV_UNLOCK_TAPS - devTapCount.value))
let devTapTimer = null

const persistDevFlag = (state) => {
  try {
    if (state) {
      localStorage.setItem('enableDevTools', 'true')
    } else {
      localStorage.removeItem('enableDevTools')
    }
  } catch {}
}

const enableDevTools = () => {
  if (devToolsUnlocked.value) return
  devToolsUnlocked.value = true
  persistDevFlag(true)
  devTapCount.value = 0
  toast.show('Developer tools unlocked for this device', { type: 'success', duration: 2500 })
}

const disableDevTools = () => {
  if (!devToolsUnlocked.value) return
  devToolsUnlocked.value = false
  persistDevFlag(false)
  devTapCount.value = 0
  toast.show('Developer tools hidden', { type: 'info', duration: 2000 })
}

const handleDevUnlockTap = () => {
  if (devToolsUnlocked.value || import.meta.env.DEV) return
  devTapCount.value += 1
  if (devTapTimer) {
    clearTimeout(devTapTimer)
  }
  devTapTimer = setTimeout(() => {
    devTapCount.value = 0
  }, 1500)
  if (devTapCount.value >= DEV_UNLOCK_TAPS) {
    devTapCount.value = 0
    enableDevTools()
  }
}

onBeforeUnmount(() => {
  if (devTapTimer) {
    clearTimeout(devTapTimer)
  }
})

const isDevelopment = computed(() => import.meta.env.DEV || devToolsUnlocked.value)

// Steuert, ob die komplette Developer-Tools-Sektion (inkl. Tap-Unlock-Badge) überhaupt gerendert
// wird - true nur im lokalen `npm run dev`. In jedem `vite build`-Output (also auch TestFlight)
// ist das false, die Sektion verschwindet komplett statt nur "versteckt" zu sein.
const isDevBuild = import.meta.env.DEV

// Navigation to features test
const goToFeatureTest = () => {
  router.push('/features-test')
}

// Auth Helpers
async function getIdTokenSafe() {
  try {
    await initFirebaseAuth()
    const { getIdToken } = useFirebaseAuth()
    return await getIdToken().catch(() => null)
  } catch (e) {
    logger.warn('[SettingsView] getIdTokenSafe failed:', e?.message || e)
    return null
  }
}
const showDeleteConfirm = ref(false)
const confirmText = ref('')
const isDeleting = ref(false)

// Diagnose für den "Daten werden bei App-Resume zurückgesetzt"-Bug: sammelt den
// laufenden Lifecycle-Log aus WorkoutDetailView.vue (logDiagnostic(), Key
// bro_split_load_diagnostics_v1 - letzte 40 Events: load-start, autosave, lifecycle-
// persist, app-state-change, active-draft-id-migrated, ...) zusammen mit dem aktuellen
// Active-Draft und dem Route-Resume-Snapshot, damit man nach einem Reproduce sofort
// sieht, WAS beim Zurückkehren tatsächlich passiert ist (Remount? Cold Start? Draft-
// Lookup verfehlt?), statt weiter zu raten.
async function copyDraftDebugLog() {
  try {
    const diagnostics = JSON.parse(localStorage.getItem('bro_split_load_diagnostics_v1') || '[]')
    const resumeSnapshot = JSON.parse(localStorage.getItem('app_resume_state_v1') || 'null')
    const activeDraftKeys = Object.keys(localStorage).filter((k) => k.startsWith('active_workout_'))
    const activeDrafts = Object.fromEntries(
      activeDraftKeys.map((k) => {
        try { return [k, JSON.parse(localStorage.getItem(k))] } catch { return [k, null] }
      })
    )
    const payload = {
      generatedAt: new Date().toISOString(),
      diagnostics,
      resumeSnapshot,
      activeDrafts,
      // Trainings-Erinnerung: Einstellungen, Erlaubnis, bei iOS geplante Mitteilung (Diagnose 11.11.)
      trainingReminder: await getTrainingReminderDiagnostics(settings)
    }
    const text = JSON.stringify(payload, null, 2)
    if (navigator?.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      toast.show(`Debug-Log kopiert (${diagnostics.length} Events)`, { type: 'success', duration: 1800 })
    } else {
      logger.debug('[SettingsView] Draft-Debug-Log:', text)
      toast.show('Clipboard nicht verfügbar, siehe Konsole', { type: 'info', duration: 1800 }) // i18n-ignore (Dev-Tool)
    }
  } catch (e) {
    toast.show('Debug-Log konnte nicht erstellt werden', { type: 'error', duration: 1600 }) // i18n-ignore (Dev-Tool)
  }
}

// Leert den rollierenden Diagnose-Puffer VOR einem gezielten Reproduktionsversuch, damit das
// danach kopierte Log garantiert nur den einen aktuellen Testlauf enthält, statt bis zu 100
// Events aus mehreren, teils Stunden auseinanderliegenden Sessions zu vermischen (das hat
// beim letzten Mal zu einer Fehlanalyse anhand veralteter Log-Einträge geführt).
function clearDraftDebugLog() {
  try {
    localStorage.removeItem('bro_split_load_diagnostics_v1')
    toast.show('Debug-Log geleert', { type: 'success', duration: 1400 })
  } catch (e) {
    toast.show('Log konnte nicht geleert werden', { type: 'error', duration: 1600 }) // i18n-ignore (Dev-Tool)
  }
}

async function copyIdToken() {
  try {
    const token = await getIdTokenSafe()
    if (!token) {
      toast.show('Kein Token (nicht eingeloggt)', { type: 'info', duration: 1600 }) // i18n-ignore (Dev-Tool)
      return
    }
    if (!navigator?.clipboard?.writeText) {
      toast.show('Clipboard nicht verfügbar', { type: 'info', duration: 1600 }) // i18n-ignore (Dev-Tool)
      return
    }
    await navigator.clipboard.writeText(token)
    toast.show('Token kopiert', { type: 'success', duration: 1400 }) // i18n-ignore (Dev-Tool)
  } catch (e) {
    toast.show('Kopieren fehlgeschlagen', { type: 'error', duration: 1600 }) // i18n-ignore (Dev-Tool)
  }
}

const forcePlan = (plan) => {
  subscriptionStore.setDevPlanOverride(plan)
  toast.show(`Local plan set to ${planLabels[plan]}`, { type: 'success', duration: 2000 })
}

const clearDevPlan = () => {
  subscriptionStore.clearDevPlanOverride()
  toast.show('Cleared local plan override', { type: 'info', duration: 2000 })
}

const showDeleteAccountConfirm = ref(false)

// Hintergrund-Scroll sperren, solange einer der beiden Lösch-Dialoge offen ist.
const { lock: lockBodyScroll, unlock: unlockBodyScroll } = useScrollLock()
const anyDeleteDialogOpen = computed(() => showDeleteConfirm.value || showDeleteAccountConfirm.value)
watch(anyDeleteDialogOpen, (open) => (open ? lockBodyScroll() : unlockBodyScroll()))
onBeforeUnmount(unlockBodyScroll)
const confirmAccountText = ref('')
const isDeletingAccount = ref(false)

const isExporting = ref(false)

// DSGVO Art. 15/20: lädt alle personenbezogenen Daten des Nutzers als JSON-Datei herunter
// (siehe server/routes/account.js GET /export). Der Download läuft rein clientseitig über einen
// Blob - keine serverseitige Datei, nichts bleibt auf dem Gerät liegen außer der vom Nutzer
// selbst gespeicherten Datei.
async function handleExportData() {
  if (isExporting.value) return
  isExporting.value = true
  try {
    const token = await getIdTokenSafe()
    const data = await exportAccountData(token)
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `ppl-fundamentals-daten-${data?.uid || 'export'}.json`
    document.body.appendChild(link)
    link.click()
    link.remove()
    URL.revokeObjectURL(url)
    toast.show($t('settings.exportDataSuccess'), { type: 'success', duration: 3000 })
  } catch (e) {
    logger.warn('[SettingsView] Datenexport fehlgeschlagen:', e?.message || e)
    toast.show($t('settings.exportDataError'), { type: 'error' })
  } finally {
    isExporting.value = false
  }
}

function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(() => reject(new Error(`${label} timeout`)), ms)
    })
  ])
}

async function confirmDelete() {
  logger.debug('🔴 confirmDelete aufgerufen!')
  logger.debug('Eingabe:', confirmText.value)
  logger.debug('Erwartet:', $t('settings.deletePlaceholder'))
  logger.debug('Vergleich:', confirmText.value.toLowerCase(), '===', $t('settings.deletePlaceholder').toLowerCase())

  if (confirmText.value.toLowerCase() !== $t('settings.deletePlaceholder').toLowerCase()) {
    logger.debug('❌ Validierung fehlgeschlagen - Funktion beendet')
    return
  }

  logger.debug('✅ Validierung erfolgreich - starte Löschung')

  if (isDeleting.value) {
    logger.debug('❌ Bereits am Löschen - Funktion beendet')
    return
  }
  isDeleting.value = true

  try {
    logger.debug('🔄 Starte Löschvorgang...')

    // 1. MongoDB: Alle Workouts des Users löschen (nur online)
    if (isOnline()) {
      try {
        logger.debug('🔑 Hole Auth-Token...')
        const token = await getIdTokenSafe()
        logger.debug('🔑 Token erhalten:', !!token, token ? `${token.substring(0,20)}...` : 'null')

        if (token) {
          logger.debug('🗑️ Lösche alle Workouts aus MongoDB...')
          const result = await withTimeout(deleteAllWorkouts(token), 6000, 'deleteAllWorkouts')
          logger.debug('✅ MongoDB-Workouts gelöscht:', result)
        } else {
          logger.warn('⚠️ Kein Auth-Token - MongoDB-Löschung übersprungen')
        }
      } catch (error) {
        // Fortfahren mit lokaler Löschung – Fehler hier ist unkritisch
        try {
          const msg = error?.message || JSON.stringify(error) || String(error)
          logger.warn('⚠️ MongoDB-Löschung nicht durchgeführt (fahre fort):', msg)
        } catch {
          logger.warn('⚠️ MongoDB-Löschung nicht durchgeführt (fahre fort)')
        }
      }
    } else {
      logger.warn('⚠️ Offline: MongoDB-Löschung übersprungen')
    }

    logger.debug('🧹 Lösche lokale Daten (gezielt, ohne Logout)...')

    // 2. Frontend Store: Alle Workouts aus dem Store löschen
    logger.debug('Store vor Löschung:', userStore.workouts.length, 'Workouts')
    userStore.$patch({ workouts: [], stats: null, workoutsLoaded: false, workoutsLoadedAt: 0 })
    logger.debug('Store nach Löschung:', userStore.workouts.length, 'Workouts')
    logger.debug('Store nach Löschung:', userStore.workouts.length, 'Workouts')
    
    // 3. LocalStorage: nur app-spezifische Daten löschen (ohne Auth/OAuth)
    try {
      logger.debug('🧹 Entferne App-Caches aus LocalStorage')
      const keys = Object.keys(localStorage)
      keys.forEach((key) => {
        if (
          key.startsWith('bro_split_') ||
          key.startsWith('wb_') ||
          key === 'exercise_media_cache_index_v2' ||
          key === 'enableDevTools'
        ) {
          localStorage.removeItem(key)
        }
      })
    } catch {}
    // Sprache des angemeldeten Kontos (Schlüssel mit UID, siehe utils/userScopedStorage.js)
    removePref('app-lang')

    // 4. SessionStorage: gezielt Drafts/temporäres löschen
    try {
      logger.debug('🧹 Entferne Drafts aus SessionStorage')
      const keys = Object.keys(sessionStorage)
      keys.forEach(k => { if (k.includes('workout_detail_draft')) sessionStorage.removeItem(k) })
    } catch {}

    // 5. IndexedDB: lokale Workouts und Caches leeren
    try {
      await db.workouts.clear()
      await db.exercises.clear()
      await db.syncQueue.clear()
      await db.metadata.clear()
      logger.debug('🧹 IndexedDB Workouts geleert')
    } catch (e) {
      logger.warn('⚠️ Konnte IndexedDB Workouts nicht leeren:', e?.message || e)
    }

    // 6. Filesystem Cache: Exercise Media Cache löschen
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem')
      await Filesystem.rmdir({ path: 'exercise-media-v2', directory: Directory.Cache, recursive: true })
      logger.debug('🧹 Exercise Media Cache gelöscht')
    } catch (e) {
      logger.warn('⚠️ Konnte Exercise Media Cache nicht löschen:', e?.message || e)
    }

    logger.debug('✅ Löschvorgang abgeschlossen')

    // 5. Dialog schließen
    showDeleteConfirm.value = false
    confirmText.value = ''

    // 6. Feedback geben
    toast.show($t('settings.deleteSuccess'), { type: 'success', duration: 3000 })

    // 7. Auf aktueller Route bleiben (kein Logout/Redirect)
    logger.debug('🏠 Bleibe auf Settings-View, kein Logout')

    // 8. Optional: Store refresh für sofortiges UI-Update
    logger.debug('🔄 Force refresh der Workout-Daten...')
    try {
      const token = await getIdTokenSafe()
      logger.debug('[Delete] token len', token?.length, token?.slice(0,20));
      await withTimeout(userStore.loadWorkouts(token, { force: true }), 6000, 'loadWorkouts')
      logger.debug('✅ Workouts neu geladen')
    } catch (e) {
      // Bei Fehler: Store bleibt leer – UI ist bereits bereinigt
      logger.warn('⚠️ Neu-Laden fehlgeschlagen, Store bleibt leer')
    }
  } catch (error) {
    logger.error('❌ Fehler beim Löschen der Daten:', error)
    logger.error('Fehler Details:', error.message, error.stack)
    toast.show($t('settings.deleteError'), { type: 'error' })

    // Trotzdem Dialog schließen
    showDeleteConfirm.value = false
    confirmText.value = ''
  } finally {
    isDeleting.value = false
    logger.debug('🏁 Löschvorgang beendet (finally)')
  }
}

async function confirmDeleteAccount() {
  if (confirmAccountText.value.toLowerCase() !== $t('settings.deleteAccountPlaceholder').toLowerCase()) {
    return
  }

  if (isDeletingAccount.value) return
  isDeletingAccount.value = true

  try {
    // 1. Firebase Auth initialisieren
    await initFirebaseAuth()
    const { deleteCurrentAccount, getIdToken } = useFirebaseAuth()

    // Hole wirklich das Token (nicht die Funktions-Referenz) und logge Länge + Prefix
    const token = await getIdToken().catch(() => null)
    logger.debug('[Debug] ID token len', token?.length, token?.slice(0, 20))

    // Debug: aktuelles ID Token anzeigen
    const debugToken = await getIdToken().catch(() => null)
    logger.debug('[SettingsView] Delete account token:', debugToken)

    // 2. Firebase-Account löschen
    await deleteCurrentAccount(confirmAccountText.value)

    // 3. Frontend Cleanup
    localStorage.clear()
    sessionStorage.clear()
    toast.show($t('settings.deleteAccountSuccess'), { type: 'success', duration: 3000 })

    // 4. Nach Löschen zur Welcome-Seite navigieren
    setTimeout(() => {
      router.push({ name: 'welcome' })
    }, 100)

  } catch (error) {
    // War vorher "logger.error('...', error)" - Error-Objekte serialisieren über
    // JSON.stringify/den nativen Log-Bridge-Pfad auf iOS als "{}" (message/stack sind nicht
    // enumerable), dadurch war der eigentliche Fehlergrund in den Logs unsichtbar. Jetzt
    // explizit die lesbare Nachricht mitloggen.
    logger.error('Account deletion failed:', error?.message || String(error))
    toast.show($t('settings.deleteAccountError'), { type: 'error' })
  } finally {
    isDeletingAccount.value = false
    showDeleteAccountConfirm.value = false
    confirmAccountText.value = ''
  }
}


// Toast-Settings entfernt – Toaster ist fest oben
</script>

<style scoped>
.app-about { display: flex; flex-direction: column; align-items: center; gap: 0.3rem; margin: 1.5rem 0 0.5rem; color: var(--muted); }
.settings-view {
  min-height: 100vh;
  background: var(--bg);
  color: var(--fg);
}

.settings-content {
  padding: 20px;
  padding-bottom: 90px; /* Platz für BottomNav */
  max-width: 920px;
  margin: 0 auto;
  display: grid;
  gap: 14px;
}

.spinner {
  width: 16px;
  height: 16px;
  border-radius: 999px;
  border: 2px solid color-mix(in srgb, var(--fg) 20%, transparent);
  border-top-color: var(--fg-strong);
  display: inline-block;
  animation: spin 0.8s linear infinite;
  margin-right: 8px;
}

@keyframes spin {
  to { transform: rotate(360deg); }
}

.card--app {
  border-color: color-mix(in srgb, var(--powder) 22%, var(--card-border));
}

.card--profile {
  border-color: color-mix(in srgb, var(--accent) 26%, var(--card-border));
}


.hint { color: var(--muted); margin: 4px 0 12px; }

.account-email {
  font-weight: 600;
  font-size: 1.05rem;
  margin: 4px 0 2px;
  word-break: break-all;
}

.account-info-note {
  font-size: 0.82rem;
  margin-top: 4px;
}

.account-uid-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  flex-wrap: wrap;
}

.account-uid {
  font-size: 0.72rem;
  color: var(--muted);
  background: color-mix(in srgb, var(--surface) 60%, transparent);
  border: 1px solid var(--card-border);
  border-radius: 6px;
  padding: 4px 8px;
  word-break: break-all;
}

.uid-copy-btn {
  background: transparent;
  border: 1px solid var(--card-border);
  color: var(--fg);
  border-radius: 6px;
  padding: 4px 10px;
  font-size: 0.78rem;
  cursor: pointer;
}


.text-input {
  width: 100%;
  padding: 12px 12px;
  border-radius: 10px;
  border: 1px solid var(--card-border);
  background: var(--surface);
  color: var(--fg);
  font-size: 1rem;
  font-weight: 600;
}

.text-input::placeholder {
  color: color-mix(in srgb, var(--muted) 80%, transparent);
  font-weight: 600;
}

.text-input:focus {
  outline: none;
  border-color: color-mix(in srgb, var(--accent-color) 45%, var(--card-border));
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent-color) 18%, transparent);
}

.outline-btn {
  background: transparent;
  color: var(--fg);
  border: 1px solid var(--card-border);
  border-radius: 10px;
  padding: 10px 12px;
  font-weight: 700;
  cursor: pointer;
}

.outline-btn:disabled {
  opacity: 0.7;
  cursor: not-allowed;
}

.theme-options { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.tone-dot { width: 14px; height: 14px; border-radius: 50%; border: 1px solid var(--line-strong); flex: none; }
.opt { display: inline-flex; gap: 8px; align-items: center; background: var(--surface); border: 1px solid var(--card-border); padding: 8px 10px; border-radius: 10px; }
.toggle { margin-left: auto; background: var(--accent); color: var(--accent-contrast, #060606); border: none; border-radius: 10px; padding: 10px 12px; }

.goal-stepper { display: flex; align-items: center; justify-content: center; gap: 22px; padding: 6px 0; }
.goal-step { width: 48px; height: 48px; padding: 0; border-radius: 50%; border: 1px solid var(--card-border); background: transparent; color: var(--fg); font: inherit; font-size: 1.4rem; font-weight: 700; cursor: pointer; }
.goal-step:disabled { opacity: 0.35; cursor: default; }
.goal-value { margin: 0; display: grid; justify-items: center; min-width: 84px; }
.goal-value strong { font-size: 1.9rem; line-height: 1.1; font-variant-numeric: tabular-nums; }
.goal-value small { color: var(--muted); font-size: 0.85rem; }

/* Danger Zone */
.danger-zone {
  border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent);
  background: color-mix(in srgb, var(--danger) 5%, var(--card-bg));
}

.danger-zone h3 {
  color: var(--danger);
  margin-bottom: 8px;
}

.account-danger {
  margin-top: 20px;
}

.account-delete-btn {
  background: linear-gradient(135deg, var(--danger) 0%, color-mix(in srgb, var(--danger) 80%, black) 100%);
  color: white;
  border: none;
  padding: 12px 20px;
  border-radius: 10px;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  margin-top: 12px;
  transition: all 0.2s ease;
  width: 100%;
}

.account-delete-btn:hover:not(:disabled) {
  transform: translateY(-1px);
  box-shadow: 0 4px 12px rgba(239, 68, 68, 0.3);
}

.account-delete-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}

.danger-btn {
  width: 100%;
  background: transparent;
  border: 2px solid var(--danger);
  color: var(--danger);
  padding: 12px 20px;
  border-radius: 10px;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  margin-top: 12px;
  transition: all 0.2s ease;
}

.danger-btn:hover {
  background: color-mix(in srgb, var(--danger) 10%, transparent);
  transform: translateY(-1px);
}

.danger-btn:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}

.danger-btn:disabled:hover {
  transform: none;
  background: transparent;
}

/* Modal */
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.7);
  backdrop-filter: blur(4px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 9999;
  padding: 20px;
}

.modal-content {
  background: var(--card-bg);
  border: 1px solid var(--card-border);
  border-radius: 16px;
  max-width: 500px;
  width: 100%;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.3);
  overflow: hidden;
  max-height: calc(100vh - 40px);
  display: flex;
  flex-direction: column;
}

.modal-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 24px 24px 0;
  margin-bottom: 16px;
}

.modal-header h3 {
  color: var(--fg);
  margin: 0;
  font-size: 1.3rem;
  font-weight: 600;
}

.modal-content.danger-modal .modal-header h3 {
  color: var(--danger);
}

.close-btn {
  background: none;
  border: none;
  color: var(--muted);
  font-size: 1.5rem;
  cursor: pointer;
  padding: 4px 8px;
  border-radius: 4px;
  transition: all 0.2s ease;
}

.close-btn:hover {
  background: var(--surface);
  color: var(--fg);
}

.modal-body {
  padding: 0 24px 24px;
  overflow: auto;
}

.warning-text {
  color: var(--muted);
  margin-bottom: 20px;
  line-height: 1.5;
  font-size: 0.95rem;
}

.warning-list {
  margin-bottom: 24px;
  border: 1px solid color-mix(in srgb, var(--danger) 30%, transparent);
  border-radius: 8px;
  padding: 16px;
  background: color-mix(in srgb, var(--danger) 5%, transparent);
}

.warning-item {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
  font-size: 0.9rem;
  color: var(--fg);
}

.warning-item:last-child {
  margin-bottom: 0;
}

.warning-icon {
  font-size: 1.1rem;
  width: 20px;
  text-align: center;
}

.confirm-input {
  margin-bottom: 24px;
}

.confirm-input label {
  display: block;
  color: var(--fg);
  font-weight: 500;
  margin-bottom: 8px;
  font-size: 0.9rem;
}

.confirm-input input {
  width: 100%;
  padding: 12px;
  border: 2px solid var(--card-border);
  border-radius: 8px;
  background: var(--surface);
  color: var(--fg);
  font-size: 1rem;
  transition: border-color 0.2s ease;
}

.confirm-input input:focus {
  outline: none;
  border-color: var(--danger);
}

.confirm-input input:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}

.modal-actions {
  display: flex;
  gap: 12px;
  justify-content: flex-end;
}

.cancel-btn {
  background: var(--surface);
  border: 1px solid var(--card-border);
  color: var(--fg);
  padding: 10px 20px;
  border-radius: 8px;
  font-size: 1rem;
  cursor: pointer;
  transition: all 0.2s ease;
}

.cancel-btn:hover {
  background: color-mix(in srgb, var(--fg) 10%, var(--surface));
}

.confirm-danger-btn {
  background: var(--danger);
  border: none;
  color: white;
  padding: 10px 24px;
  border-radius: 8px;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}

.confirm-danger-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--danger) 85%, black);
  transform: translateY(-1px);
}

.confirm-danger-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* Developer Tools */
.dev-tools {
  border: 2px solid #22c55e;
  background: color-mix(in srgb, #22c55e 5%, transparent);
}

.dev-tools h3 {
  color: #22c55e;
}

.dev-btn {
  background: linear-gradient(135deg, #22c55e 0%, #16a34a 100%);
  color: white;
  border: none;
  padding: 16px 24px;
  border-radius: 12px;
  font-size: 1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
  width: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.dev-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 25px rgba(34, 197, 94, 0.3);
}

.dev-plan-toggle {
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid color-mix(in srgb, #22c55e 35%, transparent);
}

.plan-status {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 0.95rem;
}

.override-chip {
  background: rgba(34, 197, 94, 0.15);
  border: 1px solid rgba(34, 197, 94, 0.4);
  color: #15803d;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 0.85rem;
}

.override-chip.ghost {
  opacity: 0.6;
  border-style: dashed;
}

.dev-plan-buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 12px;
}

.dev-plan-btn {
  flex: 1 1 90px;
  min-width: 90px;
  background: rgba(34, 197, 94, 0.08);
  color: #15803d;
  border: 1px solid rgba(34, 197, 94, 0.5);
  border-radius: 10px;
  padding: 10px 12px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.2s ease;
}

.dev-plan-btn.active {
  background: linear-gradient(135deg, #166534 0%, #15803d 100%);
  color: #fff;
  border-color: transparent;
  box-shadow: 0 6px 16px rgba(21, 128, 61, 0.3);
}

.dev-plan-btn.ghost {
  border: 1px dashed rgba(34, 197, 94, 0.7);
  background: transparent;
  color: rgba(34, 197, 94, 0.9);
  flex: 1 1 140px;
}

.dev-plan-btn.ghost.danger {
  border-color: rgba(248, 113, 113, 0.6);
  color: #b91c1c;
}

.dev-plan-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.hint.tiny {
  margin-top: 8px;
  font-size: 0.75rem;
}

.dev-unlock {
  border: 2px dashed #93c5fd;
  background: color-mix(in srgb, #93c5fd 12%, transparent);
}

.dev-unlock-badge {
  width: 100%;
  margin-top: 12px;
  background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
  color: white;
  border: none;
  border-radius: 999px;
  padding: 12px 16px;
  font-weight: 600;
  cursor: pointer;
  transition: transform 0.2s ease, box-shadow 0.2s ease;
}

.dev-unlock-badge:active {
  transform: scale(0.98);
}

/* Toast Einstellungen entfernt */
</style>
