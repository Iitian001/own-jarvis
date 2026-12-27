#!/usr/bin/env python3
"""STAND-IN, TESTS AND FILMS ONLY. LibreOffice on the stage answers the same named operations, in the same words, as the office part of server/tools/os/host.ps1 does for Microsoft Office on the laptop.
So everything above it (server/office) is really used on the stage. What it cannot show: how Excel, Word and PowerPoint themselves behave and how fast they are.
It reads one JSON request per line and answers with one line. It reaches LibreOffice through a named pipe of this computer; nothing listens on the network.
Arguments: name of the pipe, the pretend home folder as it really is, and as Windows writes it."""
import hashlib, json, os, re, sys, time
import uno
from com.sun.star.awt import Rectangle, Size, Point
from com.sun.star.beans import PropertyValue
from com.sun.star.table import BorderLine2, CellRangeAddress, TableSortField

PIPE, REAL, WIN = sys.argv[1], sys.argv[2], sys.argv[3]
MOST = 200000

class Stop(Exception):
    def __init__(self, code, say): super().__init__(say); self.code = code; self.say = say

kept, last_id = [], 0
ctx = None

def pv(n, v): p = PropertyValue(); p.Name = n; p.Value = v; return p

def desktop():
    global ctx
    try:
        if ctx is None:
            here = uno.getComponentContext(); ctx = here.ServiceManager.createInstanceWithContext('com.sun.star.bridge.UnoUrlResolver', here).resolve(f'uno:pipe,name={PIPE};urp;StarOffice.ComponentContext')
        return ctx.ServiceManager.createInstanceWithContext('com.sun.star.frame.Desktop', ctx)
    except Exception:
        ctx = None; raise Stop('closed', 'That program does not answer.')

KIND = {'excel': 'com.sun.star.sheet.SpreadsheetDocument', 'word': 'com.sun.star.text.TextDocument', 'powerpoint': 'com.sun.star.presentation.PresentationDocument'}

class See: pass

def see(which, hwnd):
    e = desktop().Components.createEnumeration()
    while e.hasMoreElements():
        d = e.nextElement()
        try:
            c = d.CurrentController; l = [c] # while a show runs, the window of the slides is another one of the same presentation
            try: e2 = d.getControllers()
            except Exception: e2 = None
            while e2 is not None and e2.hasMoreElements(): l.append(e2.nextElement())
            c = next((q for q in l if q.Frame.ContainerWindow.getWindowHandle(uno.ByteSequence(b''), 6).WindowHandle & 0xFFFFFFFF == hwnd & 0xFFFFFFFF), None)
        except Exception: continue
        if c is None: continue
        if not d.supportsService(KIND[which]): break
        x = See(); x.doc, x.ctl, x.which, x.hwnd, x.name = d, c, which, hwnd, d.RuntimeUID; return x
    raise Stop('other', 'That window belongs to another program.')

# ---- what comes from outside is checked again
def num(v, lo, hi):
    if type(v) is not int: raise Stop('cannot', 'That is not a whole number.')
    if not lo <= v <= hi: raise Stop('cannot', 'That number is out of range.')
    return v
def text(v, most):
    if type(v) is not str: raise Stop('cannot', 'That is not a text.')
    if len(v) > most: raise Stop('cannot', 'That text is too long.')
    return re.sub(r'[\x00-\x08\x0b-\x1f\x7f]', '', v.replace('\r\n', '\n').replace('\r', '\n'))
def word(v, l):
    if v not in l: raise Stop('cannot', 'That is not one of my operations.')
    return v

FOOT = re.compile(r'^\s*((grand|sub|net)[\s-]*)?(total|sum|average|avg|mean|largest|highest|biggest|max(imum)?|smallest|lowest|min(imum)?|count|kul|jod|yog)\b', re.I)
FOOTF = re.compile(r'^=\s*(SUM|SUBTOTAL|AVERAGE|MAX|MIN|COUNT|COUNTA)\(', re.I)
def digits(x): return type(x) is str and re.match(r"^[\s'₹$€£+-]*(rs\.?\s*)?\d[\d.,\s]*%?\s*$", x, re.I) is not None
def col(c):
    s = ''
    while c: s = chr(65 + (c - 1) % 26) + s; c = (c - 1) // 26
    return s
def at(r, c): return f'{col(c)}{r}'
def seal(v): return hashlib.sha256(repr(v).encode()).hexdigest()

def cells(s, r1, c1, r2, c2): return s.getCellRangeByPosition(c1 - 1, r1 - 1, c2 - 1, r2 - 1)
def cell1(s, r, c): return s.getCellByPosition(c - 1, r - 1)
def values(r): return [[None if x == '' else x for x in row] for row in r.getDataArray()] # numbers are float, texts str
def formulas(r): return r.getFormulaArray()

def blocks(v, most):
    R, C = len(v), len(v[0]); seen, o = set(), []
    for r in range(R):
        for c in range(C):
            if v[r][c] is None or (r, c) in seen: continue
            t = b = r; l = g = c; more = True
            while more:
                more = False
                for i in range(max(0, t - 1), min(R - 1, b + 1) + 1):
                    for k in range(max(0, l - 1), min(C - 1, g + 1) + 1):
                        if v[i][k] is None or (t <= i <= b and l <= k <= g): continue
                        t, b, l, g, more = min(t, i), max(b, i), min(l, k), max(g, k), True
            seen.update((i, k) for i in range(t, b + 1) for k in range(l, g + 1)); o.append((t, l, b, g))
            if len(o) >= most: return o
    return o

def cut(x): return re.sub(r'\s+', ' ', str(x)).strip()[:80]
def table(v, f, k):
    t, l, b, g = k; h = t; filled = lambda r: sum(v[r][c] is not None for c in range(l, g + 1))
    if g > l:
        while h < b and filled(h) == 1 and type(v[h][l]) is str: h += 1
    head = b > h and filled(h) > 0 and all(v[h][c] is None or (type(v[h][c]) is str and not digits(v[h][c])) for c in range(l, g + 1))
    fr = h + 1 if head else h; to = b; feet = []
    while to > fr:
        name = next((v[to][c] for c in range(l, g + 1) if type(v[to][c]) is str), None); foot = name is not None and FOOT.match(name) or any(FOOTF.match(f[to][c]) for c in range(l, g + 1))
        if not foot: break
        feet.insert(0, {'r': to, 'name': cut(name or ''), 'full': [c for c in range(l, g + 1) if v[to][c] is not None]}); to -= 1
    cols = []
    for c in range(l, g + 1):
        x = [v[r][c] for r in range(fr, to + 1)]; n = sum(type(q) is float for q in x); d = sum(digits(q) for q in x); m = sum(q is None for q in x); s = len(x) - n - d - m
        cols.append({'c': c, 'name': cut(v[h][c]) if head and v[h][c] is not None else '', 'kind': 'number' if n and not s and not d else 'text' if not n and not d and s else 'empty' if not n and not s and not d else 'mixed', 'loose': d, 'gaps': m})
    return {'top': t, 'head': h if head else -1, 'from': fr, 'to': to, 'end': b, 'left': l, 'right': g, 'cols': cols, 'feet': feet}

def figures(v): # of one column: numbers, how many look like numbers but are text, how many hold an error
    x = [r[0] for r in v]; return [q for q in x if type(q) is float], sum(digits(q) for q in x)

# ---- Excel
def sheet(x):
    s = x.ctl.ActiveSheet
    if s.isProtected(): raise Stop('cannot', 'This sheet is protected.')
    return s
def area(o, most):
    a = o.get('area')
    if type(a) is not list or len(a) != 4: raise Stop('cannot', 'That is not a block of cells.')
    r1, c1 = num(a[0], 1, 1048576), num(a[1], 1, 16384); r2, c2 = num(a[2], r1, 1048576), num(a[3], c1, 16384)
    if (r2 - r1 + 1) * (c2 - c1 + 1) > most: raise Stop('cannot', 'That is too much at once.')
    return r1, c1, r2, c2

