"""TESTS ONLY. The owner's own hand in LibreOffice, past Jarvis: runs the lines of the test itself with `d` as the document and prints what they set as `out`. Arguments as for office-uno.py, then window, program, lines."""
import importlib.util, os, sys
spec = importlib.util.spec_from_file_location('office_uno', os.path.join(os.path.dirname(__file__), '../stage/office-uno.py')); u = importlib.util.module_from_spec(spec); spec.loader.exec_module(u)
x = u.see(sys.argv[5], int(sys.argv[4])); env = {'u': u, 'x': x, 'd': x.doc, 'out': ''}; exec(sys.argv[6], env); print(env['out'])
