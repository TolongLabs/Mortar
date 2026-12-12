const stops = ['Booked', 'With Bank', 'Loan Approved', 'SPA Signed']
export function StageTrack() {
  return (
    <div data-track className="relative w-full max-w-xl">
      <div data-track-fill className="absolute inset-x-[12.5%] top-1 h-0.5 origin-left bg-v2-primary" />
      <ol className="relative grid grid-cols-4 text-center text-xs font-medium">
        {stops.map((label, index) => (
          <li data-stop={index + 1} key={label}>
            <span className="mx-auto mb-2 block size-2.5 rounded-full bg-v2-primary" />
            {label}
          </li>
        ))}
      </ol>
    </div>
  )
}