def shown(d, fmt): return d.NumberFormats.getByKey(fmt)
def xl_facts(x):
    s = x.ctl.ActiveSheet; u = s.createCursor(); u.gotoEndOfUsedArea(False); er, ec = u.RangeAddress.EndRow + 1, u.RangeAddress.EndColumn + 1; tables = []; big = er * ec > MOST
    if not big:
        r = cells(s, 1, 1, er, ec); v, f = values(r), formulas(r)
        for k in blocks(v, 12):
            t = table(v, f, k)
            for n in ('top', 'head', 'from', 'to', 'end', 'left', 'right'): t[n] += 1
            for e in t['feet']: e['r'] += 1; e['full'] = [c + 1 for c in e['full']]
            for c in t['cols']:
                c['c'] += 1
                if c['kind'] == 'number':
                    q = shown(x.doc, cells(s, t['from'], c['c'], t['to'], c['c']).NumberFormat); c['format'] = q.FormatString
                    if q.Type & 6: c['kind'] = 'date'
            tables.append(t)
    sel = None
    try:
        a = x.doc.CurrentSelection.RangeAddress; sel = [a.StartRow + 1, a.StartColumn + 1, a.StartRow + 1, a.StartColumn + 1, a.EndRow + 1, a.EndColumn + 1]
    except Exception: pass
    return {'app': 'excel', 'open': True, 'name': x.doc.Title, 'path': x.doc.URL, 'saved': not x.doc.isModified(), 'filed': bool(x.doc.URL), 'locked': s.isProtected(), 'readonly': x.doc.isReadonly(), 'sheet': s.Name, 'pages': list(x.doc.Sheets.ElementNames), 'cell': sel, 'used': [1, 1, er, ec], 'big': big, 'filtered': False, 'charts': s.Charts.Count, 'tables': tables}

def change(x, name, f, state, listed=True, back=None): # one step in LibreOffice's own list, which is also the way back; `state` tells whether the owner changed it since
    global last_id
    m = x.doc.UndoManager; n = len(m.AllUndoActionTitles); before = state()
    if listed: m.enterUndoContext(name)
    try: r = f() or {}
    except Exception:
        if listed: m.leaveUndoContext()
        if len(m.AllUndoActionTitles) > n: m.undo()
        raise
    if listed: m.leaveUndoContext()
    last_id += 1; kept.append({'id': last_id, 'doc': x.name, 'state': state, 'before': before, 'after': state(), 'n': len(m.AllUndoActionTitles), 'back': back}); del kept[:-60]; r['undo'] = last_id; return r

def xl_sort(x, o):
    s = sheet(x); r1, c1, r2, c2 = area(o, MOST); by = num(o.get('by'), c1, c2); down = o.get('down') is True; r = cells(s, r1, c1, r2, c2)
    if r.IsMerged: raise Stop('cannot', 'There are merged cells in this table, so Excel cannot sort it.')
    old = sorted(map(repr, values(r)))
    def go():
        f = TableSortField(); f.Field = by - c1; f.IsAscending = not down; f.IsCaseSensitive = False
        r.sort((pv('SortFields', uno.Any('[]com.sun.star.table.TableSortField', (f,))), pv('ContainsHeader', False), pv('IsSortColumns', False), pv('BindFormatsToContent', True)))
        now = values(r)
        if sorted(map(repr, now)) != old: raise Stop('check', 'After sorting, some rows did not hold together.')
        n = [q[by - c1] for q in now if type(q[by - c1]) is float]
        if n != sorted(n, reverse=down): raise Stop('check', 'After sorting, the rows were not in order.')
        return {'rows': r2 - r1 + 1}
    return change(x, 'Sort', go, lambda: seal(formulas(r)))

FN = {'sum': ('SUM', sum), 'average': ('AVERAGE', lambda v: sum(v) / len(v)), 'max': ('MAX', max), 'min': ('MIN', min), 'count': ('COUNT', len)}
def plain(v): # text goes in as text
    if v is None or v == '': return ''
    if type(v) is bool: return 'TRUE' if v else 'FALSE'
    if type(v) in (int, float): return float(v)
    return text(v, 2000)
def put(cell, v):
    if type(v) is float: cell.setValue(v)
    else: cell.setString(v)
def xl_sum(x, o):
    s = sheet(x); name, fn = FN[word(o.get('fn'), FN)]; c, f, row = num(o.get('col'), 1, 16384), num(o.get('from'), 1, 1048576), num(o.get('row'), 1, 1048576); t = num(o.get('to'), f, 1048576)
    if f <= row <= t: raise Stop('cannot', 'A total cannot stand inside its own numbers.')
    n, loose = figures(values(cells(s, f, c, t, c)))
    if loose: raise Stop('cannot', f'{loose} of those cells hold a number as text, and Excel would leave them out.')
    if not n: raise Stop('cannot', 'There are no numbers in that column.')
    cell = cell1(s, row, c); all = [cell]; label = o.get('label')
    if label is not None: lc = num(o.get('labelCol'), 1, 16384); label = plain(label); all.append(cell1(s, row, lc))
    if any(q.getFormula() for q in all): raise Stop('full', f'There is something in {at(row, c)} already.')
    def go():
        if label: put(all[1], label)
        cell.setFormula(f'={name}({col(c)}{f}:{col(c)}{t})'); cell.NumberFormat = cells(s, f, c, f, c).NumberFormat if name != 'COUNT' else 0
        if o.get('strong') is True:
            for q in all: q.CharWeight = 150.0
        if cell.getError() or abs(cell.getValue() - fn(n)) > 1e-9 * max(1, abs(fn(n))): raise Stop('check', 'Excel shows another result than I worked out.')
        return {'at': at(row, c), 'value': cell.getValue(), 'text': cell.getString().strip()}
    return change(x, 'Total', go, lambda: seal([q.getFormula() for q in all]))

KINDS = {'column': ('Bar', False), 'bar': ('Bar', True), 'line': ('Line', None), 'pie': ('Pie', None)}
def xl_chart(x, o):
    s = sheet(x); kind, flat = KINDS[word(o.get('kind'), KINDS)]; f = num(o.get('from'), 1, 1048576); t = num(o.get('to'), f, 1048576); cols = o.get('values'); head = num(o.get('head'), 0, 1048576)
    if type(cols) is not list or not 1 <= len(cols) <= 12: raise Stop('cannot', 'That is not a set of columns to draw.')
    for c in cols:
        if not figures(values(cells(s, f, num(c, 1, 16384), t, c)))[0]: raise Stop('cannot', 'There are no numbers to draw.')
    title = text(o.get('title'), 120).replace('\n', ' ').lstrip("=+-@ '"); corner = cell1(s, num(o.get('top'), 1, 1048576), num(o.get('right'), 1, 16380) + 2).Position; left, top, w, h = corner.X, corner.Y, 14800, 8900
    page = s.DrawPage; i = 0
    while i < page.Count:
        q = page.getByIndex(i); p, z = q.Position, q.Size; i += 1
        if p.X < left + w and p.X + z.Width > left and p.Y < top + h and p.Y + z.Height > top: top = p.Y + z.Height + 400; i = 0
    names = set(s.Charts.ElementNames); i = 1
    while f'Jarvis chart {i}' in names: i += 1
    name = f'Jarvis chart {i}'; l = ([num(o['labels'], 1, 16384)] if o.get('labels') is not None else []) + cols; a = tuple(cells(s, head or f, c, t, c).RangeAddress for c in l)
    if head and head != f - 1: raise Stop('cannot', 'The names do not stand right above the numbers.')
    def go():
        s.Charts.addNewByName(name, Rectangle(left, top, w, h), a, bool(head), 'labels' in o); ch = s.Charts.getByName(name).EmbeddedObject; ch.lockControllers()
        try:
            d = ch.createInstance(f'com.sun.star.chart.{kind}Diagram'); ch.setDiagram(d)
            if flat is not None: d.Vertical = flat
            if title: ch.HasMainTitle = True; ch.Title.String = title
            ch.HasLegend = len(cols) > 1 or kind == 'Pie'
        finally: ch.unlockControllers()
        data = ch.Data.Data
        for k, c in enumerate(cols):
            if abs(sum(r[k] for r in data if r[k] == r[k]) - sum(figures(values(cells(s, f, c, t, c)))[0])) > 1e-6: raise Stop('check', 'The chart shows other numbers than the table.')
        return {'name': name, 'title': title}
    return change(x, 'Chart', go, lambda: seal(s.Charts.hasByName(name) and s.Charts.getByName(name).EmbeddedObject.Title.String), listed=False) # LibreOffice writes a new chart into its list by itself, and not inside a step of ours

