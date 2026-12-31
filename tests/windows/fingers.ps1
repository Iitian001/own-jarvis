<# Can Paint be painted in by several fingers at the same time? There is one mouse, but Windows lets a program play up to ten fingers.
   Close Paint, then:  powershell -ExecutionPolicy Bypass -File tests\windows\fingers.ps1
   It takes about a minute. Leave mouse and keyboard alone meanwhile; Esc stops it. It opens a Paint of its own, draws only there, saves nothing in it
   and asks nothing from the internet. At the end it prints a few lines without anything private, and keeps one picture of that Paint window in the temporary folder. #>
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing, UIAutomationClient, UIAutomationTypes
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System; using System.Drawing; using System.Runtime.InteropServices; using System.Text; using System.Threading; using System.Collections.Generic;
public static class Fingers {
  [StructLayout(LayoutKind.Sequential)] struct PT { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] public struct RC { public int left, top, right, bottom; }
  [StructLayout(LayoutKind.Sequential)] struct POINTER { public uint type, id, frame, flags; public IntPtr device, window; public PT at, himetric, raw, himetricRaw; public uint time, history; public int data; public uint keys; public ulong counter; public uint button; }
  [StructLayout(LayoutKind.Sequential)] struct TOUCH { public POINTER p; public uint flags, mask; public RC contact, contactRaw; public uint orientation, pressure; }
  [DllImport("user32", SetLastError = true)] static extern bool InitializeTouchInjection(uint most, uint feedback);
  [DllImport("user32", SetLastError = true)] static extern bool InjectTouchInput(uint n, [In] TOUCH[] t);
  [DllImport("user32")] static extern bool SetCursorPos(int x, int y);
  [DllImport("user32")] static extern void mouse_event(uint f, int x, int y, uint d, UIntPtr e);
  [DllImport("user32")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
  [DllImport("user32")] static extern short GetAsyncKeyState(int k);
  [DllImport("user32")] static extern IntPtr GetForegroundWindow();
  [DllImport("user32")] static extern bool SetForegroundWindow(IntPtr w);
  [DllImport("user32")] static extern bool ShowWindow(IntPtr w, int c);
  [DllImport("user32")] public static extern bool GetWindowRect(IntPtr w, out RC r);
  [DllImport("user32")] static extern bool IsWindowVisible(IntPtr w);
  [DllImport("user32", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr w, StringBuilder s, int n);
  delegate bool Each(IntPtr w, IntPtr l); [DllImport("user32")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32")] static extern bool SetProcessDpiAwarenessContext(IntPtr c);
  [DllImport("user32")] static extern IntPtr SetThreadDpiAwarenessContext(IntPtr c);
  public static IntPtr Paint; public static int LastError;
  /** Real points of the screen, whatever size Windows shows things at. */
  public static void Exact() { try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch { } try { SetThreadDpiAwarenessContext(new IntPtr(-4)); } catch { } }
  public static List<IntPtr> Paints() { var l = new List<IntPtr>(); EnumWindows((w, x) => { var s = new StringBuilder(64); GetClassName(w, s, 64); if (s.ToString() == "MSPaintApp" && IsWindowVisible(w)) l.Add(w); return true; }, IntPtr.Zero); return l; }
  public static void Front() { ShowWindow(Paint, 3); SetForegroundWindow(Paint); Thread.Sleep(1200); }
  /** Before every step: Paint is still in front and nobody pressed Esc. */
  static void Safe() { if ((GetAsyncKeyState(27) & 0x8001) != 0) throw new Exception("stopped with Esc"); if (GetForegroundWindow() != Paint) throw new Exception("Paint is no longer in front, so nothing more was drawn"); }
  public static bool Begin() { bool ok = InitializeTouchInjection(10, 3); LastError = ok ? 0 : Marshal.GetLastWin32Error(); return ok; }
  static bool Send(int[][] at, uint flags) {
    var t = new TOUCH[at.Length]; for (int i = 0; i < at.Length; i++) { t[i].p.type = 2; t[i].p.id = (uint)i; t[i].p.flags = flags; t[i].p.at.x = at[i][0]; t[i].p.at.y = at[i][1]; t[i].mask = 7; t[i].orientation = 90; t[i].pressure = 32000; t[i].contact.left = at[i][0] - 2; t[i].contact.right = at[i][0] + 2; t[i].contact.top = at[i][1] - 2; t[i].contact.bottom = at[i][1] + 2; }
    bool ok = InjectTouchInput((uint)t.Length, t); if (!ok) LastError = Marshal.GetLastWin32Error(); return ok;
  }
  static int[][] Between(int[][] l, double f) { var a = new int[l.Length][]; for (int i = 0; i < l.Length; i++) a[i] = new int[] { (int)Math.Round(l[i][0] + (l[i][2] - l[i][0]) * f), (int)Math.Round(l[i][1] + (l[i][3] - l[i][1]) * f) }; return a; }
  /** All these lines (x, y, to x, to y) at the same time, a finger for each. */
  public static bool Touch(int[][] l, int steps, int ms) {
    Safe(); if (!Send(Between(l, 0), 0x10006)) return false; bool ok = true; try { for (int k = 1; k <= steps && ok; k++) { Thread.Sleep(ms); Safe(); ok = Send(Between(l, (double)k / steps), 0x20006); } } finally { Thread.Sleep(ms); Send(Between(l, 1), 0x40000); } return ok;
  }
  /** The same lines one after the other with the mouse. */
  public static void Mouse(int[][] l, int steps, int ms) {
    foreach (var q in l) { Safe(); var one = new int[][] { q }; var a = Between(one, 0)[0]; SetCursorPos(a[0], a[1]); Thread.Sleep(ms); mouse_event(2, 0, 0, 0, UIntPtr.Zero); try { for (int k = 1; k <= steps; k++) { Thread.Sleep(ms); a = Between(one, (double)k / steps)[0]; SetCursorPos(a[0], a[1]); mouse_event(1, 0, 0, 0, UIntPtr.Zero); } Thread.Sleep(ms); } finally { mouse_event(4, 0, 0, 0, UIntPtr.Zero); } Thread.Sleep(ms); }
  }
  public static void Click(int x, int y) { Safe(); SetCursorPos(x, y); Thread.Sleep(60); mouse_event(2, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(40); mouse_event(4, 0, 0, 0, UIntPtr.Zero); Thread.Sleep(250); }
  public static void Undo(int n) { for (int i = 0; i < n; i++) { Safe(); keybd_event(17, 0, 0, UIntPtr.Zero); keybd_event(90, 0, 0, UIntPtr.Zero); keybd_event(90, 0, 2, UIntPtr.Zero); keybd_event(17, 0, 2, UIntPtr.Zero); Thread.Sleep(45); } Thread.Sleep(250); }
  /** How far the white of the sheet goes to the right and down from this point. */
  public static int[] White(int x, int y, int right, int bottom) { using (var b = Shot(x, y, right - x, bottom - y)) { int u = 0, v = 0; while (u < b.Width && b.GetPixel(u, 0).GetBrightness() > .99) u++; while (v < b.Height && b.GetPixel(0, v).GetBrightness() > .99) v++; return new int[] { x + u, y + v }; } }
  public static Bitmap Shot(int x, int y, int w, int h) { var b = new Bitmap(w, h); using (var g = Graphics.FromImage(b)) g.CopyFromScreen(x, y, 0, 0, new Size(w, h)); return b; }
  static bool Other(Color a, Color b) { return Math.Abs(a.R - b.R) + Math.Abs(a.G - b.G) + Math.Abs(a.B - b.B) > 90; }
  /** How many of these lines are on the screen now and were not before. */
  public static int Drawn(Bitmap was, Bitmap now, int x, int y, int[][] l) {
    int n = 0; foreach (var q in l) { int hit = 0; for (int k = 1; k < 20; k++) { int px = q[0] + (q[2] - q[0]) * k / 20 - x, py = q[1] + (q[3] - q[1]) * k / 20 - y; bool yes = false; for (int v = -5; v <= 5 && !yes; v++) for (int u = -5; u <= 5 && !yes; u++) { int a = px + u, b = py + v; if (a >= 0 && b >= 0 && a < was.Width && b < was.Height && Other(was.GetPixel(a, b), now.GetPixel(a, b))) yes = true; } if (yes) hit++; } if (hit >= 14) n++; } return n;
  }
}
'@
$out = New-Object System.Collections.Generic.List[string]
function Say([string]$s) { $out.Add($s); Write-Host $s }
$paints = [Fingers]::Paints(); if ($paints.Count) { Write-Host 'Paint is open. Save your picture, close Paint and start this once more. Nothing was done.'; exit 2 }
[Fingers]::Exact()
Say "Windows $([Environment]::OSVersion.Version)"
try { Start-Process mspaint } catch { Say 'There is no Paint on this computer.'; exit 1 }; $end = (Get-Date).AddSeconds(30); while (![Fingers]::Paints().Count -and (Get-Date) -lt $end) { Start-Sleep -Milliseconds 200 }
$l = [Fingers]::Paints(); if (!$l.Count) { Say 'Paint did not open.'; exit 1 }
[Fingers]::Paint = $l[0]; Start-Sleep 2; [Fingers]::Front()
$A = [System.Windows.Automation.AutomationElement]; $root = $A::FromHandle($l[0])
try { $v = (Get-Process -Id $root.Current.ProcessId).MainModule.FileVersionInfo.ProductVersion; Say "Paint $v" } catch { Say 'Paint: version not told' }
$all = [System.Windows.Automation.TreeScope]::Descendants
function Sheet {
  $e = $root.FindFirst($all, (New-Object System.Windows.Automation.PropertyCondition($A::AutomationIdProperty, 'image')))
  if (!$e) { $e = $root.FindAll($all, [System.Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.Name -match 'canvas$' } | Select-Object -Last 1 }
  # The older Paint does not name its sheet: it lies in the upper left corner of the grey pane, 5 points from its edge.
  if (!$e) { $e = $root.FindAll($all, [System.Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.ClassName -like 'Afx:*' } | Sort-Object { $_.Current.BoundingRectangle.Width * $_.Current.BoundingRectangle.Height } | Select-Object -Last 1 }
  if ($e) { $e.Current.BoundingRectangle }
}
$code = 0
try {
  $s = Sheet; if (!$s) { throw 'I cannot find the sheet of this Paint.' }
  $w = New-Object Fingers+RC; [void][Fingers]::GetWindowRect($l[0], [ref]$w)
  $x0 = [int][Math]::Max($s.Left, $w.left) + 40; $y0 = [int][Math]::Max($s.Top, $w.top) + 40; $x1 = [int][Math]::Min($s.Right, $w.right) - 60; $y1 = [int][Math]::Min($s.Bottom, $w.bottom - 90) - 40; $e = [Fingers]::White($x0, $y0, $x1, $y1); $x1 = [Math]::Min($x1, $e[0] - 20); $y1 = [Math]::Min($y1, $e[1] - 20); $wide = $x1 - $x0; $high = $y1 - $y0
  Say "Sheet: $wide x $high points can be used"; if ($wide -lt 300 -or $high -lt 200) { throw 'The sheet is too small on this screen.' }
  if (![Fingers]::Begin()) { throw "Windows does not let a program play fingers here (error $([Fingers]::LastError))." }
  # Lines that lie well apart, in `cols` columns.
  function Lines([int]$n, [int]$cols = 1) { $rows = [Math]::Ceiling($n / $cols); $r = New-Object 'int[][]' $n; for ($i = 0; $i -lt $n; $i++) { $c = $i % $cols; $k = [Math]::Floor($i / $cols); $y = [int]($y0 + $high * ($k + .5) / $rows); $a = [int]($x0 + $wide * $c / $cols); $r[$i] = [int[]]@($a, $y, [int]($a + $wide / $cols * .7), $y) }; , $r }
  function Boxes([int]$n) { $cols = [Math]::Min($n, 5); $rows = [Math]::Ceiling($n / $cols); $r = New-Object 'int[][]' $n; for ($i = 0; $i -lt $n; $i++) { $c = $i % $cols; $k = [Math]::Floor($i / $cols); $a = [int]($x0 + $wide * $c / $cols); $b = [int]($y0 + $high * $k / $rows); $r[$i] = [int[]]@($a, $b, [int]($a + $wide / $cols * .6), [int]($b + $high / $rows * .6)) }; , $r }
  function Look { Start-Sleep -Milliseconds 700; [Fingers]::Shot($x0 - 30, $y0 - 30, $wide + 60, $high + 60) }
  function Try-It([string]$name, [int[][]]$lines, [scriptblock]$draw, [int[][]]$check) {
    if (!$check) { $check = $lines }; $was = Look; $t = [Diagnostics.Stopwatch]::StartNew(); $r = & $draw; $ms = $t.ElapsedMilliseconds; $now = Look; $n = [Fingers]::Drawn($was, $now, $x0 - 30, $y0 - 30, $check); $q = Sheet; $moved = if ($q -and ([Math]::Abs($q.Left - $s.Left) + [Math]::Abs($q.Top - $s.Top) + [Math]::Abs($q.Width - $s.Width) -gt 6)) { ', and the sheet was moved or zoomed' } else { '' }
    $no = if ($r -eq $false) { ", Windows refused (error $([Fingers]::LastError))" } else { '' }; Say ("{0}: {1} of {2} drawn in {3} ms{4}{5}" -f $name, $n, $check.Count, $ms, $moved, $no); [Fingers]::Undo([Math]::Min(50, $lines.Count + 2)); if ($moved) { throw 'Several fingers move the sheet instead of drawing. The rest was left out.' }; $n
  }
  $m = Lines 1; $mouse1 = Try-It 'Mouse, 1 line' $m { [Fingers]::Mouse($m, 12, 8) }
  $f = Lines 1; $one = Try-It '1 finger' $f { [Fingers]::Touch($f, 12, 8) }
  foreach ($n in 2, 5, 10) { $f = Lines $n; [void](Try-It "$n fingers together" $f { [Fingers]::Touch($f, 12, 8) }) }
  $m = Lines 10; [void](Try-It 'Mouse, the same 10 lines one by one' $m { [Fingers]::Mouse($m, 12, 8) })
  # The same 40 lines both ways.
  $m = Lines 40 2; [void](Try-It 'Speed: 40 lines, mouse' $m { [Fingers]::Mouse($m, 4, 4) })
  [void](Try-It 'Speed: 40 lines, 4 times 10 fingers' $m { $ok = $true; for ($i = 0; $i -lt 40; $i += 10) { $ok = [Fingers]::Touch([int[][]]$m[$i..($i + 9)], 4, 4) -and $ok; Start-Sleep -Milliseconds 20 }; $ok })
  # Boxes, the way Jarvis paints most of a picture.
  $tool = $root.FindAll($all, [System.Windows.Automation.Condition]::TrueCondition) | Where-Object { $_.Current.Name -eq 'Rectangle' -and $_.Current.BoundingRectangle.Width -gt 4 } | Select-Object -First 1
  if ($tool) {
    $b = $tool.Current.BoundingRectangle; [Fingers]::Click([int]($b.Left + $b.Width / 2), [int]($b.Top + $b.Height / 2))
    foreach ($n in 1, 2, 10) { $d = Boxes $n; $top = New-Object 'int[][]' $n; for ($i = 0; $i -lt $n; $i++) { $q = $d[$i]; $top[$i] = [int[]]@($q[0], $q[1], $q[2], $q[1]) }
      if ($n -eq 1) { [void](Try-It 'Mouse, 1 box' $d { [Fingers]::Mouse($d, 12, 8) } $top) }; [void](Try-It "$n finger(s), boxes" $d { [Fingers]::Touch($d, 12, 8) } $top) }
  } else { Say 'Boxes: left out, the button "Rectangle" was not found (another language, or folded away)' }
} catch { Say "Ended early: $($_.Exception.Message)"; $code = 1 }
try { $w = New-Object Fingers+RC; [void][Fingers]::GetWindowRect($l[0], [ref]$w); $p = Join-Path ([IO.Path]::GetTempPath()) 'jarvis-fingers.png'; $pic = [Fingers]::Shot($w.left, $w.top, $w.right - $w.left, $w.bottom - $w.top); $pic.Save($p); Write-Host "Picture of the Paint window: $p" } catch { }
Write-Host "`nPlease copy the lines above. You can close Paint without saving."
exit $code
