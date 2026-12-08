const HEIC_EXT = /\.(heic|heif)$/i
const HEIC_MIME = /^image\/hei[cf]$/i
const MAX_SIDE = 3000
const JPEG_QUALITY = 0.9

export const HEIC_REFUSAL = 'This browser cannot open this photo. Share or export it as a JPG and try again.'

/** Return true when a file is a HEIC or HEIF photo by extension or MIME type. */
export function isHeicFile(file: Pick<File, 'name' | 'type'>): boolean {
  return HEIC_EXT.test(file.name) || HEIC_MIME.test(file.type)
}

function toJpgName(name: string): string {
  const dot = name.lastIndexOf('.')
  const base = dot > 0 ? name.slice(0, dot) : name
  return `${base}.jpg`
}

/**
 * Decode a HEIC/HEIF photo with the browser's own image decoder, scale so the longer side is at
 * most 3,000 px without enlarging, and encode to JPEG. Throws `HEIC_REFUSAL` if any step fails.
 */
export async function heicToJpeg(file: File): Promise<File> {
  if (typeof createImageBitmap !== 'function') {
    throw new Error(HEIC_REFUSAL)
  }

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(HEIC_REFUSAL)
  }

  try {
    const longer = Math.max(bitmap.width, bitmap.height)
    const scale = longer > MAX_SIDE ? MAX_SIDE / longer : 1
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height

    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error(HEIC_REFUSAL)

    ctx.drawImage(bitmap, 0, 0, width, height)

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
    })
    if (!blob) throw new Error(HEIC_REFUSAL)

    return new File([blob], toJpgName(file.name), { type: 'image/jpeg' })
  } catch {
    throw new Error(HEIC_REFUSAL)
  } finally {
    bitmap.close()
  }
}
