"""Reads one window of a real Linux program over the accessibility bus (AT-SPI), for tests/stage/atspi.ts. TESTS ONLY.
One JSON line in, one JSON line out, for as long as the stage lives. It only reads: every click and key goes through X11, like one of a person.
What comes out are the controls in the words of the Windows helper (native/windows-hands/src/eyes.rs): button, edit, menuitem, item, ... Text read here is data; nothing of it is logged."""
import json, sys, time, warnings
warnings.filterwarnings('ignore')
import gi
gi.require_version('Atspi', '2.0')
from gi.repository import Atspi, GLib

Atspi.init(); Atspi.set_timeout(1500, 4000); S = Atspi.StateType
ROLE = {'push button': 'button', 'toggle button': 'button', 'check box': 'checkbox', 'radio button': 'radio', 'combo box': 'combo', 'text': 'edit', 'entry': 'edit', 'password text': 'edit', 'spin button': 'spinner', 'label': 'text', 'menu': 'menuitem', 'menu item': 'menuitem', 'check menu item': 'menuitem', 'radio menu item': 'menuitem', 'menu bar': 'menubar', 'page tab': 'tab', 'page tab list': 'tabs', 'list': 'list', 'list box': 'list', 'list item': 'item', 'icon': 'item', 'tree item': 'treeitem', 'tree': 'tree', 'tree table': 'list', 'table': 'list', 'slider': 'slider', 'status bar': 'status', 'tool bar': 'toolbar', 'link': 'link', 'image': 'image', 'progress bar': 'progress', 'document text': 'document', 'document frame': 'document', 'table column header': 'header', 'column header': 'header'}
# the ones Windows has as plain holders: they are looked through, not listed (`useful` in eyes.rs)
HOLDERS = {'panel', 'filler', 'scroll pane', 'viewport', 'split pane', 'root pane', 'frame', 'window', 'dialog', 'alert', 'application', 'section', 'separator', 'scroll bar', 'layered pane', 'internal frame', 'unknown', 'ruler', 'directory pane', 'info bar', 'popup menu', 'grouping', 'embedded', 'file chooser', 'color chooser', 'option pane', 'glass pane', 'drawing area', 'canvas', 'paragraph', 'tool tip'}
ids = {}; apps = {}; here = {}
grid = {} # the sheet that was read last: its table, and the rows and columns on show
came = {} # how every control of the last reading was come to, to ask for one of them again


moved = set() # the programs that told of a change since they were read last. The real helper listens to the same kind of news and keeps its list until some come (`changed` in eyes.rs)
def news(e):
    try: moved.add(e.source.app.bus_name)
    except Exception: moved.add('')
ear = Atspi.EventListener.new(news); hears = all([ear.register(x) for x in ('object:children-changed', 'object:state-changed', 'object:text-changed', 'object:property-change', 'object:bounds-changed', 'object:visible-data-changed', 'object:selection-changed', 'object:active-descendant-changed', 'object:model-changed', 'window')])


def listen():
    c = GLib.MainContext.default()
    for _ in range(5000):
        if not c.iteration(False): break


def still(m):
    """Did nothing change in this program since it was read last? Only a program that is known to tell of its changes can say so."""
    a = apps.get(m['pid']); listen(); bus = a.app.bus_name if a and a.app else ''; return bool(hears and bus and '' not in moved and bus in told and bus not in moved)


told = set() # the programs that told of a change at least once: from one that never does, silence means nothing
def key(a):
    k = (a.app.bus_name if a.app else '', a.path); i = ids.get(k)
    if i is None: i = ids[k] = 700_000_000 + len(ids)
    return i


def clean(s): return ' '.join((s or '').split())[:160]


def whole(a, most=20000):
    t = a.get_text_iface()
    return (Atspi.Text.get_text(t, 0, -1) or '').replace('\ufffc', '')[:most] if t else ''


def box(a):
    c = a.get_component_iface()
    if not c: return None
    r = c.get_extents(Atspi.CoordType.SCREEN); return [r.x, r.y, r.width, r.height]


def label(a):
    """The name; for a field without one, the words that stand before it."""
    n = clean(a.get_name())
    if n: return n
    try:
        for r in a.get_relation_set() or []:
            if r.get_relation_type() == Atspi.RelationType.LABELLED_BY:
                for i in range(r.get_n_targets()):
                    t = r.get_target(i); n = clean(t.get_name() or whole(t, 160))
                    if n: return n
    except Exception: pass
    return ''


