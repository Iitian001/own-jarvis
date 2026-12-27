#!/usr/bin/env python3
"""TESTS AND FILMS ONLY. The judge's own eyes for a presentation on the stage: what stands in the deck itself, read straight from LibreOffice, not from Jarvis or its stand-in (office-uno.py).
The names of the screen reader come too late or not at all for words that no key wrote. Argument: name of the pipe. For each line (the number of the window in front) one line of JSON."""
import json, sys
import uno

def kind(h):
    t = h.ShapeType.rsplit('.', 1)[-1]
    return {'TitleTextShape': 'Title', 'SubtitleShape': 'Subtitle', 'OutlinerShape': 'Content', 'TableShape': 'Table', 'GraphicObjectShape': 'Picture'}.get(t, 'TextBox' if hasattr(h, 'String') else t)
def words(h):
    if h.ShapeType.endswith('TableShape'): m = h.Model; return '\n'.join(' '.join(m.getCellByPosition(c, r).getString() for c in range(m.Columns.Count)) for r in range(m.Rows.Count))
    return '' if getattr(h, 'IsEmptyPresentationObject', False) else getattr(h, 'String', '')
def ground(p): b = p.Background or p.MasterPage.Background; return f'{b.FillColor & 0xFFFFFF:06x}' if b is not None and b.FillStyle.value == 'SOLID' else 'ffffff'

def look(front):
    here = uno.getComponentContext(); c = here.ServiceManager.createInstanceWithContext('com.sun.star.bridge.UnoUrlResolver', here).resolve(f'uno:pipe,name={sys.argv[1]};urp;StarOffice.ComponentContext')
    e = c.ServiceManager.createInstanceWithContext('com.sun.star.frame.Desktop', c).Components.createEnumeration(); found = None
    while e.hasMoreElements():
        d = e.nextElement()
        if not hasattr(d, 'supportsService') or not d.supportsService('com.sun.star.presentation.PresentationDocument'): continue
        s = d.Presentation.Controller if d.Presentation.isRunning() else None
        if s is not None: found = (d.DrawPages.getByIndex(s.CurrentSlideIndex), True, d); break
        if d.CurrentController.Frame.ContainerWindow.getWindowHandle(uno.ByteSequence(b''), 6).WindowHandle & 0xFFFFFFFF == front & 0xFFFFFFFF: found = (d.CurrentController.CurrentPage, False, d)
    if not found: return None
    p, show, d = found; l = [p.getByIndex(i) for i in range(p.Count)]
    return {'at': p.Number, 'of': d.DrawPages.Count, 'show': show, 'ground': ground(p), 'items': [{'name': f'{kind(h)} {i + 1}', 'text': words(h)} for i, h in enumerate(l)], 'grounds': [ground(d.DrawPages.getByIndex(i)) for i in range(d.DrawPages.Count)]}

for line in sys.stdin:
    try: r = look(int(line))
    except Exception as e: r = {'error': str(e)[:200]}
    print(json.dumps(r), flush=True)
