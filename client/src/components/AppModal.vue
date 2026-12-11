<template>
  <teleport to="body">
    <div v-if="modelValue" class="modal-overlay" role="presentation" @click.self="overlayClick">
      <div
        ref="dialogEl"
        tabindex="-1"
        :class="['modal', 'glass-strong', type, modalClass]"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="title ? 'modal-title' : null"
      >
        <div class="modal-header">
          <h3 v-if="title" id="modal-title">{{ title }}</h3>
          <button v-if="!persistent && showCancel" class="close" :aria-label="t('common.close')" @click="onDismiss">✕</button>
        </div>
        <div class="modal-body">
          <slot>
            <p v-if="message">{{ message }}</p>
          </slot>
        </div>
        <!-- Gestapelt: Bestätigen steht auch im DOM zuerst (Lese- und Tab-Reihenfolge = Anzeige, VoiceOver) -->
        <div v-if="stackedActions" class="modal-actions actions-stacked">
          <button ref="confirmBtn" class="btn primary" :class="type" :disabled="confirmDisabled" @click="onConfirm">{{ confirmText || t('common.confirm') }}</button>
          <button v-if="showCancel" class="btn secondary" @click="onCancel">{{ cancelText || t('common.cancel') }}</button>
        </div>
        <div v-else class="modal-actions">
          <button v-if="showCancel" class="btn secondary" @click="onCancel">{{ cancelText || t('common.cancel') }}</button>
          <button ref="confirmBtn" class="btn primary" :class="type" :disabled="confirmDisabled" @click="onConfirm">{{ confirmText || t('common.confirm') }}</button>
        </div>
        <!-- Optionaler dritter, alternativer Weg (z.B. "Später bewerten") - bewusst als eigene,
             volle Zeile UNTER dem Bestätigen/Abbrechen-Paar statt als dritter Button daneben:
             drei nebeneinanderliegende Buttons wirkten auf schmalen Bildschirmen überladen/
             uneinheitlich. Als reiner Text-Link klar als "untergeordnete" Alternative erkennbar,
             additiv - ohne extraText ändert sich nichts an bestehenden AppModal-Verwendungen. -->
        <button v-if="extraText" type="button" class="extra-link" @click="onExtra">{{ extraText }}</button>
      </div>
    </div>
  </teleport>
  </template>

<script setup>
import { onBeforeUnmount, nextTick, watch, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useScrollLock } from '@/composables/useScrollLock'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '' },
  message: { type: String, default: '' },
  confirmText: { type: String, default: '' },
  cancelText: { type: String, default: '' },
  type: { type: String, default: 'danger' }, // danger | warning | info
  modalClass: { type: String, default: '' },
  showCancel: { type: Boolean, default: true },
  persistent: { type: Boolean, default: false },
  closeOnConfirm: { type: Boolean, default: true },
  // true: Bestätigen-Knopf ausgegraut (z. B. „Pro kommt bald“, solange es nichts zu bestätigen gibt)
  confirmDisabled: { type: Boolean, default: false },
  // Optionaler dritter Button (siehe modal-actions oben) - leer = wie bisher nur
  // Abbrechen/Bestätigen, kein Verhaltensunterschied für bestehende AppModal-Nutzungen.
  extraText: { type: String, default: '' },
  closeOnExtra: { type: Boolean, default: true },
  // true: ✕, Tippen neben das Fenster und Escape melden 'dismiss' statt 'cancel' - für Fenster, deren Abbrechen-Knopf
  // eine eigene Antwort ist (z. B. Favorit-Frage "Nein" = trotzdem speichern, ✕ = zurück). Ohne die Angabe wie bisher.
  dismissSeparately: { type: Boolean, default: false },
  // true: Knöpfe untereinander in voller Breite, Bestätigen oben (Hauptweg klar erkennbar, z. B. "Kurz prüfen" mit
  // offenen Sätzen). Ohne die Angabe wie bisher nebeneinander.
  stackedActions: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue', 'confirm', 'cancel', 'dismiss', 'extra'])
const { t } = useI18n()

const confirmBtn = ref(null)

function close() { emit('update:modelValue', false) }
function onCancel() { emit('cancel'); close() }
function onDismiss() {
  if (!props.dismissSeparately) return onCancel()
  emit('dismiss')
  close()
}
function onConfirm() {
  emit('confirm')
  if (props.closeOnConfirm) close()
}
function onExtra() {
  emit('extra')
  if (props.closeOnExtra) close()
}

function overlayClick() {
  if (!props.persistent) onDismiss()
}

function onKey(e) {
  if (e.key === 'Escape' && !props.persistent) { onDismiss() }
}

const dialogEl = ref(null)
const { lock: lockBodyScroll, unlock: unlockBodyScroll } = useScrollLock()