class Window:
    def __init__(self, pid, rect): self.pid = pid; self.rect = rect; self.out = []; self.dy = 0; self.bars = 0; self.cell = None; self.office = False; self.letters = None; self.looks = None; self.charts = 0; self.area = None; self.at = None; self.page = None; self.pages = 0

    def add(self, a, role, name, b, st, **k):
        c = dict(id=key(a), role=role, name=clean(name), value='', full='', state='', aid='' if 'aid' in k else clean(a.get_accessible_id() or ''), box=b, off=False, enabled=st.contains(S.ENABLED) or st.contains(S.SENSITIVE), focus=st.contains(S.FOCUSED), password=False, readonly=False, hasValue=False, press=False, expand=False, toggle=False, select=False, native=True)
        c.update(k); c['value'] = ' '.join(c['full'].split('\r'))[:200].replace('\n', ' '); self.out.append(c)
        if self.at and self.at[0] is a: came[c['id']] = (self.at, role, c['name'])
        return c

    def rows(self, a, b, clip):
        """A list with columns: one line is one item with the name in its first column, as Explorer has it."""
        n = min(a.get_child_count(), 900); heads = []; rows = {}
        for i in range(n):
            c = a.get_child_at_index(i)
            if not c: continue
            st = c.get_state_set(); r = c.get_role_name()
            if not st.contains(S.SHOWING): continue
            x = box(c)
            if not x or x[2] <= 0 or x[3] <= 0: continue
            if 'header' in r: heads.append((c, x, st)); continue
            rows.setdefault(x[1], []).append((c, x, st))
        for c, x, st in heads: self.add(c, 'header', label(c), x, st, press=True)
        for y, l in rows.items():
            l.sort(key=lambda t: t[1][0]); name = ''; first = l[0][0]; writes = None; texts = []
            for c, x, st in l:
                kids = [c] + [c.get_child_at_index(i) for i in range(min(8, c.get_child_count()))]
                v = next((clean(k.get_name() or whole(k, 160)) for k in kids if k and clean(k.get_name() or whole(k, 160))), '')
                if v: texts.append(v)
                name = name or v
            if not name and len(l) > 4: # a palette: every cell is a thing of its own, and has no name but its colour
                for c, x, st in l: self.add(c, 'item', '', x, st, select=True, press=True, aid='paint')
                continue
            x0 = min(x[0] for _, x, _ in l); x1 = max(x[0] + x[2] for _, x, _ in l); r = [x0, y, x1 - x0, l[0][1][3]]
            v = clip and self.cut(r, clip) or r
            if v[2] <= 0 or v[3] <= 0: continue
            on = any(st.contains(S.SELECTED) for _, _, st in l); st = l[0][2]
            if name: self.add(first, 'item', name, v, st, select=True, press=True, state='selected' if on else '', full='', focus=any(s.contains(S.FOCUSED) for _, _, s in l), aid='')

    @staticmethod
    def cut(a, b): x, y = max(a[0], b[0]), max(a[1], b[1]); return [x, y, min(a[0] + a[2], b[0] + b[2]) - x, min(a[1] + a[3], b[1] + b[3]) - y]

    def sheet(self, a, b, clip):
        """A sheet of a spreadsheet program has millions of cells: only the ones on show, as the helper lists them."""
        t = a.get_table_iface(); st = a.get_state_set()
        if not t: return
        x, y = clip[0] + 6, clip[1] + 6; first = None
        try:
            c = a.get_component_iface().get_accessible_at_point(x, y - self.dy, Atspi.CoordType.SCREEN); first = c and clean(c.get_name())
        except Exception: pass
        import re
        m = re.match(r'^(?:Cell )?([A-Z]{1,3})(\d+)', first or ''); r0, c0 = (int(m[2]) - 1, sum((ord(ch) - 64) * 26 ** i for i, ch in enumerate(reversed(m[1]))) - 1) if m else (0, 0)
        def edge(r, k):
            c = t.get_accessible_at(r, k); e = c and box(c)
            if e: e[1] += self.dy
            return e if e and e[2] > 2 and e[3] > 2 and all(z > 2 for z in self.cut(e, clip)[2:]) else None
        cols = []; lines = []
        for k in range(c0, c0 + 12):
            e = edge(r0, k)
            if not e: break
            cols.append((k, e))
        for r in range(r0, r0 + 26):
            e = edge(r, c0)
            if not e: break
            lines.append((r, e))
        grid.update(t=t, path=a.path, rows=[r for r, _ in lines], cols=[k for k, _ in cols], area=clip, edges=(dict(lines), dict(cols)))
        # What is marked is asked once for the whole sheet: with three questions for each of 300 cells a reading took a quarter of a second. The cells are never kept, the program throws them away.
        on = set(); plain = None; pick = a.get_selection_iface()
        if pick:
            for i in range(min(200, pick.get_n_selected_children())):
                c = pick.get_selected_child(i)
                if c: on.add(clean(c.get_name()))
        if not on: # one cell alone is no selection for this program: the cell with the cursor, looked for first where it was the last time and around there
            was = here.get(a.path, (r0, c0)); spots = sorted(((r, k) for r, _ in lines for k, _ in cols), key=lambda p: abs(p[0] - was[0]) + abs(p[1] - was[1]))
            for r, k in spots:
                c = t.get_accessible_at(r, k); s = c and c.get_state_set()
                if s and (s.contains(S.SELECTED) or s.contains(S.FOCUSED)): on.add(clean(c.get_name())); here[a.path] = (r, k); break
        for r, d in lines:
            for k, e in cols:
                n, q = '', k + 1
                while q: q, z = divmod(q - 1, 26); n = chr(65 + z) + n
                n = f'{n}{r + 1}'; c = t.get_accessible_at(r, k); mark = any(x == n or x.startswith((n + ' ', 'Cell ' + n + ' ')) or x == 'Cell ' + n for x in on); s = c.get_state_set() if mark or not plain else plain
                plain = plain or s
                i = self.add(c, 'item', n, self.cut([e[0], d[1], e[2], d[3]], clip), s, full=whole(c, 400), hasValue=True, readonly=True, select=True, press=True, state='selected' if mark else '', aid=n, focus=mark and s.contains(S.FOCUSED)); i['id'] = 690_000_000 + r * 1000 + k; came[i['id']] = ((None, t, r, k), 'item', n)
                if i['focus']: f = c.get_attributes().get('Formula', ''); self.cell = dict(name=n, formula='=' + f if f and f != i['full'] else i['full'])

    def slide(self, a, n, clip):
        """The slide that is being worked on. Its fields get the names PowerPoint gives them in its own list of objects ("Title 1"); whether Windows tells the same ones is not proven."""
        k = 0
        for i in range(min(n, 60)):
            c = a.get_child_at_index(i); name = clean(c.get_name()) if c else ''; b = c and box(c)
            if not b: continue
            b[1] += self.dy; st = c.get_state_set(); seen = self.cut(b, clip)
            if name.startswith('PageShape'): self.page = name.split()[-1]; continue
            k += 1
            if seen[2] <= 2 or seen[3] <= 2: continue
            what = 'Title' if name.startswith('PresentationTitle') else 'Subtitle' if name.startswith('PresentationSubtitle') else 'Content Placeholder' if name.startswith('PresentationOutliner') else ''
            if not what and c.get_role_name() in ('table',): self.add(c, 'list', f'Table {k}', seen, st, aid=''); continue
            ps = [c.get_child_at_index(j) for j in range(min(40, c.get_child_count()))]; ps = [p for p in ps if p and p.get_role_name() == 'paragraph']
            if not what and not ps: self.add(c, 'image', f"{'Picture' if 'raphic' in name or 'mage' in name else 'Shape'} {k}", seen, st, aid=''); continue
            words = [p.get_description().split(' ', 2)[2] if p.get_description().count(' ') > 1 else '' for p in ps]; hint = any(w.startswith('Click to add') for w in words) # the hint of an empty field is not its text
            self.add(c, 'edit', f"{what or 'TextBox'} {k}", seen, st, full='' if hint else '\r'.join(words), hasValue=True, readonly=False, press=True, aid='', focus=st.contains(S.SELECTED) and any(p.get_state_set().contains(S.FOCUSED) for p in ps), enabled=True)

    def strip(self, a, n, clip):
        """The small pictures of all slides on the left."""
        for i in range(min(n, 200)):
            c = a.get_child_at_index(i); b = c and box(c)
            if not b: continue
            b[1] += self.dy; on = c.get_state_set().contains(S.SELECTED); v = self.cut(b, clip)
            if on: self.page = clean(c.get_name()).split()[-1]
            if v[2] > 2 and v[3] > 2: self.add(c, 'item', clean(c.get_name()), v, c.get_state_set(), select=True, press=True, state='selected' if on else '', aid='', focus=False)
        self.pages = n

    def walk(self, a, clip, depth=0, inside='', over=None):
        self.at = (a, clip, depth, inside, over, self.dy, self.bars, self.office, self.area)
        st = a.get_state_set(); r = a.get_role_name()
        if depth and not st.contains(S.SHOWING): return
        b = box(a)
        if b: b[1] += self.dy
        if b and (b[2] == 0 or b[3] == 0) and r not in ('menu', 'panel'): return
        if b and b[2] == 0 and r == 'panel' and depth > 3: return
        n = a.get_child_count(); role = ROLE.get(r); was = self.dy
        if r == 'root pane' and b: # LibreOffice counts its own places from under the menu bar
            if over and over[1] > b[1]: self.dy = over[1] - b[1]
        seen = b and self.cut(b, clip) if b and b[0] > -10000 else None; off = not seen or seen[2] <= 0 or seen[3] <= 0
        if r in ('scroll pane', 'viewport', 'filler', 'document text', 'document frame', 'document spreadsheet') and seen and not off: clip = seen # what is scrolled away is not on the screen
        if r in ('table', 'tree table') and b and inside != 'document spreadsheet':
            if off: return
            return self.rows(a, b, clip)
        if r == 'document presentation': return self.slide(a, n, clip)
        if r == 'document frame' and a.get_name() == 'Slides View': return self.strip(a, n, clip)
        if r == 'document spreadsheet': return self.deep(a, n, clip, depth, r)
        if r == 'embedded' and clean(a.get_name()).startswith('OLEShape') and seen and not off: # a chart that lies on a sheet: Excel calls it by its number
            self.charts += 1; self.add(a, 'image', f'Chart {self.charts}', seen, st); return
        if r == 'table': return None if off else self.sheet(a, b, seen)
        if r in ('document text', 'document frame'):
            ps = [a.get_child_at_index(i) for i in range(min(n, 400))]; f = False; t = []
            for p in ps:
                if not p: continue
                t.append(whole(p) if p.get_role_name() not in ('table',) else clean(p.get_name())); on = p.get_state_set().contains(S.FOCUSED); f = f or on
                if on and p.get_text_iface(): # how the letters at the cursor look: the boxes for it in the tool bar do not tell
                    c = p.get_text_iface(); self.letters = dict(Atspi.Text.get_attribute_run(c, max(0, Atspi.Text.get_caret_offset(c) - 1), True)[0])
            if self.looks is not None:
                for p in [p for p in ps if p and p.get_text_iface()][:12]: d = Atspi.Text.get_attribute_run(p.get_text_iface(), 0, True)[0]; self.looks.append([float(d.get('size', 0) or 0), int(d.get('weight', 400) or 400) > 500])
            self.add(a, 'document', 'Page 1 content', seen or b, st, full='\r'.join(t) + '\r', hasValue=False, focus=f, enabled=True, aid='Body'); return
        if r == 'panel' and self.office and a.get_action_iface() and n: # a list box of LibreOffice in its tool bar. It tells its name, and nothing of what stands in it
            bar = a.get_parent().get_name() == 'Formula Tool Bar' if not label(a) else False; self.bars += bar
            if not off: self.add(a, 'combo', ('Name Box' if self.bars == 1 else 'Formula Bar') if bar else label(a), seen, st, expand=True, hasValue=True, state='closed', aid='letters')
            return
        if role and not off:
            name = label(a); k = {}
            if role == 'edit':
                many = st.contains(S.MULTI_LINE); k = dict(full='' if r == 'password text' else whole(a), hasValue=True, readonly=not st.contains(S.EDITABLE), password=r == 'password text')
                if many: role = 'document'
                if many and not name: name = 'Text editor'
                elif not many and not st.contains(S.EDITABLE) and not st.contains(S.FOCUSABLE): role = 'text'
            elif role == 'spinner': k = dict(full=whole(a), hasValue=True)
            elif role == 'slider':
                v = a.get_value_iface(); k = dict(full=f'{Atspi.Value.get_current_value(v):g}' if v else '', hasValue=True)
            elif role == 'combo':
                e = next((c for c in (a.get_child_at_index(i) for i in range(min(n, 4))) if c and c.get_role_name() in ('text', 'entry')), None)
                k = dict(full=whole(e) if e else clean(a.get_name()), hasValue=True, expand=True, state='open' if st.contains(S.EXPANDED) else 'closed', focus=st.contains(S.FOCUSED) or bool(e and e.get_state_set().contains(S.FOCUSED)), readonly=not e)
                if not e:
                    n2 = [x for x in (a.get_relation_set() or []) if x.get_relation_type() == Atspi.RelationType.LABELLED_BY]
                    if n2: name = clean(n2[0].get_target(0).get_name())
            elif r in ('menu',) or (r == 'menu item' and n): k = dict(expand=True, state='open' if any(c and c.get_state_set().contains(S.SHOWING) and (box(c) or [0, 0, 0, 0])[2] > 1 for c in (a.get_child_at_index(i) for i in range(min(n, 3)))) else 'closed')
            elif r in ('check menu item', 'radio menu item'): k = dict(press=True, toggle=True, state='on' if st.contains(S.CHECKED) else 'off')
            elif role == 'menuitem': k = dict(press=True, **(dict(toggle=True, state='on' if st.contains(S.CHECKED) else 'off') if st.contains(S.CHECKABLE) else {}))
            elif role == 'checkbox' and inside == 'tool bar': role = 'button'; k = dict(press=True, toggle=True, state='on' if st.contains(S.CHECKED) else 'off') # a tool that stays down; Windows calls it a button
            elif role in ('checkbox',): k = dict(press=True, toggle=True, state='mixed' if st.contains(S.INDETERMINATE) else 'on' if st.contains(S.CHECKED) else 'off')
            elif r == 'toggle button': k = dict(press=True, toggle=True, state='on' if st.contains(S.CHECKED) or st.contains(S.PRESSED) else 'off')
            elif role in ('radio', 'tab', 'item', 'treeitem'): k = dict(press=True, select=True, state='selected' if st.contains(S.SELECTED) or st.contains(S.CHECKED) else '')
            elif role in ('button', 'link', 'header'): k = dict(press=True)
            elif role == 'text': name = name or clean(whole(a, 400))
            if (role in ('text', 'image', 'tabs', 'status', 'menubar', 'toolbar', 'list', 'tree') and not name) or b[2] < 2: pass
            else: self.add(a, role, name, seen, st, **k)
            if role in ('button', 'edit', 'text', 'checkbox', 'radio', 'spinner', 'document', 'link', 'slider') or r == 'icon': return
            if role == 'combo': n = 0 if not st.contains(S.EXPANDED) else n
            if role == 'menuitem' and k.get('state') == 'closed': return # nothing of it is on show, and asking every line of it takes time
        elif role and off and r not in ('page tab', 'menu', 'menu item', 'page tab list', 'tool bar'): return
        elif r in ('filler', 'canvas', 'drawing area', 'panel') and not n and seen and not off and b[2] * b[3] > 40000 and st.contains(S.FOCUSABLE): self.add(a, 'pane', '', self.area or list(clip), st)['id'] += 100_000_000; self.add(a, 'custom', 'Canvas', seen, st) # the sheet of a drawing program, which has no name of its own
        if r == 'menu': clip = [0, 0, 10000, 10000] # what a menu shows lies outside its bar, and often outside the window
        if r in ('filler', 'panel') and n and seen and not off and st.contains(S.FOCUSABLE): self.area = seen # where a sheet is scrolled about
        self.deep(a, n, clip, depth, inside if r in ('panel', 'filler') else r, b); self.dy = was

    def deep(self, a, n, clip, depth, r, b=None):
        if depth > 40: return
        for i in range(min(n, 250)):
            c = a.get_child_at_index(i)
            if c: self.walk(c, clip, depth + 1, r, b)


