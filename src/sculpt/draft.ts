import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js'
import type { Design, SculptForm, XYZ } from '../contracts'

// Lightweight picture plan only. The builder does the precise fusion, clipping,
// subtraction and printer checks after the child chooses Build in 3D.
export function drawForm(form: SculptForm): T.BufferGeometry[] {
  if (form.shape === 'tube') {
    const samples = form.path.map(([x, y, z, r]) => {
      const points: T.Vector3[] = []
      for (let k = 0; k <= 8; k++)
        for (let j = 0; j < (k === 0 || k === 8 ? 1 : 14); j++) {
          const p = (k * Math.PI) / 8,
            t = (j * Math.PI) / 7
          points.push(
            new T.Vector3(
              x + r * Math.sin(p) * Math.cos(t),
              y + r * Math.sin(p) * Math.sin(t),
              z + r * Math.cos(p),
            ),
          )
        }
      return points
    })
    return samples.slice(1).map((a, i) => {
      const g = new ConvexGeometry([...samples[i], ...a])
      const normal = g.getAttribute('normal')
      // Convex facets are only used in the small illustration.
      normal.needsUpdate = true
      return g
    })
  }
  if (form.shape === 'loft') {
    const n = 32,
      points: number[] = [],
      ix: number[] = []
    for (const [i, [z, x, y, a, b]] of form.sections.entries()) {
      for (let j = 0; j < n; j++) {
        const angle = (2 * Math.PI * j) / n
        points.push(x + Math.cos(angle) * a, y + Math.sin(angle) * b, z)
        const u = n * i + j,
          v = n * i + ((j + 1) % n)
        if (i) ix.push(u - n, v - n, u, u, v - n, v)
      }
    }
    const k = (form.sections.length - 1) * n
    for (let j = 2; j < n; j++) ix.push(0, j, j - 1, k, k + j - 1, k + j)
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
    g.setIndex(ix)
    g.computeVertexNormals()
    return [g]
  }
  const [x, y, z] = form.size
  let g: T.BufferGeometry
  if (form.shape === 'ball') g = new T.SphereGeometry(0.5, 32, 22).scale(x, y, z)
  else if (form.shape === 'cylinder')
    g = new T.CylinderGeometry(0.5, 0.5, 1, 36).rotateX(Math.PI / 2).scale(x, y, z)
  else g = new RoundedBoxGeometry(x, y, z, 3, form.round ?? 0)
  const [a, b, c] = (form.rotation || [0, 0, 0]).map((n) => T.MathUtils.degToRad(n))
  g.rotateX(a)
    .rotateY(b)
    .rotateZ(c)
    .translate(...form.center)
  return [g]
}
const cache = new Map<string, string>()
let renderer: T.WebGLRenderer | undefined
export function drawPlan(
  d: Design,
  side: number,
  highlight?: number,
  view: 'angle' | 'front' | 'side' = 'angle',
  joint?: number,
) {
  const key = JSON.stringify([d.sculpt, d.heading, d.color, d.accent, side, highlight, view, joint])
  const prev = cache.get(key)
  if (prev) return prev
  const r = (renderer ??= new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }))
  r.setSize(side, side)
  const scene = new T.Scene(),
    group = new T.Group()
  scene.add(group)
  const palette = [d.color, d.accent, ...d.sculpt!.palette.slice(2)]
  const bounds = new T.Box3()
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>()
  try {
    for (const [index, form] of d.sculpt!.forms.entries()) {
      const selected = highlight === index
      const mat = new T.MeshStandardMaterial({
        color: form.cut ? '#ef746d' : palette[form.color],
        roughness: 0.6,
        emissive: selected ? '#206656' : '#000000',
        transparent: form.cut || (highlight !== undefined && !selected),
        opacity: form.cut ? 0.55 : highlight === undefined || selected ? 1 : 0.32,
        wireframe: !!form.cut,
        side: T.DoubleSide,
      })
      materials.add(mat)
      for (const g of drawForm(form)) {
        geometries.add(g)
        for (const mirror of form.mirrorX ? [1, -1] : [1]) {
          const obj = new T.Mesh(g, mat)
          obj.scale.x = mirror
          group.add(obj)
          if (!form.cut) bounds.expandByObject(obj)
        }
      }
    }
    if (bounds.isEmpty()) throw Error('No shapes')
    const extent = bounds.getSize(new T.Vector3()),
      center = bounds.getCenter(new T.Vector3())
    const size = Math.max(...extent.toArray()),
      radius = size * 0.75
    group.rotation.z = ((d.heading || 0) * Math.PI) / 2
    group.position.copy(center).multiplyScalar(-1).applyEuler(group.rotation)
    if (joint !== undefined && highlight !== undefined) {
      const f = d.sculpt!.forms[highlight]
      const pt = f.shape === 'tube' ? f.path[joint] : f.shape === 'loft' ? f.sections[joint] : undefined
      if (pt) {
        const [x, y, z] = f.shape === 'tube' ? pt : [pt[1], pt[2], pt[0]]
        const g = new T.SphereGeometry(size * 0.021, 16, 14)
        const m = new T.MeshBasicMaterial({
          color: '#fc3f88',
          depthTest: false,
          depthWrite: false,
          transparent: true,
        })
        materials.add(m)
        geometries.add(g)
        for (const sign of f.mirrorX ? [1, -1] : [1]) {
          const marker = new T.Mesh(g, m)
          marker.position.set(sign * x, y, z)
          marker.renderOrder = 10
          group.add(marker)
        }
      }
    }
    const camera = new T.OrthographicCamera(-radius, radius, radius, -radius, 0.1, size * 8)
    camera.up.set(0, 0, 1)
    const angle: XYZ = view === 'front' ? [0, -1, 0] : view === 'side' ? [1, 0, 0] : [0.58, -1, 0.38]
    camera.position
      .set(...angle)
      .normalize()
      .multiplyScalar(size * 3)
    camera.lookAt(0, 0, 0)
    const sky = new T.HemisphereLight(0xedfbff, 0xe1e2fd, 1.65)
    sky.position.set(0, 0, 1)
    const keyLight = new T.DirectionalLight(0xfff2d9, 2.3)
    keyLight.position.set(-2, -3, 4)
    const edge = new T.DirectionalLight(0xe7fbff, 1.65)
    edge.position.set(2, 2, 1)
    scene.add(sky, keyLight, edge)
    r.clippingPlanes = [new T.Plane(new T.Vector3(0, 0, 1), center.z)]
    r.render(scene, camera)
    const png = r.domElement.toDataURL()
    if (cache.size >= 16) cache.delete(cache.keys().next().value!)
    cache.set(key, png)
    return png
  } finally {
    geometries.forEach((g) => g.dispose())
    materials.forEach((m) => m.dispose())
  }
}
