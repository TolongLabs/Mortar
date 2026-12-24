/** Steps, owners, dates, causes or priorities the model set out and the server checked, drawn as SVG. */
import { lazy, Suspense, useEffect, useId, useRef, useState, type ReactNode, type RefObject } from 'react'
import { Check, Copy, Download, Maximize2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { notify } from '@/components/ui/toastConfig'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import type { DiagramBlock as DiagramBlockData, DiagramNode } from '@/lib/api'
import { diagramPng } from './diagramImage'
import { BlockFooter, BlockFrame } from './DrawingBlock'

const DiagramDrawing = lazy(() => import('./diagramDrawing'))

const BASIS: Record<DiagramBlockData['basis'], string> = {
  records: "From Mortar's Records",
  playbooks: "From Your Team's Playbooks",
  plan: 'A Suggested Plan',
  general: 'General Guide, Not From Your Records'
}
const SAID_STATE = { done: 'done', current: 'in progress', blocked: 'blocked', to_come: 'to come' } as const
/** How long the tick stands in for the copy icon. */
const COPIED_MS = 2000

const sentence = (text: string) => (/[.?!]$/.test(text) ? text : `${text}.`)
const named = (node: DiagramNode) => node.label.replace(/[.]$/, '')

/** One sentence or two for each part: what it is, and how it joins the rest. */
function parts(block: DiagramBlockData): string[] {
  const byId = new Map(block.nodes.map((n) => [n.id, n]))
  return block.nodes.map((node) => {
    const extra = [node.lane, node.state && SAID_STATE[node.state]].filter(Boolean).join(', ')
    let head = extra ? `${named(node)} (${extra})` : node.label
    if (block.form === 'timeline' && node.when) head = `${node.when}: ${head}`
    if (block.form === 'matrix') {
      const axes = block.axes!
      head = `${head.replace(/[.]$/, '')}: ${axes.x[node.x === 'high' ? 1 : 0]}, ${axes.y[node.y === 'high' ? 1 : 0]}`
    }
    const said = [sentence(head)]
    if (node.note) said.push(sentence(node.note))
    const under = block.nodes.filter((n) => n.parent === node.id)
    if (under.length) said.push(sentence(`Under it: ${under.map(named).join(', ')}`))
    for (const edge of block.edges.filter((e) => e.from === node.id))
      said.push(sentence(`${edge.label ?? 'Then'}: ${byId.get(edge.to)!.label}`))
    return said.join(' ')
  })
}

/** The drawing in words, for the announcement. */
export const heardDiagram = (block: DiagramBlockData): string => [sentence(block.title), ...parts(block)].join(' ')

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={label}
          onClick={onClick}
          className="size-[30px] rounded-v2-sm text-v2-text-secondary hover:bg-v2-hover hover:text-v2-text"
        >
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

const fileName = (title: string) => `${title.replace(/[^\p{L}\p{N}]+/gu, ' ').trim() || 'Diagram'}.png`

/** Copy Image and Save Image for the drawing inside `card`. */
function ImageButtons({
  block,
  svg,
  card
}: {
  block: DiagramBlockData
  svg: RefObject<SVGSVGElement | null>
  card: RefObject<HTMLElement | null>
}) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), COPIED_MS)
    return () => clearTimeout(timer)
  }, [copied])

  const png = () => diagramPng(svg.current!, card.current!, block.title, BASIS[block.basis])
  const copy = async () => {
    try {
      // The picture goes in as a promise, so a browser that wants the click still counts it.
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': png() })])
      setCopied(true)
    } catch {
      notify.error('Could Not Copy. Use Save Image Instead.')
    }
  }
  const save = async () => {
    try {
      const url = URL.createObjectURL(await png())
      const link = document.createElement('a')
      link.href = url
      link.download = fileName(block.title)
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      notify.error('Could Not Save The Image.')
    }
  }
  return (
    <>
      <IconButton label={copied ? 'Copied' : 'Copy Image'} onClick={() => void copy()}>
        {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
      </IconButton>
      <IconButton label="Save Image" onClick={() => void save()}>
        <Download aria-hidden="true" />
      </IconButton>
    </>
  )
}

export function DiagramBlock({ block, onNavigate }: { block: DiagramBlockData; onNavigate?: () => void }) {
  const [more, setMore] = useState(false)
  const [open, setOpen] = useState(false)
  const card = useRef<HTMLElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const largeCard = useRef<HTMLDivElement>(null)
  const largeSvg = useRef<SVGSVGElement>(null)
  const titleId = useId()
  const waiting = <div className="h-40" />
  return (
    <BlockFrame kind="diagram" label={block.title}>
      <TooltipProvider>
        <figure ref={card} aria-labelledby={titleId} className="flex min-w-0 flex-col gap-3 bg-v2-surface text-v2-text">
          <div className="flex items-start justify-between gap-2">
            <h3 id={titleId} className="min-w-0 text-[15px] leading-[22px] font-medium tracking-[-0.01em] text-pretty">
              {block.title}
            </h3>
            <div className="-my-1 -mr-[7px] flex shrink-0">
              <ImageButtons block={block} svg={svg} card={card} />
              {more && (
                <IconButton label="Open Larger" onClick={() => setOpen(true)}>
                  <Maximize2 aria-hidden="true" />
                </IconButton>
              )}
            </div>
          </div>
          <Suspense fallback={waiting}>
            <DiagramDrawing block={block} svgRef={svg} onScene={setMore} onNavigate={onNavigate} />
          </Suspense>
          <ol className="sr-only">
            {parts(block).map((part, i) => (
              <li key={block.nodes[i]!.id}>{part}</li>
            ))}
          </ol>
          <p data-basis className="text-[12px] leading-4 text-v2-text-muted">
            {BASIS[block.basis]}
          </p>
        </figure>
        <BlockFooter drawnAt={block.drawnAt} />
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogContent
            className="max-w-[1120px] grid-cols-[minmax(0,1fr)]"
            // The first button would open its tooltip over the drawing.
            onOpenAutoFocus={(event) => {
              event.preventDefault()
              ;(event.target as HTMLElement).focus()
            }}
          >
            <div ref={largeCard} className="flex min-w-0 flex-col gap-4 bg-v2-surface text-v2-text">
              <div className="flex flex-wrap items-center gap-2 pr-10">
                <DialogTitle className="min-w-0 flex-1 basis-48">{block.title}</DialogTitle>
                <div className="flex">
                  <ImageButtons block={block} svg={largeSvg} card={largeCard} />
                </div>
              </div>
              <Suspense fallback={waiting}>
                <DiagramDrawing
                  block={block}
                  wide
                  svgRef={largeSvg}
                  onNavigate={() => {
                    setOpen(false)
                    onNavigate?.()
                  }}
                />
              </Suspense>
              <DialogDescription data-basis className="text-[12px] leading-4 text-v2-text-muted">
                {BASIS[block.basis]}
              </DialogDescription>
            </div>
          </DialogContent>
        </Dialog>
      </TooltipProvider>
    </BlockFrame>
  )
}