def xl_read(x, o):
    c = cell1(x.ctl.ActiveSheet, num(o.get('r'), 1, 1048576), num(o.get('c'), 1, 16384)); v = values(cells(x.ctl.ActiveSheet, o['r'], o['c'], o['r'], o['c']))[0][0]; return {'text': c.String.strip(), 'value': v}

def undo(x, o):
    i = num(o.get('id'), 1, 2 ** 31); k = next((q for q in kept if q['id'] == i and q['doc'] == x.name), None)
    if not k: raise Stop('changed', 'I no longer know how it was before.')
    if k['state']() != k['after']: raise Stop('changed', 'That was changed since.')
    m = x.doc.UndoManager
    if len(m.AllUndoActionTitles) != k['n']: raise Stop('changed', 'Something else was done there since.')
    k['back']() if k['back'] else m.undo()
    kept.remove(k)
    if k['state']() != k['before']: raise Stop('check', 'It is not as it was before.')
    return {'undone': i}

def looks(r): return seal((r.CharWeight, r.CharColor, r.CellBackColor, r.NumberFormat, r.CharHeight))
def area_state(s, a): r = cells(s, *a); return lambda: seal((formulas(r), looks(r), [looks(cells(s, a[0], c, a[2], c)) for c in range(a[1], min(a[3], a[1] + 40) + 1)]))
def wide(s, a):
    for c in range(a[1], min(a[3], a[1] + 60) + 1):
        q = s.Columns.getByIndex(c - 1); w = q.Width; q.OptimalWidth = True
        if q.Width < w: q.Width = w
def grid_of(o, most_r, most_c):
    l = o.get('rows')
    if type(l) is not list or not 1 <= len(l) <= most_r or type(l[0]) is not list or not 1 <= len(l[0]) <= most_c: raise Stop('cannot', 'That is not a table I can write.')
    if any(type(q) is not list or len(q) != len(l[0]) for q in l): raise Stop('cannot', 'The rows are not of one length.')
    return l
def xl_put(x, o):
    s = sheet(x); l = [[plain(v) for v in q] for q in grid_of(o, 500, 40)]; r, c = num(o.get('r'), 1, 1048000), num(o.get('c'), 1, 16000); a = (r, c, r + len(l) - 1, c + len(l[0]) - 1); t = cells(s, *a)
    if o.get('over') is not True and any(q != '' for row in formulas(t) for q in row): raise Stop('full', 'There is something in those cells already.')
    def go():
        t.setDataArray(tuple(tuple(q) for q in l)) # texts stay texts here
        if [[q for q in row] for row in t.getDataArray()] != l: raise Stop('check', 'The cells show something else than I wrote.')
        if o.get('head') is True: cells(s, r, c, r, a[3]).CharWeight = 150.0
        if len(l) > 1: wide(s, a)
        return {'rows': len(l), 'at': f'{at(r, c)}:{at(a[2], a[3])}', 'text': cell1(s, r, c).String.strip()}
    old = formulas(t); st = area_state(s, a)
    def back(): # LibreOffice takes back a single cell written this way only in its list, not in the sheet; Excel does it by the script itself
        x.doc.UndoManager.undo()
        if formulas(t) != old:
            m = x.doc.UndoManager; m.lock()
            try: t.setFormulaArray(old)
            finally: m.unlock()
    return change(x, 'Write', go, st, back=back)
def num_of(v):
    if type(v) not in (int, float) or v != v or abs(v) == float('inf'): raise Stop('cannot', 'That is not a number.')
    return float(v)
MAKE = {'percent': '={a}*{n}/100', 'with': '={a}*(100+{n})/100', 'less': '={a}*(100-{n})/100', 'add': '={a}+{n}', 'subtract': '={a}-{n}', 'multiply': '={a}*{n}', 'divide': '={a}/{n}', 'share': '={a}/SUM({r})'}
def xl_column(x, o):
    s = sheet(x); f = num(o.get('from'), 2, 1048576); t, c, of = num(o.get('to'), f, 1048576), num(o.get('col'), 1, 16384), num(o.get('of'), 1, 16384); form = MAKE[word(o.get('make'), MAKE)]; by = other = None
    if o.get('by') is not None: by = num_of(o['by']); 
    elif o.get('with') is not None: other = num(o['with'], 1, 16384)
    elif o['make'] != 'share': raise Stop('cannot', 'I need a second number.')
    if c in (of, other): raise Stop('cannot', 'A column cannot be worked out from itself.')
    if by is not None and by < 0: raise Stop('cannot', 'I only work with a number above zero there.')
    a = (f - 1, c, t, c)
    if any(q[0] != '' for q in formulas(cells(s, *a))): raise Stop('full', 'There is something in the column beside the table already.')
    if len(figures(values(cells(s, f, of, t, of)))[0]) != t - f + 1: raise Stop('cannot', 'Not every cell in that column is a number.')
    def go():
        r = cells(s, f, c, t, c); r.setFormulaArray(tuple((form.format(a=at(i, of), n=(f'{by:.15g}' if by is not None else at(i, other) if other else ''), r=f'${col(of)}${f}:${col(of)}${t}'),) for i in range(f, t + 1))); h, side = cell1(s, f - 1, c), cell1(s, f - 1, of); put(h, plain(text(o.get('name'), 60))); h.CharWeight, h.CharColor, h.CellBackColor = side.CharWeight, side.CharColor, side.CellBackColor
        r.NumberFormat = x.doc.NumberFormats.queryKey('0.0%', LOC, False) if o['make'] == 'share' and x.doc.NumberFormats.queryKey('0.0%', LOC, False) >= 0 else cell1(s, f, of).NumberFormat
        v = figures(values(r))[0]
        if len(v) != t - f + 1 or any(cell1(s, i, c).getError() for i in range(f, t + 1)): raise Stop('check', 'Not every row could be worked out.')
        wide(s, a); return {'at': f'{at(f - 1, c)}:{at(t, c)}', 'sum': sum(v), 'first': cell1(s, f, c).String.strip()}
    return change(x, 'Column', go, area_state(s, a))
from com.sun.star.lang import Locale
LOC = Locale('en', 'US', '')
FORMAT = {'rupees': '[>=10000000]"₹"##\\,##\\,##\\,##0.00;[>=100000]"₹"##\\,##\\,##0.00;"₹"##,##0.00', 'dollars': '[$$-409]#,##0.00', 'euros': '#,##0.00 "€"', 'pounds': '"£"#,##0.00', 'number': '#,##0.00', 'whole': '#,##0', 'percent': '0.0%', 'date': 'DD-MMM-YYYY', 'plain': 'General'}
def xl_dress(x, o):
    s = sheet(x); a = area(o, 100000); r = cells(s, *a); keys = ('bold', 'italic', 'underline', 'size', 'colour', 'fill', 'format', 'align', 'fit', 'wrap')
    if not any(o.get(k) is not None for k in keys): raise Stop('cannot', 'I do not know which looks you mean.')
    def go():
        dress(r, {k: v for k, v in o.items() if k in ('bold', 'italic', 'underline', 'size', 'colour')})
        if o.get('fill') is not None: r.CellBackColor = rgb(o['fill'])
        if o.get('format') is not None:
            f = FORMAT[word(o['format'], FORMAT)]; k = x.doc.NumberFormats.queryKey(f, LOC, False); r.NumberFormat = k if k >= 0 else x.doc.NumberFormats.addNew(f, LOC)
        if o.get('align') is not None: r.HoriJustify = uno.Enum('com.sun.star.table.CellHoriJustify', {'left': 'LEFT', 'centre': 'CENTER', 'right': 'RIGHT'}[word(o['align'], ('left', 'centre', 'right'))])
        if o.get('wrap') is not None: r.IsTextWrapped = o['wrap'] is True
        if o.get('fit') is True or o.get('format') or o.get('size'): wide(s, a)
        if o.get('bold') is not None and (r.CharWeight == 150.0) != (o['bold'] is True) or o.get('fill') and r.CellBackColor != rgb(o['fill']): raise Stop('check', 'The cells do not look as they should.')
        return {'at': f'{at(a[0], a[1])}:{at(a[2], a[3])}', 'first': cell1(s, a[2], a[3]).String.strip()}
    return change(x, 'Looks', go, area_state(s, a))
