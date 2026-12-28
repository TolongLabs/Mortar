# Friday At Three

[Watch the film](/README.md#walkthrough-film) · [Read the script](script.md) · [Check a copy](#check-a-copy) · [Rebuild the edit](#rebuild-the-edit)

At 2:59, Robert wants to know whether Gin has signed. The appointment in his calendar says three. Follow the booking back to its first spreadsheet and see what finally lets Nurul answer him.

| Time  | Scene                                                                                         |
| ----- | --------------------------------------------------------------------------------------------- |
| 00:23 | Nurul drops a booking sheet into Mortar AI and checks the fields.                             |
| 01:54 | A question about missing papers becomes a reminder for Nurul.                                 |
| 02:40 | Nurul copies a buyer message and reviews the bank draft once the last document arrives.       |
| 04:43 | Robert checks the 30-day forecast. He tries a separate three-month signing scenario at 05:11. |
| 05:53 | Robert checks the booking from Claude. Nurul confirms the signed agreement.                   |

The film uses synthetic records. Staff screens use the local app with scripted assistant replies. The team staged third-party interfaces, including Claude, with a local read-only MCP lookup. No bank email or buyer message left the demo. The sent status illustrates the intended automation. The live prototype used manual confirmation.

## Check A Copy

Run these commands from this directory with Python 3 and FFmpeg. The first checks the edit without any private inputs. The second checks a local MP4, including the presentation timestamps, chapter count and audio length.

```sh
python3 check.py
python3 check.py master.mp4
bash encode.sh master.mp4 friday-at-three.mp4
python3 check.py friday-at-three.mp4
```

The master is 1920 × 1080 at 60 fps. The two-pass H.264 encode keeps 60 fps and uses 1280 × 720 with mono AAC for the inline player. Upload the result as a GitHub attachment and put its URL on a line of its own in the README. Keep renders out of Git.

## Rebuild The Edit

This is the finishing project. The source recordings, captions rendered as PNGs, fonts, mixed audio and finished movies stay local. A fresh checkout can check the edit and compress a master. Rendering from scratch also requires the production inputs below.

1. Use Linux with Bun, Node, Python 3, FFmpeg, g++, pkg-config and development headers for libpng and libswscale. Install Playwright with Chromium in the local editing environment.
2. Supply the 1920 × 1080 captures listed in [shots.json](shots.json), the Inter variable font as `input/Inter.woff2` and the finished narration, music and effects mix as `input/mix.m4a`.
3. Under `input/layers/`, provide opening.png, group.png and end.png. For each other shot in [edit.json](edit.json) absent from shots.json, supply a directory named after the shot. Each index.json lists transparent PNG filenames in frame order. Repeated names hold a pose. The start offset and frame count select the part used.
4. Run `bash render.sh` to create master.mp4. Check the copy before encoding.

The canvas camera samples eased motion at 60 fps. The ASCII sky advances every five frames. Keep cached holds outside every moving layer. At 05:30 the comparison card settles while the camera is still pulling back. Check that passage in motion as well as checking timestamps.
