"""Write the 60 Hz picture and caption events used by the compositor."""

from pathlib import Path
import json


def load(path):
    return json.loads(Path(path).read_text())


def frames():
    animated = load("shots.json")
    for clip in load("edit.json"):
        shot = clip["shot"]
        root = Path(shot) if shot in animated else Path("input", "layers", shot)
        still = root.with_suffix(".png")
        index = None if still.is_file() else load(root / "index.json")
        duration = 24
        transition = 0
        for offset in range(clip["frames"]):
            if str(offset) in clip["fades"]:
                transition = offset
                duration = clip["fades"][str(offset)]
            elapsed = offset - transition
            fade = 1 + round(elapsed * 23 / duration) if elapsed < duration else 0
            i = clip["start"] + offset
            # Avoid an intermediate upload state that flashes before confirmation.
            if shot == "signing" and 511 <= i < 516:
                i = 510
            yield (still if index is None else root / index[i]), fade


def write():
    captions = load("captions.json")
    pos = 0
    for t, (path, fade) in enumerate(frames()):
        if not path.is_file() or any(ch.isspace() for ch in str(path)):
            raise ValueError(path)
        while pos < len(captions) and t / 60 >= captions[pos][1]:
            pos += 1
        cap, alpha = -1, 0
        if pos < len(captions) and t / 60 >= captions[pos][0]:
            start, end, _ = captions[pos]
            cap = pos
            x = min(1, (t - 60 * start + 1) / 5, (60 * end - t) / 5)
            alpha = round(256 * x * x * (3 - 2 * x))
        print(t, path, cap, alpha, fade if t else 0)


if __name__ == "__main__":
    write()
