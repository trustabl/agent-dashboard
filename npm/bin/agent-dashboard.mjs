#!/usr/bin/env node
// `npx @trustabl/agent-dashboard`: start the prebuilt dashboard on 127.0.0.1.
// Same steps as scripts/run.sh, minus the build: install the pinned CLIs that
// are missing, then serve. State lives in $AGENT_DASHBOARD_HOME (~/.agent-dashboard).
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const [major, minor] = process.versions.node.split('.').map(Number)
if (major < 22 || (major === 22 && minor < 13)) {
  console.error(`Agent Dashboard needs Node.js 22.13 or newer (found ${process.version}).`)
  process.exit(1)
}

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const home = process.env.AGENT_DASHBOARD_HOME || path.join(os.homedir(), '.agent-dashboard')
const port = process.env.AGENT_DASHBOARD_PORT || '4317'
fs.mkdirSync(home, { recursive: true, mode: 0o700 })
const env = { ...process.env, AGENT_DASHBOARD_HOME: home, NEXT_TELEMETRY_DISABLED: '1' }

// Not fatal: offline, each CLI installs on its first run.
const tools = spawnSync(process.execPath, [path.join(root, 'scripts', 'fetch-tools.mjs'), '--fail-fast'], { stdio: 'inherit', env })
if (tools.status !== 0) console.log('Could not install the pinned CLIs; each one will install on its first run')

console.log(`Agent Dashboard → http://127.0.0.1:${port}  (state: ${home}, Ctrl-C to stop)`)
const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(root, 'app', 'server.js')], {
  stdio: 'inherit',
  env: { ...env, HOSTNAME: '127.0.0.1', PORT: port },
})
server.on('exit', (code) => process.exit(code ?? 0))
