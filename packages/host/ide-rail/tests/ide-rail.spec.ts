/**
 * IdeRailService unit account with faked fs/shell/sessions mounted on a real
 * Cordis Context: root resolution priority, the git status map (porcelain -z
 * flags → added/modified/deleted), mtime batches, file ops, and the root
 * deletion refusal.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import type { Plugin } from '@deepseek-ai/cordis'
import { IdeRailService } from '../src/index.ts'

interface RunSpec {
  command: string
  workdir: string
  stdoutMaxBytes?: number
  timeoutMs?: number
}

type RunResult = { exitCode: number; stdout: string; stderr: string }

interface HarnessOptions {
  root?: string
  cwd?: string
  entries?: Array<{ name: string; type: 'file' | 'directory' | 'other'; size?: number }>
  gitStatus?: string
  statOutput?: string
  isGit?: boolean
  branchTranscript?: (command: string) => RunResult | undefined
}

const harnesses: Context[] = []

afterEach(async () => {
  await Promise.all(harnesses.splice(0).map(ctx => ctx.fiber.dispose()))
})

/** Build a real Context with fake services and the service under test. */
async function makeHarness(options: HarnessOptions = {}): Promise<Context> {
  const {
    root = '/ws', cwd, entries = [
      { name: 'file.txt', type: 'file', size: 3 },
      { name: 'sub', type: 'directory' },
    ],
    gitStatus = '?? new.txt\u0000 M file.txt\u0000', statOutput = '1700000000\tfile.txt',
    isGit = true, branchTranscript,
  } = options

  const fakeShell = {
    resolve: (spec: RunSpec) => spec,
    run: async (spec: RunSpec): Promise<RunResult> => {
      const c = spec.command
      if (branchTranscript !== undefined) {
        const custom = branchTranscript(c)
        if (custom !== undefined) return custom
      }
      if (c.startsWith('git rev-parse --is-inside-work-tree')) {
        return { exitCode: 0, stdout: isGit ? 'true' : 'false', stderr: '' }
      }
      if (c.startsWith('git status --porcelain')) {
        return { exitCode: 0, stdout: gitStatus, stderr: '' }
      }
      if (c.startsWith('stat -f')) {
        return { exitCode: 0, stdout: statOutput, stderr: '' }
      }
      if (c.startsWith('mkdir -p') || c.startsWith('rm -rf') || c.startsWith('mv ')
        || c.startsWith('cp -r')) {
        return { exitCode: 0, stdout: '', stderr: '' }
      }
      return { exitCode: 1, stdout: '', stderr: 'unexpected command' }
    },
  }
  const fakeFs = {
    resolve: async (path: string) => path,
    listDir: async () => entries.map(e => ({ ...e, size: e.size ?? 0 })),
    processPath: (target: unknown) => String(target),
    contains: (_parent: unknown, child: unknown) => !String(child).includes('..'),
    stat: async (target: unknown) =>
      String(target).endsWith('/occupied/x.txt')
        ? { version: 'v', type: 'file', size: 1 }
        : undefined,
    writeText: async () => ({ ok: true, version: 'test' }),
    readText: async () => 'file content',
  }
  const fakeSessions = {
    get: (): { header: { cwd: string } } | undefined =>
      cwd === undefined ? undefined : { header: { cwd } },
  }
  const fakes: Plugin = {
    name: 'ide-rail-test-fakes',
    apply: (ctx) => {
      ctx.provide('fs', fakeFs)
      ctx.provide('shell', fakeShell)
      ctx.provide('sessions', fakeSessions)
      ctx.provide('sandboxPolicy', { workspaceRoot: root })
    },
  }
  const ctx = new Context()
  await ctx.plugin(fakes)
  await ctx.plugin(IdeRailService)
  harnesses.push(ctx)
  return ctx
}

describe('IdeRailService.list', () => {
  it('resolves the root from an explicit root before the session cwd / workspace', async () => {
    const ctx = await makeHarness({ root: '/fallback', cwd: '/session' })
    const result = await ctx.ideRail.list({ path: '', root: '/explicit' })
    expect(result.absRoot).toBe('/explicit')
  })

  it('falls back to the session cwd, then the sandbox workspace root', async () => {
    const fromSession = await makeHarness({ root: '/fallback', cwd: '/session' })
    expect((await fromSession.ideRail.list({ path: '', sessionId: 's1' })).absRoot).toBe('/session')
    const fromWorkspace = await makeHarness({ root: '/fallback' })
    expect((await fromWorkspace.ideRail.list({ path: '' })).absRoot).toBe('/fallback')
  })

  it('maps porcelain flags to added/modified and passes entries through', async () => {
    const ctx = await makeHarness({
      entries: [
        { name: 'file.txt', type: 'file', size: 3 },
        { name: 'new.txt', type: 'file' },
      ],
    })
    const result = await ctx.ideRail.list({ path: '' })
    expect(result.git).toBe(true)
    expect(result.root).toBe('/')
    const byName = new Map(result.entries.map(e => [e.name, e]))
    expect(byName.get('file.txt')?.gitState).toBe('modified')
    expect(byName.get('new.txt')?.gitState).toBe('added')
    expect(byName.get('file.txt')?.size).toBe(3)
  })

  it('returns git false and no state when the directory is not a work tree', async () => {
    const ctx = await makeHarness({ isGit: false })
    const result = await ctx.ideRail.list({ path: '' })
    expect(result.git).toBe(false)
    expect(result.entries.every(e => e.gitState === null)).toBe(true)
  })

  it('reports mtime from the stat batch and 0 for entries the batch omits', async () => {
    const ctx = await makeHarness({ statOutput: '1700000000\tfile.txt' })
    const result = await ctx.ideRail.list({ path: '' })
    const byName = new Map(result.entries.map(e => [e.name, e]))
    expect(byName.get('file.txt')?.mtime).toBe(1700000000)
    expect(byName.get('sub')?.mtime).toBe(0)
  })

  it('marks unlisted dotfiles only when showHidden is requested', async () => {
    const ctx = await makeHarness({
      entries: [{ name: '.hidden', type: 'file' }, { name: 'shown.txt', type: 'file' }],
    })
    const hidden = await ctx.ideRail.list({ path: '', showHidden: true })
    expect(hidden.entries.map(e => e.name).sort()).toEqual(['.hidden', 'shown.txt'])
    const plain = await ctx.ideRail.list({ path: '' })
    expect(plain.entries.map(e => e.name)).toEqual(['shown.txt'])
  })
})

