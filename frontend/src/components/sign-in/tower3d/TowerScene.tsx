import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import {
  ContactShadows,
  Environment,
  Lightformer,
  PerformanceMonitor,
  RoundedBox,
  RoundedBoxGeometry
} from '@react-three/drei'
import * as THREE from 'three'
import { TOWER_CELLS, type TowerCell } from '@/components/landing/tower/towerCells'
import { useResolvedTheme } from '@/hooks/useTheme'

const { damp, degToRad } = THREE.MathUtils
const floors = Math.max(...TOWER_CELLS.map((cell) => cell.floor))
const halfHeight = floors / 2
const signed = TOWER_CELLS.filter((cell) => cell.state === 'signed')
const glazing = TOWER_CELLS.filter((cell) => cell.state !== 'signed')
const unitSize: [number, number, number] = [1.44, 0.83, 0.5]
const bays = TOWER_CELLS.filter((cell) => cell.floor === 1).map(({ index }) =>
  index < 4
    ? { left: (index - 1.5) * 1.5, depth: 1.5, angle: 0 }
    : { left: 2.75, depth: 0.5 - (index - 4) * 1.5, angle: Math.PI / 2 }
)

type Lit = (cell: TowerCell) => boolean

function readPalette() {
  const style = getComputedStyle(document.documentElement)
  const dark = document.documentElement.classList.contains('dark')
  const token = (name: string) => new THREE.Color(style.getPropertyValue(`--v2-${name}`).trim())
  const glass = token('data-blue').lerp(token('strong'), 0.28)
  const tint = (status: string) =>
    glass
      .clone()
      .lerp(token(`${status}-fg`), 0.55)
      .lerp(token(`${status}-bg`), 0.13)
  return {
    signed: token('signed-bg'),
    booked: glass,
    bank: tint('info'),
    watch: tint('warning'),
    risk: tint('danger'),
    warm: token('on-image').lerp(token('accent'), 0.35),
    concrete: token('surface').lerp(token('strong'), 0.24),
    frame: token('card-ink'),
    light: token('on-image'),
    rim: token('data-lavender'),
    // What a lit unit turns to: its full status colour, so a desk's units stand out instead of washing to white.
    lit: {
      signed: token('signed-bg').lerp(token('accent'), 0.35),
      // Dark mode's info text is a pale lavender that reads as white glass on the tower; the data lavender keeps its hue.
      bank: dark ? token('data-lavender') : token('info-fg'),
      watch: token('warning-fg'),
      risk: token('danger-fg'),
      // Booked units have no status colour of their own; the accent marks them as this desk's, never as signed.
      booked: token('accent')
    }
  }
}

type Palette = ReturnType<typeof readPalette>