SIGN = {'over': ('GREATER', lambda a, b: a > b), 'under': ('LESS', lambda a, b: a < b), 'atleast': ('GREATER_EQUAL', lambda a, b: a >= b), 'atmost': ('LESS_EQUAL', lambda a, b: a <= b), 'is': ('EQUAL', lambda a, b: a == b), 'not': ('NOT_EQUAL', lambda a, b: a != b)}
def test_of(o):
    sign, f = SIGN[word(o.get('test'), SIGN)]; v = o.get('value')
    if type(v) is str:
        if o['test'] not in ('is', 'not'): raise Stop('cannot', 'That needs a number.')
        v = text(v, 100); return sign, v, lambda q: f(str(q or '').strip().lower(), v.lower())
    v = num_of(v); return sign, v, lambda q: f(q, v) if type(q) is float else o['test'] == 'not'
def database(x, s, a):
    n = '__jarvis'; d = x.doc.DatabaseRanges; u = s.UnnamedDatabaseRanges; b = cells(s, *a).RangeAddress
    if not u.hasByTable(s.RangeAddress.Sheet): pass
    u.setByTable(b); return u.getByTable(s.RangeAddress.Sheet)
def hidden(s, a): return [not s.Rows.getByIndex(i - 1).IsVisible for i in range(a[0], a[2] + 1)]
def xl_filter(x, o):
    from com.sun.star.sheet import TableFilterField2
    s = sheet(x); a = area(o, MOST); by = num(o.get('by'), a[1], a[3]); sign, v, hit = test_of(o)
    if a[2] <= a[0]: raise Stop('cannot', 'There are no rows to filter.')
    if any(hidden(s, a)): raise Stop('cannot', 'There is a filter on this table already. Say show all rows first.')
    def go():
        r = cells(s, *a); d = r.createFilterDescriptor(True); f = TableFilterField2(); f.Field = by - a[1]; f.Operator = uno.getConstantByName('com.sun.star.sheet.FilterOperator2.' + sign); f.IsNumeric = type(v) is float; f.NumericValue = v if type(v) is float else 0.0; f.StringValue = v if type(v) is str else ''; d.setFilterFields2((f,)); d.ContainsHeader = True; r.filter(d)
        want = [hit(q[0]) for q in values(cells(s, a[0] + 1, by, a[2], by))]
        if [not h for h in hidden(s, a)[1:]] != want: raise Stop('check', 'The filter shows other rows than it should.')
        return {'rows': sum(want), 'of': len(want)}
    return change(x, 'Filter', go, lambda: seal(hidden(s, a)))
def xl_showall(x, o):
    s = sheet(x); u = s.createCursor(); u.gotoEndOfUsedArea(False); n = u.RangeAddress.EndRow; r = cells(s, 1, 1, n + 1, 1).Rows
    if not any(hidden(s, (1, 1, n + 1, 1))): raise Stop('cannot', 'No row is hidden by a filter.')
    r.IsVisible = True; return {'shown': True}
def xl_freeze(x, o):
    n = num(o.get('row'), 0, 200); c = x.ctl; state = lambda: seal((c.hasFrozenPanes(), c.SplitRow)); old = (c.hasFrozenPanes(), c.SplitRow, c.SplitColumn)
    def back(): c.freezeAtPosition(old[2], old[1]) if old[0] else c.freezeAtPosition(0, 0)
    def go():
        c.freezeAtPosition(0, n)
        if c.hasFrozenPanes() != (n > 0): raise Stop('check', 'The line does not stay in place.')
    return change(x, 'Freeze', go, state, listed=False, back=back)
def xl_rule(x, o):
    s = sheet(x); a = area(o, MOST); sign, v, hit = test_of(o); r = cells(s, *a); fill, ink = rgb(o.get('fill')), rgb(o.get('colour'))
    def go():
        styles = x.doc.StyleFamilies.getByName('CellStyles'); name = f'Jarvis {fill:06x} {ink:06x}'
        if not styles.hasByName(name): q = x.doc.createInstance('com.sun.star.style.CellStyle'); styles.insertByName(name, q); q.CellBackColor = fill; q.CharColor = ink
        f = r.ConditionalFormat; n = f.Count; f.addNew((pv('Operator', uno.Enum('com.sun.star.sheet.ConditionOperator', sign)), pv('Formula1', f'{v:.15g}' if type(v) is float else '"' + v.replace('"', '""') + '"'), pv('StyleName', name))); r.ConditionalFormat = f
        if r.ConditionalFormat.Count != n + 1: raise Stop('check', 'Excel did not take the rule.')
        return {'hits': sum(hit(q[0]) for q in values(cells(s, a[0], a[1], a[2], a[1])))}
    return change(x, 'Colours', go, lambda: seal(r.ConditionalFormat.Count))
def xl_page(x, o):
    l = x.doc.Sheets; name = o.get('name')
    if name is not None:
        name = text(name, 31)
        if re.search(r"[\\/?*\[\]:']", name) or not name.strip(): raise Stop('cannot', 'A sheet cannot have that name.')
        if l.hasByName(name): raise Stop('exists', 'There is a sheet with that name already.')
    else: name = next(f'Sheet{i}' for i in range(1, 999) if not l.hasByName(f'Sheet{i}'))
    def go():
        l.insertNewByName(name, l.Count); x.ctl.setActiveSheet(l.getByName(name)); return {'name': name}
    return change(x, 'Sheet', go, lambda: seal(l.ElementNames))
def xl_tell(x, o):
    s = x.ctl.ActiveSheet; fn = word(o.get('fn'), FN); f = num(o.get('from'), 1, 1048576); t, c = num(o.get('to'), f, 1048576), num(o.get('col'), 1, 16384); v = values(cells(s, f, c, t, c)); n, loose = figures(v)
    if fn == 'count': return {'value': float(sum(q[0] is not None for q in v)), 'who': ''}
    if not n: raise Stop('cannot', 'There are no numbers in that column.')
    if loose: raise Stop('cannot', f'{loose} of those cells hold no real number, so I do not count them silently.')
    r = FN[fn][1](n); who = ''
    if fn in ('max', 'min') and o.get('labels') is not None: who = cell1(s, f + next(i for i, q in enumerate(v) if q[0] == r), num(o['labels'], 1, 16384)).String.strip()
    return {'value': r, 'who': who}
def xl_grid(x, o):
    a = area(o, 400); s = x.ctl.ActiveSheet; return {'rows': [[cell1(s, r, c).String.strip()[:300] for c in range(a[1], a[3] + 1)] for r in range(a[0], a[2] + 1)]}
def xl_picture(x, o):
    s = sheet(x)
    if not s.Charts.Count: raise Stop('cannot', 'There is no chart on this sheet.')
    c = s.Charts.getByIndex(s.Charts.Count - 1); h = next(q for q in (s.DrawPage.getByIndex(i) for i in range(s.DrawPage.Count)) if q.supportsService('com.sun.star.drawing.OLE2Shape') and q.PersistName == c.PersistName) if hasattr(c, 'PersistName') else s.DrawPage.getByIndex(s.DrawPage.Count - 1)
    p = f'jarvis-chart-{os.urandom(8).hex()}.png'; f = ctx.ServiceManager.createInstanceWithContext('com.sun.star.drawing.GraphicExportFilter', ctx); f.setSourceDocument(h); f.filter((pv('URL', uno.systemPathToFileUrl(f'{REAL}/{p}')), pv('MediaType', 'image/png'), pv('FilterData', uno.Any('[]com.sun.star.beans.PropertyValue', (pv('PixelWidth', 1400), pv('PixelHeight', 842))))))
    e = c.EmbeddedObject; return {'path': f'{WIN}\\{p}', 'title': e.Title.String if e.HasMainTitle else ''}

