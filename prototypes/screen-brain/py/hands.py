#!/usr/bin/env python3
"""Persistent X11 helper: input (XTEST), pointer watch and a click-through overlay. One JSON command per line on stdin,
one JSON reply per line on stdout. Linux only: the product swaps this for the native hands on macOS/Windows."""
import json, sys, time, threading, queue
from Xlib import X, XK, display, Xatom
from Xlib.ext import xtest, shape

d = display.Display(); root = d.screen().root; scr = d.screen()
W, H = scr.width_in_pixels, scr.height_in_pixels
SHIFTED = set('~!@#$%^&*()_+{}|:"<>?')
NAMED = {' ': 'space', '\n': 'Return', '\t': 'Tab', '-': 'minus', '=': 'equal', '[': 'bracketleft', ']': 'bracketright', ';': 'semicolon', "'": 'apostrophe',
  ',': 'comma', '.': 'period', '/': 'slash', '\\': 'backslash', '`': 'grave', '!': 'exclam', '@': 'at', '#': 'numbersign', '$': 'dollar', '%': 'percent', '^': 'asciicircum',
  '&': 'ampersand', '*': 'asterisk', '(': 'parenleft', ')': 'parenright', '_': 'underscore', '+': 'plus', '{': 'braceleft', '}': 'braceright', '|': 'bar', ':': 'colon',
  '"': 'quotedbl', '<': 'less', '>': 'greater', '?': 'question', '~': 'asciitilde'}
MOD = {'ctrl': 'Control_L', 'shift': 'Shift_L', 'alt': 'Alt_L', 'meta': 'Super_L', 'enter': 'Return', 'esc': 'Escape', 'backspace': 'BackSpace',
  'tab': 'Tab', 'delete': 'Delete', 'pagedown': 'Next', 'pageup': 'Prior', 'down': 'Down', 'up': 'Up', 'left': 'Left', 'right': 'Right', 'home': 'Home', 'end': 'End'}
code = lambda n: d.keysym_to_keycode(XK.string_to_keysym(n))
SHIFT = code('Shift_L')
expected = [None]           # where WE last put the pointer
halt = threading.Event()     # set by the reader thread, so a stop lands inside a glide or a long text

def pos():
    p = root.query_pointer(); return p.root_x, p.root_y
def moveto(x, y):
    expected[0] = (x, y); xtest.fake_input(d, X.MotionNotify, x=x, y=y); d.sync()
def user_moved():
    if expected[0] is None: return False
    x, y = pos(); ex, ey = expected[0]
    return abs(x - ex) > 3 or abs(y - ey) > 3
def glide(x, y, ms):
    if user_moved(): return False
    x0, y0 = pos(); n = max(1, int(ms / 8)); t0 = time.perf_counter()
    for i in range(1, n + 1):
        k = i / n; k = k * k * (3 - 2 * k)
        if halt.is_set() or user_moved(): return False
        moveto(round(x0 + (x - x0) * k), round(y0 + (y - y0) * k))
        time.sleep(max(0, t0 + i * ms / n / 1000 - time.perf_counter()))
    return True
def tap(kc, sh=False):
    if sh: xtest.fake_input(d, X.KeyPress, SHIFT)
    xtest.fake_input(d, X.KeyPress, kc); xtest.fake_input(d, X.KeyRelease, kc)
    if sh: xtest.fake_input(d, X.KeyRelease, SHIFT)
def typ(text):
    # small chunks so a stop or takeover lands within a few characters
    for i in range(0, len(text), 8):
        if halt.is_set() or user_moved(): return i
        for ch in text[i:i + 8]:
            kc = code(NAMED.get(ch, ch))
            if not kc: raise ValueError('cannot type %r' % ch)
            tap(kc, ch.isupper() or ch in SHIFTED)
        d.sync(); time.sleep(0.002)
    return len(text)

