/** Where an installed SHA-256 came from. New installs are always 'upstream'
 *  (checksums.txt); 'lock' marks folders installed when tools.lock.json held hashes. */
export type HashSource = 'lock' | 'upstream'

export interface LockEntry {
  /** 'latest' (the newest release, resolved when needed) or an exact X.Y.Z. */
  version: string
  repo: string
  binary: string
  archive: string
}

export interface Platform {
  os: 'darwin' | 'linux'
  arch: 'amd64' | 'arm64'
}

export type InstallStep = 'resolve' | 'checksums' | 'download' | 'verify' | 'extract'

export class InstallError extends Error {
  constructor(message: string, step: InstallStep)
  step: InstallStep
}

export interface InstallOptions {
  name: string
  entry: LockEntry
  version: string
  home: string
  onProgress?: (line: string) => void
  download?: (url: string, dest: string) => Promise<void>
  /** Folder holding the release archive and its checksums.txt (saved as
   *  <name>_<version>_checksums.txt), used instead of downloading.
   *  Defaults to TRUSTABL_TOOLS_ARCHIVE_DIR. */
  archiveDir?: string
}

export interface InstallResult {
  dir: string
  bin: string
  sha256: string
  hashSource: HashSource
}

export function platform(): Platform
export function archiveName(entry: LockEntry, version: string, plat?: Platform): string
export interface DownloadOptions {
  /** Seconds curl waits for a connection (default 20). */
  connectTimeout?: number
  /** curl retries after a failed attempt (default 3). */
  retries?: number
}

export function curlArgs(url: string, dest: string, opts?: DownloadOptions): string[]
export function download(url: string, dest: string, opts?: DownloadOptions): Promise<void>
export function parseChecksums(text: string): Map<string, string>
export function parseLatestTag(finalUrl: string): string
export function localChecksumsName(name: string, version: string): string
export function latestVersion(
  repo: string,
  opts?: { resolve?: (url: string) => Promise<string>; api?: (repo: string) => Promise<string> },
): Promise<string>
export function installTool(opts: InstallOptions): Promise<InstallResult>