# ---- Word
def paragraphs(d):
    e = d.Text.createEnumeration(); l = []
    while e.hasMoreElements(): l.append(e.nextElement())
    return l
def whole(d): return '\n'.join(p.String if p.supportsService('com.sun.star.text.Paragraph') else '\t' for p in paragraphs(d))
def at_end(d):
    try: c = d.Text.createTextCursorByRange(d.CurrentController.ViewCursor.End); c.gotoEnd(True); return c.String == ''
    except Exception: return False # inside a table or a frame
def wd_facts(x):
    d = x.doc; t = whole(d); l = paragraphs(d); s = d.CurrentController.Selection
    return {'app': 'word', 'open': True, 'name': d.Title, 'path': d.URL, 'filed': bool(d.URL), 'saved': not d.isModified(), 'readonly': d.isReadonly(), 'locked': False, 'size': len(t), 'paragraphs': len(l), 'tables': d.TextTables.Count, 'first': t.split('\n')[0][:200].strip(), 'tail': t[-2000:], 'whole': len(t) <= 2000, 'selected': len(s.getByIndex(0).String) if s.supportsService('com.sun.star.text.TextRanges') else 0, 'atEnd': at_end(d)}
def rgb(v):
    v = text(v, 7)
    if not re.fullmatch('#[0-9a-fA-F]{6}', v): raise Stop('cannot', 'That is not a colour.')
    return int(v[1:], 16)
def dress(r, o):
    if 'bold' in o: r.CharWeight = 150.0 if o['bold'] is True else 100.0
    if 'italic' in o: r.CharPosture = uno.Enum('com.sun.star.awt.FontSlant', 'ITALIC' if o['italic'] is True else 'NONE')
    if 'underline' in o: r.CharUnderline = 1 if o['underline'] is True else 0
    if 'size' in o: r.CharHeight = float(num(o['size'], 6, 200))
    if 'colour' in o: r.CharColor = rgb(o['colour'])
    if 'align' in o: r.ParaAdjust = uno.Enum('com.sun.star.style.ParagraphAdjust', word(o['align'], {'left': 'LEFT', 'centre': 'CENTER', 'right': 'RIGHT'}) and {'left': 'LEFT', 'centre': 'CENTER', 'right': 'RIGHT'}[o['align']])
PARA = {'plain': None, 'title': 'Title', 'subtitle': 'Subtitle', 'heading': 'Heading 1', 'heading2': 'Heading 2', 'bullet': None, 'number': None}
def look(d): return seal([(q.String, q.CharWeight, q.CharHeight, q.CharColor) for p in paragraphs(d) if p.supportsService('com.sun.star.text.Paragraph') for q in portions(p)])
def portions(p):
    e = p.createEnumeration(); l = []
    while e.hasMoreElements(): l.append(e.nextElement())
    return l
def wd_write(x, o):
    d = x.doc; l = o.get('lines')
    if type(l) is not list or not 1 <= len(l) <= 200: raise Stop('cannot', 'That is not a text I can write.')
    l = [(text(q.get('text'), 20000), word(q.get('style'), PARA), q) for q in l]
    def go():
        t = d.Text; was = len(whole(d)); fresh = not paragraphs(d)[-1].String.strip(); on = o.get('on') is True; want = ''
        for i, (s, style, q) in enumerate(l):
            c = t.createTextCursorByRange(t.End)
            if not (i == 0 and (fresh or on)): t.insertControlCharacter(c, 0, False); want += '\n'; c = t.createTextCursorByRange(t.End)
            begin = t.createTextCursorByRange(t.End.Start); t.insertString(t.End, s, False); want += s; c = t.createTextCursorByRange(t.End); c.goLeft(len(s), True)
            if not (i == 0 and on):
                c.setAllPropertiesToDefault()
                if PARA[style] or i or c.ParaStyleName in ('Title', 'Subtitle') or c.ParaStyleName.startswith('Heading') or c.NumberingStyleName: c.ParaStyleName = PARA[style] or 'Standard'; c.NumberingStyleName = {'bullet': 'List 1', 'number': 'Numbering 123'}.get(style, '')
                elif style in ('bullet', 'number'): c.NumberingStyleName = {'bullet': 'List 1', 'number': 'Numbering 123'}[style]
                dress(c, q)
        if whole(d)[was:] != want: raise Stop('check', 'The letter does not hold what I wrote.')
        v = d.CurrentController.ViewCursor; v.gotoEnd(False); return {'size': len(want)}
    return change(x, 'Write', go, lambda: look(d))
def wd_slip(x, o):
    d = x.doc; s, back, take, was, bold = text(o.get('text'), 400), num(o.get('back'), 0, 2000), num(o.get('take'), 0, 60), text(o.get('was'), 60), o.get('bold') is True
    if '\n' in s or '\t' in s: raise Stop('cannot', 'That does not fit into a sentence.')
    def go():
        t = d.Text; old = whole(d); at = len(old) - back; c = t.createTextCursorByRange(t.End); c.goLeft(back, False)
        if take > back or old[max(0, at - len(was)):at] != was: raise Stop('changed', 'The letter is not what it was a moment ago.')
        if take: c.goRight(take, True); c.String = ''
        t.insertString(c, s, False); c.goLeft(len(s.lstrip()), False); c.goRight(len(s.strip()), True); c.CharWeight = 150.0 if bold else 100.0
        now = whole(d)
        if now != old[:at] + s + old[at + take:] or c.String != s.strip(): raise Stop('check', 'It does not stand where it should.')
        return {'around': now[max(0, at - 40):at + len(s) + 40]}
    return change(x, 'Insert', go, lambda: look(d))

def find(x, phrase, most=500):
    phrase = text(phrase, 200); f = x.doc.createSearchDescriptor()
    if not phrase.strip() or '\n' in phrase or '\t' in phrase: raise Stop('cannot', 'I cannot look for that.')
    f.SearchString = phrase; f.SearchCaseSensitive = False; f.SearchRegularExpression = False; f.SearchWords = re.fullmatch(r'\w+', phrase) is not None; r = x.doc.findAll(f); return [r.getByIndex(i) for i in range(min(r.Count, most))]
def wd_seek(x, o): return {'n': len(find(x, o.get('phrase')))}
def wd_dress(x, o):
    d = x.doc; what = word(o.get('what'), ('title', 'last', 'all', 'phrase', 'chosen')); keys = ('bold', 'italic', 'underline', 'size', 'bigger', 'colour', 'align')
    if not any(o.get(k) is not None for k in keys): raise Stop('cannot', 'I do not know which looks you mean.')
    if what == 'phrase':
        l = find(x, o.get('phrase'), 100)
        if not l: raise Stop('cannot', 'I do not find these words in the letter.')
    elif what == 'all': c = d.Text.createTextCursor(); c.gotoStart(False); c.gotoEnd(True); l = [c]
    elif what == 'chosen':
        l = [d.CurrentController.Selection.getByIndex(0)]
        if not l[0].String: raise Stop('cannot', 'Nothing is marked in the letter.')
    else:
        l = [p for p in paragraphs(d) if p.supportsService('com.sun.star.text.Paragraph') and p.String.strip()]
        if not l: raise Stop('cannot', 'There is no text in this document.')
        l = [l[0] if what == 'title' else l[-1]]
    def go():
        for r in l:
            dress(r, {k: v for k, v in o.items() if k in keys and k != 'bigger'})
            if o.get('bigger') is not None: r.CharHeight = max(6, min(200, round((r.CharHeight or 12) * (1.4 if o['bigger'] is True else 0.75))))
        return {'n': len(l), 'size': l[0].CharHeight}
    return change(x, 'Looks', go, lambda: look(d))
