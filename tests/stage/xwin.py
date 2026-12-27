"""Lists the windows of one X11 screen, over one connection that stays open: about a millisecond instead of ten new programs for every question. Asked with a line on stdin ("w" all windows, "a" the active one), answers with one line of JSON. TESTS ONLY."""
import json, sys
from Xlib import X, display, error
d = display.Display(); root = d.screen().root; A = {}
def atom(n):
    if n not in A: A[n] = d.intern_atom(n)
    return A[n]
def prop(w, n):
    p = w.get_full_property(atom(n), X.AnyPropertyType); return p.value if p is not None else None
def text(v): return v.decode('utf-8', 'replace') if isinstance(v, bytes) else (v or '')
def active():
    v = prop(root, '_NET_ACTIVE_WINDOW'); return int(v[0]) if v is not None and len(v) else 0
def one(i):
    w = d.create_resource_object('window', i); g = w.get_geometry(); at = w.translate_coords(root, 0, 0); pid = prop(w, '_NET_WM_PID'); st = list(prop(w, '_NET_WM_STATE') or []); c = text(prop(w, 'WM_CLASS')).rstrip('\0').split('\0')
    return {'id': i, 'pid': int(pid[0]) if pid is not None and len(pid) else 0, 'title': text(prop(w, '_NET_WM_NAME')), 'class': c[-1], 'min': atom('_NET_WM_STATE_HIDDEN') in st, 'full': atom('_NET_WM_STATE_FULLSCREEN') in st, 'rect': [-at.x, -at.y, g.width, g.height]}
def windows():
    front = active(); order = [int(x) for x in (prop(root, '_NET_CLIENT_LIST_STACKING') or [])][::-1]; out = []
    for i in order:
        try: out.append(one(i))
        except error.XError: pass # closed in this moment
    out.sort(key=lambda w: w['id'] != front); return {'front': front, 'windows': out}
for line in sys.stdin:
    try: r = {'active': active()} if line.strip() == 'a' else windows()
    except error.XError: r = {'front': 0, 'windows': []}
    sys.stdout.write(json.dumps(r) + '\n'); sys.stdout.flush()
