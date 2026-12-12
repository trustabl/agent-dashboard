import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import {
  InstallError, archiveName, curlArgs, download, installTool, latestVersion, localChecksumsName, parseChecksums, parseLatestTag, platform, type LockEntry,
} from '../../../scripts/lib/install-tool.mjs'

// A tiny release archive holding one executable, built once for the suite.
const plat = platform()
const ARCHIVE = `fake_1.0.0_${plat.os}_${plat.arch}.tar.gz`
const REL = 'https://github.com/acme/fake/releases/download/v1.0.0'
let fixtures: string
let archiveFile: string
let hash: string
let sums: string

beforeAll(() => {
  fixtures = fs.mkdtempSync(path.join(os.tmpdir(), 'install-tool-fx-'))
  const src = path.join(fixtures, 'src')
  fs.mkdirSync(src)
  fs.writeFileSync(path.join(src, 'fake'), '#!/bin/sh\necho 1.0.0\n', { mode: 0o755 })
  archiveFile = path.join(fixtures, ARCHIVE)
  execFileSync('tar', ['-czf', archiveFile, '-C', src, 'fake'])
  hash = createHash('sha256').update(fs.readFileSync(archiveFile)).digest('hex')
  sums = path.join(fixtures, 'checksums.txt')
  fs.writeFileSync(sums, `${'0'.repeat(64)}  other.tar.gz\n${hash}  ${ARCHIVE}\n`)
})

afterAll(() => fs.rmSync(fixtures, { recursive: true, force: true }))

let home: string
beforeEach(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'install-tool-home-'))
})
afterEach(() => fs.rmSync(home, { recursive: true, force: true }))

function entry(over: Partial<LockEntry> = {}): LockEntry {
  return { version: 'latest', repo: 'acme/fake', binary: 'fake', archive: 'fake_{version}_{os}_{arch}.tar.gz', ...over }
}

/** Serves URLs from a map of local files; anything else is a network error. */
function server(files: Record<string, string>) {
  const calls: string[] = []
  const download = async (url: string, dest: string) => {
    calls.push(url)
    if (!files[url]) throw new Error(`HTTP 404 ${url}`)
    fs.copyFileSync(files[url], dest)
  }
  return { download, calls }
}

const tmpLeft = () => (fs.existsSync(path.join(home, 'bin')) ? fs.readdirSync(path.join(home, 'bin')).filter((f) => f.startsWith('.tmp-')) : [])
const H = (c: string) => c.repeat(64)

describe('parseChecksums', () => {
  test('reads the two-space format and skips malformed lines', () => {
    const m = parseChecksums(`${H('a')}  a.tar.gz\n\n${H('b')}  b.zip\nzz  a\n${'c'.repeat(63)}  c.tar.gz\n`)
    expect([...m.entries()]).toEqual([['a.tar.gz', H('a')], ['b.zip', H('b')]])
  })
})

describe('parseLatestTag', () => {
  test('reads a plain vX.Y.Z tag', () => {
    expect(parseLatestTag('https://github.com/a/b/releases/tag/v0.5.0')).toBe('0.5.0')
  })
  test.each([
    'https://github.com/a/b/releases/tag/v1.2',
    'https://github.com/a/b/releases/tag/v1.2.3-rc1',
    'https://github.com/a/b/releases',
  ])('rejects %s', (url) => {
    expect(() => parseLatestTag(url)).toThrow(InstallError)
  })
})

test('latestVersion resolves the releases/latest redirect', async () => {
  const seen: string[] = []
  const v = await latestVersion('a/b', { resolve: async (url) => { seen.push(url); return 'https://github.com/a/b/releases/tag/v2.3.4' } })
  expect(v).toBe('2.3.4')
  expect(seen).toEqual(['https://github.com/a/b/releases/latest'])
})

test('latestVersion falls back to the REST API', async () => {
  const api: string[] = []
  const v = await latestVersion('a/b', {
    resolve: async () => { throw new Error('curl: (28) timed out') },
    api: async (repo) => { api.push(repo); return 'v2.3.5' },
  })
  expect(v).toBe('2.3.5')
  expect(api).toEqual(['a/b'])
})

