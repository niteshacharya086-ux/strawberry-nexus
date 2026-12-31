import { readMapBlob, replaceMapBlob, storeMapBlob } from '../storage'
import { newId } from '../projects'
import type { MapAsset } from '../models'

export async function importMapImage(file: File, existing?: MapAsset): Promise<MapAsset> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 32 * 1024 * 1024) {
    throw new Error('Choose a PNG, JPEG or WebP image up to 32 MiB.')
  }
  const image = await createImageBitmap(file)
  const { width, height } = image
  image.close()
  if (!width || !height || width > 16384 || height > 16384) throw new Error('Image dimensions must be at most 16384 pixels per side.')
  if (existing && (existing.width !== width || existing.height !== height || existing.mime !== file.type || existing.bytes !== file.size)) {
    throw new Error('Relinked image must match the recorded dimensions, type and byte length.')
  }
  const asset = existing ?? { id: newId(), name: file.name.slice(0, 256), mime: file.type, width, height, bytes: file.size }
  if (existing) await replaceMapBlob(asset.id, file)
  else await storeMapBlob(asset.id, file)
  return asset
}
export async function loadMapImage(id: string): Promise<ImageBitmap | null> {
  const blob = await readMapBlob(id)
  return blob ? createImageBitmap(blob) : null
}
