# @deepseek-ai/dsh-ide-rail-host

Host Remote service backing the file-explorer rail (`dsh-client-ui-rail`).
Resolves the project root from the calling session's cwd (falling back to the
sandbox workspace root), lists directories with per-entry git status /
`.gitignore` and mtime, exposes git branch listing + checkout, and runs file
operations. Consumed by the browser through the generated `ideRail` Remote
namespace (mounted by `@deepseek-ai/dsh-api-remotes`).

## Remote surface

| Method | Request | Result |
| --- | --- | --- |
| `ide.root` | `RailRootRequest` | resolved absolute root |
| `ide.list` | `RailListRequest` | one directory's entries + root + git flag |
| `git.branch` | `RailBranchRequest` | branches + current |
| `git.checkout` | `RailCheckoutRequest` | checkout outcome |
| `ide.mkdir` | `RailFileOpRequest` | create directory (and parents) |
| `ide.write` | `RailWriteRequest` | write text content to a file |
| `ide.read` | `RailReadRequest` | read a file's text content |
| `ide.remove` | `RailFileOpRequest` | delete a file or directory |
| `ide.rename` | `RailPairOpRequest` | rename / same-root move |
| `ide.copy` | `RailPairOpRequest` | copy (recursive), unique-name on conflict |
| `ide.move` | `RailPairOpRequest` | move, unique-name on conflict |

`list` runs `git status --porcelain -z --untracked-files=normal` for the state
map (bounded 8s timeout) and a stat batch for mtimes; the stat flavor (BSD /
GNU / PowerShell / none) is detected once and cached. mtime is best-effort:
entries keep `0` when the backend cannot report it, and the client renders the
placeholder dash. Every shell command carries a 15s default timeout.

**Deletion safety**: `ide.remove` refuses the project root itself (blank or
root-resolving paths are rejected outright), so a mis-targeted context menu
can never wipe the project.

## Model Experience

No model-visible input: this service is only reachable from the browser UI.
It emits no session events and adds no prompt context.

## Known Limitations and Deferred Work

- File ops run through the shell (mkdir/rm/cp/mv) or fs.writeText/readText;
  they are not transactional and carry no dry-run.
- Directory listing is flat per call (no recursive enumeration).
