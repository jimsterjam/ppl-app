// Kleine gemeinsame Anzeige, welche ganzseitigen Hinweise gerade offen sind, damit sich beim Betreten des Dashboards
// nicht zwei Overlays übereinander legen (Neuerungen-Seite vor dem Rückblick-Hinweis).
import { ref } from 'vue'

export const whatsNewOpen = ref(false)
