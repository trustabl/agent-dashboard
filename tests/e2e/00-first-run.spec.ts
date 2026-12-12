import { test, expect } from '@playwright/test'

// A fresh start downloads nothing. The first trustabl run (here Refresh rules,
// which needs no repo, so the page specs still see their empty states)
// installs the newest CLI release into its own log, verified against the
// release's checksums.txt, then runs it. Runs after 0-a11y-empty.
test('first run installs the latest CLI, then runs it', async ({ request }) => {
  const before = await (await request.get('/api/status')).json()
  expect(before.tools.trustabl.installed).toBe(false)
  expect(before.tools.autofix.installed).toBe(false)
  expect((await (await request.get('/api/runs?tool=forge')).json()).runs).toEqual([])

  expect((await request.post('/api/rules')).status()).toBe(202)
  let run: { id: string; status: string; action: string; tool_version: string } | undefined
  for (let i = 0; i < 120 && run?.status !== 'succeeded' && run?.status !== 'failed'; i++) {
    await new Promise((r) => setTimeout(r, 500))
    run = ((await (await request.get('/api/runs?tool=forge')).json()).runs as NonNullable<typeof run>[]).find((r) => r.action === 'rules-status')
  }
  expect(run?.status).toBe('succeeded')
  const version = run!.tool_version
  expect(version).toMatch(/^\d+\.\d+\.\d+$/)
  const log = await (await request.get(`/api/runs/${run!.id}/log`)).text()
  expect(log).toContain('• trustabl: using')
  expect(log).toContain('✓ SHA-256 matches checksums.txt')

  const after = await (await request.get('/api/status')).json()
  expect(after.tools.trustabl).toMatchObject({
    installed: true, reported: version, active: version, defaultVersion: version, followsLatest: true,
    installedVersions: [{ version, hashSource: 'upstream' }],
  })
  expect(after.rules?.sha).toMatch(/^[0-9a-f]{40}$/)
})
