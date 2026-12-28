#!/usr/bin/env bash
set -eu
source=$1
dest=$2
temp=$(mktemp -d .encode.XXXXXXXX)
trap 'rm -f "$temp"/pass-0.log*; rmdir "$temp"' EXIT
for pass in 1 2; do
 set -- -v error -nostdin -i "$source" -map 0:v:0 -map_chapters 0 -vf scale=1280:720:flags=lanczos -c:v libx264 -preset fast -threads 6 -b:v 132k -g 360 -pix_fmt yuv420p -pass "$pass" -passlogfile "$temp/pass"
 if [ "$pass" = 1 ]; then
  ffmpeg "$@" -an -f null /dev/null
 else
  ffmpeg "$@" -map 0:a:0 -ac 1 -ar 32000 -c:a aac -b:a 48k -video_track_timescale 600 -movflags +faststart "$dest"
 fi
done
