import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { domain, parseManifest, nameFor } from '../desktop/updateFeed'
const read = (p: string) => JSON.parse(readFileSync(p, 'utf8'))
const current = read('package.json').version
const proof = read('output/verification/core.json')
const win = read('output/verification/windows.json')
if (proof.version !== current || win.version !== current || proof.artifact !== nameFor(current))
  throw Error('Check package versions')
const path = 'release/core/' + proof.artifact
const digest = createHash('sha256').update(readFileSync(path)).digest('hex')
if (proof.sha256 !== digest || proof.bytes !== statSync(path).size) throw Error('Core installer changed')
const payload = JSON.stringify({
  version: current,
  file: nameFor(current),
  bytes: proof.bytes,
  sha256: digest,
  assetSet: 'family-v1',
})
const signature = execFileSync('.local/signing/kaleb-release', ['sign'], {
  input: domain + payload,
  encoding: 'utf8',
}).trim()
const signed = JSON.stringify({ payload, signature }, null, 2) + '\n'
parseManifest(signed)
writeFileSync('release/core/kaleb-update.json', signed)
console.log('Signed and verified', current, digest)
