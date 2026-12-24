#!/bin/bash
# Virtual room: Chrome speaker (spk) leaks into the mic at $1 (percent volume); "user" speech is played into room.
H="$(cd "$(dirname "$0")" && pwd)"; pactl info >/dev/null 2>&1 || { pulseaudio -n -F $H/room.pa --exit-idle-time=-1 --daemonize=no --disallow-exit=no >/tmp/claude-0/s/764899734250/scratchpad/lab/voice/out/pulse.log 2>&1 & sleep 3; }
ID=$(pactl list short sink-inputs | head -1 | cut -f1); pactl set-sink-input-volume $ID ${1:-60%}; pactl list short sinks; pactl list short sources; pactl list sink-inputs | grep -E 'Volume|Sink:'