def wd_swap(x, o):
    d = x.doc; put_in = text(o.get('put'), 400); l = find(x, o.get('find')); n = num(o.get('n'), 1, 500)
    if '\n' in put_in or '\t' in put_in: raise Stop('cannot', 'That does not fit into a sentence.')
    if len(l) != n: raise Stop('changed', 'The letter is not what it was a moment ago.')
    def go():
        size = len(whole(d))
        for r in l: r.String = put_in
        if len(whole(d)) != size + n * (len(put_in) - len(o['find'])): raise Stop('check', 'The letter is not as long as it should be now.')
        return {'n': n}
    return change(x, 'Replace', go, lambda: look(d))
def wd_table(x, o):
    d = x.doc; l = [[text(q, 300).replace('\n', ' ') for q in row] for row in grid_of(o, 60, 12)]
    def go():
        t = d.Text; n = d.TextTables.Count
        if paragraphs(d)[-1].String.strip(): t.insertControlCharacter(t.End, 0, False)
        q = d.createInstance('com.sun.star.text.TextTable'); q.initialize(len(l), len(l[0])); t.insertTextContent(t.End, q, False); q.setDataArray(tuple(map(tuple, l)))
        if o.get('head') is True: q.getCellRangeByPosition(0, 0, len(l[0]) - 1, 0).CharWeight = 150.0
        if d.TextTables.Count != n + 1 or [list(r) for r in q.getDataArray()] != l: raise Stop('check', 'The table did not come out as it should.')
        d.CurrentController.ViewCursor.gotoEnd(False); return {'rows': len(l)}
    return change(x, 'Table', go, lambda: seal((look(d), [q.getDataArray() for q in (d.TextTables.getByIndex(i) for i in range(d.TextTables.Count))])))

# ---- PowerPoint
TITLE, OUT, SUB = 'com.sun.star.presentation.TitleTextShape', 'com.sun.star.presentation.OutlinerShape', 'com.sun.star.presentation.SubtitleShape'
def pp_kind(h):
    t = h.ShapeType
    return 'title' if t == TITLE else 'subtitle' if t == SUB else 'points' if t == OUT else 'table' if t.endswith('TableShape') else 'picture' if t.endswith('GraphicObjectShape') else 'chart' if t.endswith(('ChartShape', 'OLE2Shape')) else 'text' if hasattr(h, 'String') else 'other'
def pp_text(h): return '' if getattr(h, 'IsEmptyPresentationObject', False) else getattr(h, 'String', '') or ''
def shapes(p): return [p.getByIndex(i) for i in range(p.Count)]
def pp_show(x): c = x.doc.Presentation.Controller; return c if c is not None and x.doc.Presentation.isRunning() else None
def pp_at(x): c = pp_show(x); return c.CurrentSlideIndex + 1 if c else x.ctl.CurrentPage.Number
def pp_facts(x):
    d = x.doc; at_ = pp_at(x); p = d.DrawPages.getByIndex(at_ - 1)
    return {'app': 'powerpoint', 'open': True, 'name': d.Title, 'path': d.URL, 'filed': bool(d.URL), 'saved': not d.isModified(), 'readonly': d.isReadonly(), 'slides': d.DrawPages.Count, 'at': at_, 'showing': pp_show(x) is not None, 'shapes': [{'kind': pp_kind(h), 'text': pp_text(h)[:300]} for h in shapes(p)][:40]}
def pp_state(x, p): return lambda: seal([(h.ShapeType, pp_text(h), h.Position.X, h.Position.Y, h.Size.Width) for h in shapes(p)])
def pp_place(p, where): return next((h for h in shapes(p) if pp_kind(h) == where), None) or (pp_place(p, 'points') if where == 'subtitle' else None)
def pp_go(x, n): c = pp_show(x); c.gotoSlideIndex(n - 1) if c else x.ctl.setCurrentPage(x.doc.DrawPages.getByIndex(n - 1))
def pp_lines(o):
    l = o.get('lines')
    if type(l) is not list or not 1 <= len(l) <= 30: raise Stop('cannot', 'That is not a text for a slide.')
    return '\n'.join(text(q, 500).replace('\n', ' ') for q in l)
def pages(x): return lambda: seal([(p.Name, [pp_text(h) for h in shapes(p)]) for p in shapes(x.doc.DrawPages)])
def bullets(h): # words put in from outside lose the layout's own bullets in LibreOffice; PowerPoint keeps them
    e = h.createEnumeration()
    while e.hasMoreElements(): e.nextElement().NumberingLevel = 0
def pp_page(x, o):
    d = x.doc.DrawPages; at_ = d.Count if o.get('end') is True else pp_at(x); title = text(o.get('title'), 300).replace('\n', ' '); points = pp_lines(o) if o.get('lines') is not None else None; n = d.Count
    def go():
        p = d.insertNewByIndex(at_ - 1); p.Layout = 1 if points else 0 if o.get('first') is True else 19
        if title: pp_place(p, 'title').String = title
        if points: h = pp_place(p, 'points'); h.String = points; bullets(h)
        x.ctl.setCurrentPage(p)
        if d.Count != n + 1 or title and pp_place(p, 'title').String != title or points and pp_place(p, 'points').String != points: raise Stop('check', 'The new slide does not hold what I wrote.')
        return {'at': p.Number}
    return change(x, 'Slide', go, pages(x))
def pp_words(x, o):
    p = x.doc.DrawPages.getByIndex(pp_at(x) - 1); where = word(o.get('where'), ('title', 'subtitle', 'points')); t = pp_lines(o); h = pp_place(p, where)
    if h is None: raise Stop('cannot', 'This slide has no place for that.')
    was = pp_text(h)
    if was.strip():
        if o.get('add') is True: t = was.rstrip('\n') + '\n' + t
        elif o.get('over') is not True: raise Stop('full', 'Something stands there already.')
    def go():
        h.String = t
        if pp_kind(h) == 'points': bullets(h)
        if h.String != t: raise Stop('check', 'The slide does not hold what I wrote.')
    return change(x, 'Words', go, pp_state(x, p))
def pp_dress(x, o):
    p = x.doc.DrawPages.getByIndex(pp_at(x) - 1); h = pp_place(p, word(o.get('where'), ('title', 'subtitle', 'points')))
    if h is None or not pp_text(h).strip(): raise Stop('cannot', 'Nothing is written there yet.')
    keys = ('bold', 'italic', 'underline', 'size', 'colour')
    if not any(o.get(k) is not None for k in (*keys, 'bigger')): raise Stop('cannot', 'I do not know which looks you mean.')
    def go():
        dress(h, {k: v for k, v in o.items() if k in keys})
        if o.get('bigger') is not None: h.CharHeight = max(6, min(200, round(h.CharHeight * (1.4 if o['bigger'] is True else 0.75))))
        return {'size': h.CharHeight}
    return change(x, 'Looks', go, lambda: seal((h.CharWeight, h.CharPosture.value, h.CharUnderline, h.CharHeight, h.CharColor)))
def pp_room(p):
    w, h = p.Width, p.Height; t = pp_place(p, 'title'); top = t.Position.Y + t.Size.Height + 350 if t else int(h * .08)
    if top > h * .6: top = int(h * .28)
    return int(w * .08), top, int(w * .84), int(h * .94) - top
SOLID, MIDDLE, RIGHT = uno.Enum('com.sun.star.drawing.FillStyle', 'SOLID'), uno.Enum('com.sun.star.drawing.TextVerticalAdjust', 'CENTER'), uno.Enum('com.sun.star.style.ParagraphAdjust', 'RIGHT')
def accent(x): # the colour of the slides, or blue
    n = x.ctl.CurrentPage.MasterPage; b = next((h for h in shapes(n) if h.Name == 'Jarvis bar'), None); return b.FillColor if b else 0x1F4E9E
