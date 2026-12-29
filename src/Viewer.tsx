import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { Minus, Plus, RotateCcw, Rotate3d, Grid2x2 } from 'lucide-react'
import type { Model } from './geometry'

export const cameras = {
  Front: [0, -1, 0],
  Right: [1, 0, 0],
  Back: [0, 1, 0],
  Left: [-1, 0, 0],
  Top: [0, 0, 1],
  Angle: [0.53, -1, 0.38],
} as const
export type View = keyof typeof cameras
function sceneFor(model: Model) {
  const scene = new T.Scene(),
    group = new T.Group()
  const size = Math.max(...model.dimensions)
  for (const part of model.parts) {
    const dense = (part.geometry.index?.count ?? part.geometry.getAttribute('position').count) > 450000
    const g = dense ? part.geometry.clone() : toCreasedNormals(part.geometry.clone(), 0.58)
    if (dense) g.computeVertexNormals()
    const material = new T.MeshStandardMaterial({
      color: part.color,
      roughness: 0.53,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: 1,
      polygonOffsetUnits: 1,
    })
    const mesh = new T.Mesh(g, material)
    mesh.castShadow = mesh.receiveShadow = true
    group.add(mesh)
  }
  const box = new T.Box3().setFromObject(group)
  const center = box.getCenter(new T.Vector3())
  group.position.copy(center).multiplyScalar(-1)
  scene.add(group)
  const hemi = new T.HemisphereLight(0xeefaff, 0xe0edff, 1.85)
  hemi.position.set(0, 0, 1)
  const sun = new T.DirectionalLight(0xfff6e5, 2.05)
  sun.position.set(-size, -size * 1.48, size * 2.5)
  sun.castShadow = true
  sun.shadow.mapSize.set(1024, 1024)
  Object.assign(sun.shadow.camera, {
    left: -size,
    right: size,
    bottom: -size,
    top: size,
    near: 0.1,
    far: size * 6,
  })
  sun.shadow.normalBias = 0.08
  sun.shadow.bias = -0.00025
  const rim = new T.DirectionalLight(0xd1f7ff, 1.65)
  rim.position.set(1.5, 1, 1.5)
  if (model.design.kind === 'tile') {
    // Grazing light reveals shallow relief without exaggerating the mesh.
    hemi.intensity = 0.72
    sun.position.set(-2 * size, 1.35 * size, 0.62 * size)
    sun.intensity = 6.4
    rim.intensity = 0.26
  }
  scene.add(hemi, sun, rim)
  const camera = new T.OrthographicCamera(-size, size, size, -size, 0.05, size * 8)
  function aim(view: View, ratio: number, room = 1.4) {
    const [x, y, z] = cameras[view]
    camera.up.set(0, view === 'Top' ? 1 : 0, view === 'Top' ? 0 : 1)
    camera.position
      .set(x, y, z)
      .normalize()
      .multiplyScalar(size * 3)
    camera.lookAt(0, 0, 0)
    const span = (size * room) / 2
    Object.assign(camera, {
      left: -span * Math.max(1, ratio),
      right: span * Math.max(1, ratio),
      top: span / Math.min(1, ratio),
      bottom: -span / Math.min(1, ratio),
      zoom: 1,
    })
    camera.updateProjectionMatrix()
  }
  function dispose() {
    scene.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.LineSegments) {
        o.geometry.dispose()
        o.material.dispose()
      }
    })
    sun.shadow.dispose()
  }
  return { scene, camera, aim, size, center, dispose }
}
export function views(model: Model) {
  const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
  renderer.setSize(510, 460)
  renderer.setClearColor(0xf5f9fc)
  const { scene, aim, camera, dispose } = sceneFor(model)
  const sheet = document.createElement('canvas')
  sheet.width = 1562
  sheet.height = 944
  const ctx = sheet.getContext('2d')!
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, sheet.width, sheet.height)
  try {
    for (const [i, view] of (Object.keys(cameras) as View[]).entries()) {
      aim(view, 510 / 460, view === 'Angle' ? 1.52 : 1.31)
      renderer.render(scene, camera)
      const x = 8 + (i % 3) * 518,
        y = 8 + Math.floor(i / 3) * 468
      ctx.drawImage(renderer.domElement, x, y)
      ctx.fillStyle = '#42586b'
      ctx.font = 'bold 18px sans-serif'
      ctx.fillText(view, x + 16, y + 28)
    }
    return sheet.toDataURL('image/jpeg', 0.91)
  } finally {
    dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
export function Viewer({ model, initial = 'Angle' }: { model: Model; initial?: View }) {
  const host = useRef<HTMLDivElement>(null)
  const service = useRef<{ zoom: (n: number) => void; reset: (view: View) => void; grid: () => void } | null>(
    null,
  )
  const [failure, setFailure] = useState(false)
  useEffect(() => {
    if (!host.current) return
    const el = host.current
    let renderer: T.WebGLRenderer
    try {
      renderer = new T.WebGLRenderer({ antialias: true, alpha: true })
    } catch {
      setFailure(true)
      return
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFShadowMap
    el.appendChild(renderer.domElement)
    const { scene, camera, aim, size, center, dispose } = sceneFor(model)
    const plate = new T.Mesh(
      new T.PlaneGeometry(size * 4, size * 4),
      new T.ShadowMaterial({ opacity: 0.16, color: 0x204051 }),
    )
    plate.position.z = -center.z - 0.03
    plate.receiveShadow = true
    scene.add(plate)
    const grid = new T.GridHelper(220, 22, 0x7399a7, 0x91b1bf)
    grid.rotation.x = Math.PI / 2
    grid.position.z = -center.z - 0.04
    grid.material.transparent = true
    grid.material.opacity = 0.32
    scene.add(grid)
    const start = () => {
      aim('Angle', el.clientWidth / el.clientHeight, 1.47)
      if (['tray', 'tag', 'tile'].includes(model.design.kind)) {
        camera.position
          .set(0.38, -1, 1.26)
          .normalize()
          .multiplyScalar(size * 3)
        camera.lookAt(0, 0, 0)
      }
    }
    if (initial === 'Angle') start()
    else aim(initial, el.clientWidth / el.clientHeight, 1.47)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enablePan = false
    controls.minZoom = 0.29
    controls.maxZoom = 5
    controls.rotateSpeed = 0.72
    controls.zoomSpeed = 0.86
    const render = () => renderer.render(scene, camera)
    controls.addEventListener('change', render)
    const resize = () => {
      if (!el.clientWidth || !el.clientHeight) return
      renderer.setSize(el.clientWidth, el.clientHeight)
      const ratio = el.clientWidth / el.clientHeight
      const span = size * 0.735
      Object.assign(camera, {
        left: -span * Math.max(1, ratio),
        right: span * Math.max(1, ratio),
        top: span / Math.min(1, ratio),
        bottom: -span / Math.min(1, ratio),
      })
      camera.updateProjectionMatrix()
      render()
    }
    service.current = {
      reset: (view) => {
        if (view === 'Angle') start()
        else aim(view, el.clientWidth / el.clientHeight, 1.47)
        controls.update()
        render()
      },
      grid: () => {
        grid.visible = !grid.visible
        render()
      },
      zoom: (n) => {
        camera.zoom = T.MathUtils.clamp(camera.zoom * n, 0.29, 5)
        camera.updateProjectionMatrix()
        render()
      },
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    return () => {
      service.current = null
      observer.disconnect()
      controls.dispose()
      dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    }
  }, [model, initial])
  return (
    <>
      <div className="viewCanvas" ref={host} aria-label="3D model. Drag to turn and scroll to zoom.">
        {failure && <p>Turn on graphics acceleration to inspect your model.</p>}
      </div>
      <div className="viewBar">
        <button title="Zoom in" onClick={() => service.current?.zoom(1.2)}>
          <Plus />
        </button>
        <button title="Zoom out" onClick={() => service.current?.zoom(1 / 1.2)}>
          <Minus />
        </button>
        <button title="Reset view" onClick={() => service.current?.reset('Angle')}>
          <RotateCcw />
        </button>
        <button title="Show or hide grid" onClick={() => service.current?.grid()}>
          <Grid2x2 />
        </button>
      </div>
      <div className="angleBar">
        {(Object.keys(cameras) as View[]).map((v) => (
          <button key={v} onClick={() => service.current?.reset(v)}>
            {v}
          </button>
        ))}
      </div>
      <span className="dragHint">
        <Rotate3d size={17} /> Drag to turn
      </span>
    </>
  )
}
