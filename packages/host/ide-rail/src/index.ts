/**
 * Host Remote service backing the file-explorer rail.
 *
 * Resolves the project root from the calling session's cwd (falling back to
 * the sandbox workspace root), lists directories with git status / ignore and
 * mtime for date sorting, exposes git branch listing + checkout, and runs
 * file operations (create/rename/delete/copy/move) with a hard refusal to
 * touch the project root itself.
 * @module @deepseek-ai/dsh-ide-rail-host
 */

import { Context } from '@deepseek-ai/cordis'
import { FileSystem } from '@deepseek-ai/dsh-fs'
import type { FsDirEntry } from '@deepseek-ai/dsh-fs'
import type { Session } from '@deepseek-ai/dsh-session'
import { ShellExecutor } from '@deepseek-ai/dsh-shell'
import { Remote, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
// Typert-generated ./typert and ./remote artifacts import Zod at runtime.
import type {} from 'zod'
import type {
  RailBranchRequest, RailBranchResult, RailCheckoutRequest, RailCheckoutResult,
  RailDirEntry, RailFileOpRequest, RailFileOpResult, RailListRequest, RailListResult,
  RailPairOpRequest, RailReadRequest, RailReadResult, RailRootRequest, RailRootResult,
  RailWriteRequest,
} from './types.ts'

export type * from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    ideRail: IdeRailService
  }
}

/** The service name: `ctx.ideRail` on the host, exposed via Remote. */
export const name = 'ide-rail-host'

/** Required services: filesystem, sandbox policy root, bash executor, sessions. */
export const inject = ['fs', 'sandboxPolicy', 'shell', 'sessions']

/**
 * Host-side implementation of the rail Remote surface.
 */
export class IdeRailService extends TypertRemoteService {
  static inject = ['fs', 'sandboxPolicy', 'shell', 'sessions']

  /** Default per-command budget: no shell call may hang the tree indefinitely. */
  private static readonly RUN_TIMEOUT_MS = 15_000

  private readonly fs: FileSystem
  private readonly shell: ShellExecutor
  private readonly sessions: Context['sessions']

  /**
   * @param ctx - Host context carrying fs/shell/sandbox-policy/sessions.
   */
  constructor(ctx: Context) {
    super(ctx, 'ideRail')
    this.fs = ctx.fs
    this.shell = ctx.shell
    this.sessions = ctx.sessions
  }

  /** Resolve the session cwd when present. */
  private sessionRoot(sessionId: string | undefined): string | undefined {
    if (sessionId === undefined) return undefined
    const session = this.sessions.get(sessionId as Session['id'])
    return session?.header.cwd
  }

  /**
   * Resolve the effective project root for one call: explicit `root` wins,
   * then the session cwd, then the sandbox workspace fallback.
   */
  private resolveRoot(
    request: RailRootRequest | RailListRequest | RailBranchRequest | RailCheckoutRequest
      | RailFileOpRequest | RailPairOpRequest,
  ): string {
    if (request.root !== undefined && request.root !== '') return request.root
    const sessionRoot = this.sessionRoot(request.sessionId)
    if (sessionRoot !== undefined && sessionRoot !== '') return sessionRoot
    const policy = this.ctx.get('sandboxPolicy') as { readonly workspaceRoot: string } | undefined
    return policy?.workspaceRoot ?? ''
  }

  /** Execute a bash command with a bounded capture budget and default timeout. */
  private async run(
    command: string,
    cwd: string,
    timeoutMs: number = IdeRailService.RUN_TIMEOUT_MS,
  ): Promise<{ ok: boolean; stdout: string; stderr: string }> {
    const spec = this.shell.resolve({
      command,
      workdir: cwd,
      stdoutMaxBytes: 4 * 1024 * 1024,
      timeoutMs,
    })
    const res = await this.shell.run(spec)
    const stdout = typeof res.stdout === 'string' ? res.stdout : res.stdout.text
    const stderr = typeof res.stderr === 'string' ? res.stderr : res.stderr.text
    return { ok: res.exitCode === 0, stdout, stderr }
  }

  /** Git wrapper. */
  private async git(args: string, cwd: string, timeoutMs?: number): Promise<{ ok: boolean; stdout: string; stderr: string }> {
    return this.run(`git ${args}`, cwd, timeoutMs)
  }

