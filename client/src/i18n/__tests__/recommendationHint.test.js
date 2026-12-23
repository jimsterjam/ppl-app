import { describe, it, expect } from 'vitest'
import { createI18nInstance } from '@/i18n'

describe('Empfehlungs-Hinweis bei berechneten Gewichten (Jim 23.12., Variante B)', () => {
  it('DE und EN vorhanden, Du-Form', () => {
    const i18n = createI18nInstance()
    i18n.global.locale.value = 'de'
    expect(i18n.global.t('workoutDetail.suggestionOnlyHint')).toBe('Nur ein Vorschlag, du entscheidest.')
    expect(i18n.global.t('deload.weightsHint')).toContain('Passe sie an')
    i18n.global.locale.value = 'en'
    expect(i18n.global.t('workoutDetail.suggestionOnlyHint')).toBe('Just a suggestion, you decide.')
    expect(i18n.global.t('deload.weightsHint')).toContain('Adjust them')
  })
})
