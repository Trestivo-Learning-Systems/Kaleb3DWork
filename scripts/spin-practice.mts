// Reproducible offline practice photos of the project's own editable dinosaur.
import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { buildModel } from '../src/geometry'
import type { Design } from '../src/contracts'
import dino from '../src/sculpt/examples/dino3.json'
const out = path.resolve(process.argv[2])
fs.mkdirSync(out, { recursive: false })
const model = await buildModel(dino as Design)
const bundle = await build({
  stdin: {
    resolveDir: process.cwd(),
    contents: `
import * as T from 'three'
window.turntable=({parts,size})=>{
 const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
 renderer.setSize(512,512)
 const scene=new T.Scene(), group=new T.Group()
 scene.background=new T.Color(0xf1f5f7)
 for(const part of parts){
   const g=new T.BufferGeometry()
   g.setAttribute('position',new T.BufferAttribute(new Float32Array(part.pos),3))
   if(part.ix)g.setIndex(part.ix)
   g.computeVertexNormals()
   group.add(new T.Mesh(g,new T.MeshStandardMaterial({color:part.color,roughness:.63})))
 }
 const box=new T.Box3().setFromObject(group)
 group.position.copy(box.getCenter(new T.Vector3())).multiplyScalar(-1)
 scene.add(group)
 const key=new T.DirectionalLight(0xfff9ec,2.2)
 key.position.set(-2,-2,3)
 const fill=new T.DirectionalLight(0xe8f8ff,1.3)
 fill.position.set(2,1,2)
 scene.add(key,fill,new T.AmbientLight(0xfffafa,1.5))
 const camera=new T.PerspectiveCamera(13,1,1,size*10)
 camera.up.set(0,0,1)
 const images=[]
 for(let i=0;i<12;i++){
   const az=Math.PI*i/6,el=Math.PI/18
   camera.position.set(Math.cos(el)*Math.sin(az),-Math.cos(el)*Math.cos(az),Math.sin(el)).multiplyScalar(size*6)
   camera.lookAt(0,0,0)
   renderer.render(scene,camera)
   images.push(renderer.domElement.toDataURL('image/png'))
 }
 renderer.dispose()
 return images
}`,
  },
  platform: 'browser',
  bundle: true,
  write: false,
  format: 'iife',
})
const browser = await chromium.launch({
  executablePath: process.env.KALEB_TEST_BROWSER,
  args: ['--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader'],
})
try {
  const page = await browser.newPage()
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  const urls = await page.evaluate((x) => window.turntable(x), {
    size: Math.max(...model.dimensions),
    parts: model.parts.map(({ color, geometry: g }) => ({
      color,
      pos: Array.from(g.getAttribute('position').array),
      ix: g.index ? Array.from(g.index.array) : null,
    })),
  })
  const photos = urls.map((url: string, i: number) => {
    const file = 'Dino ' + String(i + 1).padStart(2, '0') + '.png'
    const bytes = Buffer.from(url.split(',')[1], 'base64')
    fs.writeFileSync(path.join(out, file), bytes, { flag: 'wx' })
    return { file, angle: i * 30, sha256: createHash('sha256').update(bytes).digest('hex'), role: 'input' }
  })
  fs.writeFileSync(
    path.join(out, 'dino.json'),
    JSON.stringify(
      {
        id: 'dino',
        source:
          'Twelve synthetic views of the existing Spiky Dino practice mesh. Excluded from real-photo results.',
        size: 95,
        camera: { elevation: 10, distance: 6, cropped: false, reverse: false, sensitivity: 50 },
        photos,
      },
      null,
      2,
    ),
  )
} finally {
  await browser.close()
}
