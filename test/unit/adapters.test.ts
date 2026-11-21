import { describe, expect, it } from 'vitest'

import { AdapterDescriptorSchema } from '../../src/shared/adapters/schema'
import type { AdapterDescriptor } from '../../src/shared/adapters/types'
import { adapters } from '../../src/main/adapters/registry'

const descriptor = (): AdapterDescriptor => adapters[0]?.descriptor as AdapterDescriptor

describe('the adapter descriptor', () => {
  it('accepts the shipped registry', () => {
    for (const adapter of adapters) {
      expect(() => AdapterDescriptorSchema.parse(adapter.descriptor)).not.toThrow()
    }
  })

  it('refuses a capability with no source to read', () => {
    const value = descriptor()
    const parsed = AdapterDescriptorSchema.safeParse({
      ...value,
      capabilities: { ...value.capabilities, skill: 'read' },
      sources: [],
    })

    expect(parsed.success).toBe(false)
  })

  it('refuses a source whose kind has no capability', () => {
    const value = descriptor()
    const [source] = value.sources
    expect(source).toBeDefined()
    if (source === undefined) return

    const parsed = AdapterDescriptorSchema.safeParse({
      ...value,
      capabilities: { ...value.capabilities, skill: 'none' },
    })

    expect(parsed.success).toBe(false)
  })

  it('refuses a detail level a missing capability cannot show', () => {
    const value = descriptor()
    const parsed = AdapterDescriptorSchema.safeParse({
      ...value,
      capabilities: { ...value.capabilities, plugin: 'none', pluginDetail: 'full' },
    })

    expect(parsed.success).toBe(false)
  })

  it('refuses a kind-specific field on the wrong source kind', () => {
    const value = descriptor()
    const [source] = value.sources
    expect(source).toBeDefined()
    if (source === undefined) return

    const parsed = AdapterDescriptorSchema.safeParse({
      ...value,
      sources: [{ ...source, kind: 'plugin', layout: 'skill-dir' }],
    })

    expect(parsed.success).toBe(false)
  })
})