# --- overlay: shaped window (no compositor needed), empty input region = clicks fall through ---
class Overlay:
    def __init__(s):
        cm = scr.default_colormap
        s.win = root.create_window(0, 0, 10, 10, 0, scr.root_depth, X.InputOutput, X.CopyFromParent, override_redirect=1, background_pixel=cm.alloc_named_color('#ff7a18').pixel, event_mask=0)
        s.gc = s.win.create_gc(); s.pm = None; s.shown = False
    def ring(s, x, y, w, h, t=4):
        x, y, w, h = int(x) - 6, int(y) - 6, int(w) + 12, int(h) + 12
        s.win.configure(x=x, y=y, width=max(w, 20), height=max(h, 20), stack_mode=X.Above)
        rects = [(0, 0, w, t), (0, h - t, w, t), (0, 0, t, h), (w - t, 0, t, h)]
        s.win.shape_rectangles(shape.SO.Set, shape.SK.Bounding, 0, 0, 0, rects)
        s.win.shape_rectangles(shape.SO.Set, shape.SK.Input, 0, 0, 0, [])
        s.win.map(); d.sync(); s.shown = True; return [x, y, w, h]
    def hide(s):
        if s.shown: s.win.unmap(); d.sync(); s.shown = False
ov = Overlay()

def run(c):
    op = c['op']
    if op == 'ping': return {'w': W, 'h': H}
    if op == 'move': return {'ok': glide(c['x'], c['y'], c.get('ms', 0))}
    if op == 'click':
        if not glide(c['x'], c['y'], c.get('ms', 0)): return {'ok': False, 'takeover': True}
        b = c.get('button', 1)
        for _ in range(c.get('count', 1)):
            xtest.fake_input(d, X.ButtonPress, b); xtest.fake_input(d, X.ButtonRelease, b)
        d.sync(); return {'ok': True}
    if op == 'type':
        n = typ(c['text']); return {'ok': n == len(c['text']), 'typed': n}
    if op == 'key':
        if user_moved(): return {'ok': False, 'takeover': True}
        ks = [code(MOD.get(k.lower(), k)) for k in c['keys']]
        for k in ks: xtest.fake_input(d, X.KeyPress, k)
        for k in reversed(ks): xtest.fake_input(d, X.KeyRelease, k)
        d.sync(); return {'ok': True}
    if op == 'scroll':
        for _ in range(abs(c['dy'])):
            b = 5 if c['dy'] > 0 else 4
            xtest.fake_input(d, X.ButtonPress, b); xtest.fake_input(d, X.ButtonRelease, b)
        d.sync(); return {'ok': True}
    if op == 'ring': return {'ok': True, 'rect': ov.ring(c['x'], c['y'], c['w'], c['h'])}
    if op == 'unring': ov.hide(); return {'ok': True}
    if op == 'moved': return {'moved': user_moved()}
    if op == 'resume': expected[0] = pos(); return {'ok': True}
    if op == 'halt': halt.clear(); return {'ok': True}
    if op == 'active':
        a = root.get_full_property(d.intern_atom('_NET_ACTIVE_WINDOW'), X.AnyPropertyType)
        if not a or not a.value[0]: return {'cls': None, 'title': None}
        w = d.create_resource_object('window', a.value[0]); cls = w.get_wm_class()
        t = w.get_full_property(d.intern_atom('_NET_WM_NAME'), 0)
        return {'cls': cls[1] if cls else None, 'title': t.value.decode('utf8', 'replace') if t else w.get_wm_name()}
    raise ValueError('unknown op ' + op)

q = queue.Queue()
def reader():
    for line in sys.stdin:
        c = json.loads(line)
        if c['op'] == 'halt': halt.set()
        q.put(c)
    q.put(None)
threading.Thread(target=reader, daemon=True).start()
while (c := q.get()) is not None:
    t = time.perf_counter()
    try: r = run(c)
    except Exception as e: r = {'ok': False, 'error': '%s: %s' % (type(e).__name__, e)}
    r['in'] = c['op'] in ('move', 'click', 'type', 'key', 'scroll'); r['id'] = c['id']; r['us'] = round((time.perf_counter() - t) * 1e6)
    sys.stdout.write(json.dumps(r) + '\n'); sys.stdout.flush()
