import { build } from 'esbuild'
import sharp from 'sharp'
import pngToIco from 'png-to-ico'
import fs from 'node:fs/promises'
await build({
  entryPoints: ['desktop/main.ts', 'desktop/preload.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outdir: 'dist/desktop',
  outExtension: { '.js': '.cjs' },
  target: 'node22',
  external: ['electron'],
  legalComments: 'eof',
})
await fs.mkdir('build', { recursive: true })
const icons = await Promise.all(
  [16, 32, 48, 64, 128, 256].map((n) => sharp('src/mark.svg', { density: 400 }).resize(n).png().toBuffer()),
)
await fs.writeFile('build/icon.ico', await pngToIco(icons))
await fs.writeFile('dist/icon.png', icons.at(-1))
const licenses = []
for (const name of [
  'three',
  'manifold-3d',
  'fflate',
  '@lokesh.dhakar/quantize',
  'react',
  'react-dom',
  'scheduler',
  'lucide-react',
  '@fontsource-variable/nunito-sans',
]) {
  const text = await fs.readFile('node_modules/' + name + '/LICENSE', 'utf8')
  licenses.push([name, '='.repeat(name.length), text].join('\n'))
}
licenses.push(
  'AD5X printer preset data\nFlashforge Flash Studio Desktop 1.7.26. The included preset snapshot uses Flashforge AD5X 0.4 nozzle, Flashforge PLA Basic, PETG Pro, TPU 95A and the 0.20 mm Standard process. The slicer is installed separately. This application is an independent family project.',
)
await fs.writeFile('build/THIRD-PARTY-NOTICES.txt', licenses.join('\n\n'))
