import { describe, expect, it } from 'vitest'

import { isSupportedVersion } from './version'

describe('isSupportedVersion', () => {
  it('accepts the minimum and anything later', () => {
    expect(isSupportedVersion('2.3.2')).toBe(true)
    expect(isSupportedVersion('2.3.3')).toBe(true)
    expect(isSupportedVersion('2.10.0')).toBe(true)
    expect(isSupportedVersion('3.0.0')).toBe(true)
    expect(isSupportedVersion('v2.4.1+build.7')).toBe(true)
  })

  it('refuses earlier releases and pre-releases of the minimum', () => {
    expect(isSupportedVersion('2.3.1')).toBe(false)
    expect(isSupportedVersion('2.2.9')).toBe(false)
    expect(isSupportedVersion('1.19.5')).toBe(false)
    expect(isSupportedVersion('2.3.2-beta.1')).toBe(false)
    expect(isSupportedVersion('2.3.3-beta.1')).toBe(true)
  })

  it('refuses a version it cannot read', () => {
    expect(isSupportedVersion('')).toBe(false)
    expect(isSupportedVersion('latest')).toBe(false)
  })
})
