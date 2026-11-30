import { existsSync } from 'node:fs'

import type { AdapterDescriptor } from '../../shared/adapters/types'
import type { HomeRoot } from '../paths'
import { resolveHomePath } from './home-path'

/**
 * Whether an agent has been set up on this machine: one of the roots its
 * descriptor names exists. This is a filesystem fact, not a scan fact, so the
 * readers model can answer it for an agent the current selection excludes
 * (`write-path.md`, Other readers).
 */
export const isAgentAvailable = (descriptor: AdapterDescriptor, home: HomeRoot): boolean =>
  descriptor.rootPath.some((path) => existsSync(resolveHomePath(home, path)))
