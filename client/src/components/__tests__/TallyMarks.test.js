// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest'
import { mount } from '@vue/test-utils'
import TallyMarks from '../TallyMarks.vue'

const lines = (count) => mount(TallyMarks, { props: { count } }).findAll('line').length

describe('TallyMarks (Strichliste)', () => {
  it('zählt Striche: je Fünfergruppe vier senkrechte plus ein Querstrich', () => {
    expect(lines(1)).toBe(1)
    expect(lines(4)).toBe(4)
    expect(lines(5)).toBe(5) // 4 + 1 quer
    expect(lines(7)).toBe(7) // 5 (eine Gruppe) + 2
    expect(lines(12)).toBe(12)
  })
  it('Gegenfall: 0, negativ und ungültig zeichnen nichts; sehr große Zahlen werden gedeckelt', () => {
    expect(mount(TallyMarks, { props: { count: 0 } }).find('svg').exists()).toBe(false)
    expect(mount(TallyMarks, { props: { count: -3 } }).find('svg').exists()).toBe(false)
    expect(mount(TallyMarks, { props: { count: NaN } }).find('svg').exists()).toBe(false)
    expect(lines(9999)).toBe(60)
  })
  it('ist nur Zierde: für Screenreader ausgeblendet', () => {
    expect(mount(TallyMarks, { props: { count: 3 } }).find('svg').attributes('aria-hidden')).toBe('true')
  })
})
