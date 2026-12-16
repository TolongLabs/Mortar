/** A step highlights a control and shows instructions for the person taking the tour. */
export type TourStep = {
  label: string
  route: string
  target: string
  caption: string
  needsClick?: boolean
  needsReading?: boolean
  /** The page fold this step's target sits in; the page opens it when the step is shown. */
  opens?: 'timeline'
}