def app(pid):
    a = apps.get(pid)
    try:
        if a and a.get_process_id() == pid and a.get_child_count() >= 0: return a
    except Exception: pass
    d = Atspi.get_desktop(0)
    for i in range(d.get_child_count()):
        a = d.get_child_at_index(i)
        try:
            if a and a.get_process_id() == pid: apps[pid] = a; return a
        except Exception: pass
    return None


def again(m):
    """One control of the last reading as it is now, by the same rules; nothing when it is gone, or called or built differently now. So does the real helper (`refetch` in eyes.rs) before a step."""
    s = came.get(m['one'])
    if not s: return None
    at, role, name = s
    if at[0] is None:
        c = at[1].get_accessible_at(at[2], at[3]); st = c.get_state_set(); return dict(id=m['one'], full=whole(c, 400), state='selected' if st.contains(S.SELECTED) or st.contains(S.FOCUSED) else '', focus=st.contains(S.FOCUSED), cell=True)
    a, clip, depth, inside, over, dy, bars, office, area = at; q = Window(m['pid'], [0, 0, 0, 0]); q.dy = dy; q.bars = bars; q.office = office; q.area = area; q.walk(a, clip, depth, inside, over)
    c = next((c for c in q.out if c['id'] == m['one']), None); return c if c and c['role'] == role and c['name'] == name else None


