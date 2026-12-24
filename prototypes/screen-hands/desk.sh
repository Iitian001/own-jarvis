#!/bin/bash
# Start this track's own virtual desktop. Writes pids to run/ so only our own processes are ever stopped.
D=$(dirname "$(readlink -f "$0")"); cd "$D"; N=${N:-77}
case "$1" in
 up)
  setsid Xvfb :$N -screen 0 1920x1080x24 -ac +extension XTEST +extension DAMAGE >run/xvfb.log 2>&1 & echo $! >run/xvfb.pid
  for i in $(seq 50); do DISPLAY=:$N xdpyinfo >/dev/null 2>&1 && break; sleep .1; done
  export DISPLAY=:$N XDG_RUNTIME_DIR=$D/run/xdg; mkdir -p $XDG_RUNTIME_DIR; chmod 700 $XDG_RUNTIME_DIR
  dbus-daemon --session --fork --print-address=1 --print-pid=1 >run/dbus.txt
  sed -n 1p run/dbus.txt >run/dbus.addr; sed -n 2p run/dbus.txt >run/dbus.pid
  export DBUS_SESSION_BUS_ADDRESS=$(cat run/dbus.addr)
  setsid openbox >run/openbox.log 2>&1 & echo $! >run/openbox.pid
  setsid /usr/libexec/at-spi-bus-launcher --launch-immediately >run/atspi.log 2>&1 & echo $! >run/atspi.pid
  sleep .5
  cat >run/env.sh <<X
export DISPLAY=:$N XDG_RUNTIME_DIR=$XDG_RUNTIME_DIR DBUS_SESSION_BUS_ADDRESS='$DBUS_SESSION_BUS_ADDRESS' GTK_MODULES=gail:atk-bridge NO_AT_BRIDGE=0
X
  ;;
 down) for p in openbox atspi dbus xvfb; do [ -s run/$p.pid ] && kill $(cat run/$p.pid) 2>/dev/null; rm -f run/$p.pid; done;;
esac