const Structure = memo(function Structure({ palette }: { palette: Palette }) {
  const mullions = useRef<THREE.InstancedMesh>(null!)
  const slabs = useRef<THREE.InstancedMesh>(null!)
  useLayoutEffect(() => {
    for (let floor = 0; floor < floors; floor++) {
      slabs.current.setMatrixAt(floor, new THREE.Matrix4().makeTranslation(0, floor + 1 - halfHeight, 0))
    }
    slabs.current.instanceMatrix.needsUpdate = true
    bays.forEach(({ left, depth, angle }, index) => {
      const post = new THREE.Matrix4().makeRotationY(angle).setPosition(left, 0, depth)
      post.multiply(new THREE.Matrix4().makeTranslation(0.21, 0, 0.28))
      mullions.current.setMatrixAt(index, post)
    })
    mullions.current.instanceMatrix.needsUpdate = true
  }, [])

  return (
    <>
      <Environment resolution={64}>
        <Lightformer position={[-8, 4, 4]} scale={[3, 12]} intensity={3} color={palette.light} />
        <Lightformer position={[8, 2, 3]} scale={[4, 9]} intensity={2} color={palette.rim} />
      </Environment>
      <RoundedBox args={[7, 0.38, 4.5]} radius={0.09} position-y={-halfHeight - 0.19}>
        <meshStandardMaterial color={palette.concrete} roughness={0.85} />
      </RoundedBox>
      <mesh>
        <boxGeometry args={[5.96, floors, 3.46]} />
        <meshStandardMaterial color={palette.frame} />
      </mesh>
      <instancedMesh ref={mullions} args={[undefined, undefined, bays.length]}>
        <boxGeometry args={[0.038, floors, 0.09]} />
        <meshStandardMaterial color={palette.frame} metalness={0.4} roughness={0.32} />
      </instancedMesh>
      <instancedMesh ref={slabs} args={[undefined, undefined, floors]}>
        <RoundedBoxGeometry args={[6.38, 0.12, 3.88]} radius={0.025} smoothness={1} bevelSegments={1} />
        <meshStandardMaterial color={palette.concrete} roughness={0.9} />
      </instancedMesh>
      <RoundedBox args={[3.6, 0.38, 1.64]} radius={0.04} position={[-0.65, halfHeight + 0.23, -0.46]}>
        <meshStandardMaterial color={palette.concrete} roughness={0.78} />
      </RoundedBox>
      <RoundedBox args={[3.84, 0.08, 1.88]} radius={0.025} position={[-0.65, halfHeight + 0.46, -0.46]}>
        <meshStandardMaterial color={palette.frame} roughness={0.8} />
      </RoundedBox>
      <ContactShadows
        position-y={-halfHeight - 0.4}
        scale={11}
        far={1.5}
        opacity={0.5}
        blur={2.6}
        resolution={128}
        frames={1}
      />
    </>
  )
})

function Units({ cells, palette, lit }: { cells: TowerCell[]; palette: Palette; lit: Lit }) {
  const mesh = useRef<THREE.InstancedMesh>(null!)
  const rim = useRef<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>>(null!)
  const hovered = useRef<number | undefined>(undefined)
  const levels = useRef(new Float32Array(cells.length))
  const [transform] = useState(() => new THREE.Object3D())
  const [color] = useState(() => new THREE.Color())

  const animating = useRef(true)
  useLayoutEffect(() => {
    animating.current = true
  }, [lit, palette])

  useFrame((_, delta) => {
    if (animating.current) {
      animating.current = false
      cells.forEach((cell, index) => {
        const target = lit(cell) ? 1 : 0
        const level = damp(levels.current[index], target, 10, delta)
        if (Math.abs(level - target) > 0.001) animating.current = true
        levels.current[index] = level
        const { left, depth, angle } = bays[cell.index]
        const lift = level * 0.025
        transform.position.set(left, cell.floor - halfHeight - 0.5 + lift, depth)
        transform.rotation.y = angle
        transform.scale.setScalar(1 + lift)
        transform.updateMatrix()
        mesh.current.setMatrixAt(index, transform.matrix)
        mesh.current.setColorAt(
          index,
          color.copy(palette[cell.state]).multiplyScalar(0.45).lerp(palette.lit[cell.state], level)
        )
      })
      mesh.current.instanceMatrix.needsUpdate = true
      mesh.current.instanceColor!.needsUpdate = true
    }

    const hit = hovered.current
    if (hit !== undefined) {
      mesh.current.getMatrixAt(hit, rim.current.matrix)
      rim.current.matrix.decompose(rim.current.position, rim.current.quaternion, rim.current.scale)
      rim.current.scale.multiplyScalar(1.055)
    }
    const material = rim.current.material
    material.opacity = damp(material.opacity, hit === undefined ? 0 : 0.74, 18, delta)
    rim.current.visible = material.opacity > 0.01
  }, -1)

  return (
    <>
      <instancedMesh
        ref={mesh}
        args={[undefined, undefined, cells.length]}
        onPointerMove={(event) => {
          event.stopPropagation()
          hovered.current = event.instanceId
        }}
        onPointerOut={() => {
          hovered.current = undefined
        }}
      >
        <RoundedBoxGeometry args={unitSize} radius={0.035} smoothness={2} bevelSegments={1} />
        <meshPhysicalMaterial
          roughness={0.16}
          metalness={0.16}
          clearcoat={0.45}
          emissive={palette.warm}
          emissiveIntensity={cells === signed ? 0.12 : 0}
        />
      </instancedMesh>
      <mesh ref={rim}>
        <RoundedBoxGeometry args={unitSize} radius={0.055} smoothness={2} bevelSegments={1} />
        <meshBasicMaterial color={palette.light} side={THREE.BackSide} transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  )
}

