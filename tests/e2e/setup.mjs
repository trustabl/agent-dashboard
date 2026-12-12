// Run by playwright.config.ts's webServer command BEFORE the server starts
// (Playwright starts webServer before globalSetup, so state must be prepared here).
// Fresh Console home + git-initialised copies of the fixture repos. The CLIs
// are NOT installed here: the server installs each one on its first run (from
// TRUSTABL_TOOLS_ARCHIVE_DIR, which caches each release archive and its
// checksums.txt for the version tools.lock.json resolves to, usually the
// newest release).
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { archiveName, download, latestVersion, localChecksumsName } from '../../scripts/lib/install-tool.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const tmp = path.join(root, 'tests', '.tmp')
const HOME = path.join(tmp, 'home')
const REPOS = path.join(tmp, 'repos')
const ARCHIVES = process.env.TRUSTABL_TOOLS_ARCHIVE_DIR || path.join(tmp, 'archives')

fs.rmSync(HOME, { recursive: true, force: true })
fs.rmSync(REPOS, { recursive: true, force: true })
fs.mkdirSync(REPOS, { recursive: true })
fs.mkdirSync(ARCHIVES, { recursive: true })
const lock = JSON.parse(fs.readFileSync(path.join(root, 'tools.lock.json'), 'utf8'))
for (const [name, entry] of Object.entries(lock.tools)) {
  const version = entry.version === 'latest' ? await latestVersion(entry.repo) : entry.version
  const release = `https://github.com/${entry.repo}/releases/download/v${version}`
  const archive = archiveName(entry, version)
  for (const [file, url] of [[archive, `${release}/${archive}`], [localChecksumsName(name, version), `${release}/checksums.txt`]]) {
    const dest = path.join(ARCHIVES, file)
    if (fs.existsSync(dest)) continue
    console.log(`↓ caching ${url}`)
    await download(url, `${dest}.part`)
    fs.renameSync(`${dest}.part`, dest)
  }
}
for (const name of fs.readdirSync(path.join(root, 'tests', 'fixtures', 'repos'))) {
  const dest = path.join(REPOS, name)
  fs.cpSync(path.join(root, 'tests', 'fixtures', 'repos', name), dest, { recursive: true })
  const git = (...args) => execFileSync('git', ['-C', dest, ...args], { stdio: 'ignore' })
  git('init', '-q')
  git('add', '-A')
  git('-c', 'user.email=e2e@example.com', '-c', 'user.name=e2e', 'commit', '-qm', 'fixture')
}
