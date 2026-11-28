import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runLocal, nodeRunner } from '../src/engine/runner.ts'
import { run } from '../src/cli.ts'

const cwd = process.cwd()

test('runLocal executes an allowlisted command', async () => {
  const r = await runLocal({ command: process.execPath, args: ['test/fixtures/echo-cli.mjs', 'hello'], cwd, allow: [process.execPath] })
  assert.equal(r.ok, true)
  assert.equal(r.stdout.trim(), 'echo:hello')
})

test('runLocal rejects a command outside the allowlist', async () => {
  const r = await runLocal({ command: 'definitely-not-a-command', args: [], cwd, allow: [process.execPath] })
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'command not allowed')
})

test('runLocal enforces a timeout', async () => {
  const r = await runLocal({ command: process.execPath, args: ['test/fixtures/slow-cli.mjs'], cwd, allow: [process.execPath], timeoutMs: 100 })
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'timeout')
})

test('runLocal enforces an output cap', async () => {
  const r = await runLocal({ command: process.execPath, args: ['test/fixtures/big-cli.mjs'], cwd, allow: [process.execPath], maxBytes: 100 })
  assert.equal(r.ok, false)
  assert.equal(r.reason, 'output too large')
  assert.ok(r.stdout.length <= 100)
})

test('runLocal does not forward arbitrary environment secrets', async () => {
  process.env.SECRET = 'SHOULD_NOT_LEAK'
  try {
    const r = await runLocal({ command: process.execPath, args: ['test/fixtures/env-cli.mjs'], cwd, allow: [process.execPath] })
    assert.match(r.stdout, /secret=none/)
    assert.doesNotMatch(r.stdout, /SHOULD_NOT_LEAK/)
  } finally { delete process.env.SECRET }
})

test('nodeRunner rejects a script outside the allowlist', async () => {
  const runner = nodeRunner(cwd, ['test/fixtures/echo-cli.mjs'])
  await assert.rejects(() => runner(process.execPath, ['test/fixtures/env-cli.mjs', 'x']), /script not allowed/)
})

test('nodeRunner rejects a missing script', async () => {
  const runner = nodeRunner(cwd, ['test/fixtures/missing.mjs'])
  await assert.rejects(() => runner(process.execPath, ['test/fixtures/missing.mjs']), /script missing/)
})

test('nodeRunner returns trimmed stdout', async () => {
  const runner = nodeRunner(cwd, ['test/fixtures/echo-cli.mjs'])
  assert.equal(await runner(process.execPath, ['test/fixtures/echo-cli.mjs', 'a', 'b']), 'echo:a|b')
})

test('CLI probe runs a real local process and echoes the prompt', async () => {
  const lines: string[] = []
  const code = await import('../src/cli.ts').then(m => m.runProbe(['hello local'], { out: l => lines.push(l), cwd }))
  assert.equal(code, 0)
  assert.equal(lines[0], 'probe: echo:hello local')
})

test('sync CLI points probe to the async entrypoint', () => {
  const lines: string[] = []
  const code = run(['probe'], { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  assert.equal(code, 2)
  assert.match(lines[0], /node src\/cli\.ts probe/)
})

test('help lists serve and probe', () => {
  const lines: string[] = []
  run(['help'], { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  assert.match(lines[0], /serve \[--port N\]\|probe/)
})
