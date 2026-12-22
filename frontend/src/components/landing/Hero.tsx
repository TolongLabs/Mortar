import { Photo } from './Photo'

export const FOCUS_UNIT = 'A-09-06'

/** The opening claim, then the statement that rises over the held photo. */
export function Hero() {
  return (
    <div className="l-room" data-ground="dark" data-room>
      <section className="l-hero" aria-labelledby="landing-claim">
        <div className="l-hero-zoom" data-hero-zoom>
          <div className="l-frame l-hero-frame" data-hero-frame>
            <Photo name="dusk" className="l-plate" fetchPriority="high" data-hero-photo />
            <Photo name="duskBlur" className="l-plate l-hero-blur" fetchPriority="low" data-hero-blur />
          </div>
        </div>
        <div className="l-hero-copy" data-hero-copy>
          <h1 id="landing-claim" data-open="claim">
            Booked Is <br className="min-[600px]:hidden" />
            Not Sold.
            <br />
            Signed Is.
          </h1>
          <p className="l-hero-lead" data-open="lead">
            Mortar names what is stuck on every booking, and who moves next.
          </p>
          <div className="l-booking" data-open="card">
            <div className="l-booking-photo">
              <Photo name="unit" loading="eager" />
            </div>
            <div className="l-booking-text">
              <span className="l-unit">Unit {FOCUS_UNIT}</span>
              <p>Gin booked 3 days ago. The bank still needs papers.</p>
              <p className="l-booking-count">
                <b>4</b>
                <span>
                  Papers
                  <br />
                  Missing
                </span>
              </p>
            </div>
          </div>
          <p className="l-sample" data-open="sample">
            Sample data
          </p>
        </div>
      </section>
      <section className="l-statement" aria-label="The Problem">
        <div className="l-statement-photo" aria-hidden="true">
          <Photo name="duskBlur" phone="duskSoft" className="l-plate" />
        </div>
        <p className="l-display" data-statement>
          Most bookings stall between <br className="max-[899px]:hidden" />
          the bank and the SPA.
        </p>
      </section>
    </div>
  )
}
