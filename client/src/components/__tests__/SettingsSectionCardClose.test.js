// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18nInstance } from '@/i18n'
import SettingsSectionCard from '../SettingsSectionCard.vue'

// Regression: "Einführungsguide erneut starten" lag im Einstellungs-Fenster, das nach dem Tippen offen blieb.
describe('SettingsSectionCard: close im Slot', () => {
  it('schließt das Fenster, wenn der Inhalt close() aufruft', async () => {
    const w = mount(SettingsSectionCard, {
      props: { title: 'Titel' },
      slots: { default: `<template #default="{ close }"><button class="inner" @click="close()">Los</button></template>` },
      global: { plugins: [createI18nInstance()], stubs: { teleport: true } }
    })
    await w.find('.section-card').trigger('click')
    expect(w.find('.sc-modal').exists()).toBe(true)
    await w.find('.inner').trigger('click')
    expect(w.find('.sc-modal').exists()).toBe(false)
  })
})
