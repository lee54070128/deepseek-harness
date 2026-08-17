# Agent Note: The file-explorer rail as a host Remote service + client plugin package

Status: implemented

## Problem

The file-explorer rail (right column with file tree / git status / branch
switcher) shipped as a session-level dynamic plugin defined through
`cordis_define`: it worked while the process lived, then vanished on restart,
and its source could not enter the repository. Independently, the rail's date
sorting was a placeholder: the Host never returned mtimes, so the client could
not sort by modification time or render a real date column.

## Decision

Solidify the rail into the repository on the standard capability seam: a host
Remote package `@deepseek-ai/dsh-ide-rail-host` (`IdeRailService extends
TypertRemoteService`, methods `ide.root` / `ide.list` / `git.branch` /
`git.checkout` plus file ops `ide.mkdir` / `ide.write` / `ide.read` /
`ide.remove` / `ide.rename` / `ide.copy` / `ide.move`) and a client plugin
package `@deepseek-ai/dsh-client-ui-rail` occupying ui-layout's native `rail`
slot plus a `shell.overlay` entry for tooltip/context-menu/dialog surfaces that
must escape the rail's overflow clipping.

Key decisions:

- **mtime is host-reported.** `ide.list` batches `stat` (BSD `-f '%m\t%N'`,
  GNU `-c '%Y\t%n'`, PowerShell fallback, flavor detected once and cached) and
  returns epoch seconds per entry; `0` means "backend cannot report" and the
  client renders the placeholder dash. The client sorts by mtime and formats
  it locally (`HH:mm` today, `M月D日` this year, `YYYY/M/D` older).
- **Sorting is a pure client derivation** (`sortEntries`): directories always
  lead files, then the selected key (name/date/size/type) in the selected
  direction, with name as the direction-independent tie-break.
- **`git status --porcelain -z` records are `XY path` per NUL item** — flags
  and path share one record, untracked is `??`. `--untracked-files=normal`
  (directory-level) keeps huge work trees fast; every shell command carries a
  default 15s timeout (git status and check-ignore 8s) so no call can hang the
  tree.
- **Deletion safety is layered.** The Host `ide.remove` refuses the project
  root itself (blank/root-resolving paths rejected outright). The client's
  blank-area menu offers creation and path copy only — never destructive or
  rename actions. The delete confirmation dialog spells the absolute target
  and uses a danger-styled button. This is the direct response to a real
  incident where a blank-area menu deletion wiped the whole project tree.
- **Paste never overwrites**: `copy`/`move` resolve an occupied destination to
  the first free `name(n)` sibling (extension preserved) via `uniqueTarget`.
- **Cross-entry shared facts ride the inject `hooks` compartment.** The rail
  body and the overlay entry are two registrations with different scopes
  (`session-maybe` vs `root`), so one store handle cannot span them (one
  handle, one scope). The apply closure owns `HostObservable` sources
  (tooltip, menu, reloadTick, clipboard, dialog, highlight) and hands the same
  sources to both inject faces; the renderer binds them into `use<Name>`
  selector hooks on both components.
- **Created entries are revealed**: ancestors expand, the row scrolls into
  view and pulses for two seconds (store `highlighted` + CSS animation).
- **The rail is `session-maybe` scoped** so its content survives session
  switches; the Host resolves the project root from the current session's cwd
  (explicit `root` > session cwd > sandbox workspace root). The surface guards
  a missing store pair (no session) with an empty hint instead of crashing.
- **Tooltip geometry is flip-safe and pointer-following**: the overlay
  measures the tooltip, prefers the pointer's lower-right, flips to the left
  when the right space is insufficient (and above when the bottom is), then
  clamps inside the edge margin. A live menu suppresses the tooltip entirely.

## Consequences

- Registration surfaces (all required): `tsconfig.host.json` /
  `tsconfig.client.json` aggregates, `packages/bundle/web-app/cordis.patch.yml`
  rows (`ide-rail-host` host, `ui-rail` client), `web-app/package.json`
  dependencies, and the `ideRailRemote` mount in
  `packages/api/remotes/src/client/index.ts` (client programs must also
  `import type {} from '@deepseek-ai/dsh-ide-rail-host/remote'` — a type-only
  chain through api-remotes does not carry ambient module augmentation across
  project references).
- Remote method params cannot carry default values (Typert analysis error);
  callers always pass the request object.
- `./remote`-exporting packages must declare `zod` as a dependency: the
  generated `typert.remote-client.js` imports it, and omitting it leaves
  `require("zod")` in the client bundle (`scripts/check-workspace-constraints.ts`
  enforces this).
- Tests: host unit suite (fakes mounted on a real Cordis Context) covering
  root resolution, porcelain parsing, mtime, file ops, the root-deletion
  refusal, and numbered-sibling paste; client specs for the sort/mtime
  derivations, the viewing store, file-kind icons, and the missing-store empty
  state.

## Deferred

- Recursive directory enumeration / search inside the rail.
- V2 file preview/edit and file-into-chat via `dsh-attachment`.
