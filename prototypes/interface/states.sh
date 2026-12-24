#!/bin/bash
# usage: ./states.sh <outdir> [theme] ; renders all states + a contact sheet
o=$1; t=${2:-halcyon}; cd "$(dirname "$0")"
node shot.mjs $o "idle|state=idle&theme=$t" "listening|state=listening&theme=$t" "thinking|state=thinking&theme=$t" "speaking|state=speaking&theme=$t" "working|state=working&theme=$t" "alert|state=alert&theme=$t"
ffmpeg -loglevel error -y -i $o/idle.png -i $o/listening.png -i $o/thinking.png -i $o/speaking.png -i $o/working.png -i $o/alert.png -filter_complex "[0][1][2]hstack=3[a];[3][4][5]hstack=3[b];[a][b]vstack,scale=1800:-1" $o/sheet.png
