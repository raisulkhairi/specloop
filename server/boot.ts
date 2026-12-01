/** Server setup: arguments, the `.specsight/` folder, a free port, and the runtime file for the skill. */
import type { Server } from 'node:http'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

export const DEFAULT_PORT = 8787
export const RUNTIME_FILE = '.runtime.json'
export const GITIGNORE = '.runtime.json\n.history/\n'

function flag(argv: string[], name: string): string | undefined {
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === `--${name}`) return argv[i + 1]
    if (argv[i].startsWith(`--${name}=`)) return argv[i].slice(name.length + 3)
  }
  return undefined
}

export function parseArgs(argv: string[], env: NodeJS.ProcessEnv, cwd: string): { dir: string; port: number } {
  const dir = flag(argv, 'dir') ?? env.SPECSIGHT_DIR ?? '.specsight'
  const port = Number(flag(argv, 'port') ?? env.PORT ?? DEFAULT_PORT)
  return { dir: resolve(cwd, dir), port: Number.isInteger(port) && port > 0 ? port : DEFAULT_PORT }
}

export async function ensureDir(dir: string): Promise<void> {
  await mkdir(dir, { recursive: true })
  const gi = join(dir, '.gitignore')
  if (!existsSync(gi)) await writeFile(gi, GITIGNORE)
}

/** Listen on 127.0.0.1 starting at `start`; port in use → try the next one. */
export function listenFree(server: Server, start: number, tries = 20): Promise<{ server: Server; port: number }> {
  return new Promise((ok, fail) => {
    let port = start
    const attempt = () => {
      const onError = (err: NodeJS.ErrnoException) => {
        if (err.code === 'EADDRINUSE' && port < start + tries - 1) { port++; attempt() }
        else fail(err)
      }
      server.once('error', onError)
      server.listen(port, '127.0.0.1', () => { server.off('error', onError); ok({ server, port }) })
    }
    attempt()
  })
}

export async function writeRuntime(dir: string, port: number): Promise<void> {
  await writeFile(join(dir, RUNTIME_FILE), JSON.stringify({ port, pid: process.pid, dir }, null, 2) + '\n')
}

/** Delete the runtime file only if it belongs to this process (another server for the same folder may have overwritten it). */
export function removeRuntime(dir: string): void {
  const file = join(dir, RUNTIME_FILE)
  try {
    if ((JSON.parse(readFileSync(file, 'utf8')) as { pid?: number }).pid !== process.pid) return
  } catch { return }
  rmSync(file, { force: true })
}
