import { performance } from 'node:perf_hooks'
import { SpatialIndex, hitElement, multiply, identity } from '../src/lib/map/geometry.ts'

for (const count of [1000, 10000, 50000]) {
  // Synthetic geometry only, with deterministic positions.
  const objects = Array.from({ length: count }, (_, i) => ({
    id: String(i), type: 'shape', shape: 'rectangle',
    start: { x: (i % 250) / 250, y: (Math.floor(i / 250) % 200) / 200 },
    end: { x: (i % 250) / 250 + .002, y: (Math.floor(i / 250) % 200) / 200 + .002 },
  }))
  let start = performance.now()
  const index = new SpatialIndex(objects)
  const build = performance.now() - start
  start = performance.now()
  let hits = 0
  for (let i = 0; i < 1000; i++) {
    const p = { x: (i * 37 % 1000) / 1000, y: (i * 71 % 1000) / 1000 }
    hits += index.query({ left: p.x-.003, top: p.y-.003, right: p.x+.003, bottom: p.y+.003 })
      .filter(e => hitElement(e, p, .001)).length
  }
  const queries = performance.now() - start
  start = performance.now()
  const transformed = objects.map(e => multiply({ ...identity, e: .01 }, e.transform ?? identity))
  const transforms = performance.now() - start
  console.log(JSON.stringify({ objects: count, indexMs: +build.toFixed(2), queries1000Ms: +queries.toFixed(2),
    transformAllMs: +transforms.toFixed(2), hits, transformed: transformed.length }))
}
