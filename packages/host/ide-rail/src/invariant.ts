/**
 * Package-owned invariant companion for `@deepseek-ai/dsh-ide-rail-host`.
 * @module @deepseek-ai/dsh-ide-rail-host/invariant
 */

/* jscpd:ignore-start */
import type { Context } from '@deepseek-ai/cordis'
import type { InvariantInstaller } from '@deepseek-ai/dsh-invariants'

const PACKAGE_NAME = '@deepseek-ai/dsh-ide-rail-host'

/** Cordis companion plugin name. */
export const name = 'ide-rail-host-invariant'
/** Service required before the companion can reserve package ownership. */
export const inject = ['invariants']

/**
 * No runtime invariant: the service is a pure Remote capability over
 * fs/shell/sessions, owns no cross-plugin mutable state beyond its stat-flavor
 * cache, and its wire contract is exercised by this package's unit suite.
 */
const install: InvariantInstaller = () => {}

/**
 * Register this package's invariant companion.
 * @param ctx - Cordis context carrying the invariant service.
 * @returns the installed registration's disposer after setup succeeds.
 */
export const apply = (ctx: Context): Promise<() => void> =>
  Promise.resolve(ctx.invariants.register(PACKAGE_NAME, install))
/* jscpd:ignore-end */
