#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
bun skyline.ts
node camera.mjs
node captions.mjs
python3 plan.py > film.plan
g++ -std=c++20 -O3 composite.cpp -o composite $(pkg-config --cflags --libs libpng libswscale)
./composite film.plan | ffmpeg -v error -nostdin -f rawvideo -video_size 1920x1080 -framerate 60 \
  -pixel_format yuv420p -i - -i input/mix.m4a -i chapters.ffmeta -map 0:v -map 1:a \
  -map_metadata 2 -map_chapters 2 -c:a copy -c:v libx264 -preset veryfast -crf 15 -pix_fmt yuv420p \
  -colorspace bt709 -color_primaries bt709 -color_trc bt709 -video_track_timescale 600 \
  -movflags +faststart master.mp4