watch(() => props.modelValue, async (open) => {
  if (open) {
    lockBodyScroll()
    await nextTick()
    // Ein ausgegrauter Bestätigen-Knopf nimmt keinen Fokus: dann auf das Fenster selbst, damit es vorgelesen wird
    if (props.confirmDisabled) dialogEl.value?.focus?.()
    else confirmBtn.value?.focus?.()
    window.addEventListener('keydown', onKey)
  } else {
    unlockBodyScroll()
    window.removeEventListener('keydown', onKey)
  }
}, { immediate: true }) // auch sperren, wenn das Fenster gleich offen eingehängt wird (Fund 11.11.)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  unlockBodyScroll()
})
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  inset: 0;
  background: color-mix(in srgb, black 52%, transparent);
  display: flex;
  align-items: center;
  justify-content: center;
  /* Über der Bottom-Nav (z-index 1200, style.css) - vorher lag das Fenster teils dahinter und
     wirkte am unteren Rand abgeschnitten. Safe-Area oben/unten freihalten (Notch, Home-Balken). */
  z-index: 1300;
  padding: calc(env(safe-area-inset-top, 0px) + 12px) 12px calc(env(safe-area-inset-bottom, 0px) + 12px);
}
.modal {
  width: min(520px, calc(100% - 32px));
  max-height: min(88vh, 760px);
  display: flex;
  flex-direction: column;
  background: color-mix(in srgb, var(--card-bg) 96%, black 4%);
  border: 1px solid color-mix(in srgb, var(--card-border) 88%, transparent);
  border-radius: 16px;
  box-shadow: 0 18px 48px rgba(0,0,0,0.34);
  color: var(--fg);
}
.modal-header { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px; border-bottom: 1px solid color-mix(in srgb, var(--card-border) 82%, transparent); }
.modal-header h3 { margin: 0; font-size: 1.1rem; }
.modal-header .close {
  background: color-mix(in srgb, var(--surface) 82%, transparent);
  border: 1px solid color-mix(in srgb, var(--card-border) 80%, transparent);
  color: var(--muted);
  cursor: pointer;
  font-size: 18px;
  width: 34px;
  height: 34px;
  border-radius: 10px;
}
.modal-body {
  padding: 16px;
  color: var(--fg);
  overflow-y: auto;
}
.modal-body p {
  margin: 0;
  padding: 12px 14px;
  border-radius: 12px;
  background: color-mix(in srgb, var(--surface) 94%, transparent);
  border: 1px solid color-mix(in srgb, var(--card-border) 78%, transparent);
  line-height: 1.5;
}
.modal-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid color-mix(in srgb, var(--card-border) 78%, transparent);
  background: color-mix(in srgb, var(--card-bg) 94%, transparent);
}
.modal-actions.actions-stacked { flex-direction: column; align-items: stretch; }
.modal-actions.actions-stacked .btn { width: 100%; }
.btn { padding: 10px 14px; border-radius: 10px; border: 1px solid transparent; cursor: pointer; font-weight: 600; }
.btn.secondary { background: var(--surface); border-color: var(--card-border); color: var(--fg); }
.btn.primary { background: var(--accent); color: var(--accent-contrast); }
/* Dritter, alternativer Weg (z.B. "Später bewerten") als eigene, volle Zeile UNTER dem
   Bestätigen/Abbrechen-Paar statt als weiterer Button daneben - drei nebeneinander wirkten
   auf schmalen Bildschirmen überladen. Als Text-Link klar als "untergeordnete" Alternative
   erkennbar, im selben Footer-Bereich (gleicher Hintergrund wie .modal-actions direkt darüber). */
.extra-link {
  display: block;
  width: 100%;
  text-align: center;
  background: color-mix(in srgb, var(--card-bg) 94%, transparent);
  border: none;
  margin: 0;
  padding: 0 16px 14px;
  color: var(--muted);
  font-size: 0.85rem;
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 2px;
  cursor: pointer;
}
.extra-link:hover {
  color: var(--fg);
}
/* .btn.primary.warning { background: color-mix(in oklab, var(--warning) 60%, var(--accent-color)); color: #fff; } */
/* Info-Fenster nutzen dieselbe Akzentfarbe wie der Rest der App (vorher ein sonst nirgends
   verwendetes Blau). */
.btn.primary.info { background: var(--accent); color: var(--accent-contrast); }
.btn:hover { filter: brightness(1.02); }
.btn:active { transform: translateY(1px); }

[data-theme="dark"] .modal.glass-strong,
[data-theme="system"] .modal.glass-strong {
  background: color-mix(in srgb, #10161f 92%, var(--card-bg) 8%);
  border-color: rgba(255, 255, 255, 0.08);
}

[data-theme="light"] .modal.glass-strong {
  background: color-mix(in srgb, white 97%, var(--surface) 3%);
  -webkit-backdrop-filter: blur(18px) saturate(1.2);
  backdrop-filter: blur(18px) saturate(1.2);
  border: 1px solid rgba(0, 0, 0, 0.14);
  box-shadow: 0 14px 42px rgba(0, 0, 0, 0.18);
}
[data-theme="light"] .modal-header { border-bottom-color: rgba(0, 0, 0, 0.08); }
[data-theme="light"] .modal-body { color: var(--fg); }
[data-theme="light"] .modal-body p {
  background: color-mix(in srgb, white 96%, var(--surface) 4%);
  border-color: color-mix(in srgb, var(--card-border) 84%, black 16%);
}

@media (max-width: 640px) {
  /* Auch auf dem iPhone zentriert (Modal-Muster der App) statt am unteren Rand angedockt. */
  .modal {
    width: 100%;
    max-height: calc(100dvh - env(safe-area-inset-top, 0px) - env(safe-area-inset-bottom, 0px) - 24px);
  }
}
</style>