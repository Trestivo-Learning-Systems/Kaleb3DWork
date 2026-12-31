import { DetailLens } from './inspect/DetailLens'
import type { Point } from './inspect/sections'
import { usePrinter } from './print/Printers'
import { type Printer, checkSize } from './print/profiles'
import { useEffect, useRef, useState } from 'react'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js'
import { Minus, Plus, RotateCcw, Rotate3d, Grid2x2, Ruler } from 'lucide-react'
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
  return { scene, camera, aim, size, center, group, dispose }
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
// Draw a centered 10 mm grid, clipping each line to the actual plate.
function printerGrid(p: Printer, fits: boolean) {
  const x = p.width / 2,
    y = p.depth / 2,
    round = p.shape === 'circle'
  const points: number[] = []
  const segment = (a: number, b: number, c: number, d: number) => {
    points.push(a, b, 0, c, d, 0)
  }
  for (let i = -Math.floor(x / 10) * 10; i <= x; i += 10) {
    const span = round ? Math.sqrt(Math.max(0, x * x - i * i)) : y
    segment(i, -span, i, span)
  }
  for (let i = -Math.floor(y / 10) * 10; i <= y; i += 10) {
    const span = round ? Math.sqrt(Math.max(0, y * y - i * i)) : x
    segment(-span, i, span, i)
  }
  if (round) {
    for (let i = 0; i < 128; i++) {
      const t = (i * Math.PI) / 64,
        u = ((i + 1) * Math.PI) / 64
      segment(x * Math.cos(t), x * Math.sin(t), x * Math.cos(u), x * Math.sin(u))
    }
  } else {
    segment(-x, -y, x, -y)
    segment(-x, y, x, y)
    segment(-x, -y, -x, y)
    segment(x, -y, x, y)
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  return new T.LineSegments(
    geometry,
    new T.LineBasicMaterial({
      color: fits ? 0x91b1bf : 0xd86023,
      transparent: true,
      opacity: fits ? 0.32 : 0.55,
    }),
  )
}
type ViewProps = {
  model: Model
  initial?: View
  pickPoint?: (point: Point, partIndex: number, normal: Point) => void
  placement?: { geometry: T.BufferGeometry; cutting: boolean }
  inspect?: boolean
  cameraLabelPrefix?: string
  pins?: Point[]
  finish?: 'Color' | 'Clay' | 'Edges'
}
export function Viewer({
  model,
  initial = 'Angle',
  pickPoint,
  placement,
  inspect,
  pins,
  cameraLabelPrefix,
  finish = 'Color',
}: ViewProps) {
  const { printer } = usePrinter()
  const [opened, setOpened] = useState(false)
  const showPlacement = useRef<(part: ViewProps['placement']) => void>(undefined)
  const picker = useRef(pickPoint)
  const markers = useRef(pins)
  const overlay = useRef<SVGSVGElement>(null)
  const update = useRef<(style: ViewProps['finish']) => void>(undefined)
  picker.current = pickPoint
  markers.current = pins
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
    const { scene, camera, aim, size, center, group, dispose } = sceneFor(model)
    const plate = new T.Mesh(
      new T.PlaneGeometry(size * 4, size * 4),
      new T.ShadowMaterial({ opacity: 0.16, color: 0x204051 }),
    )
    plate.position.z = -center.z - 0.03
    plate.receiveShadow = true
    scene.add(plate)
    const grid = printerGrid(printer, checkSize(printer, model.dimensions).fits)
    grid.position.z = -center.z - 0.04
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
    const orient = (view: View) => {
      if (view === 'Angle') start()
      else aim(view, el.clientWidth / el.clientHeight, 1.47)
      if (view === 'Top') {
        camera.up.set(0, 0, 1)
        camera.position.y = -size * 0.00001
        camera.lookAt(0, 0, 0)
      }
    }
    orient(initial)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enablePan = true
    controls.zoomToCursor = true
    controls.minZoom = 0.29
    controls.maxZoom = 32
    controls.rotateSpeed = 0.72
    controls.zoomSpeed = 0.86
    const render = () => {
      renderer.render(scene, camera)
      if (!overlay.current) return
      const px = (markers.current ?? []).map((p) => {
        const v = new T.Vector3(...p).sub(center).project(camera)
        return [((1 + v.x) * el.clientWidth) / 2, ((1 - v.y) * el.clientHeight) / 2]
      })
      const line = overlay.current.querySelector('line')!
      const nodes = overlay.current.querySelectorAll('g')
      nodes.forEach((node, i) => {
        node.style.display = px[i] ? '' : 'none'
        if (px[i]) node.setAttribute('transform', 'translate(' + px[i].join(' ') + ')')
      })
      line.style.display = px.length === 2 ? '' : 'none'
      if (px.length === 2)
        for (const [i, [x, y]] of px.entries()) {
          line.setAttribute('x' + (i + 1), String(x))
          line.setAttribute('y' + (i + 1), String(y))
        }
    }
    update.current = (style) => {
      group.children.forEach((o, i) => {
        const mat = (o as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>).material
        mat.color.set(style === 'Clay' ? 0xdbcbb4 : style === 'Edges' ? 0x185d67 : model.parts[i].color)
        mat.wireframe = style === 'Edges'
      })
      render()
    }
    // Outside the pick group so a second click always hits the original surface.
    let ghost: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial> | undefined
    showPlacement.current = (part) => {
      if (ghost) {
        scene.remove(ghost)
        ghost.geometry.dispose()
        ghost.material.dispose()
        ghost = undefined
      }
      if (part) {
        const material = new T.MeshBasicMaterial({
          color: part.cutting ? 0xff6037 : 0x155cf8,
          transparent: true,
          opacity: 0.68,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        })
        ghost = new T.Mesh(part.geometry, material)
        ghost.position.copy(group.position)
        scene.add(ghost)
      }
      render()
    }
    const canvas = renderer.domElement,
      ray = new T.Raycaster()
    let down: { id: number; x: number; y: number } | undefined
    canvas.addEventListener('pointerdown', (e) => {
      down =
        picker.current && e.button === 0 && e.isPrimary && !e.shiftKey && !e.ctrlKey && !e.metaKey
          ? { id: e.pointerId, x: e.clientX, y: e.clientY }
          : undefined
    })
    canvas.addEventListener('pointermove', (e) => {
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) down = undefined
    })
    canvas.addEventListener('pointercancel', () => {
      down = undefined
    })
    canvas.addEventListener('pointerup', (e) => {
      const hit = down
      down = undefined
      if (
        !picker.current ||
        !hit ||
        e.pointerId !== hit.id ||
        Math.hypot(e.clientX - hit.x, e.clientY - hit.y) > 4
      )
        return
      const b = canvas.getBoundingClientRect()
      ray.setFromCamera(
        new T.Vector2((2 * (e.clientX - b.x)) / b.width - 1, 1 - (2 * (e.clientY - b.y)) / b.height),
        camera,
      )
      const found = ray.intersectObjects(group.children, false)[0]
      if (found?.face)
        picker.current(
          found.point.clone().add(center).toArray(),
          group.children.indexOf(found.object),
          found.face.normal.clone().transformDirection(found.object.matrixWorld).toArray(),
        )
    })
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
        controls.target.set(0, 0, 0)
        orient(view)
        controls.update()
        render()
      },
      grid: () => {
        grid.visible = !grid.visible
        render()
      },
      zoom: (n) => {
        camera.zoom = T.MathUtils.clamp(camera.zoom * n, 0.29, 32)
        camera.updateProjectionMatrix()
        render()
      },
    }
    const observer = new ResizeObserver(resize)
    observer.observe(el)
    resize()
    return () => {
      service.current = null
      showPlacement.current = undefined
      update.current = undefined
      observer.disconnect()
      controls.dispose()
      dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    }
  }, [model, initial, printer])
  useEffect(() => {
    showPlacement.current?.(placement)
  }, [placement, model, initial, printer])
  useEffect(() => {
    update.current?.(finish)
  }, [pins, finish, model, initial, printer])
  return (
    <>
      <div
        className="viewCanvas"
        style={pickPoint ? { cursor: 'crosshair' } : undefined}
        ref={host}
        aria-label="3D model. Drag to turn and scroll to zoom."
      >
        {failure && <p>Turn on graphics acceleration to inspect your model.</p>}
      </div>
      {pins && (
        <svg ref={overlay} className="lensPins" aria-hidden="true">
          <line stroke="#ff7041" strokeWidth="3" strokeDasharray="6 3" />
          {['A', 'B'].map((letter) => (
            <g key={letter}>
              <circle r="6" stroke="#fff" strokeWidth="2" fill="#ff7041" />
              <text x="8" y="-9">
                {letter}
              </text>
            </g>
          ))}
        </svg>
      )}
      <div className="viewBar">
        {inspect && (
          <button title="Measure and look inside" className="lensOpen" onClick={() => setOpened(true)}>
            <Ruler />
          </button>
        )}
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
          <button
            key={v}
            aria-label={cameraLabelPrefix ? cameraLabelPrefix + v : undefined}
            onClick={() => service.current?.reset(v)}
          >
            {v}
          </button>
        ))}
      </div>
      <span className="dragHint">
        <Rotate3d size={17} /> Drag to turn
      </span>
      {opened && <DetailLens model={model} close={() => setOpened(false)} />}
    </>
  )
}
