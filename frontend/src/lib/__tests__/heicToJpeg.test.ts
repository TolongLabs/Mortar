import { afterEach, describe, expect, it, vi } from 'vitest'
import { heicToJpeg, isHeicFile } from '../heicToJpeg'

// jsdom's File has no arrayBuffer(); FileReader reads the same bytes.
const readBytes = (blob: Blob) =>
  new Promise<Uint8Array>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
    reader.onerror = () => reject(reader.error)
    reader.readAsArrayBuffer(blob)
  })

function stubCanvas(blobBytes: Uint8Array | null = new Uint8Array([0xff, 0xd8, 0xff, 0xd9])) {
  const drawImage = vi.fn()
  const canvas = {
    width: 0,
    height: 0,
    getContext: vi.fn(() => ({ drawImage })),
    toBlob: vi.fn((cb: (b: Blob | null) => void, type?: string) => {
      cb(blobBytes ? new Blob([blobBytes], { type: type ?? 'image/jpeg' }) : null)
    })
  }
  const origCreate = document.createElement.bind(document)
  vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
    if (tag === 'canvas') return canvas as unknown as HTMLCanvasElement
    return origCreate(tag)
  }) as typeof document.createElement)
  return { canvas, drawImage }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('isHeicFile', () => {
  it('matches .heic, .heif extensions and image/heic, image/heif mime types', () => {
    expect(isHeicFile(new File(['x'], 'IMG_0001.HEIC', { type: '' }))).toBe(true)
    expect(isHeicFile(new File(['x'], 'photo.heif', { type: 'application/octet-stream' }))).toBe(true)
    expect(isHeicFile(new File(['x'], 'IMG_0001', { type: 'image/heic' }))).toBe(true)
    expect(isHeicFile(new File(['x'], 'IMG_0001', { type: 'image/heif' }))).toBe(true)
    expect(isHeicFile(new File(['x'], 'photo.jpg', { type: 'image/jpeg' }))).toBe(false)
    expect(isHeicFile(new File(['x'], 'IMG_0001', { type: '' }))).toBe(false)
  })
})

describe('heicToJpeg', () => {
  it('converts a HEIC/HEIF file to JPEG bytes with a .jpg name and closes the bitmap', async () => {
    const close = vi.fn()
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 1600, height: 1200, close }))
    )
    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])
    const { canvas, drawImage } = stubCanvas(jpegBytes)

    const out = await heicToJpeg(new File([new Uint8Array([9, 9, 9])], 'IMG_0001.heic', { type: 'image/heic' }))

    expect(out.name).toBe('IMG_0001.jpg')
    expect(out.type).toBe('image/jpeg')
    expect(await readBytes(out)).toEqual(jpegBytes)
    expect(canvas.width).toBe(1600)
    expect(canvas.height).toBe(1200)
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1600, 1200)
    expect(canvas.toBlob).toHaveBeenCalledWith(expect.anything(), 'image/jpeg', expect.anything())
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('scales images larger than 3,000 px so the longer side is at most 3,000 px', async () => {
    const close = vi.fn()
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 6000, height: 4000, close }))
    )
    const { canvas, drawImage } = stubCanvas()

    await heicToJpeg(new File(['heic'], 'large.heif', { type: 'image/heif' }))

    expect(canvas.width).toBe(3000)
    expect(canvas.height).toBe(2000)
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 3000, 2000)
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('throws a plain message to share or export as JPG when the browser cannot decode HEIC', async () => {
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => {
        throw new DOMException('Unsupported image format')
      })
    )

    const err = await heicToJpeg(new File(['heic'], 'photo.heic', { type: 'image/heic' })).catch((e) => e)
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toMatch(/share or export.*jpg/i)
  })

  it('throws the JPG refusal message when canvas encoding returns null', async () => {
    const close = vi.fn()
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(async () => ({ width: 800, height: 600, close }))
    )
    stubCanvas(null)

    const err = await heicToJpeg(new File(['heic'], 'photo.heic', { type: 'image/heic' })).catch((e) => e)
    expect(err).toBeInstanceOf(Error)
    expect((err as Error).message).toMatch(/share or export.*jpg/i)
    expect(close).toHaveBeenCalledTimes(1)
  })
})