test('latestVersion reports both failures', async () => {
  const err = await latestVersion('a/b', {
    resolve: async () => 'https://github.com/a/b/releases',
    api: async () => { throw new Error('HTTP 403') },
  }).catch((e) => e)
  expect(err).toBeInstanceOf(InstallError)
  expect(err.step).toBe('resolve')
  expect(err.message).toBe('Could not resolve the latest a/b release: GitHub did not redirect to a release tag (got https://github.com/a/b/releases).; API: HTTP 403')
})

test('latestVersion rejects a non X.Y.Z tag from the API', async () => {
  const err = await latestVersion('a/b', { resolve: async () => { throw new Error('x') }, api: async () => 'v1.2.3-rc1' }).catch((e) => e)
  expect(err).toBeInstanceOf(InstallError)
  expect(err.message).toBe('Latest release tag v1.2.3-rc1 is not a plain X.Y.Z version.')
})

test('archiveName fills the template', () => {
  expect(archiveName(entry(), '1.0.0', { os: 'linux', arch: 'arm64' })).toBe('fake_1.0.0_linux_arm64.tar.gz')
})

describe('installTool', () => {
  test('verifies against checksums.txt and installs', async () => {
    const { download, calls } = server({ [`${REL}/${ARCHIVE}`]: archiveFile, [`${REL}/checksums.txt`]: sums })
    const lines: string[] = []
    const res = await installTool({ name: 'fake', entry: entry(), version: '1.0.0', home, onProgress: (l) => lines.push(l), download, archiveDir: '' })
    const bin = path.join(home, 'bin', 'fake-1.0.0', 'fake')
    expect(res).toEqual({ dir: path.dirname(bin), bin, sha256: hash, hashSource: 'upstream' })
    expect(calls).toEqual([`${REL}/checksums.txt`, `${REL}/${ARCHIVE}`])
    expect(fs.statSync(bin).mode & 0o777).toBe(0o755)
    expect(fs.readFileSync(path.join(home, 'bin', 'fake-1.0.0', 'SHA256'), 'utf8')).toBe(`${hash}  ${ARCHIVE}  upstream\n`)
    expect(lines).toContain(`↓ fake 1.0.0: ${REL}/${ARCHIVE}`)
    expect(lines).toContain(`✓ SHA-256 matches checksums.txt (${hash.slice(0, 8)}…)`)
    expect(tmpLeft()).toEqual([])
  })

  test('wrong hash leaves nothing', async () => {
    const bad = path.join(fixtures, 'checksums-bad.txt')
    fs.writeFileSync(bad, `${H('f')}  ${ARCHIVE}\n`)
    const { download } = server({ [`${REL}/${ARCHIVE}`]: archiveFile, [`${REL}/checksums.txt`]: bad })
    const err = await installTool({ name: 'fake', entry: entry(), version: '1.0.0', home, download, archiveDir: '' }).catch((e) => e)
    expect(err).toBeInstanceOf(InstallError)
    expect(err.step).toBe('verify')
    expect(err.message).toContain('SHA-256 mismatch')
    expect(fs.existsSync(path.join(home, 'bin', 'fake-1.0.0'))).toBe(false)
    expect(tmpLeft()).toEqual([])
  })

  test('missing checksum entry throws', async () => {
    const other = path.join(fixtures, 'checksums-other.txt')
    fs.writeFileSync(other, `${H('0')}  other.tar.gz\n`)
    const { download } = server({ [`${REL}/checksums.txt`]: other })
    const err = await installTool({ name: 'fake', entry: entry(), version: '1.0.0', home, download, archiveDir: '' }).catch((e) => e)
    expect(err).toBeInstanceOf(InstallError)
    expect(err.step).toBe('checksums')
    expect(tmpLeft()).toEqual([])
  })

  test("download failure has step 'download'", async () => {
    const { download } = server({ [`${REL}/checksums.txt`]: sums })
    const err = await installTool({ name: 'fake', entry: entry(), version: '1.0.0', home, download, archiveDir: '' }).catch((e) => e)
    expect(err).toBeInstanceOf(InstallError)
    expect(err.step).toBe('download')
    expect(tmpLeft()).toEqual([])
  })

  test("missing checksums.txt has step 'download'", async () => {
    const { download } = server({ [`${REL}/${ARCHIVE}`]: archiveFile })
    const err = await installTool({ name: 'fake', entry: entry(), version: '1.0.0', home, download, archiveDir: '' }).catch((e) => e)
    expect(err).toBeInstanceOf(InstallError)
    expect(err.step).toBe('download')
    expect(fs.existsSync(path.join(home, 'bin', 'fake-1.0.0'))).toBe(false)
  })

  test("invalid version '1.0' throws before any download", async () => {
    const { download, calls } = server({})
    const err = await installTool({ name: 'fake', entry: entry(), version: '1.0', home, download, archiveDir: '' }).catch((e) => e)
    expect(err).toBeInstanceOf(InstallError)
    expect(err.step).toBe('resolve')
    expect(calls).toEqual([])
  })

  test('target already present counts as success', async () => {
    const dir = path.join(home, 'bin', 'fake-1.0.0')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'fake'), 'existing', { mode: 0o755 })
    const { download } = server({ [`${REL}/${ARCHIVE}`]: archiveFile, [`${REL}/checksums.txt`]: sums })
    const res = await installTool({ name: 'fake', entry: entry(), version: '1.0.0', home, download, archiveDir: '' })
    expect(res.bin).toBe(path.join(dir, 'fake'))
    expect(fs.readFileSync(res.bin, 'utf8')).toBe('existing')
    expect(tmpLeft()).toEqual([])
  })

  test('archiveDir: copies the archive and its checksums instead of downloading', async () => {
    fs.copyFileSync(sums, path.join(fixtures, localChecksumsName('fake', '1.0.0')))
    const { download, calls } = server({})
    const lines: string[] = []
    await installTool({ name: 'fake', entry: entry(), version: '1.0.0', home, onProgress: (l) => lines.push(l), download, archiveDir: fixtures })
    expect(calls).toEqual([])
    expect(lines).toContain(`• fake: using ${path.join(fixtures, ARCHIVE)}`)
    expect(lines).toContain(`✓ SHA-256 matches checksums.txt (${hash.slice(0, 8)}…)`)
    expect(fs.existsSync(path.join(home, 'bin', 'fake-1.0.0', 'fake'))).toBe(true)
  })

  test('archiveDir without the checksums file refuses', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'install-tool-ad-'))
    fs.copyFileSync(archiveFile, path.join(dir, ARCHIVE))
    const { download } = server({})
    const err = await installTool({ name: 'fake', entry: entry(), version: '1.0.0', home, download, archiveDir: dir }).catch((e) => e)
    fs.rmSync(dir, { recursive: true, force: true })
    expect(err).toBeInstanceOf(InstallError)
    expect(err.step).toBe('download')
    expect(err.message).toContain(localChecksumsName('fake', '1.0.0'))
    expect(fs.existsSync(path.join(home, 'bin', 'fake-1.0.0'))).toBe(false)
  })
})

test('download does not block the event loop', async () => {
  // A blocking (sync) download would let no timer run until it returns.
  let ticked = false
  setTimeout(() => (ticked = true), 0)
  const dest = path.join(home, 'copy.tar.gz')
  await download(`file://${archiveFile}`, dest)
  expect(ticked).toBe(true)
  expect(fs.readFileSync(dest)).toEqual(fs.readFileSync(archiveFile))
})

test('curlArgs retries a slow connection by default, fails fast when asked', () => {
  const defaults = curlArgs('https://x/a', '/tmp/a')
  expect(defaults).toEqual(expect.arrayContaining(['--retry', '3', '--connect-timeout', '20']))
  expect(defaults.slice(-3)).toEqual(['-o', '/tmp/a', 'https://x/a'])
  // `make run` must not hold the start for ~90 s when GitHub's packets are dropped.
  const fast = curlArgs('https://x/a', '/tmp/a', { connectTimeout: 5, retries: 1 })
  expect(fast).toEqual(expect.arrayContaining(['--retry', '1', '--connect-timeout', '5']))
})
