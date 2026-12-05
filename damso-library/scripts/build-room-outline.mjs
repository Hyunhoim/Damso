import { readFileSync, writeFileSync } from 'node:fs'
import { Box3, EdgesGeometry, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { CARPET_OBJECT_NAME, REMOVED_ROOM_OBJECT_NAMES, RIGHT_FLOOR_LAMP_OBJECT_NAMES, RIGHT_FLOOR_LAMP_OFFSET } from '../src/roomGeometry.ts'

const [, , input, output] = process.argv
if (!input || !output) throw new Error('Usage: node scripts/build-room-outline.mjs original.glb Room.edges.bin')
const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(readFileSync(input)).buffer, '')
const positions = []
const bounds = new Box3()
const center = new Vector3()
const point = new Vector3()
const excluded = new Set([...REMOVED_ROOM_OBJECT_NAMES, CARPET_OBJECT_NAME, 'Cube007', 'Cube079', 'Cube079_1'])
scene.traverse((mesh) => {
  if (mesh.isMesh && RIGHT_FLOOR_LAMP_OBJECT_NAMES.has(mesh.name)) {
    mesh.position.add(new Vector3(...RIGHT_FLOOR_LAMP_OFFSET))
  }
})
scene.updateMatrixWorld(true)
scene.traverse((mesh) => {
  if (!mesh.isMesh || excluded.has(mesh.name)) return
  const edges = new EdgesGeometry(mesh.geometry, 36)
  const vertices = edges.getAttribute('position')
  bounds.setFromBufferAttribute(mesh.geometry.getAttribute('position')).getCenter(center)
  for (let i = 0; i < vertices.count; i++) {
    point.fromBufferAttribute(vertices, i).sub(center).multiplyScalar(1.0012).add(center)
    mesh.localToWorld(point)
    scene.worldToLocal(point)
    positions.push(point.x, point.y, point.z)
  }
  edges.dispose()
})
if (!positions.length || positions.length % 6 || positions.some(n => !Number.isFinite(n))) {
  throw new Error('Expected finite line segments')
}
const bytes = Buffer.alloc(positions.length * 4)
positions.forEach((value, index) => bytes.writeFloatLE(value, index * 4))
writeFileSync(output, bytes)
console.log(`Generated ${positions.length / 6} line segments (${bytes.length} bytes)`)
