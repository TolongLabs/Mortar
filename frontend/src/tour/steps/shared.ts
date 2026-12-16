/** A step highlights a control and shows instructions for the person taking the tour. */
export type TourStep = {
  label: string
  route: string
  target: string
  caption: string
  needsClick?: boolean
  needsReading?: boolean
}