def pp_table(x, o):
    p = x.doc.DrawPages.getByIndex(pp_at(x) - 1); l = [[text(q, 300).replace('\n', ' ') for q in row] for row in grid_of(o, 25, 8)]; left, top, w, h = pp_room(p)
    def go():
        x.doc.lockControllers() # drawn once, not after every cell
        try: make()
        finally: x.doc.unlockControllers()
    def make():
        t = x.doc.createInstance('com.sun.star.drawing.TableShape'); p.add(t); t.setPosition(Point(left, top)); t.setSize(Size(w, min(h, 1050 * len(l)))); m = t.Model
        if len(l) > m.Rows.Count: m.Rows.insertByIndex(m.Rows.Count, len(l) - m.Rows.Count)
        if len(l[0]) > m.Columns.Count: m.Columns.insertByIndex(m.Columns.Count, len(l[0]) - m.Columns.Count)
        for r, row in enumerate(l):
            for c, v in enumerate(row): q = m.getCellByPosition(c, r); q.setString(v); q.CharHeight = 12.0 if len(l) > 10 else 18.0
        need = [max(5, *(min(40, len(row[c]) + 2) for row in l)) for c in range(len(l[0]))]
        for c, k in enumerate(need): m.Columns.getByIndex(c).Width = w * k // sum(need) # as wide as their words need
        dark = accent(x); line = BorderLine2(); line.Color = 0xC9D3E3; line.OuterLineWidth = 18; line.LineWidth = 18 # as PowerPoint's own table: a dark line of names, light rows
        for r, row in enumerate(l):
            m.Rows.getByIndex(r).Height = min(h, 1050 * len(l)) // len(l)
            for c, v in enumerate(row):
                q = m.getCellByPosition(c, r); q.FillStyle = SOLID; q.FillColor = dark if r == 0 else (0xEAF0F9, 0xFFFFFF)[r % 2]; q.TextVerticalAdjust = MIDDLE; q.BottomBorder = line; k = q.createTextCursor(); k.gotoEnd(True)
                if len(l) > 1 and all(re.fullmatch(r'\W{0,3}\d[\d.,]*\s?\W{0,2}', z[c]) for z in l[1:]): k.ParaAdjust = RIGHT
                k.CharColor = 0xFFFFFF if r == 0 else 0x1B2A41; k.CharWeight = 150.0 if r == 0 else 100.0 # last: LibreOffice forgets the looks of a cell when its line is moved
        for c in range(len(l[0])):
            k = m.getCellByPosition(c, 0).createTextCursor(); k.gotoEnd(True)
            if k.CharColor != 0xFFFFFF or k.CharWeight != 150.0: raise Stop('check', 'The names over the table do not look alike.')
        if m.getCellByPosition(len(l[0]) - 1, len(l) - 1).getString() != l[-1][-1]: raise Stop('check', 'The table did not come out as it should.')
    return change(x, 'Table', go, pp_state(x, p))
