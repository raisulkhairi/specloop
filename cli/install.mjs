import { chmodSync, cpSync, existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'

/** Copy the skill folder to dest. The old folder is replaced entirely, so reinstalling = updating. */
export function installSkill(src, dest) {
  const existed = existsSync(dest)
  rmSync(dest, { recursive: true, force: true })
  cpSync(src, dest, { recursive: true })
  chmodSync(join(dest, 'scripts/specsight.sh'), 0o755)
  return existed ? 'updated' : 'installed'
}

export const skillDest = (scope, cwd, home) => join(scope === 'global' ? home : cwd, '.claude/skills/specsight')

export function parseArgs(argv) {
  const o = { scope: undefined, setup: true, yes: false, help: false }
  for (const a of argv) {
    if (a === '-g' || a === '--global') o.scope = 'global'
    else if (a === '-p' || a === '--project') o.scope = 'project'
    else if (a === '--no-setup') o.setup = false
    else if (a === '-y' || a === '--yes') o.yes = true
    else if (a === '-h' || a === '--help') o.help = true
    else throw new Error(`unknown option: ${a} (see --help)`)
  }
  return o
}