def cursor(m):
    """The cell of the last sheet that has the cursor now. The real helper asks Windows for the one thing with the cursor (`focused` in eyes.rs) and lists no window for it; here it is looked for from its last place outwards."""
    if not grid: return None
    t, was = grid['t'], here.get(grid['path'], (0, 0)); lines, cols = grid['edges']
    for r, k in sorted(((r, k) for r in grid['rows'] for k in grid['cols']), key=lambda p: abs(p[0] - was[0]) + abs(p[1] - was[1])):
        c = t.get_accessible_at(r, k); s = c and c.get_state_set()
        if s and s.contains(S.FOCUSED):
            here[grid['path']] = (r, k); q = Window(m['pid'], [0, 0, 0, 0]); n, z = '', k + 1
            while z: z, x = divmod(z - 1, 26); n = chr(65 + x) + n
            n = f'{n}{r + 1}'; i = q.add(c, 'item', n, q.cut([cols[k][0], lines[r][1], cols[k][2], lines[r][3]], grid['area']), s, full=whole(c, 400), hasValue=True, readonly=True, select=True, press=True, state='selected', aid=n, focus=True); i['id'] = 690_000_000 + r * 1000 + k; came[i['id']] = ((None, t, r, k), 'item', n); return i
    return None


def read(m):
    came.clear(); grid.clear()
    a = app(m['pid']); x, y, w, h = m['rect']; q = Window(m['pid'], m['rect'])
    if not a: return dict(ctls=[], found=False)
    if m.get('deep'): q.looks = []
    listen(); told.update(moved); moved.discard(a.app.bus_name if a.app else ''); moved.discard('')
    q.office = 'office' in (a.get_name() or '').lower()
    tops = [t for t in (a.get_child_at_index(i) for i in range(min(60, a.get_child_count()))) if t]; frame = None; pops = []
    for t in tops:
        st = t.get_state_set(); r = t.get_role_name()
        if not st.contains(S.SHOWING): continue
        b = box(t) or [0, 0, 0, 0]
        if r in ('window', 'popup menu', 'menu', 'tool tip') and b[2] > 4: pops.append((t, b)); continue
        near = abs(b[0] - x) < 12 and abs(b[1] - y) < 45 and abs(b[2] - w) < 24 and abs(b[3] - h) < 60; score = (3 if t.get_name() == m['title'] else 0) + (2 if near else 0) + (1 if st.contains(S.ACTIVE) else 0)
        if score > 1 and (not frame or score > frame[0]): frame = (score, t, b)
    screen = [0, 0, 10000, 10000]
    if frame: q.walk(frame[1], q.cut([x, y, w, h], screen) if h > 0 else screen)
    if q.page and q.pages: q.add(frame[1], 'text', f'Slide {q.page} of {q.pages}', [x, y + h - 24, 70, 22], frame[1].get_state_set(), aid='')['id'] += 200_000_000 # the bar below shows it, and does not tell it
    n = len(q.out)
    for t, b in pops: q.walk(t, b, 1)
    return dict(ctls=q.out, found=bool(frame), pops=len(q.out) - n, **({'letters': q.letters} if q.letters else {}), **({'looks': q.looks} if q.looks else {}), **({'cell': q.cell} if q.cell else {}))


for line in sys.stdin:
    try: m = json.loads(line)
    except ValueError: continue
    t = time.time(); r = {}
    for _ in range(2):
        try: r = dict(ok=again(m) if 'one' in m else cursor(m) if 'cursor' in m else still(m) if 'still' in m else read(m)); break
        except Exception as e: r = dict(err=type(e).__name__); time.sleep(0.02)  # a control went away while it was read: once more
    r['n'] = m.get('n'); r['ms'] = round((time.time() - t) * 1000); sys.stdout.write(json.dumps(r) + '\n'); sys.stdout.flush()