def pp_picture(x, o):
    v = text(o.get('path'), 260); own = REAL.replace('/', '\\') # the stage finds a file under its real name; Windows has only the one
    if v.startswith(own + '\\'): v = WIN + v[len(own):]
    if not re.fullmatch(r'[A-Za-z]:\\[^:*?"<>|/\n\t]+\.(png|jpe?g|gif|bmp)', v, re.I) or re.search(r'(^|\\)\.{1,2}(\\|$)', v) or not v.startswith(WIN + '\\'): raise Stop('cannot', 'That is not a picture I can put in.')
    f = REAL + v[len(WIN):].replace('\\', '/'); p = x.doc.DrawPages.getByIndex(pp_at(x) - 1); left, top, w, h = pp_room(p)
    if not os.path.isfile(f): raise Stop('cannot', 'I do not find that picture any more.')
    def go():
        g = ctx.ServiceManager.createInstanceWithContext('com.sun.star.graphic.GraphicProvider', ctx).queryGraphic((pv('URL', uno.systemPathToFileUrl(f)),)); s = x.doc.createInstance('com.sun.star.drawing.GraphicObjectShape'); s.Graphic = g; p.add(s); z = g.SizePixel; k = min(w / z.Width, h / z.Height); s.setSize(Size(int(z.Width * k), int(z.Height * k))); s.setPosition(Point(left + (w - int(z.Width * k)) // 2, top))
        if o.get('about') is not None: s.Description = text(o['about'], 200)
    n = p.Count # LibreOffice does not write a picture into its list of steps, so it is taken away by hand
    return change(x, 'Picture', go, lambda: seal([(h.ShapeType, pp_text(h)) for h in shapes(p)]), listed=False, back=lambda: p.remove(p.getByIndex(n)))
def pp_notes(x, o):
    p = x.doc.DrawPages.getByIndex(pp_at(x) - 1); h = next((q for q in shapes(p.NotesPage) if q.ShapeType == 'com.sun.star.presentation.NotesShape'), None); t = text(o.get('text'), 4000)
    if h is None: raise Stop('cannot', 'This slide has no place for notes.')
    was = pp_text(h); t = was.rstrip('\n') + '\n' + t if was.strip() else t
    def go():
        h.String = t
        if h.String != t: raise Stop('check', 'The notes do not hold what I wrote.')
    return change(x, 'Notes', go, lambda: seal(pp_text(h)))
PP_LOOKS = {'blue': ('#F6F9FE', '#1B2A41', '#1F4E9E'), 'green': ('#F5FAF6', '#1D3324', '#1E7B3A'), 'red': ('#FDF7F6', '#3A1B1B', '#B3261E'), 'orange': ('#FEF9F4', '#3B2A1A', '#C55A11'), 'purple': ('#F9F6FD', '#2B1F3D', '#6B3FA0'), 'dark': ('#14181F', '#F2F4F7', '#8AB4F8')}
def pp_theme(x, o): # LibreOffice has no list of theme colours as PowerPoint does: here the ground, the letters and a bar of the pattern slides are coloured, the first slide by itself, and the names over a table
    ground, ink, head = map(rgb, PP_LOOKS[word(o.get('look'), PP_LOOKS)]); d = x.doc; names = {p.MasterPage.Name for p in shapes(d.DrawPages)}; masters = [m for m in shapes(d.MasterPages) if m.Name in names]; was = []; old = accent(x)
    def put(h, **l):
        for k, v in l.items():
            o = getattr(h, k); free = k == 'CharColor' and h.getPropertyState(k).value == 'DEFAULT_VALUE'; was.append((h, k, plain(o.FillColor, o.FillStyle) if k == 'Background' and o is not None else o, free)); setattr(h, k, v) # the old ground is a living thing: a copy of it is kept
    def plain(c, how=SOLID): b = d.createInstance('com.sun.star.drawing.Background'); b.FillStyle = how; b.FillColor = c; return b
    bars = []
    def line(m, t): # under the title; the first slide has a ground of the same colour, so it is not seen there
        if t is None: return
        b = d.createInstance('com.sun.star.drawing.RectangleShape'); m.add(b); b.Name = 'Jarvis line'; b.setSize(Size(t.Size.Width, 90)); b.setPosition(Point(t.Position.X, t.Position.Y + t.Size.Height + 60)); b.LineStyle = uno.Enum('com.sun.star.drawing.LineStyle', 'NONE'); b.FillStyle = SOLID; b.FillColor = head; bars.append((m, b))
    def back():
        for h, k, v, free in reversed(was):
            if free: h.setPropertyToDefault(k)
            else: setattr(h, k, v)
        for m, b in bars: m.remove(b)
    def go():
        for m in masters:
            put(m, Background=plain(ground)); b = next((h for h in shapes(m) if h.Name == 'Jarvis bar'), None)
            s = d.StyleFamilies.getByName(m.Name)
            for n in s.ElementNames:
                if n in ('title', 'subtitle') or n.startswith('outline'): put(s.getByName(n), CharColor=head if n == 'title' else ink)
            if b is None: b = d.createInstance('com.sun.star.drawing.RectangleShape'); m.add(b); b.Name = 'Jarvis bar'; b.setSize(Size(int(m.Width * .014), m.Height)); b.setPosition(Point(0, 0)); b.LineStyle = uno.Enum('com.sun.star.drawing.LineStyle', 'NONE'); b.FillStyle = SOLID; b.FillColor = head; bars.append((m, b)); t = next((h for h in shapes(m) if h.ShapeType == TITLE), None); line(m, t)
            else:
                for h in shapes(m):
                    if h.Name in ('Jarvis bar', 'Jarvis line'): put(h, FillColor=head)
        for p in shapes(d.DrawPages):
            if p.Layout == 0:
                put(p, Background=plain(head))
                for h in shapes(p):
                    if pp_kind(h) in ('title', 'subtitle'): put(h, CharColor=ground)
            for h in shapes(p):
                if pp_kind(h) == 'table':
                    for c in range(h.Model.Columns.Count):
                        q = h.Model.getCellByPosition(c, 0)
                        if q.FillColor == old: put(q, FillColor=head)
        if any(m.Background.FillColor != ground for m in masters): raise Stop('check', 'The colours did not change.')
    return change(x, 'Colours', go, lambda: seal([(m.Background.FillColor if m.Background else None, d.StyleFamilies.getByName(m.Name).getByName('title').CharColor) for m in masters]), listed=False, back=back)
def pp_shows(x, o):
    how = word(o.get('how'), ('start', 'here', 'end', 'next', 'back', 'to')); n = x.doc.DrawPages.Count; c = pp_show(x); at_ = pp_at(x)
    if how in ('start', 'here'):
        if c: raise Stop('cannot', 'The show runs already.')
        s = x.doc.Presentation; l = shapes(x.doc.DrawPages); to = at_ if how == 'here' else next((i + 1 for i, p in enumerate(l) if p.Visible), 1); was = (s.FirstPage, s.IsShowAll, x.doc.isModified()) # LibreOffice begins at the slide in front if it is not told
        s.IsShowAll = False; s.FirstPage = l[to - 1].Name; s.start()
        for _ in range(60):
            c = pp_show(x)
            if c and c.CurrentSlideIndex == to - 1: break
            time.sleep(.03)
        s.FirstPage, s.IsShowAll = was[:2]; x.doc.setModified(was[2])
        if not c or c.CurrentSlideIndex != to - 1: raise Stop('check', f'The show runs, but slide {to} is not on it.' if c else 'The show did not start.')
        return {'at': to}
    if how == 'end':
        if not c: raise Stop('cannot', 'No show runs.')
        x.doc.Presentation.end(); return {'at': 0}
    to = num(o.get('to'), 1, 5000) if how == 'to' else at_ + (1 if how == 'next' else -1)
    if to > n: raise Stop('cannot', f'There are only {n} slides.' if how == 'to' else 'This is the last slide.')
    if to < 1: raise Stop('cannot', 'This is the first slide.')
    pp_go(x, to); return {'at': to}
def pp_twin(x, o):
    p = x.doc.DrawPages.getByIndex(pp_at(x) - 1)
    def go(): q = x.doc.duplicate(p); x.ctl.setCurrentPage(q); return {'at': q.Number}
    return change(x, 'Copy', go, pages(x))

# ---- files
FILTER = {'excel': ('.xlsx', 'Calc MS Excel 2007 XML', 'calc_pdf_Export'), 'word': ('.docx', 'MS Word 2007 XML', 'writer_pdf_Export'), 'powerpoint': ('.pptx', 'Impress MS PowerPoint 2007 XML', 'impress_pdf_Export')}
def place(v, end):
    p = text(v, 240)
    if not re.fullmatch(r'[A-Za-z]:\\[^:*?"<>|/\n\t]+', p) or re.search(r'(^|\\)\.{1,2}(\\|$)|[. ](\\|$)', p) or not p.startswith(WIN + '\\'): raise Stop('cannot', 'That is not a place I may save to.')
    if not p.lower().endswith(end): raise Stop('cannot', 'I do not write that kind of file.')
    r = REAL + p[len(WIN):].replace('\\', '/')
    if not os.path.isdir(os.path.dirname(r)): raise Stop('cannot', 'That folder is not there.')
    return r
def save(x, o):
    d = x.doc; end, kind, pdf = FILTER[x.which]
    if o.get('path') is None:
        if not d.URL: raise Stop('cannot', 'It has no name yet.')
        d.storeSelf((pv('FilterName', kind),)); return {'path': d.URL}
    as_pdf = o.get('pdf') is True; r = place(o['path'], '.pdf' if as_pdf else end)
    if os.path.exists(r) and o.get('over') is not True: raise Stop('exists', 'There is already a file with that name.')
    a = (pv('FilterName', pdf if as_pdf else kind), pv('Overwrite', True)); url = uno.systemPathToFileUrl(r); (d.storeToURL if as_pdf else d.storeAsURL)(url, a)
    if not os.path.exists(r) or not os.path.getsize(r) or (not as_pdf and d.URL != url): raise Stop('check', 'I do not find the file afterwards.')
    return {'path': o['path']}

def new(x, o):
    d = desktop().loadComponentFromURL('private:factory/' + {'excel': 'scalc', 'word': 'swriter', 'powerpoint': 'simpress'}[x.which], '_blank', 0, ()); w = d.CurrentController.Frame.ContainerWindow; w.setFocus(); w.toFront()
    x.doc, x.ctl, x.name = d, d.CurrentController, d.RuntimeUID; x.hwnd = w.getWindowHandle(uno.ByteSequence(b''), 6).WindowHandle; return {'hwnd': x.hwnd}
OPS = {'excel facts': lambda x, o: xl_facts(x), 'excel sort': xl_sort, 'excel sum': xl_sum, 'excel chart': xl_chart, 'excel new': new, 'word new': new, 'powerpoint new': new, 'excel read': xl_read, 'excel put': xl_put, 'excel column': xl_column, 'excel dress': xl_dress, 'excel filter': xl_filter, 'excel showall': xl_showall, 'excel freeze': xl_freeze, 'excel rule': xl_rule, 'excel page': xl_page, 'excel tell': xl_tell, 'excel grid': xl_grid, 'excel picture': xl_picture, 'word seek': wd_seek, 'word dress': wd_dress, 'word swap': wd_swap, 'word table': wd_table, 'powerpoint facts': lambda x, o: pp_facts(x), 'powerpoint page': pp_page, 'powerpoint words': pp_words, 'powerpoint dress': pp_dress, 'powerpoint table': pp_table, 'powerpoint picture': pp_picture, 'powerpoint notes': pp_notes, 'powerpoint theme': pp_theme, 'powerpoint show': pp_shows, 'powerpoint twin': pp_twin, 'excel save': save, 'word facts': lambda x, o: wd_facts(x), 'word write': wd_write, 'word slip': wd_slip, 'word save': save, 'powerpoint save': save}
def one(x, o):
    op = text(o.get('op'), 20)
    if op == 'undo': return undo(x, o)
    f = OPS.get(f'{x.which} {op}')
    if not f: raise Stop('cannot', 'That is not one of my operations.')
    return f(x, o)

def office(a):
    which = word(a.get('app'), KIND); ops = a.get('ops'); did = []
    if type(ops) is not list or not 1 <= len(ops) <= 40: raise ValueError('Need one to forty operations.')
    try: x = see(which, num(a.get('hwnd'), 0, 2 ** 53))
    except Stop as e: return {'did': [], 'stop': {'at': 0, 'code': e.code, 'say': e.say, 'left': False}}
    for i, o in enumerate(ops):
        try: did.append(one(x, o))
        except Stop as e: return {'did': did, 'stop': {'at': i, 'code': e.code, 'say': e.say, 'left': False}}
        except Exception as e: print('office-uno:', type(e).__name__, str(e)[:300], file=sys.stderr); return {'did': did, 'stop': {'at': i, 'code': 'cannot', 'say': str(e)[:200], 'left': False, 'raw': True}}
    return {'did': did}

if __name__ == '__main__':
    say = lambda m: (sys.stdout.write(json.dumps(m) + '\n'), sys.stdout.flush()); say({'id': 0, 'ok': True})
    for line in sys.stdin:
        if not line.strip(): continue
        q = {}
        try:
            q = json.loads(line)
            if q.get('do') == 'ping': say({'id': q['id'], 'ok': True, 'value': {'pong': True}}); continue
            if q.get('do') != 'office': raise ValueError('Unknown request')
            say({'id': q['id'], 'ok': True, 'value': office(q.get('args') or {})})
        except Exception as e: say({'id': q.get('id', -1), 'ok': False, 'error': str(e)[:300]})
