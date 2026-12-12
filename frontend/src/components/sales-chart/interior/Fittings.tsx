import { useLayoutEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { Wall } from '@mortar/core'
import type { SceneColors } from '../sceneColors'
import type { Box } from '../towerModel'
import { wallTrim } from './geometry'

type Finish = Box & { color: string }

function Fittings({ parts, wall }: { parts: Finish[]; wall?: THREE.Material }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const invalidate = useThree((state) => state.invalidate)
  useLayoutEffect(() => {
    const batch = mesh.current
    if (!batch) return
    const matrix = new THREE.Matrix4()
    const tint = new THREE.Color()
    parts.forEach(({ center, size, color }, index) => {
      batch.setMatrixAt(index, matrix.makeScale(...size).setPosition(...center))
      batch.setColorAt(index, tint.set(color))
    })
    batch.instanceMatrix.needsUpdate = true
    if (batch.instanceColor) batch.instanceColor.needsUpdate = true
    batch.computeBoundingSphere()
    invalidate()
  }, [parts, invalidate])
  if (!parts.length) return null
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, parts.length]}
      material={wall}
      raycast={() => null}
      receiveShadow
    >
      {wall ? (
        <boxGeometry />
      ) : (
        <>
          <cylinderGeometry args={[1, 1, 1, 32]} />
          <meshBasicMaterial toneMapped={false} />
        </>
      )}
    </instancedMesh>
  )
}

export function WallTrim({ wall, material, colors }: { wall: Wall; material: THREE.Material; colors: SceneColors }) {
  const parts = useMemo(() => {
    const { skirting, frames } = wallTrim(wall)
    return [
      ...skirting.map((part) => ({ ...part, color: colors.podium })),
      ...frames.map((part) => ({ ...part, color: colors.band }))
    ]
  }, [wall, colors])
  return <Fittings parts={parts} wall={material} />
}

export function CeilingLights({ centers, colors }: { centers: { x: number; y: number }[]; colors: SceneColors }) {
  const parts = useMemo(
    () =>
      centers.flatMap<Finish>(({ x, y }) => [
        { center: [x, 2775, -y], size: [185, 50, 185], color: colors.band },
        { center: [x, 2742, -y], size: [164, 16, 164], color: colors.sky }
      ]),
    [centers, colors]
  )
  return <Fittings parts={parts} />
}
