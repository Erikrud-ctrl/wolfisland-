// Gör om CarConcept ur glTF Sample Assets till public/konceptbil.glb:
// tar bort logotyper, varianter och pedaler, slår ihop delar och komprimerar.
// Kör:  npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer sharp
//       node scripts/bygg_konceptbil.mjs <CarConcept.glb>
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, flatten, join, meshopt, prune, simplify, textureCompress, weld } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import sharp from 'sharp'

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready, MeshoptSimplifier.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder })
const doc = await io.read(process.argv[2])
const rot = doc.getRoot()

for (const n of rot.listNodes()) if (/License Plate|Emblem|Pedal|Engine|Interior.*(Hatch|Hood)/.test(n.getName()) && !n.listChildren().length) n.dispose()
for (const e of rot.listExtensionsUsed()) if (/variants|iridescence|transmission/.test(e.extensionName)) e.dispose()
for (const m of rot.listMaterials()) {
  // Sammanfogning kräver att allt utom geometrin är lika
  for (const f of ['setEmissiveTexture', 'setNormalTexture']) if (!(f === 'setNormalTexture' && /Disc|Tiretread/.test(m.getName()))) m[f](null)
  if (!/Brakelight|Headlight|Signallight/.test(m.getName())) m.setEmissiveFactor([0, 0, 0])
  if (/Tireside|License|Mechanical/.test(m.getName())) m.setBaseColorTexture(null).setMetallicRoughnessTexture(null).setBaseColorFactor([0.012, 0.012, 0.012, 1])
}
// Hjulen ställs rakt. Spelet delar sedan upp dem efter läge.
for (const n of rot.listNodes()) if (/^Wheel(Front|Rear)[LR]$/.test(n.getName())) n.setRotation([0, 0, 0, 1])
await doc.transform(dedup(), weld(), simplify({ simplifier: MeshoptSimplifier, ratio: 0.5, error: 0.0006 }), prune({ keepExtras: true }), flatten(), join({ keepNamed: false }), prune({ keepExtras: true }),
  textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [1024, 1024], quality: 82 }), meshopt({ encoder: MeshoptEncoder, level: 'high' }))
for (const n of rot.listNodes()) console.log(n.getName(), n.getWorldTranslation().map((x) => +x.toFixed(2)).join(), n.getMesh()?.listPrimitives().map((p) => p.getMaterial()?.getName() + ':' + p.getIndices().getCount() / 3).join(' | '))
await io.write('public/konceptbil.glb', doc)