  /** Single-quote a path for shell commands (POSIX and PowerShell both accept literal single quotes). */
  private quote(s: string): string {
    return `'${s.replace(/'/g, "'\\''")}'`
  }

  /** Error text helper for file-op failures. */
  private errorText(err: unknown): string {
    return err instanceof Error ? err.message : String(err)
  }

  /**
   * Resolve an absolute path for a file op inside the project root,
   * rejecting any path that escapes it.
   * @param request - root/session hints.
   * @param rel - path relative to the root.
   * @returns the absolute path.
   */
  private async absFor(request: RailFileOpRequest | RailPairOpRequest, rel: string): Promise<string> {
    const rootPath = this.resolveRoot(request)
    const target = await this.fs.resolve(`${rootPath}/${rel}`.replace(/\/{2,}/g, '/'))
    const rootTarget = await this.fs.resolve(rootPath)
    if (!this.fs.contains(rootTarget, target)) {
      throw new Error(`path escapes the project root: ${rel}`)
    }
    return this.fs.processPath(target)
  }

  /**
   * True when a relative path exists under the project root.
   * @param rootPath - the absolute project root.
   * @param rel - path relative to the root.
   * @returns existence.
   */
  private async existsAt(rootPath: string, rel: string): Promise<boolean> {
    const target = await this.fs.resolve(`${rootPath}/${rel}`.replace(/\/{2,}/g, '/'))
    const info = await this.fs.stat(target)
    return info !== undefined
  }

  /**
   * The first free sibling name for an occupied destination: `name(1)`,
   * `name(2)`, … (extension preserved). Paste semantics — an occupied target
   * must not silently overwrite.
   * @param rootPath - the absolute project root.
   * @param rel - the desired destination relative path.
   * @returns the free relative path.
   */
  private async uniqueTarget(rootPath: string, rel: string): Promise<string> {
    if (!(await this.existsAt(rootPath, rel))) return rel
    const slash = rel.lastIndexOf('/')
    const dir = slash <= 0 ? '' : rel.slice(0, slash)
    const base = rel.slice(slash + 1)
    const dot = base.lastIndexOf('.')
    const stem = dot > 0 ? base.slice(0, dot) : base
    const ext = dot > 0 ? base.slice(dot) : ''
    for (let n = 1; ; n++) {
      const candidate = dir === '' ? `${stem}(${n})${ext}` : `${dir}/${stem}(${n})${ext}`
      if (!(await this.existsAt(rootPath, candidate))) return candidate
    }
  }

  /**
   * Run one POSIX-or-PowerShell file-op command, choosing the flavor from the
   * cached stat detection.
   * @param parts - sh and pwsh command variants.
   * @param cwd - working directory for the run.
   * @returns the op result.
   */
  private async fileCmd(parts: { sh: string; pwsh: string }, cwd: string): Promise<RailFileOpResult> {
    const style = await this.detectStatStyle(cwd)
    const command = style === 'pwsh' ? parts.pwsh : parts.sh
    const res = await this.run(command, cwd)
    return res.ok ? { ok: true } : { ok: false, error: res.stderr || 'file operation failed' }
  }

  /** True when the directory is inside a git work tree. */
  private async isGitRepo(cwd: string): Promise<boolean> {
    const r = await this.git('rev-parse --is-inside-work-tree', cwd)
    return r.ok && r.stdout.trim() === 'true'
  }

  /** Map git status porcelain flags to a rail git state. */
  private gitStateFromFlags(flags: string): 'added' | 'modified' | 'deleted' | null {
    const code = flags.slice(0, 2)
    if (code.startsWith('??')) return 'added'
    if (code.includes('M') || code.includes('A') || code.includes('R') || code.includes('C')) return 'modified'
    if (code.includes('D')) return 'deleted'
    return null
  }

  /** Detect the stat flavor once: BSD (macOS) | GNU (Linux) | PowerShell (Windows) | none. */
  private statStyle: 'bsd' | 'gnu' | 'pwsh' | 'none' | null = null

