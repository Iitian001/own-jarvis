# Test app: a small native GTK window standing in for "some desktop program with no web page behind it".
import gi, sys, time; gi.require_version('Gtk','3.0')
from gi.repository import Gtk
w=Gtk.Window(title='Demo Notes'); w.set_default_size(640,620); w.move(60,60); log=open(sys.argv[1],'a',buffering=1)
def L(*a): log.write(f"{time.time()*1000:.1f} "+' '.join(map(str,a))+'\n')
b=Gtk.Box(orientation=1,spacing=6,margin=12); w.add(b)
e=Gtk.Entry(); e.get_accessible().set_name('Title'); e.connect('changed',lambda x:L('title',x.get_text())); b.pack_start(e,0,0,0)
sw=Gtk.ScrolledWindow(); t=Gtk.TextView(); t.get_accessible().set_name('Body'); t.get_buffer().connect('changed',lambda x:L('body',len(x.get_text(x.get_start_iter(),x.get_end_iter(),True)))); sw.add(t); b.pack_start(sw,1,1,0)
h=Gtk.Box(spacing=6); b.pack_start(h,0,0,0); s=Gtk.Label(label='Ready')
for n in ('Save','Send','Delete'):
  x=Gtk.Button(label=n); x.connect('clicked',lambda _,n=n:(L('clicked',n),s.set_text(n+' pressed'))); h.pack_start(x,0,0,0)
c=Gtk.CheckButton(label='Pin note'); c.connect('toggled',lambda x:L('pin',x.get_active())); h.pack_start(c,0,0,0); b.pack_start(s,0,0,0)
sl=Gtk.ScrolledWindow(); sl.set_min_content_height(180); lb=Gtk.ListBox(); sl.add(lb); b.pack_start(sl,1,1,0)
for i in range(60): lb.add(Gtk.Label(label=f'Note {i+1}',xalign=0))
sl.get_vadjustment().connect('value-changed',lambda a:L('scroll',int(a.get_value())))
w.connect('destroy',Gtk.main_quit); w.show_all(); L('up'); Gtk.main()
