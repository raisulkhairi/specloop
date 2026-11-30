#!/usr/bin/env node
// npx specsight-skill: pasang skill Specsight untuk Claude Code, lalu siapkan app-nya.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { installSkill, parseArgs, skillDest } from './install.mjs'

const here = (p) => fileURLToPath(new URL(p, import.meta.url))
const { version } = JSON.parse(readFileSync(here('./package.json'), 'utf8'))
// di paket npm skill ikut dibundel di ./skills; saat dijalankan dari repo, pakai ../skills
const SRC = [here('./skills/specsight'), here('../skills/specsight')].find((p) => existsSync(p))

const HELP = `specsight-skill ${version}: pasang skill Specsight untuk Claude Code

  npx specsight-skill      tanya: project ini atau semua project
  npx specsight-skill -p   pasang di project ini   (./.claude/skills/specsight)
  npx specsight-skill -g   pasang untuk semua project (~/.claude/skills/specsight)

  --no-setup   jangan siapkan app sekarang (Claude menyiapkannya saat pertama dipakai)
  -y           tanpa pertanyaan (default: project)
`

async function askScope() {
  const rl = createInterface({ input: process.stdin, output: process.stdout })
  try {
    console.log('Pasang skill Specsight untuk:\n  1) project ini  (./.claude/skills)\n  2) semua project (~/.claude/skills)')
    const a = (await rl.question('Pilih [1]: ')).trim()
    return a === '2' ? 'global' : 'project'
  } finally { rl.close() }
}

async function main() {
  let opts
  try { opts = parseArgs(process.argv.slice(2)) } catch (e) { console.error(`specsight: ${e.message}`); process.exit(1) }
  if (opts.help) { console.log(HELP); return }
  if (!SRC) { console.error('specsight: file skill tidak ditemukan di paket ini'); process.exit(1) }

  const scope = opts.scope ?? (opts.yes || !process.stdin.isTTY ? 'project' : await askScope())
  const dest = skillDest(scope, process.cwd(), homedir())
  const result = installSkill(SRC, dest)
  console.log(`✓ skill specsight ${version} ${result === 'updated' ? 'diperbarui' : 'terpasang'} → ${dest}`)

  if (opts.setup) {
    console.log('Menyiapkan app Specsight (sekali per komputer, ±1 menit pertama kali) …')
    const r = spawnSync('bash', [`${dest}/scripts/specsight.sh`, 'ensure'], { stdio: 'inherit' })
    if (r.status !== 0) console.error('specsight: app belum siap. Skill tetap terpasang; Claude akan mencoba lagi saat pertama dipakai.')
  }

  console.log(`
Selesai. Buka Claude Code ${scope === 'global' ? 'di project mana pun' : 'di project ini'} lalu minta, misalnya:
  "buatkan flow checkout dan PRD-nya di Specsight"`)
}

main()