  private async detectStatStyle(cwd: string): Promise<'bsd' | 'gnu' | 'pwsh' | 'none'> {
    if (this.statStyle !== null) return this.statStyle
    const bsd = await this.run("stat -f '%m' .", cwd)
    if (bsd.ok && bsd.stdout.trim() !== '') { this.statStyle = 'bsd'; return 'bsd' }
    const gnu = await this.run("stat -c '%Y' .", cwd)
    if (gnu.ok && gnu.stdout.trim() !== '') { this.statStyle = 'gnu'; return 'gnu' }
    if (/^[a-zA-Z]:[\\/]/.test(cwd)) { this.statStyle = 'pwsh'; return 'pwsh' }
    this.statStyle = 'none'
    return 'none'
  }

  /** Batch mtime lookup for one directory's entries -> name → epoch seconds. */
  private async dirMtimes(cwd: string, names: readonly string[]): Promise<Map<string, number>> {
    const style = await this.detectStatStyle(cwd)
    const out = new Map<string, number>()
    if (style === 'none' || names.length === 0) return out
    try {
      if (style === 'bsd' || style === 'gnu') {
        const fmt = style === 'bsd' ? '%m\\t%N' : '%Y\\t%n'
        const r = await this.run(`stat -f '${fmt}' ${names.map(n => this.quote(n)).join(' ')}`, cwd)
        if (r.ok) for (const line of r.stdout.split('\n')) {
          const [mtimeRaw, nameRaw] = line.split('\t')
          if (mtimeRaw !== undefined && mtimeRaw !== '' && nameRaw !== undefined) {
            out.set(nameRaw.trim(), Number(mtimeRaw))
          }
        }
      } else {
        const r = await this.run('Get-ChildItem -Force | ForEach-Object { "{0}`t{1}" -f $_.LastWriteTime.ToFileTimeUtc(), $_.Name }', cwd)
        if (r.ok) for (const line of r.stdout.split('\n')) {
          const [mtimeRaw, nameRaw] = line.split('\t')
          if (mtimeRaw !== undefined && mtimeRaw !== '' && nameRaw !== undefined) {
            out.set(nameRaw.trim(), Number(mtimeRaw))
          }
        }
      }
    } catch {
      // mtime is best-effort; entries keep 0.
    }
    return out
  }

  /**
   * Resolve the project root for a session.
   * @param request - session hint (or none for the workspace fallback).
   * @returns the absolute root.
   */
  @Remote('ide.root')
  root(request: RailRootRequest): RailRootResult {
    return { root: this.resolveRoot(request) }
  }

  /**
   * List one directory with git status / ignore hints and mtime.
   * @param request - relative path, hidden toggle, root/session hints.
   * @returns entries plus the resolved root.
   */
  @Remote('ide.list')
  async list(request: RailListRequest): Promise<RailListResult> {
    const rootPath = this.resolveRoot(request)
    const sep = /^[a-zA-Z]:[\\/]/.test(rootPath) ? '\\' : '/'
    const abs = (p: string): string => {
      if (/^[a-zA-Z]:[\\/]/.test(p) || p.startsWith('/')) return p
      return rootPath + sep + p.replace(/^[\\/]+/, '')
    }
    const rel = (p: string): string => {
      const norm = rootPath.replace(/[\\/]+$/, '')
      if (p === norm) return ''
      if (p.startsWith(norm + sep) || p.startsWith(norm + '/')) return p.slice(norm.length + 1)
      return p
    }

    try {
      const dirPath = abs(request.path ?? '')
      const target = await this.fs.resolve(dirPath)
      const entries: readonly FsDirEntry[] = await this.fs.listDir(target)
      const showHidden = request.showHidden === true
      const gitOk = await this.isGitRepo(dirPath)

      // git status map: relative path → state.
      let statusMap: Map<string, 'added' | 'modified' | 'deleted'> | null = null
      if (gitOk) {
        try {
          // `--untracked-files=normal` (directory-level, the default) keeps
          // huge work trees fast: `all` enumerates every untracked file under
          // node_modules and can take tens of seconds. A bounded timeout keeps
          // a stuck status from hanging the tree; on timeout the state map is
          // simply absent (mtime still renders).
          const st = await this.git('status --porcelain -z --untracked-files=normal', dirPath, 8000)
          if (st.ok) {
            statusMap = new Map()
            // `--porcelain -z` emits one `XY path` record per NUL-separated
            // item (flags and path share the record; untracked uses `??`).
            for (const item of st.stdout.split('\0')) {
              if (item === '') continue
              const path = item.slice(3)
              const state = this.gitStateFromFlags(item.slice(0, 2))
              if (state !== null && path !== '') statusMap.set(path, state)
            }
          }
        } catch { statusMap = null }
      }

      // .gitignore matches.
      let ignoredSet: Set<string> | null = null
      if (gitOk && entries.length > 0) {
        try {
          const spec = this.shell.resolve({
            command: 'git check-ignore --stdin',
            workdir: dirPath,
            stdin: entries.map(e => e.name).join('\n') + '\n',
            stdoutMaxBytes: 2 * 1024 * 1024,
            timeoutMs: 8000,
          })
          const res = await this.shell.run(spec)
          if (res.exitCode === 0) {
            const text = typeof res.stdout === 'string' ? res.stdout : res.stdout.text
            ignoredSet = new Set(text.split('\n').map(s => s.trim()).filter(Boolean))
          }
        } catch { ignoredSet = null }
      }

      const mtimes = await this.dirMtimes(dirPath, entries.map(e => e.name))
      const relDir = rel(dirPath)

      const out: RailDirEntry[] = []
      for (const e of entries) {
        if (!showHidden && e.name.startsWith('.')) continue
        const childPath = (relDir === '' ? '' : relDir + '/') + e.name
        let gitState: RailDirEntry['gitState'] = statusMap?.get(childPath) ?? null
        // Nested-dir status match by suffix for non-root listings.
        if (gitState === null && statusMap !== null && relDir !== '') {
          for (const [k, v] of statusMap) {
            if (k === childPath || k.endsWith('/' + childPath)) { gitState = v; break }
          }
        }
        out.push({
          name: e.name,
          path: childPath,
          type: e.type,
          size: e.size ?? 0,
          mtime: mtimes.get(e.name) ?? 0,
          gitState,
          ignored: ignoredSet?.has(e.name) ?? false,
        })
      }
      return { root: relDir || '/', absRoot: rootPath, entries: out, git: gitOk }
    } catch (err) {
      return {
        root: '/',
        absRoot: rootPath,
        entries: [],
        git: false,
        error: String(err instanceof Error ? err.message : err),
      }
    }
  }

