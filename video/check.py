"""Check the published cut with Python 3 and FFmpeg."""

import json
import subprocess
import sys
from pathlib import Path
from fractions import Fraction

root = Path(__file__).resolve().parent
clips = json.loads((root / "edit.json").read_text())
count = sum(clip["frames"] for clip in clips)
captions = json.loads((root / "captions.json").read_text())
previous = 0
for start, end, text in captions:
    if not previous <= start < end <= count / 60 or len(text.splitlines()) != 1:
        raise ValueError(text)
    previous = end
shots = json.loads((root / "shots.json").read_text())
for clip in clips:
    if (
        clip["shot"] in shots
        and round(shots[clip["shot"]]["seconds"] * 60) != clip["frames"]
    ):
        raise ValueError(clip)
# Motion can continue underneath another layer, even at a steady 60 fps.
for shot, begin, finish in [("draft", 2.61, 3.4), ("scenario", 17.8, 19.85)]:
    if any(start < finish and end > begin for start, end in shots[shot]["holds"]):
        raise ValueError(f"A cached still interrupts {shot} at {begin}–{finish} s")
print(count, "frames,", len(captions), "single-line captions")
for movie in sys.argv[1:]:
    probe = ["ffprobe", "-v", "error"]
    info = json.loads(
        subprocess.check_output(
            probe + ["-show_streams", "-show_chapters", "-of", "json", movie]
        )
    )
    v, a = info["streams"][:2]
    if (
        v["codec_name"] != "h264"
        or a["codec_name"] != "aac"
        or len(info["chapters"]) != 15
        or abs(float(a["duration"]) - count / 60) > 0.04
    ):
        raise ValueError("Check codecs, chapter count and audio duration")
    pts = subprocess.check_output(
        probe
        + [
            "-select_streams",
            "v:0",
            "-show_entries",
            "packet=pts",
            "-of",
            "csv=p=0",
            movie,
        ],
        text=True,
    )
    ticks = sorted(int(line.split(",")[0]) for line in pts.splitlines() if line)
    step = Fraction(1, 60) / Fraction(v["time_base"])
    if len(ticks) != count or any(t != i * step for i, t in enumerate(ticks)):
        raise ValueError("Uneven frame cadence")
    print(movie, v["width"], v["height"], "60 fps", Path(movie).stat().st_size, "bytes")