describe('IdeRailService.branch', () => {
  it('lists branches and the current branch', async () => {
    const ctx = await makeHarness({
      branchTranscript: (command) => {
        if (command.includes('branch -a')) return { exitCode: 0, stdout: 'main\nfeature\n', stderr: '' }
        if (command.includes('rev-parse --abbrev-ref HEAD')) return { exitCode: 0, stdout: 'main', stderr: '' }
        return undefined
      },
    })
    const result = await ctx.ideRail.branch({})
    expect(result.isGit).toBe(true)
    expect(result.branches).toEqual(['main', 'feature'])
    expect(result.current).toBe('main')
  })

  it('reports not-git for a plain directory', async () => {
    const ctx = await makeHarness({ isGit: false })
    const result = await ctx.ideRail.branch({})
    expect(result).toEqual({ isGit: false, branches: [], current: '' })
  })
})

describe('IdeRailService file ops', () => {
  it('creates a directory and writes/reads a file', async () => {
    const ctx = await makeHarness({})
    expect(await ctx.ideRail.mkdir({ path: 'sub', sessionId: 's1' })).toEqual({ ok: true })
    expect(await ctx.ideRail.write({ path: 'a.txt', content: 'hi', sessionId: 's1' })).toEqual({ ok: true })
    const read = await ctx.ideRail.read({ path: 'a.txt', sessionId: 's1' })
    expect(read).toEqual({ ok: true, content: 'file content' })
  })

  it('deletes, renames, copies and moves through the shell', async () => {
    const ctx = await makeHarness({})
    expect(await ctx.ideRail.remove({ path: 'gone', sessionId: 's1' })).toEqual({ ok: true })
    expect(await ctx.ideRail.rename({ from: 'a.txt', to: 'b.txt', sessionId: 's1' })).toEqual({ ok: true })
    expect(await ctx.ideRail.copy({ from: 'a.txt', to: 'a-copy.txt', sessionId: 's1' })).toEqual({ ok: true })
    expect(await ctx.ideRail.move({ from: 'a.txt', to: 'moved.txt', sessionId: 's1' })).toEqual({ ok: true })
  })

  it('refuses to delete the project root itself', async () => {
    const ctx = await makeHarness({ root: '/ws' })
    expect(await ctx.ideRail.remove({ path: '' })).toEqual({ ok: false, error: 'refusing to delete the project root' })
    expect(await ctx.ideRail.remove({ path: '.' })).toEqual({ ok: false, error: 'refusing to delete the project root' })
    expect(await ctx.ideRail.remove({ path: './' })).toEqual({ ok: false, error: 'refusing to delete the project root' })
  })

  it('rejects file-op paths that escape the project root', async () => {
    const ctx = await makeHarness({})
    const result = await ctx.ideRail.remove({ path: '../outside' })
    expect(result.ok).toBe(false)
  })

  it('paste into an occupied destination picks a numbered sibling', async () => {
    let seen = ''
    const ctx = await makeHarness({
      branchTranscript: (command) => {
        if (command.startsWith('cp -r')) {
          seen = command
          return { exitCode: 0, stdout: '', stderr: '' }
        }
        return undefined
      },
    })
    const result = await ctx.ideRail.copy({ from: 'a.txt', to: 'occupied/x.txt', sessionId: 's1' })
    expect(result.ok).toBe(true)
    expect(seen).toContain('x(1).txt')
  })

  it('reports a failing shell op as an error result', async () => {
    const ctx = await makeHarness({
      branchTranscript: (command) => {
        if (command.startsWith('rm -rf')) return { exitCode: 1, stdout: '', stderr: 'permission denied' }
        return undefined
      },
    })
    const result = await ctx.ideRail.remove({ path: 'locked' })
    expect(result).toEqual({ ok: false, error: 'permission denied' })
  })
})
