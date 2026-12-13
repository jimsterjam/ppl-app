<template>
  <!-- Laufende Person als Symbol für das „Workout des Tages“ (Absprache 13.12., ersetzt den Blitz). Linienstil wie die lucide-Symbole. -->
  <svg xmlns="http://www.w3.org/2000/svg" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" data-testid="running-man-icon">
    <circle cx="15" cy="4" r="1.6" />
    <path d="M14 8.5 11 13" />
    <path d="M13.6 9.2 17.5 11" />
    <path d="M13 9.6 9.5 9" />
    <path d="M11 13 14.5 16 13.5 20.5" />
    <path d="M11 13 8 16.5 4.5 17" />
  </svg>
</template>

<script setup>
defineProps({ size: { type: [Number, String], default: 24 } })
</script>
