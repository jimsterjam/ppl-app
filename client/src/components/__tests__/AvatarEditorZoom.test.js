// @vitest-environment happy-dom
// Profilfoto zuschneiden (Absprache 13.12.): Beim Zoomen bleibt der gewählte Ausschnitt in der Mitte stehen.
import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { nextTick } from 'vue'
import { createPinia } from 'pinia'
import { createI18nInstance } from '@/i18n'

vi.mock('@/utils/firebaseAuth', () => ({ initFirebaseAuth: vi.fn(), useFirebaseAuth: () => ({ getIdToken: vi.fn() }) }))
vi.mock('@/api/account', () => ({ uploadProfileAvatar: vi.fn() }))

import AvatarEditor from '../AvatarEditor.vue'

function mountEditor() {
  const w = mount(AvatarEditor, { global: { plugins: [createPinia(), createI18nInstance()], stubs: { teleport: true } } })
  const vm = w.vm
  // Bild 1200x800, Rahmen 260 px (Standard, wenn happy-dom keine Größe liefert): Grundmaßstab = Rahmen / kurze Seite
  vm.cropImgW = 1200
  vm.cropImgH = 800
  vm.cropBaseScale = 260 / 800
  return vm
}

describe('AvatarEditor: Zoom', () => {
  it('Beim Hineinzoomen wächst der Versatz mit: derselbe Bildpunkt bleibt in der Rahmenmitte', async () => {
    const vm = mountEditor()
    vm.cropZoom = 1
    await nextTick()
    vm.cropOffsetX = 40
    vm.cropOffsetY = 0
    const pointAtCenter = () => -vm.cropOffsetX / (vm.cropBaseScale * vm.cropZoom) // Bildpunkt (relativ zur Bildmitte) unter der Rahmenmitte
    const before = pointAtCenter()
    vm.cropZoom = 2
    await nextTick()
    expect(vm.cropOffsetX).toBeCloseTo(80, 5)
    expect(pointAtCenter()).toBeCloseTo(before, 5)
  })

  it('Gegenfall: Herauszoomen darf das Bild nicht aus dem Rahmen schieben (Begrenzung bleibt)', async () => {
    const vm = mountEditor()
    vm.cropZoom = 3
    await nextTick()
    vm.cropOffsetX = 9999 // wird begrenzt
    await nextTick()
    vm.cropZoom = 1
    await nextTick()
    const maxX = Math.max(0, (1200 * vm.cropBaseScale - 260) / 2)
    expect(Math.abs(vm.cropOffsetX)).toBeLessThanOrEqual(maxX + 1e-6)
  })
})
