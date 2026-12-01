import { describe, expect, it } from 'vitest'

import { AdapterDescriptorSchema } from '../../src/shared/adapters/schema'
import type { AdapterDescriptor } from '../../src/shared/adapters/types'
import { AGENT_IDS } from '../../src/shared/agents'
import { resolveHomePath } from '../../src/main/adapters/home-path'
import { adapters } from '../../src/main/adapters/registry'
import { createFixtureHome } from '../support/fixture-home'

const descriptor = (): AdapterDescriptor => adapters[0]?.descriptor as AdapterDescriptor

describe('the adapter descriptor', () => {
  it('ships one descriptor per agent, in display order', () => {
    expect(adapters.map((adapter) => adapter.descriptor.agentId)).toEqual([...AGENT_IDS])
  })

  it('declares a normaliser exactly when it reads MCP', () => {
    for (const adapter of adapters) {
      const hasMcp = adapter.descriptor.sources.some((source) => source.kind === 'mcp')
      expect(typeof adapter.hooks.normaliseMcpEntry === 'function').toBe(hasMcp)
    }
  })

  it('resolves every root and source inside the injected fixture home', () => {
    const fixture = createFixtureHome()

    try {
      for (const adapter of adapters) {
        expect(adapter.descriptor.rootPath.length).toBeGreaterThan(0)

        for (const path of adapter.descriptor.rootPath) {
          const resolved = resolveHomePath(fixture.home, path)
          expect(fixture.home.isWithin(resolved)).toBe(true)
          expect(resolved.startsWith(fixture.root)).toBe(true)
        }

        for (const source of adapter.descriptor.sources) {
          const resolved = resolveHomePath(fixture.home, source.path)
          expect(fixture.home.isWithin(resolved)).toBe(true)
          expect(resolved.startsWith(fixture.root)).toBe(true)
        }
      }
    } finally {
      fixture.dispose()
    }
  })

  it('accepts the shipped registry', () => {
    for (const adapter of adapters) {
      expect(() => AdapterDescriptorSchema.parse(adapter.descriptor)).not.toThrow()
    }
  })

  it('marks Cursor unverified with what is unproven, and only Cursor', () => {
    const cursor = adapters.find((adapter) => adapter.descriptor.agentId === 'cursor')
    expect(cursor?.descriptor.verification).toEqual({
      status: 'unverified',
      note: expect.stringContaining('~/.cursor/mcp.json'),
    })

    const others = adapters.filter((adapter) => adapter.descriptor.agentId !== 'cursor')
    expect(others).toHaveLength(4)
    expect(others.every((adapter) => adapter.descriptor.verification.status === 'verified')).toBe(true)
  })

  it('refuses an unverified descriptor that does not say what is unproven', () => {
    const parsed = AdapterDescriptorSchema.safeParse({
      ...descriptor(),
      verification: { status: 'unverified' },
    })

    expect(parsed.success).toBe(false)
  })

  it('refuses a verified descriptor that carries an unproven note', () => {
    const parsed = AdapterDescriptorSchema.safeParse({
      ...descriptor(),
      verification: { status: 'verified', note: 'This should not be here.' },
    })

    expect(parsed.success).toBe(false)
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