  /**
   * List branches and the current branch for a project.
   * @param request - root/session hints.
   * @returns git flag, branches, current.
   */
  @Remote('git.branch')
  async branch(request: RailBranchRequest): Promise<RailBranchResult> {
    const rootPath = this.resolveRoot(request)
    const isGit = await this.isGitRepo(rootPath)
    if (!isGit) return { isGit: false, branches: [], current: '' }
    const r = await this.git("branch -a --format='%(refname:short)'", rootPath)
    if (!r.ok) return { isGit: true, branches: [], current: '', error: r.stderr || 'git branch failed' }
    const branches = r.stdout.split('\n').map(s => s.trim()).filter(Boolean)
    const cur = await this.git('rev-parse --abbrev-ref HEAD', rootPath)
    return { isGit: true, branches, current: cur.ok ? cur.stdout.trim() : '' }
  }

  /**
   * Check out a branch.
   * @param request - ref plus root/session hints.
   * @returns ok flag.
   */
  @Remote('git.checkout')
  async checkout(request: RailCheckoutRequest): Promise<RailCheckoutResult> {
    const rootPath = this.resolveRoot(request)
    const r = await this.git(`checkout ${this.quote(request.ref)}`, rootPath)
    return r.ok ? { ok: true } : { ok: false, error: r.stderr || 'checkout failed' }
  }

  /**
   * Create a directory (and parents) under the project root.
   * @param request - relative path plus root/session hints.
   * @returns the op result.
   */
  @Remote('ide.mkdir')
  async mkdir(request: RailFileOpRequest): Promise<RailFileOpResult> {
    const cwd = this.resolveRoot(request)
    try {
      const abs = await this.absFor(request, request.path)
      const q = this.quote(abs)
      return await this.fileCmd(
        { sh: `mkdir -p ${q}`, pwsh: `New-Item -ItemType Directory -Force -Path ${q}` },
        cwd,
      )
    } catch (err) {
      return { ok: false, error: this.errorText(err) }
    }
  }

  /**
   * Write text content to a file (creating it when absent).
   * @param request - relative path, content, root/session hints.
   * @returns the op result.
   */
  @Remote('ide.write')
  async write(request: RailWriteRequest): Promise<RailFileOpResult> {
    const rootPath = this.resolveRoot(request)
    try {
      const target = await this.fs.resolve(`${rootPath}/${request.path}`.replace(/\/{2,}/g, '/'))
      await this.fs.writeText(target, request.content)
      return { ok: true }
    } catch (err) {
      return { ok: false, error: this.errorText(err) }
    }
  }

