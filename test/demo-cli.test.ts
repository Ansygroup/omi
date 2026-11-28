import { test } from 'node:test'
import assert from 'node:assert/strict'
import { run, runDemo } from '../src/cli.ts'

function capture(argv: string[]) {
  const lines: string[] = []
  const code = run(argv, { out: l => lines.push(l), cwd: process.cwd(), version: 'v26.4.0' })
  return { code, lines }
}
async function demo(args: string[]) {
  const lines: string[] = []
  const code = await runDemo(args, { out: l => lines.push(l), cwd: process.cwd(), version: 'v26.4.0' })
  return { code, lines }
}

test('demo prints exactly five phase rows plus the goal line', async () => {
  const r = await demo(['deploy a web app'])
  assert.equal(r.lines.length, 6)
  assert.equal(r.lines.at(-1), 'goal: closed')
})

test('demo phase order is stable', async () => {
  const r = await demo(['deploy a web app'])
  assert.deepEqual(r.lines.slice(0, 5).map(l => l.split(':')[0]),
    ['dispatch', 'result', 'review', 'ci', 'merge'])
})

test('demo exits 0 on a closed goal', async () => {
  assert.equal((await demo(['x'])).code, 0)
})

test('demo works with no prompt argument', async () => {
  assert.equal((await demo([])).code, 0)
})

test('demo handles are unique across phases', async () => {
  const r = await demo(['x'])
  const handles = r.lines.slice(0, 5).map(l => l.match(/\((.*)\)/)![1])
  assert.equal(new Set(handles).size, 5)
})

test('demo selects the matching skill name', async () => {
  const r = await demo(['deploy a web app'])
  assert.match(r.lines[0], /demo:/)
})

test('sync CLI rejects demo and points to the async entrypoint', () => {
  const r = capture(['demo'])
  assert.equal(r.code, 2)
  assert.match(r.lines[0], /node src\/cli\.ts demo/)
})

test('help lists serve first', () => {
  const r = capture(['help'])
  assert.match(r.lines[0], /^omi <serve /)
})
