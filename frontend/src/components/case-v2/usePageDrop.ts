import { useEffect, useRef, useState, type RefObject } from 'react'

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false

/** Takes files dropped anywhere on `area`, and says while some are held over it. */
export function usePageDrop(area: RefObject<HTMLElement | null>, enabled: boolean, onFiles: (files: FileList) => void) {
  const [over, setOver] = useState(false)
  const latest = useRef(onFiles)
  useEffect(() => {
    latest.current = onFiles
  })
  useEffect(() => {
    const box = area.current
    if (!box || !enabled) return
    const move = (event: DragEvent) => {
      if (!hasFiles(event)) return
      event.preventDefault()
      setOver(true)
    }
    const leave = (event: DragEvent) => {
      if (!box.contains(event.relatedTarget as Node | null)) setOver(false)
    }
    const drop = (event: DragEvent) => {
      if (!event.dataTransfer?.files.length) return
      event.preventDefault()
      setOver(false)
      latest.current(event.dataTransfer.files)
    }
    box.addEventListener('dragover', move)
    box.addEventListener('dragleave', leave)
    box.addEventListener('drop', drop)
    return () => {
      setOver(false)
      box.removeEventListener('dragover', move)
      box.removeEventListener('dragleave', leave)
      box.removeEventListener('drop', drop)
    }
  }, [area, enabled])
  return enabled && over
}
