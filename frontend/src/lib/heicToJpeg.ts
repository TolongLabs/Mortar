const MAX_SIDE = 3000
const JPEG_QUALITY = 0.9
const UNSUPPORTED_HEIC_MESSAGE =
  'This browser cannot read HEIC photos. Share or export the photo as JPG, then upload it.'

const HEIC_EXTENSION = /\.(heic|heif)$/i

/** True when a file is a HEIC/HEIF photo by extension or MIME type. */
export function isHeicFile(file: File): boolean {
  const mime = file.type.toLowerCase()
  return HEIC_EXTENSION.test(file.name) || mime === 'image/heic' || mime === 'image/heif'
}

/**
 * Decodes a HEIC/HEIF file using the browser's image decoder and re-encodes it as JPEG,
 * scaling the longer side to at most 3,000 px. Throws a plain Error when the browser
 * cannot decode or encode the image.
 */
export async function heicToJpeg(file: File): Promise<File> {
  if (typeof createImageBitmap !== 'function') {
    throw new Error(UNSUPPORTED_HEIC_MESSAGE)
  }

  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error(UNSUPPORTED_HEIC_MESSAGE)
  }

  try {
    const longest = Math.max(bitmap.width, bitmap.height)
    if (longest <= 0) {
      throw new Error(UNSUPPORTED_HEIC_MESSAGE)
    }

    const scale = longest > MAX_SIDE ? MAX_SIDE / longest : 1
    const width = Math.round(bitmap.width * scale)
    const height = Math.round(bitmap.height * scale)

    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height

    const ctx = canvas.getContext('2d')
    if (!ctx) {
      throw new Error(UNSUPPORTED_HEIC_MESSAGE)
    }
    ctx.drawImage(bitmap, 0, 0, width, height)

    const blob = await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY)
      } catch {
        resolve(null)
      }
    })
    if (!blob) {
      throw new Error(UNSUPPORTED_HEIC_MESSAGE)
    }

    const baseName = file.name.replace(HEIC_EXTENSION, '') || 'photo'
    return new File([blob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: file.lastModified
    })
  } finally {
    bitmap.close()
  }
}
