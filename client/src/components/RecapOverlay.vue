<template>
  <!-- Hinweis auf den Rückblick (Jimmy 02.01.2027): erscheint beim Betreten des Dashboards, einmal je Zeitpunkt.
       "Später" lässt nur ein kleines "!" in der Kopfzeile übrig (RecapBang.vue); ein Tipp darauf bringt dieses Overlay zurück.
       Modal-Muster: Teleport + zentriertes Overlay + Scroll-Sperre; Schließen beendet nichts. -->
  <Teleport to="body">
    <div v-if="modelValue && recap" class="ro" data-testid="recap-overlay" @click.self="later">
      <div class="ro-card" role="dialog" aria-modal="true" :aria-label="t('recap.overlayTitle')">
        <p class="ro-kicker">{{ t('recap.overlayKicker') }}</p>
        <h2 class="ro-title">{{ t('recap.overlayTitle') }}<span class="ro-dot">.</span></h2>
        <p class="ro-text">{{ t('recap.overlayText', { n: recap.months }) }}</p>
        <button type="button" class="ro-cta" data-testid="recap-overlay-watch" @click="$emit('watch')">{{ t('recap.watch') }} <span aria-hidden="true">→</span></button>
        <button type="button" class="ro-later" data-testid="recap-overlay-later" @click="later">{{ t('recap.later') }}</button>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useScrollLock } from '@/composables/useScrollLock'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  recap: { type: Object, default: null }
})
const emit = defineEmits(['update:modelValue', 'watch'])

const { t } = useI18n()
const { lock, unlock } = useScrollLock()
onBeforeUnmount(unlock)

function later() { emit('update:modelValue', false) }
watch(() => props.modelValue && !!props.recap, (open) => { if (open) lock(); else unlock() }, { immediate: true })
</script>

<style scoped>
.ro { position: fixed; inset: 0; z-index: 9050; display: flex; align-items: center; justify-content: center; padding: 22px; background: rgba(0, 0, 0, 0.72); }
.ro-card { width: 100%; max-width: 420px; padding: 24px; border-radius: 22px; background: var(--bg-elevated, #181921); border: 1px solid var(--card-border); color: var(--fg); }
.ro-kicker { margin: 0; color: var(--muted); font-size: 0.9rem; }
.ro-title { margin: 8px 0 0; font-size: 2.4rem; line-height: 1.12; letter-spacing: -0.03em; }
.ro-dot { color: var(--accent); }
.ro-text { margin: 14px 0 0; font-size: 1.05rem; line-height: 1.45; }
.ro-cta { width: 100%; min-height: 54px; margin-top: 22px; border: none; border-radius: 14px; background: var(--accent); color: var(--accent-contrast, #060606); font: inherit; font-weight: 900; font-size: 1.1rem; text-transform: uppercase; letter-spacing: -0.01em; display: flex; justify-content: space-between; align-items: center; padding: 0 18px; cursor: pointer; }
.ro-later { display: block; width: 100%; min-height: 48px; margin-top: 6px; border: none; background: transparent; color: var(--muted); font: inherit; font-weight: 700; cursor: pointer; }
</style>
