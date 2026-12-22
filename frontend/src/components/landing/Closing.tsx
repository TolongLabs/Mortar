import { SignIn } from './Action'
import { BAYS } from './bays'
import { Photo } from './Photo'

/** The hero's building at night. The motion lights its windows; without motion they are simply lit. */
export function Closing() {
  return (
    <section className="l-closing" aria-labelledby="landing-close" data-closing>
      <div className="l-closing-stage">
        <div className="l-frame l-closing-frame" data-ground="dark" data-closing-frame>
          <Photo name="night" className="l-plate" />
          <div className="l-lights" aria-hidden="true" data-lights>
            <Photo name="dusk" />
            <Photo name="unlit" data-dark />
            {BAYS.map(({ floor, style }) => (
              <span key={style.clipPath} className="l-bay" style={style} data-bay={floor} />
            ))}
          </div>
          <div className="l-closing-copy" data-closing-copy>
            <h2 id="landing-close">
              <span data-close-line>Signed. </span>
              <span data-close-line>Now it’s sold.</span>
            </h2>
            <div className="l-closing-act">
              <SignIn data-close-sign-in />
              <p>Demo profiles with sample data. No password needed.</p>
            </div>
          </div>
        </div>
        <div className="l-tide" aria-hidden="true" data-ground="coral" data-tide />
      </div>
    </section>
  )
}