  /**
   * Read a file's text content (preview/edit support).
   * @param request - relative path plus root/session hints.
   * @returns the content.
   */
  @Remote('ide.read')
  async read(request: RailReadRequest): Promise<RailReadResult> {
    const rootPath = this.resolveRoot(request)
    try {
      const target = await this.fs.resolve(`${rootPath}/${request.path}`.replace(/\/{2,}/g, '/'))
      const content = await this.fs.readText(target)
      return { ok: true, content }
    } catch (err) {
      return { ok: false, content: '', error: this.errorText(err) }
    }
  }

  /**
   * Delete a file or directory under the project root. Refuses the root
   * itself: a blank or root-resolving path is rejected outright so a
   * mis-targeted context menu can never wipe the project.
   * @param request - relative path plus root/session hints.
   * @returns the op result.
   */
  @Remote('ide.remove')
  async remove(request: RailFileOpRequest): Promise<RailFileOpResult> {
    const cwd = this.resolveRoot(request)
    const rel = request.path
    if (rel === '' || rel === '.' || rel === './') {
      return { ok: false, error: 'refusing to delete the project root' }
    }
    try {
      const abs = await this.absFor(request, rel)
      if (abs === cwd || abs === cwd.replace(/[\\/]+$/, '')) {
        return { ok: false, error: 'refusing to delete the project root' }
      }
      const q = this.quote(abs)
      return await this.fileCmd(
        { sh: `rm -rf ${q}`, pwsh: `Remove-Item -Recurse -Force ${q}` },
        cwd,
      )
    } catch (err) {
      return { ok: false, error: this.errorText(err) }
    }
  }

  /**
   * Rename a file or directory (same-root move).
   * @param request - from/to relative paths plus root/session hints.
   * @returns the op result.
   */
  @Remote('ide.rename')
  async rename(request: RailPairOpRequest): Promise<RailFileOpResult> {
    const cwd = this.resolveRoot(request)
    try {
      const from = await this.absFor(request, request.from)
      const to = await this.absFor(request, request.to)
      const qf = this.quote(from)
      const qt = this.quote(to)
      return await this.fileCmd({ sh: `mv ${qf} ${qt}`, pwsh: `Move-Item -Force ${qf} ${qt}` }, cwd)
    } catch (err) {
      return { ok: false, error: this.errorText(err) }
    }
  }

  /**
   * Copy a file or directory (recursive). Occupied destinations get the
   * first free `name(n)` sibling (paste must not silently overwrite).
   * @param request - from/to relative paths plus root/session hints.
   * @returns the op result.
   */
  @Remote('ide.copy')
  async copy(request: RailPairOpRequest): Promise<RailFileOpResult> {
    const cwd = this.resolveRoot(request)
    try {
      const from = await this.absFor(request, request.from)
      const toRel = await this.uniqueTarget(cwd, request.to)
      const to = await this.absFor(request, toRel)
      const qf = this.quote(from)
      const qt = this.quote(to)
      return await this.fileCmd(
        { sh: `cp -r ${qf} ${qt}`, pwsh: `Copy-Item -Recurse -Force ${qf} ${qt}` },
        cwd,
      )
    } catch (err) {
      return { ok: false, error: this.errorText(err) }
    }
  }

  /**
   * Move a file or directory. Occupied destinations get the first free
   * `name(n)` sibling.
   * @param request - from/to relative paths plus root/session hints.
   * @returns the op result.
   */
  @Remote('ide.move')
  async move(request: RailPairOpRequest): Promise<RailFileOpResult> {
    const cwd = this.resolveRoot(request)
    try {
      const from = await this.absFor(request, request.from)
      const toRel = await this.uniqueTarget(cwd, request.to)
      const to = await this.absFor(request, toRel)
      const qf = this.quote(from)
      const qt = this.quote(to)
      return await this.fileCmd({ sh: `mv ${qf} ${qt}`, pwsh: `Move-Item -Force ${qf} ${qt}` }, cwd)
    } catch (err) {
      return { ok: false, error: this.errorText(err) }
    }
  }
}

export default IdeRailService
