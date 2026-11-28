import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { buildBundle, saveBundle, loadBundle, verifyBundle, bundleText } from '../src/delivery/bundle.ts'
import { run } from '../src/cli.ts'

const cwd = process.cwd()
const at = '2026-11-28T00:00:00.000Z'
const clock = () => new Date(at)
const file = 'data/.tmp-bundle-test.json'
const path = join(cwd, file)
const bundle = () => buildBundle({ cwd, clock, version: '0.2.13', receipts: [] })

function cleanup() { if (existsSync(path)) rmSync(path) }
function cli(argv: string[]) {
  const lines: string[] = []
  const code = run(argv, { out: l => lines.push(l), cwd, version: 'v26.4.0' })
  return { code, lines }
}

test('build produces a clean eight-file bundle', () => {
  const b = bundle()
  assert.equal(b.manifest.name, 'OMI delivery bundle')
  assert.equal(b.manifest.version, '0.2.13')
  assert.equal(b.manifest.generatedAt, at)
  assert.equal(b.manifest.algorithm, 'sha256')
  assert.equal(b.manifest.gatePassed, true)
  assert.equal(b.manifest.files.length, 8)
})

test('bundle includes injected privacy receipts', () => {
  const receipt = { id: 'del_x', at, scope: 'memory' as const, targetId: 'n1', reason: 'owner-request' }
  const b = buildBundle({ cwd, clock, version: '0.2.13', receipts: [receipt] })
  assert.match(b.files['privacy.json'], /del_x/)
})

test('bundle is deterministic with an injected clock', () => {
  assert.deepEqual(bundle(), bundle())
})

test('manifest lists sorted file paths', () => {
  const paths = bundle().manifest.files.map(f => f.path)
  assert.deepEqual(paths, [...paths].sort())
})

test('every manifest hash matches its body', () => {
  const b = bundle()
  assert.equal(verifyBundle(b).every(c => c.ok), true)
})

test('tampered body fails verification', () => {
  const b = bundle()
  b.files['gate.txt'] += '\n'
  assert.equal(verifyBundle(b).every(c => c.ok), false)
})

test('tampered manifest hash fails verification', () => {
  const b = bundle()
  const row = b.manifest.files.find(f => f.path === 'report.json')!
  row.sha256 = '0'.repeat(64)
  assert.equal(verifyBundle(b).every(c => c.ok), false)
})

test('bundle text summarizes verification', () => {
  const text = bundleText(bundle())
  assert.match(text, /bundle: OMI delivery bundle 0\.2\.13/)
  assert.match(text, /gate: PASS/)
  assert.match(text, /verified: true/)
})

test('save and load round-trip the bundle', () => {
  cleanup()
  mkdirSync(join(cwd, 'data'), { recursive: true })
  const b = bundle()
  saveBundle(cwd, file, b)
  assert.deepEqual(loadBundle(cwd, file), b)
  cleanup()
})

test('save refuses traversal', () => {
  assert.throws(() => saveBundle(cwd, '../bundle.json', bundle()), /outside project/)
})

test('save refuses a non-json target', () => {
  assert.throws(() => saveBundle(cwd, 'data/bundle.txt', bundle()), /must be .json/)
})

test('load refuses a missing file', () => {
  cleanup()
  assert.throws(() => loadBundle(cwd, file), /missing/)
})

test('CLI bundle build writes a verified file', () => {
  cleanup()
  const r = cli(['bundle', 'build', '--file', file])
  assert.equal(r.code, 0)
  assert.match(r.lines.join('\n'), /verified: true/)
  assert.equal(existsSync(path), true)
  cleanup()
})

test('CLI bundle verify passes on a clean file', () => {
  cleanup()
  mkdirSync(join(cwd, 'data'), { recursive: true })
  saveBundle(cwd, file, bundle())
  const r = cli(['bundle', 'verify', '--file', file])
  assert.equal(r.code, 0)
  assert.match(r.lines.join('\n'), /verified: true/)
  cleanup()
})

test('CLI bundle verify fails on a tampered file', () => {
  cleanup()
  mkdirSync(join(cwd, 'data'), { recursive: true })
  saveBundle(cwd, file, bundle())
  const saved = loadBundle(cwd, file)
  saved.files['report.json'] += '\n'
  writeFileSync(path, JSON.stringify(saved, null, 2) + '\n', 'utf8')
  const r = cli(['bundle', 'verify', '--file', file])
  assert.equal(r.code, 1)
  assert.match(r.lines.join('\n'), /verified: false/)
  cleanup()
})

test('CLI rejects an unknown bundle action', () => {
  const r = cli(['bundle', 'nope'])
  assert.equal(r.code, 2)
  assert.match(r.lines[0], /bundle <build|verify>/)
})

test('CLI help lists bundle', () => {
  const r = cli(['help'])
  assert.match(r.lines[0], /bundle <build\|verify>/)
})

test('delivery bundle goal file exists', () => {
  assert.equal(existsSync('.omh/goals/omi-delivery-bundle.md'), true)
})