function Model({ lit, palette }: { lit: Lit; palette: Palette }) {
  const tower = useRef<THREE.Group>(null!)
  const key = useRef<THREE.DirectionalLight>(null!)
  const pointer = useRef(new THREE.Vector2())
  const canvas = useThree((state) => state.gl.domElement)

  useEffect(() => {
    const pane = canvas.closest('aside')
    if (!pane) return
    const move = (event: PointerEvent) => {
      const bounds = pane.getBoundingClientRect()
      pointer.current.set(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        1 - ((event.clientY - bounds.top) / bounds.height) * 2
      )
    }
    const leave = () => pointer.current.set(0, 0)
    pane.addEventListener('pointermove', move)
    pane.addEventListener('pointerleave', leave)
    return () => {
      pane.removeEventListener('pointermove', move)
      pane.removeEventListener('pointerleave', leave)
    }
  }, [canvas])

  useFrame(({ clock }, delta) => {
    const { x: horizontal, y: vertical } = pointer.current
    const rotation = tower.current.rotation
    const drift = Math.sin((clock.elapsedTime * Math.PI) / 6)
    rotation.y = damp(rotation.y, degToRad(-32 + horizontal * 8 + drift), 4, delta)
    rotation.x = damp(rotation.x, degToRad(-vertical * 4), 4, delta)
    const light = key.current.position
    light.x = damp(light.x, horizontal * 10 - 3, 4, delta)
    light.y = damp(light.y, vertical * 9 + 6, 4, delta)
  })

  return (
    <>
      <ambientLight intensity={0.8} />
      <directionalLight ref={key} position={[-3, 6, 8]} intensity={2.1} color={palette.light} />
      <directionalLight position={[5, 7, -4]} intensity={2} color={palette.rim} />
      <group ref={tower} rotation-y={degToRad(-32)}>
        <Structure palette={palette} />
        <Units cells={signed} palette={palette} lit={lit} />
        <Units cells={glazing} palette={palette} lit={lit} />
      </group>
    </>
  )
}

export default function TowerScene({ lit, onReady }: { lit: Lit; onReady: () => void }) {
  const theme = useResolvedTheme()
  const [palette, setPalette] = useState(readPalette)
  const [hidden, setHidden] = useState(document.hidden)
  const [lowDpr, setLowDpr] = useState(false)
  const frame = useRef(0)

  useEffect(() => {
    const update = requestAnimationFrame(() => setPalette(readPalette()))
    return () => cancelAnimationFrame(update)
  }, [theme])

  useEffect(() => {
    const change = () => setHidden(document.hidden)
    document.addEventListener('visibilitychange', change)
    return () => {
      document.removeEventListener('visibilitychange', change)
      cancelAnimationFrame(frame.current)
    }
  }, [])

  return (
    <Canvas
      camera={{ position: [0, 9, 33], fov: 29 }}
      dpr={lowDpr ? 1 : [1, 1.75]}
      frameloop={hidden ? 'never' : 'always'}
      gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, outputColorSpace: THREE.SRGBColorSpace }}
      onCreated={() => {
        frame.current = requestAnimationFrame(onReady)
      }}
    >
      <PerformanceMonitor onDecline={() => setLowDpr(true)} />
      <Model lit={lit} palette={palette} />
    </Canvas>
  )
}
