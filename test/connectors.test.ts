import { test } from 'node:test'
import assert from 'node:assert/strict'
import { CONNECTORS, available, describe, safeEnv, requireOptIn } from '../src/engine/connectors.ts'
import { runLocal } from '../src/engine/runner.ts'
import { run } from '../src/cli.ts'

const cwd = process.cwd()

function cli(argv: string[]) {
  const lines: string[] = []
  const code = run(argv, { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  return { code, lines }
}

test('connectors expose exactly claude and codex', () => {
  assert.deepEqual(Object.keys(CONNECTORS), ['claude', 'codex'])
})

test('claude uses print mode and codex uses exec', () => {
  assert.deepEqual(CONNECTORS.claude.baseArgs, ['-p'])
  assert.deepEqual(CONNECTORS.codex.baseArgs, ['exec'])
})

test('availability is a boolean for both connectors', () => {
  assert.equal(typeof available('claude'), 'boolean')
  assert.equal(typeof available('codex'), 'boolean')
})

test('describe reports binary and config discovery', () => {
  const d = describe('claude')
  assert.equal(d.name, 'claude')
  assert.equal(typeof d.binaryFound, 'boolean')
  assert.equal(typeof d.configFound, 'boolean')
  assert.equal(d.live, false)
})

test('safeEnv never includes provider keys', () => {
  process.env.ANTHROPIC_API_KEY = 'SHOULD_NOT_LEAK'
  process.env.OPENAI_API_KEY = 'SHOULD_NOT_LEAK'
  try {
    const e = safeEnv()
    assert.doesNotMatch(JSON.stringify(e), /SHOULD_NOT_LEAK/)
    assert.equal('PATH' in e, true)
  } finally {
    delete process.env.ANTHROPIC_API_KEY
    delete process.env.OPENAI_API_KEY
  }
})

test('live calls require explicit opt-in', () => {
  assert.throws(() => requireOptIn('claude', false), /opt-in/)
  assert.doesNotThrow(() => requireOptIn('codex', true))
})

test('runLocal accepts an injected safe env', async () => {
  const env = { ...safeEnv(), SECRET: 'allowed-by-test' }
  const r = await runLocal({ command: process.execPath, args: ['test/fixtures/env-cli.mjs'], cwd, allow: [process.execPath], env })
  assert.match(r.stdout, /secret=allowed-by-test/)
})

test('engine list prints both names', () => {
  const r = cli(['engine', 'list'])
  assert.equal(r.code, 0)
  assert.deepEqual(r.lines, ['claude', 'codex'])
})

test('engine check reports flag line', () => {
  const r = cli(['engine', 'check', 'claude'])
  assert.match(r.lines[0], /^binary=(true|false) config=(true|false) baseArgs=-p live=false/)
})

test('engine dry-run never executes and shows safe env keys', () => {
  const r = cli(['engine', 'dry-run', 'codex', 'hello'])
  assert.equal(r.code, 0)
  assert.match(r.lines[0], /codex\.exe exec -- "hello"/)
  assert.match(r.lines[1], /env_keys=/)
  assert.doesNotMatch(r.lines.join('\n'), /SHOULD_NOT_LEAK/)
  assert.equal(r.lines.at(-1), 'live=false')
})

test('engine live is refused without execution', () => {
  const r = cli(['engine', 'live', 'claude', 'hello'])
  assert.equal(r.code, 2)
  assert.match(r.lines[0], /explicit user opt-in/)
})

test('cli rejects an unknown engine', () => {
  const r = cli(['engine', 'check', 'grok'])
  assert.equal(r.code, 1)
  assert.match(r.lines[0], /claude or codex/)
})
