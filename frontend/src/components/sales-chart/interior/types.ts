import type * as THREE from 'three'

/** The tower camera, kept while the viewer is inside a unit so Back can fly out to it. */
export interface TowerCam {
  position: THREE.Vector3
  target: THREE.Vector3
  zoom: number
  fov: number
  minPolar: number
  maxPolar: number
}
