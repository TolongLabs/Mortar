# Demo

Everything the team shows Chin Hin Group's judges: the live finals pitch and the preliminary pitch, each with its deck and script. Each round has its own folder, with its own deck and the assets it loads. The final deck uses Mortar's colours and type from the [design system](/docs/DESIGN.md).

Contents:

1.  [Layout](#layout)
1.  [Final Pitch](#final-pitch)
1.  [Preliminary Round](#preliminary-round)
1.  [See Also](#see-also)

## Layout

```text
docs/demo/
├── final/    the live finals pitch on 15 December 2026, its deck, and the driver's and questioners' sheets
└── prelim/   the preliminary pitch to Chin Hin Group in October 2026, its deck and its script
```

## Final Pitch

- [`final/pitch-script.md`](final/pitch-script.md): the word-for-word script, slide by slide and beat by beat, with timings, fallbacks, and where each point of the problem statement is answered. Rehearse from this one; it wins over the question sheet.
- [`final/input-card.md`](final/input-card.md): what the demo driver types and uploads, word for word, and what Mortar shows after each step.
- [`final/question-sheet.md`](final/question-sheet.md): the judges' likely questions, each with a one-sentence answer and where to show it, and the numbers to know.
- [`final/mortar-pitch-deck.html`](final/mortar-pitch-deck.html): the pitch deck's source, 12 slides and 5 backup slides. Its speaker notes are the pitch script's talk track: served over HTTP the deck reads `pitch-script.md` itself, and opened as a file it reads the copy inside it, which `bun run deck:notes` refreshes and `bun run test` checks. It loads its images and fonts from `final/assets/`. The [`.pdf`](final/mortar-pitch-deck.pdf) and [`.pptx`](final/mortar-pitch-deck.pptx) beside it are its exports, with the speaker notes in the `.pptx`.
- [`final/presentation-prep.md`](final/presentation-prep.md): the briefs the pitch and demo preparation ran from.

The deck runs in a browser: arrow keys, Space or a click on either side move a slide, `N` puts the slide and its notes side by side at the same size (`Esc` or `N` again closes them, and the **Edit** button changes that slide's notes in `pitch-script.md` and the deck's copy, after you pick this folder once in Chrome or Edge), `R` goes back to slide 1, and `End` jumps to the backups. To export it again, print it from Chrome to PDF with no margins, one 1920 × 1080 page per slide.

## Preliminary Round

- [`prelim/pitch-script.md`](prelim/pitch-script.md): the talk track for the preliminary pitch in October 2026, with its run of show and the questions to expect.
- [`prelim/mortar-pitch-deck.html`](prelim/mortar-pitch-deck.html): the preliminary deck, 11 slides, every image embedded. Its slide 6 is the first Meet Mortar AI slide, with the two mascots. The [`.pdf`](prelim/mortar-pitch-deck.pdf) beside it is its export.
- `prelim/assets/screens/`: Sales Chart stills from an earlier deck version.

## See Also

- [Problem statement](/docs/research/source/problem-statement.md): the challenge the pitch answers, point by point
- [Finals day](/docs/operations/finals-day.md): preparing, protecting and rolling back the live demo
- [Demo capture](/scripts/demo/README.md): the recording harness, which renders slides from the final deck
