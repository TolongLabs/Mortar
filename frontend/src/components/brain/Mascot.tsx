function Mascot({ size = 40 }: { size?: number }) {
  return (
    <img
      src="/ai-mascot-avatar.png"
      alt=""
      aria-hidden="true"
      className="shrink-0 rounded-v2-sm bg-white object-cover"
      style={{ width: size, height: size }}
    />
  )
}

/** The mascot in its white hairline tile: 40 px in the header, 24 px in a reply card. */
export function MascotTile({ tile, image }: { tile: number; image: number }) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 items-center justify-center overflow-hidden rounded-v2-md border border-v2-hairline bg-v2-surface"
      style={{ width: tile, height: tile }}
    >
      <Mascot size={image} />
    </span>
  )
}
