import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { inside } from '../security/limits.ts'
import { ROUTES } from '../api/catalog.ts'
import { buildReport } from '../audit/report.ts'
import { runReleaseGate, gateText } from '../release/gate.ts'
import { loadLedger } from '../verification/store.ts'
import { loadAudit } from '../audit/trail.ts'
import { loadReceipts, type DeletionReceipt } from '../privacy/records.ts'

export interface BundleFile { path: string; sha256: string; bytes: number }
export interface BundleManifest {
  name: string
  version: string
  generatedAt: string
  algorithm: 'sha256'
  gatePassed: boolean
  files: BundleFile[]
}
export interface DeliveryBundle {
  manifest: BundleManifest
  files: Record<string, string>
}
export interface BundleInput {
  cwd?: string
  clock?: () => Date
  version?: string
  receipts?: DeletionReceipt[]
}
export interface BundleCheck { path: string; ok: boolean }

function sha256(body: string): string {
  return createHash('sha256').update(body, 'utf8').digest('hex')
}

function readText(path: string): string {
  return existsSync(path) ? readFileSync(path, 'utf8') : ''
}

function goalsText(cwd: string): string {
  const dir = join(cwd, '.omh', 'goals')
  if (!existsSync(dir)) return ''
  return readdirSync(dir).filter(f => f.endsWith('.md')).sort()
    .map(f => `--- ${f} ---\n${readText(join(dir, f))}`).join('\n')
}

export function buildBundle(input: BundleInput = {}): DeliveryBundle {
  const cwd = input.cwd ?? process.cwd()
  const clock = input.clock ?? (() => new Date())
  const version = input.version ?? '0.2.23'
  const report = buildReport({ cwd, clock, version })
  const gate = runReleaseGate({ cwd, clock })
  const files: Record<string, string> = {
    'report.json': JSON.stringify(report, null, 2) + '\n',
    'gate.txt': gateText(gate) + '\n',
    'routes.json': JSON.stringify(ROUTES, null, 2) + '\n',
    'goals.md': goalsText(cwd),
    'docs.md': report.docs.present.map(f => `--- ${f} ---\n${readText(join(cwd, f))}`).join('\n'),
    'ledger.json': JSON.stringify(loadLedger(join(cwd, 'data', 'ledger.json')), null, 2) + '\n',
    'privacy.json': JSON.stringify(input.receipts ?? loadReceipts(cwd, 'data/privacy-receipts.json'), null, 2) + '\n',
    'audit.json': existsSync(join(cwd, 'data', 'audit.json'))
      ? JSON.stringify(loadAudit(cwd, 'data/audit.json'), null, 2) + '\n'
      : '[]\n',
  }
  const manifest: BundleManifest = {
    name: 'OMI delivery bundle',
    version,
    generatedAt: clock().toISOString(),
    algorithm: 'sha256',
    gatePassed: gate.passed,
    files: Object.keys(files).sort().map(p => ({ path: p, sha256: sha256(files[p]), bytes: Buffer.byteLength(files[p], 'utf8') })),
  }
  return { manifest, files }
}

export function verifyBundle(bundle: DeliveryBundle): BundleCheck[] {
  return bundle.manifest.files.map(f => ({
    path: f.path,
    ok: typeof bundle.files[f.path] === 'string' &&
      sha256(bundle.files[f.path]) === f.sha256 &&
      Buffer.byteLength(bundle.files[f.path], 'utf8') === f.bytes,
  }))
}

export function saveBundle(cwd: string, file: string, bundle: DeliveryBundle): string {
  const p = inside(cwd, file)
  if (!p.endsWith('.json')) throw new Error('bundle file must be .json')
  const tmp = p + '.tmp'
  writeFileSync(tmp, JSON.stringify(bundle, null, 2) + '\n', 'utf8')
  renameSync(tmp, p)
  return p
}

export function loadBundle(cwd: string, file: string): DeliveryBundle {
  const p = inside(cwd, file)
  if (!existsSync(p)) throw new Error('bundle file missing')
  const b: unknown = JSON.parse(readFileSync(p, 'utf8'))
  if (!b || typeof b !== 'object') throw new Error('invalid bundle')
  const x = b as DeliveryBundle
  if (!x.manifest || !Array.isArray(x.manifest.files) || !x.files || typeof x.files !== 'object') throw new Error('invalid bundle')
  return x
}

export function bundleText(b: DeliveryBundle): string {
  const checks = verifyBundle(b)
  return [
    `bundle: ${b.manifest.name} ${b.manifest.version}`,
    `generatedAt: ${b.manifest.generatedAt}`,
    `gate: ${b.manifest.gatePassed ? 'PASS' : 'FAIL'}`,
    `files: ${b.manifest.files.length}`,
    `verified: ${checks.every(c => c.ok)}`,
  ].join('\n')
}
