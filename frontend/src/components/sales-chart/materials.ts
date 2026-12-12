import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import { supportsDetail, tiledTexture } from './WorldEnvironment'
import type { SiteMaterial } from './siteModel'

type Plaster = { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture }
type Finishes = { plaster: Plaster; envMap: THREE.Texture; daylight: boolean }
const FinishesContext = createContext<Finishes | null>(null)

export function useBuildingProbe() {
  return useContext(FinishesContext)?.envMap ?? null
}

export function BuildingMaterials({
  children,
  daylight = false,
  detailed
}: {
  children: ReactNode
  daylight?: boolean
  detailed?: boolean
}) {
  const renderer = useThree((state) => state.gl)
  const enabled = useMemo(() => detailed ?? supportsDetail(renderer), [detailed, renderer])
  const invalidate = useThree((state) => state.invalidate)
  const [plaster, setPlaster] = useState<Plaster | null>(null)
  const [envMap, setEnvMap] = useState<THREE.Texture | null>(null)
  useFrame(({ scene }) => {
    const next = enabled ? scene.environment : null
    if (next !== envMap) setEnvMap(next)
    if (!enabled && plaster) setPlaster(null)
  })

  const needsMaps = enabled && (envMap !== null || plaster !== null)
  useEffect(() => {
    if (!needsMaps) return
    const loader = new THREE.TextureLoader()
    let active = true
    let loaded = 0
    const load = (name: string) => {
      const texture = loader.load(`/sales-chart/plaster-${name}.webp`, () => {
        if (active && ++loaded === 3) setPlaster(maps)
      })
      return tiledTexture(texture)
    }
    const maps = { map: load('albedo'), normalMap: load('normal'), roughnessMap: load('roughness') }
    maps.map.colorSpace = THREE.SRGBColorSpace
    return () => {
      active = false
      for (const texture of Object.values(maps)) texture.dispose()
    }
  }, [needsMaps])

  const value = useMemo(
    () => (enabled && plaster && envMap ? { plaster, envMap, daylight } : null),
    [enabled, plaster, envMap, daylight]
  )
  useLayoutEffect(() => invalidate(), [value, invalidate])
  return createElement(FinishesContext, { value }, children)
}

const projectPlaster: THREE.MeshStandardMaterial['onBeforeCompile'] = (shader) => {
  shader.vertexShader = shader.vertexShader.replace(
    '#include <uv_vertex>',
    `
    vec3 metres = position;
    #ifdef USE_INSTANCING
      metres *= vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      metres += instanceMatrix[3].xyz;
    #endif
    vec2 face = abs(normal.x) > 0.5 ? vec2(-normal.x * metres.z, metres.y)
              : abs(normal.y) > 0.5 ? vec2(metres.x, -normal.y * metres.z)
              : vec2(normal.z * metres.x, metres.y);
    vMapUv = face / 3.0;
    vNormalMapUv = vMapUv;
    vRoughnessMapUv = vMapUv;
    `
  )
}

const mullions: THREE.MeshStandardMaterial['onBeforeCompile'] = (shader) => {
  const varying = 'varying vec2 vPane;\n'
  shader.vertexShader =
    varying +
    shader.vertexShader.replace(
      '#include <uv_vertex>',
      `
    #include <uv_vertex>
    float width = abs(normal.x) > 0.5 ? length(instanceMatrix[2].xyz) : length(instanceMatrix[0].xyz);
    vPane = abs(normal.y) > 0.5 ? vec2(0.5) : uv * vec2(max(1.0, round(width / 1.45)), 1.0);
    `
    )
  shader.fragmentShader =
    varying +
    shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>',
      `
    #include <roughnessmap_fragment>
    vec2 pixel = max(fwidth(vPane), vec2(0.0001));
    vec2 edge = abs(fract(vPane + 0.5) - 0.5);
    vec2 bars = (1.0 - smoothstep(vec2(0.0), pixel + vec2(0.035, 0.02), edge))
              * (1.0 - smoothstep(vec2(0.025), vec2(0.22), pixel));
    float frame = max(bars.x, bars.y);
    roughnessFactor += 0.38 * frame;
    diffuseColor.rgb *= 1.0 - 0.15 * frame;
    `
    )
}

const daylightUnits: THREE.MeshStandardMaterial['onBeforeCompile'] = (shader, renderer) => {
  mullions(shader, renderer)
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `
    outgoingLight = mix(diffuseColor.rgb, min(outgoingLight, diffuseColor.rgb * 1.3), 0.22);
    #include <opaque_fragment>
    `
  )
}

const glassEdges: THREE.MeshStandardMaterial['onBeforeCompile'] = (shader) => {
  shader.fragmentShader = shader.fragmentShader.replace(
    '#include <opaque_fragment>',
    `
    float rim = 1.0 - saturate(dot(normal, geometryViewDir));
    diffuseColor.a *= 0.55 + 0.7 * rim * rim;
    #include <opaque_fragment>
    `
  )
}

type MaterialProps = {
  surface: SiteMaterial | 'podium' | 'unit'
  glassTint?: string
  color?: string
  transparent?: boolean
  opacity?: number
  depthWrite?: boolean
}

export function BuildingMaterial({ surface, glassTint, ...props }: MaterialProps) {
  const finishes = useContext(FinishesContext)
  if (!finishes) return createElement('meshLambertMaterial', props)
  const { plaster, envMap, daylight } = finishes
  if (glassTint) {
    return createElement('meshStandardMaterial', {
      ...props,
      color: glassTint,
      envMap,
      envMapIntensity: 0.45,
      roughness: 0.12,
      onBeforeCompile: glassEdges
    })
  }
  if (surface === 'unit' || surface === 'glass') {
    const preserveState = daylight && surface === 'unit'
    return createElement('meshStandardMaterial', {
      key: preserveState ? 'status' : 'glass',
      toneMapped: !preserveState,
      ...props,
      envMap,
      envMapIntensity: 0.25,
      roughness: 0.24,
      metalness: 0.06,
      onBeforeCompile: preserveState ? daylightUnits : mullions
    })
  }
  const concrete = ['structure', 'podium', 'stone', 'paving', 'neighbour'].includes(surface)
  return createElement('meshStandardMaterial', {
    ...props,
    envMap,
    envMapIntensity: surface === 'water' ? 0.35 : 0.18,
    roughness: surface === 'water' ? 0.2 : 0.95,
    ...(concrete && { ...plaster, onBeforeCompile: projectPlaster })
  })
}
