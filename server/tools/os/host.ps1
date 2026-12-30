# Jarvis helper for Windows PowerShell 5.1. It reads one JSON request per line and answers with one JSON line.
# The script is fixed. Values only ever arrive as data, never as code.
# With -Office it serves only Excel, Word and PowerPoint: a process of its own, so that a program with an open question never holds up the volume or the clock.
param([switch]$Office)
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
$utf8 = New-Object System.Text.UTF8Encoding $false
$in = New-Object System.IO.StreamReader ([Console]::OpenStandardInput()), $utf8
$out = New-Object System.IO.StreamWriter ([Console]::OpenStandardOutput()), $utf8
$out.AutoFlush = $true
function Serve($jobs, $after) {
  $out.WriteLine('{"id":0,"ok":true}')
  while ($null -ne ($line = $in.ReadLine())) {
    if (-not $line.Trim()) { continue }
    $id = -1
    try {
      $q = $line | ConvertFrom-Json; $id = $q.id
      if (-not $jobs.ContainsKey([string]$q.do)) { throw "Unknown request $($q.do)" }
      $r = & $jobs[[string]$q.do] $q.args
      $out.WriteLine((@{ id = $id; ok = $true; value = $r } | ConvertTo-Json -Depth 12 -Compress))
    } catch {
      $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }
      $out.WriteLine((@{ id = $id; ok = $false; error = $e.Message } | ConvertTo-Json -Compress))
    }
    if ($after) { & $after }
  }
}
# office-begin
# Excel, Word and PowerPoint through their own object model, so that a whole table is sorted, added up and drawn in one go while the owner watches.
# A closed list of named operations. A request holds names of ours and values; no name of a member, no script and no formula ever comes from outside.
# It only attaches to a program that runs, and only to the window the order is about. Never in this list: macros, Run, Quit, deleting files, sending, links, data connections, passwords.
# Nothing of Office is kept between two requests, or a closed Excel would live on unseen.
Add-Type -TypeDefinition @'
using System; using System.Collections.Generic; using System.Globalization; using System.Reflection; using System.Security.Cryptography; using System.Text; using System.Text.RegularExpressions;
namespace JarvisOffice {
  /// Some PowerPoints do not tell the number of their window (16.0 on the owner's laptop, 28 Dec 2026). Then the window itself is asked which presentation it shows.
  public static class Desk {
    delegate bool Each(IntPtr h, IntPtr l);
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool EnumWindows(Each e, IntPtr l);
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, Each e, IntPtr l);
    [System.Runtime.InteropServices.DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
    [System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [System.Runtime.InteropServices.DllImport("user32.dll", CharSet = System.Runtime.InteropServices.CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [System.Runtime.InteropServices.DllImport("oleacc.dll")] static extern int AccessibleObjectFromWindow(IntPtr h, uint id, ref Guid iid, [System.Runtime.InteropServices.MarshalAs(System.Runtime.InteropServices.UnmanagedType.IDispatch)] out object o);
    /// Writes one property. PowerShell 5.1 remembers how it wrote a property the last time, and once an old colour or size went back as 192.0 a later whole number failed with "Specified cast is not valid":
    /// after one "undo that" nothing could be coloured any more (found on the laptop, 29 Dec 2026). This way nothing is remembered.
    public static void Set(object o, string name, object v) {
      var p = v as System.Management.Automation.PSObject; if (p != null) v = p.BaseObject; p = o as System.Management.Automation.PSObject; if (p != null) o = p.BaseObject;
      if (o == null) throw new InvalidOperationException("Nothing is there to write to."); var t = o.GetType();
      if (!System.Runtime.InteropServices.Marshal.IsComObject(o)) { var q = t.GetProperty(name); var f = t.GetField(name); var k = q != null ? q.PropertyType : f != null ? f.FieldType : typeof(object); if (v != null && k != typeof(object) && !k.IsInstanceOfType(v)) v = Convert.ChangeType(v, k, CultureInfo.InvariantCulture); if (q == null && f != null) { f.SetValue(o, v); return; } } // the pretend Office of the tests
      t.InvokeMember(name, BindingFlags.SetProperty | BindingFlags.Public | BindingFlags.Instance, null, o, new[] { v }, CultureInfo.GetCultureInfo("en-US"));
    }
    public static string Kind(long h) { var s = new StringBuilder(100); GetClassName(new IntPtr(h), s, 100); return s.ToString(); }
    public static string Title(long h) { var s = new StringBuilder(400); GetWindowText(new IntPtr(h), s, 400); return s.ToString(); }
    /// The windows of presentations on the screen.
    public static long[] Decks() { var l = new List<long>(); EnumWindows((h, x) => { if (IsWindowVisible(h) && Kind(h.ToInt64()) == "PPTFrameClass") l.Add(h.ToInt64()); return true; }, IntPtr.Zero); return l.ToArray(); }
    /// What Office itself says about this window: its DocumentWindow in PowerPoint, its Window in Excel and Word, or nothing.
    /// Windows' own list of running programs is no help for a program that was just opened: Excel and Word enter themselves there only after they lost the focus once (seen on the laptop, 29 Dec 2026).
    public static object Of(long top) {
      object found = null; var frame = Kind(top); if (frame != "PPTFrameClass" && frame != "XLMAIN" && frame != "OpusApp") return null;
      EnumChildWindows(new IntPtr(top), (h, x) => { var k = Kind(h.ToInt64()); if (frame == "XLMAIN" ? k != "EXCEL7" : frame == "OpusApp" ? k != "_WwG" : k != "mdiClass" && k != "paneClassDC") return true; var g = new Guid("00020400-0000-0000-C000-000000000046"); object o; if (AccessibleObjectFromWindow(h, 0xFFFFFFF0, ref g, out o) != 0 || o == null) return true; found = o; return false; }, IntPtr.Zero); return found;
    }
  }
  [System.Runtime.InteropServices.ComImport, System.Runtime.InteropServices.Guid("00000016-0000-0000-C000-000000000046"), System.Runtime.InteropServices.InterfaceType(System.Runtime.InteropServices.ComInterfaceType.InterfaceIsIUnknown)]
  interface IOleMessageFilter {
    [System.Runtime.InteropServices.PreserveSig] int HandleInComingCall(int type, IntPtr caller, int ticks, IntPtr info);
    [System.Runtime.InteropServices.PreserveSig] int RetryRejectedCall(IntPtr callee, int ticks, int reject);
    [System.Runtime.InteropServices.PreserveSig] int MessagePending(IntPtr callee, int ticks, int pending);
  }
  /// Office turns a call away while it draws or thinks. Windows' own answer to that is this filter: the same call again after a moment. Without it a colour or a width failed now and then with
  /// "Specified cast is not valid", which is how PowerShell tells it (seen on the laptop, 29 Dec 2026). After Patience it is really busy: a cell is being edited, or a window is open.
  public class Patient : IOleMessageFilter {
    [System.Runtime.InteropServices.DllImport("ole32.dll")] static extern int CoRegisterMessageFilter(IOleMessageFilter f, out IOleMessageFilter old);
    public static int Patience = 0; static Patient one;
    public static int On() { if (one != null) return 0; one = new Patient(); IOleMessageFilter old; return CoRegisterMessageFilter(one, out old); }
    public int HandleInComingCall(int type, IntPtr caller, int ticks, IntPtr info) { return 0; }
    public int RetryRejectedCall(IntPtr callee, int ticks, int reject) { return ticks < Patience ? 100 : -1; }
    public int MessagePending(IntPtr callee, int ticks, int pending) { return 2; }
  }
  /// Work on a whole block of cells at once. A block is what Excel gives: numbers are Double, texts String, an error Int32, empty null, both indexes from 1.
  public static class Grid {
    static readonly Regex Foot = new Regex(@"^\s*((grand|sub|net)[\s-]*)?(total|sum|average|avg|mean|largest|highest|biggest|max(imum)?|smallest|lowest|min(imum)?|count|kul|jod|yog)\b", RegexOptions.IgnoreCase);
    static readonly Regex FootFormula = new Regex(@"^=\s*(SUM|SUBTOTAL|AVERAGE|MAX|MIN|COUNT|COUNTA)\(", RegexOptions.IgnoreCase);
    public static object[,] Box(object v) { var a = v as object[,]; if (a != null) return a; var b = (object[,])Array.CreateInstance(typeof(object), new[] { 1, 1 }, new[] { 1, 1 }); b[1, 1] = v; return b; }
    static string One(object x) { if (x == null) return "-"; if (x is double) return "n" + ((double)x).ToString("R", CultureInfo.InvariantCulture); if (x is string) return "s" + ((string)x).Length + ":" + (string)x; if (x is bool) return (bool)x ? "t" : "f"; return "e" + Convert.ToString(x, CultureInfo.InvariantCulture); }
    static string Hash(string s) { using (var h = SHA256.Create()) return Convert.ToBase64String(h.ComputeHash(Encoding.UTF8.GetBytes(s))); }
    public static string SealText(string s) { return Hash(s ?? ""); }
    /// What stood there, as one short word: two blocks with the same seal hold the same.
    public static string Seal(object v) { var a = Box(v); var b = new StringBuilder(); for (int r = 1; r <= a.GetLength(0); r++) { for (int c = 1; c <= a.GetLength(1); c++) b.Append(One(a[r, c])).Append('|'); b.Append('\n'); } return Hash(b.ToString()); }
    public static string[] Rows(object v) { var a = Box(v); var o = new string[a.GetLength(0)]; for (int r = 1; r <= o.Length; r++) { var b = new StringBuilder(); for (int c = 1; c <= a.GetLength(1); c++) b.Append(One(a[r, c])).Append('|'); o[r - 1] = b.ToString(); } return o; }
    /// For each row after the sort: which row it was before, from 1. Equal rows keep their order, as Excel's sort does. null: a row is gone, new or changed.
    public static int[] Order(string[] before, string[] after) {
      if (before.Length != after.Length) return null; var at = new Dictionary<string, Queue<int>>();
      for (int i = 0; i < before.Length; i++) { Queue<int> q; if (!at.TryGetValue(before[i], out q)) at[before[i]] = q = new Queue<int>(); q.Enqueue(i + 1); }
      var o = new int[after.Length]; for (int i = 0; i < after.Length; i++) { Queue<int> q; if (!at.TryGetValue(after[i], out q) || q.Count == 0) return null; o[i] = q.Dequeue(); } return o;
    }
    public static object[,] Column(int[] v) { var b = (object[,])Array.CreateInstance(typeof(object), new[] { v.Length, 1 }, new[] { 1, 1 }); for (int i = 0; i < v.Length; i++) b[i + 1, 1] = (double)v[i]; return b; }
    /// 0: in order. Otherwise the row that is out of place. Excel puts numbers before texts and empty cells last, in both directions for the empty ones. Of two texts only the first letter is compared, because Excel's own order of signs is not ours.
    public static int Unsorted(object v, int col, bool down) {
      var a = Box(v); for (int r = 2; r <= a.GetLength(0); r++) { object x = a[r - 1, col], y = a[r, col]; if (y == null) continue; if (x == null) return r;
        if (x is double && y is double) { if (down ? (double)x < (double)y : (double)x > (double)y) return r; }
        else if (x is string && y is string) { string s = (string)x, t = (string)y; if (s.Length > 0 && t.Length > 0 && char.IsLetter(s[0]) && char.IsLetter(t[0])) { int k = string.Compare(s.Substring(0, 1), t.Substring(0, 1), StringComparison.CurrentCultureIgnoreCase); if (down ? k < 0 : k > 0) return r; } }
        else if (x is double != y is double && (x is double) == down) return r; }
      return 0;
    }
    public static bool Digits(object x) { var s = x as string; return s != null && Regex.IsMatch(s, @"^[\s'\u20B9$\u20AC\u00A3+-]*(rs\.?\s*)?\d[\d.,\s]*%?\s*$", RegexOptions.IgnoreCase); }
    /// count, sum, smallest, largest, their rows from 1, how many texts look like numbers, how many cells hold an error, how many hold anything
    public static double[] Figures(object v, int col) {
      var a = Box(v); double n = 0, s = 0, lo = 0, hi = 0, lr = 0, hr = 0, t = 0, e = 0, any = 0;
      for (int r = 1; r <= a.GetLength(0); r++) { var x = a[r, col]; if (x == null) continue; any++; if (x is double) { var d = (double)x; if (n == 0 || d < lo) { lo = d; lr = r; } if (n == 0 || d > hi) { hi = d; hr = r; } n++; s += d; } else if (x is int) e++; else if (Digits(x)) t++; }
      return new[] { n, s, lo, hi, lr, hr, t, e, any };
    }
    static readonly Regex Plain = new Regex(@"^\p{L}[\p{L}\p{M} ,.&()\n-]*$");
    /// What has to be written so that the cells hold again what they held: a text that Excel would take for a number, a date or a formula gets its mark.
    public static object[,] Again(object formulas, object values) {
      var f = Box(formulas); var v = Box(values); int R = f.GetLength(0), C = f.GetLength(1); var o = (object[,])Array.CreateInstance(typeof(object), new[] { R, C }, new[] { 1, 1 });
      for (int r = 1; r <= R; r++) for (int c = 1; c <= C; c++) { var s = v[r, c] as string; o[r, c] = s != null && s == f[r, c] as string && s.Length > 0 && (!Plain.IsMatch(s) || Regex.IsMatch(s, "^(true|false)$", RegexOptions.IgnoreCase)) ? "'" + s : f[r, c]; }
      return o;
    }
    public static bool Empty(object v) { foreach (var x in Box(v)) if (x != null && !(x is string && ((string)x).Length == 0)) return false; return true; }
    public static bool Near(double a, double b) { return Math.Abs(a - b) <= 1e-9 * Math.Max(1, Math.Max(Math.Abs(a), Math.Abs(b))); }
    /// The tables of a sheet: blocks with an empty row and an empty column around them, the way Excel itself sees them. Each: first row and column, last row and column.
    public static List<int[]> Blocks(object v, int most) {
      var a = Box(v); int R = a.GetLength(0), C = a.GetLength(1); var seen = new bool[R + 2, C + 2]; var o = new List<int[]>();
      for (int r = 1; r <= R; r++) for (int c = 1; c <= C; c++) {
        if (seen[r, c] || a[r, c] == null) continue; int t = r, b = r, l = c, g = c;
        for (bool more = true; more; ) { more = false; for (int i = Math.Max(1, t - 1); i <= Math.Min(R, b + 1); i++) for (int k = Math.Max(1, l - 1); k <= Math.Min(C, g + 1); k++) { if (a[i, k] == null || (i >= t && i <= b && k >= l && k <= g)) continue; if (i < t) t = i; if (i > b) b = i; if (k < l) l = k; if (k > g) g = k; more = true; } }
        for (int i = t; i <= b; i++) for (int k = l; k <= g; k++) seen[i, k] = true; o.Add(new[] { t, l, b, g }); if (o.Count >= most) return o;
      }
      return o;
    }
    static string Cut(object x) { var s = x is double ? ((double)x).ToString("R", CultureInfo.InvariantCulture) : Convert.ToString(x, CultureInfo.InvariantCulture) ?? ""; s = Regex.Replace(s, @"\s+", " ").Trim(); return s.Length > 80 ? s.Substring(0, 80) : s; }
    /// One table read the way a person reads it: a title line above, the row with the names, the rows of data, and the rows of totals below. Rows and columns are those of the block, from 1.
    public static Dictionary<string, object> Table(object v, object formulas, int[] k) {
      var a = Box(v); var f = Box(formulas); int t = k[0], l = k[1], b = k[2], g = k[3], h = t; Func<int, int> filled = r => { int n = 0; for (int c = l; c <= g; c++) if (a[r, c] != null) n++; return n; };
      if (g > l) while (h < b && filled(h) == 1 && a[h, l] is string) h++;
      bool head = b > h; for (int c = l; c <= g && head; c++) if (a[h, c] != null && (!(a[h, c] is string) || Digits(a[h, c]))) head = false; if (head && filled(h) == 0) head = false;
      int from = head ? h + 1 : h, to = b; var feet = new List<object>();
      while (to > from) { bool foot = false; string name = ""; for (int c = l; c <= g && !foot; c++) { var s = a[to, c] as string; if (s != null) { foot = Foot.IsMatch(s); name = Cut(s); break; } } for (int c = l; c <= g && !foot; c++) { var s = f[to, c] as string; if (s != null && FootFormula.IsMatch(s)) foot = true; } if (!foot) break;
        var full = new List<int>(); for (int c = l; c <= g; c++) if (a[to, c] != null) full.Add(c); feet.Insert(0, new Dictionary<string, object> { { "r", to }, { "name", name }, { "full", full } }); to--; }
      var cols = new List<object>();
      for (int c = l; c <= g; c++) { int n = 0, s = 0, d = 0, m = 0; for (int r = from; r <= to; r++) { var x = a[r, c]; if (x == null) m++; else if (x is double) n++; else if (Digits(x)) d++; else s++; }
        cols.Add(new Dictionary<string, object> { { "c", c }, { "name", head ? Cut(a[h, c]) : "" }, { "kind", n > 0 && s == 0 && d == 0 ? "number" : n == 0 && d == 0 && s > 0 ? "text" : n == 0 && s == 0 && d == 0 ? "empty" : "mixed" }, { "loose", d }, { "gaps", m } }); }
      return new Dictionary<string, object> { { "top", t }, { "head", head ? h : 0 }, { "from", from }, { "to", to }, { "end", b }, { "left", l }, { "right", g }, { "cols", cols }, { "feet", feet } };
    }
  }
}
'@
$script:kept = New-Object System.Collections.ArrayList; $script:keptId = 0; $script:touched = $false; $script:way = $null
$none = [System.Type]::Missing
function OfficeStop($code, $say) { $e = New-Object System.InvalidOperationException ([string]$say); $e.Data['code'] = [string]$code; throw $e }
# What comes from outside is checked again here: a whole number within limits, a text, one of our own words. Anything else ends the request.
function OfficeInt($v, $lo, $hi) { if (($v -isnot [int]) -and ($v -isnot [long])) { OfficeStop 'cannot' 'That is not a whole number.' }; if ($v -lt $lo -or $v -gt $hi) { OfficeStop 'cannot' 'That number is out of range.' }; [int]$v }
function OfficeNumber($v) { if (-not (($v -is [int]) -or ($v -is [long]) -or ($v -is [double]) -or ($v -is [decimal]))) { OfficeStop 'cannot' 'That is not a number.' }; $d = [double]$v; if ([double]::IsNaN($d) -or [double]::IsInfinity($d)) { OfficeStop 'cannot' 'That is not a number.' }; $d }
function OfficeText($v, $most) { if ($v -isnot [string]) { OfficeStop 'cannot' 'That is not a text.' }; if ($v.Length -gt $most) { OfficeStop 'cannot' 'That text is too long.' }; [regex]::Replace($v.Replace("`r`n", "`n").Replace("`r", "`n"), '[\x00-\x08\x0B-\x1F\x7F]', '') }
function OfficeWord($v, $list) { if (($v -isnot [string]) -or ($list -cnotcontains $v)) { OfficeStop 'cannot' 'That is not one of my operations.' }; $v }
function OfficeColour($v) { $s = OfficeText $v 7; if ($s -notmatch '^#[0-9a-fA-F]{6}$') { OfficeStop 'cannot' 'That is not a colour.' }; [Convert]::ToInt32($s.Substring(5, 2) + $s.Substring(3, 2) + $s.Substring(1, 2), 16) }
function OfficeHas($o, $name) { ($null -ne $o) -and ($null -ne $o.PSObject.Properties[$name]) -and ($null -ne $o.PSObject.Properties[$name].Value) }
function OfficeNum($d) { ([double]$d).ToString('R', [Globalization.CultureInfo]::InvariantCulture) }
function OfficeAt($r, $c) { $s = ''; $n = [int]$c; while ($n -gt 0) { $m = ($n - 1) % 26; $s = [string][char](65 + $m) + $s; $n = [int](($n - $m - 1) / 26) }; $s + [int]$r }
function OfficeArea($r1, $c1, $r2, $c2) { (OfficeAt $r1 $c1) + ':' + (OfficeAt $r2 $c2) }
function OfficeSame($a, $b) { (([int64]$a) -band 0xFFFFFFFFL) -eq (([int64]$b) -band 0xFFFFFFFFL) }
# A path is made by Jarvis from the owner's own folders. Here once more: a full path on a drive of this computer, no way up, a kind of file we write.
function OfficePath($v, $kinds) {
  $p = OfficeText $v 240
  if ($p -notmatch '^[A-Za-z]:\\[^:*?"<>|/\n\t]+$' -or $p -match '(^|\\)\.{1,2}(\\|$)' -or $p -match '[. ](\\|$)') { OfficeStop 'cannot' 'That is not a place I may save to.' }
  if ($kinds -notcontains [System.IO.Path]::GetExtension($p).ToLowerInvariant()) { OfficeStop 'cannot' 'I do not write that kind of file.' }
  if (-not (Test-Path -LiteralPath ([System.IO.Path]::GetDirectoryName($p)) -PathType Container)) { OfficeStop 'cannot' 'That folder is not there.' }
  $p
}
function OfficeRunning($name) { [System.Runtime.InteropServices.Marshal]::GetActiveObject($name) }
function OfficeApp($which, $hwnd = 0) {
  $name = switch -CaseSensitive ($which) { 'excel' { 'Excel.Application' } 'word' { 'Word.Application' } 'powerpoint' { 'PowerPoint.Application' } default { OfficeStop 'cannot' 'I do not know that program.' } }
  if ($hwnd -and $which -cne 'powerpoint') { try { $w = [JarvisOffice.Desk]::Of([int64]$hwnd); if ($w) { $a = $w.Application; if ($a) { return $a } } } catch { } }
  try { OfficeRunning $name } catch { OfficeStop 'closed' 'That program does not answer.' }
}
# Before the first change: how to take it back. When the change then fails half way, this is what brings the old state back.
function OfficeKeep($rec) { $script:way = $rec; $script:touched = $true }
function OfficeKept($rec) {
  $script:keptId++; $rec.id = $script:keptId; [void]$script:kept.Add($rec); $sum = 0; for ($i = $script:kept.Count - 1; $i -ge 0; $i--) { $sum += [int]$script:kept[$i].size; if ($sum -gt 400000 -or $script:kept.Count - $i -gt 60) { $script:kept.RemoveAt($i) } }
  $script:keptId
}

# ---- Excel
$XL_MOST = 200000 # cells; more than this goes by the keys
function XlSee($app, $hwnd) {
  if ($app.Interactive -eq $false) { OfficeStop 'busy' 'Excel is busy.' }
  $win = $null; foreach ($w in $app.Windows) { if (OfficeSame $w.Hwnd $hwnd) { $win = $w; break } }
  if (-not $win) { if ($app.Windows.Count -eq 0 -and (OfficeSame $app.Hwnd $hwnd)) { return @{ app = $app; hwnd = $hwnd } }; OfficeStop 'other' 'That window belongs to another Excel.' }
  try { $app.Interactive = $true } catch { OfficeStop 'busy' 'A cell is being edited.' }
  $s = $win.ActiveSheet; if ([int]$s.Type -ne -4167) { OfficeStop 'cannot' 'This sheet is a chart, not a table.' }
  @{ app = $app; hwnd = $hwnd; win = $win; book = $win.Parent; sheet = $s }
}
function XlArea($o, $n) {
  $a = @($o.area); if ($a.Count -ne 4) { OfficeStop 'cannot' 'That is not a block of cells.' }
  $r1 = OfficeInt $a[0] 1 1048576; $c1 = OfficeInt $a[1] 1 16384; $r2 = OfficeInt $a[2] $r1 1048576; $c2 = OfficeInt $a[3] $c1 16384
  if (([double]($r2 - $r1 + 1)) * ($c2 - $c1 + 1) -gt $n) { OfficeStop 'cannot' 'That is too much at once.' }
  @{ r1 = $r1; c1 = $c1; r2 = $r2; c2 = $c2; at = (OfficeArea $r1 $c1 $r2 $c2) }
}
function XlOpen($x) { if (-not $x.sheet) { OfficeStop 'closed' 'No workbook is open.' }; if ($x.sheet.ProtectContents) { OfficeStop 'cannot' 'This sheet is protected.' } }
function XlFacts($x) {
  if (-not $x.sheet) { return @{ app = 'excel'; open = $false } }
  $s = $x.sheet; $u = $s.UsedRange; $r0 = [int]$u.Row; $c0 = [int]$u.Column; $rows = [int]$u.Rows.Count; $cols = [int]$u.Columns.Count; $big = ([double]$rows) * $cols -gt $XL_MOST
  $cell = $x.app.ActiveCell; $mine = OfficeSame $x.app.ActiveWindow.Hwnd $x.hwnd; $sel = $null
  if ($mine) { $sel = @([int]$cell.Row, [int]$cell.Column); try { $q = $x.app.Selection; $sel += @(([int]$q.Row), ([int]$q.Column), ([int]$q.Row + [int]$q.Rows.Count - 1), ([int]$q.Column + [int]$q.Columns.Count - 1)) } catch { } }
  $tables = @()
  if (-not $big) {
    $v = [JarvisOffice.Grid]::Box($u.Value2); $f = $u.Formula
    foreach ($k in [JarvisOffice.Grid]::Blocks($v, 12)) {
      $t = [JarvisOffice.Grid]::Table($v, $f, $k)
      foreach ($n in 'top', 'from', 'to', 'end') { $t[$n] = $t[$n] + $r0 - 1 }; if ($t['head'] -gt 0) { $t['head'] = $t['head'] + $r0 - 1 }; foreach ($n in 'left', 'right') { $t[$n] = $t[$n] + $c0 - 1 }
      foreach ($q in $t['feet']) { $q['r'] = $q['r'] + $r0 - 1; $q['full'] = @($q['full'] | ForEach-Object { $_ + $c0 - 1 }) }
      foreach ($c in $t['cols']) { $c['c'] = $c['c'] + $c0 - 1; if ($c['kind'] -eq 'number' -and $t['cols'].Count -le 40) { $nf = $s.Range((OfficeArea $t['from'] $c['c'] $t['to'] $c['c'])).NumberFormat; $c['format'] = [string]$nf; if ([regex]::IsMatch(([string]$nf -replace '\[[^\]]*\]|"[^"]*"|\\.', ''), '[dyh]|mm', 'IgnoreCase')) { $c['kind'] = 'date' } } }
      $tables += $t
    }
  }
  @{ app = 'excel'; open = $true; name = [string]$x.book.Name; path = [string]$x.book.FullName; saved = [bool]$x.book.Saved; filed = ([string]$x.book.Path -ne ''); locked = [bool]$x.sheet.ProtectContents; readonly = [bool]$x.book.ReadOnly; sheet = [string]$s.Name; pages = @($x.book.Worksheets | ForEach-Object { [string]$_.Name }); cell = $sel; used = @($r0, $c0, ($r0 + $rows - 1), ($c0 + $cols - 1)); big = $big; filtered = [bool]$s.FilterMode; charts = [int]$s.ChartObjects().Count; tables = $tables }
}
function XlLook($x, $area) { # scroll only when the owner would not see it
  try { $v = $x.win.VisibleRange; if ($area.r1 -lt $v.Row -or $area.r2 -gt ($v.Row + $v.Rows.Count - 1)) { $x.win.ScrollRow = [Math]::Max(1, $area.r1 - 3) }; if ($area.c1 -lt $v.Column -or $area.c1 -gt ($v.Column + $v.Columns.Count - 1)) { $x.win.ScrollColumn = [Math]::Max(1, $area.c1 - 1) } } catch { }
}
function XlMixed($l) { if ($l[0] -eq '') { return $true }; foreach ($q in $l) { if (($null -eq $q) -or ($q -is [System.DBNull])) { return $true } }; $false }
function XlLookOf($r) { @([string]$r.NumberFormat, $r.HorizontalAlignment, $r.WrapText, $r.Font.Bold, $r.Font.Italic, $r.Font.Underline, $r.Font.Size, $r.Font.Color, $r.Font.ColorIndex, $r.Interior.Color, $r.Interior.Pattern) }
# How a block looks, for the way back. Excel says "nothing" when the cells differ; then the block is cut in halves until each part looks the same all over.
function XlLooks($s, $r1, $c1, $r2, $c2, $list) {
  if ($list.Count -gt 200) { OfficeStop 'noundo' 'These cells look too different to bring them back later.' }
  $r = $s.Range((OfficeArea $r1 $c1 $r2 $c2)); $l = XlLookOf $r
  if (-not (XlMixed $l)) { [void]$list.Add(@{ at = (OfficeArea $r1 $c1 $r2 $c2); look = $l }); return }
  if ($r1 -eq $r2 -and $c1 -eq $c2) { [void]$list.Add(@{ at = (OfficeArea $r1 $c1 $r2 $c2); look = $l }); return } # one cell with letters of several kinds: what is known is kept
  if ($c2 -gt $c1) { $m = [int][Math]::Floor(($c1 + $c2) / 2); XlLooks $s $r1 $c1 $r2 $m $list; XlLooks $s $r1 ($m + 1) $r2 $c2 $list } else { $m = [int][Math]::Floor(($r1 + $r2) / 2); XlLooks $s $r1 $c1 $m $c2 $list; XlLooks $s ($m + 1) $c1 $r2 $c2 $list }
}
function XlLooksBack($s, $list) {
  foreach ($p in $list) {
    $r = $s.Range($p.at); $l = $p.look
    if ($l[0] -ne '') { [JarvisOffice.Desk]::Set($r, 'NumberFormat', $l[0]) }; if ($null -ne $l[1]) { [JarvisOffice.Desk]::Set($r, 'HorizontalAlignment', $l[1]) }; if ($null -ne $l[2]) { [JarvisOffice.Desk]::Set($r, 'WrapText', $l[2]) }
    if ($null -ne $l[3]) { [JarvisOffice.Desk]::Set($r.Font, 'Bold', $l[3]) }; if ($null -ne $l[4]) { [JarvisOffice.Desk]::Set($r.Font, 'Italic', $l[4]) }; if ($null -ne $l[5]) { [JarvisOffice.Desk]::Set($r.Font, 'Underline', $l[5]) }; if ($null -ne $l[6]) { [JarvisOffice.Desk]::Set($r.Font, 'Size', $l[6]) }
    if ($l[8] -eq -4105) { [JarvisOffice.Desk]::Set($r.Font, 'ColorIndex', (-4105)) } elseif ($null -ne $l[7]) { [JarvisOffice.Desk]::Set($r.Font, 'Color', $l[7]) }
    if ($l[10] -eq -4142) { [JarvisOffice.Desk]::Set($r.Interior, 'Pattern', (-4142)) } elseif ($null -ne $l[9]) { [JarvisOffice.Desk]::Set($r.Interior, 'Color', $l[9]) }
  }
}
function XlLooksSeal($s, $list) { $b = New-Object System.Text.StringBuilder; foreach ($p in $list) { [void]$b.Append($p.at).Append('=').Append(((XlLookOf $s.Range($p.at)) -join ',')).Append(';') }; [JarvisOffice.Grid]::SealText($b.ToString()) }
function XlWidths($s, $c1, $c2) { $o = @(); for ($c = $c1; $c -le [Math]::Min($c2, $c1 + 60); $c++) { $o += , @($c, [double]$s.Columns.Item($c).ColumnWidth) }; , $o }
function XlRec($x, $kind, $at, $size) { @{ app = 'excel'; hwnd = $x.hwnd; book = [string]$x.book.Name; sheet = [string]$x.sheet.Name; kind = $kind; at = $at; size = $size } }
# Text goes in as text, also when it looks like a formula, a date or a number.
function XlValue($v) {
  if ($null -eq $v) { return $null }; if ($v -is [bool]) { return $v }
  if ($v -is [string]) { $t = OfficeText $v 2000; if ($t -eq '') { return $null }; if ($t -match '^\p{L}[\p{L}\p{M} ,.&()\n-]*$' -and $t -notmatch '^(true|false)$') { return $t }; return "'" + $t }
  OfficeNumber $v
}
function XlTotal($o) { $c = OfficeAt 1 (OfficeInt $o.col 1 16384); $c = $c.Substring(0, $c.Length - 1); $f = OfficeInt $o.from 1 1048576; $t = OfficeInt $o.to $f 1048576; "$c$f`:$c$t" }

function XlSort($x, $o) {
  XlOpen $x; $s = $x.sheet; $a = XlArea $o $XL_MOST; $by = OfficeInt $o.by $a.c1 $a.c2; $down = $o.down -eq $true
  if ($s.FilterMode) { OfficeStop 'cannot' 'Some rows are hidden by a filter, so I do not sort.' }
  $r = $s.Range($a.at); if ($r.MergeCells -ne $false) { OfficeStop 'cannot' 'There are merged cells in this table, so Excel cannot sort it.' }
  $was = $r.Formula; $old = $r.Value2; $rows = [JarvisOffice.Grid]::Rows($old); $seal = [JarvisOffice.Grid]::Seal($was)
  # The way back: the old order by a number in the free column beside it. When there is none, the old contents, if all rows look the same.
  $side = $false; if ($a.c2 -lt 16384) { $n = $s.Range((OfficeArea $a.r1 ($a.c2 + 1) $a.r2 ($a.c2 + 1))); $side = [JarvisOffice.Grid]::Empty($n.Formula) -and ($n.MergeCells -eq $false) }
  if (-not $side) { for ($c = $a.c1; $c -le $a.c2; $c++) { $q = $s.Range((OfficeArea $a.r1 $c $a.r2 $c)); if (XlMixed (XlLookOf $q)) { OfficeStop 'noundo' 'I could not undo that sort.' } } }
  $rec = XlRec $x 'sort' $a.at (($a.r2 - $a.r1 + 1) * ($a.c2 - $a.c1 + 1)); $rec.area = $a; $rec.was = [JarvisOffice.Grid]::Again($was, $old); $rec.before = $seal; $rec.side = $side; $rec.order = $null
  OfficeKeep $rec
  [void]$r.Sort($s.Range((OfficeAt $a.r1 $by)), $(if ($down) { 2 } else { 1 }), $none, $none, $none, $none, $none, 2)
  $now = $r.Value2; $order = [JarvisOffice.Grid]::Order($rows, [JarvisOffice.Grid]::Rows($now)); $bad = [JarvisOffice.Grid]::Unsorted($now, $by - $a.c1 + 1, $down)
  if ($null -eq $order) { OfficeStop 'check' 'After sorting, some rows did not hold together.' }; if ($bad) { OfficeStop 'check' 'After sorting, the rows were not in order.' }
  $rec.order = $order; $rec.after = [JarvisOffice.Grid]::Seal($r.Formula); XlLook $x $a
  @{ undo = (OfficeKept $rec); rows = ($a.r2 - $a.r1 + 1) }
}
function XlSum($x, $o) {
  XlOpen $x; $s = $x.sheet; $fn = switch -CaseSensitive ((OfficeWord $o.fn @('sum', 'average', 'max', 'min', 'count'))) { 'sum' { 'SUM' } 'average' { 'AVERAGE' } 'max' { 'MAX' } 'min' { 'MIN' } 'count' { 'COUNT' } }
  $of = XlTotal $o; $col = OfficeInt $o.col 1 16384; $row = OfficeInt $o.row 1 1048576; if ($row -ge $o.from -and $row -le $o.to) { OfficeStop 'cannot' 'A total cannot stand inside its own numbers.' }
  $k = [JarvisOffice.Grid]::Figures($s.Range($of).Value2, 1); if ($k[7] -gt 0) { OfficeStop 'cannot' 'There is an error in one of those cells, so I cannot add them up.' }; if ($k[6] -gt 0) { OfficeStop 'cannot' "$([int]$k[6]) of those cells hold a number as text, and Excel would leave them out." }; if ($k[0] -eq 0) { OfficeStop 'cannot' 'There are no numbers in that column.' }
  $c1 = $col; $c2 = $col; $label = $null; if (OfficeHas $o 'label') { $label = XlValue $o.label; $lc = OfficeInt $o.labelCol 1 16384; $c1 = [Math]::Min($col, $lc); $c2 = [Math]::Max($col, $lc); if ($lc -eq $col) { OfficeStop 'cannot' 'The word and the figure need two cells.' } }
  $cell = $s.Range((OfficeAt $row $col)); $cells = @($cell); if ($label) { $cells += $s.Range((OfficeAt $row $lc)) }
  foreach ($q in $cells) { if (-not [JarvisOffice.Grid]::Empty($q.Formula)) { OfficeStop 'full' "There is something in $(OfficeAt $row $col) already." } }
  $list = New-Object System.Collections.ArrayList; XlLooks $s $row $c1 $row $c2 $list; $a = @{ r1 = $row; c1 = $c1; r2 = $row; c2 = $c2; at = (OfficeArea $row $c1 $row $c2) }
  $lo = $s.Range((OfficeAt $o.from $col)).ListObject; $lr = $null; if ($lo) { $lr = [string]$lo.Range.Address($false, $false) }
  $rec = XlRec $x 'cells' $a.at 40; $rec.was = [JarvisOffice.Grid]::Again($s.Range($a.at).Formula, $s.Range($a.at).Value2); $rec.before = [JarvisOffice.Grid]::Seal($s.Range($a.at).Formula); $rec.looks = $list; OfficeKeep $rec
  if ($label) { $cells[1].Value2 = $label }; $cell.Formula = "=$fn($of)"
  if ($lo -and [string]$lo.Range.Address($false, $false) -ne $lr) { $lo.Resize($s.Range($lr)) } # Excel took the new row into its table: the total stays outside
  $fmt = [string]$s.Range($of).NumberFormat; if ($fmt -and $fmt -ne 'General' -and $fn -ne 'COUNT') { [JarvisOffice.Desk]::Set($cell, 'NumberFormat', $fmt) }
  if ($o.strong -eq $true) { [JarvisOffice.Desk]::Set($s.Range($a.at).Font, 'Bold', $true) }
  $want = switch ($fn) { 'SUM' { $k[1] } 'AVERAGE' { $k[1] / $k[0] } 'MAX' { $k[3] } 'MIN' { $k[2] } 'COUNT' { $k[0] } }
  $got = $cell.Value2; if (($got -isnot [double]) -and $x.app.Calculation -ne -4105) { [void]$cell.Calculate(); $got = $cell.Value2 }
  if (($got -isnot [double]) -or -not [JarvisOffice.Grid]::Near($got, $want)) { if ($x.app.Calculation -ne -4105) { [void]$cell.Calculate(); $got = $cell.Value2 }; if (($got -isnot [double]) -or -not [JarvisOffice.Grid]::Near($got, $want)) { OfficeStop 'check' 'Excel shows another result than I worked out.' } }
  if ([string]$cell.Text -match '^#+$') { $rec.widths = XlWidths $s $col $col; [void]$s.Columns.Item($col).AutoFit() }
  $rec.after = [JarvisOffice.Grid]::Seal($s.Range($a.at).Formula); XlLook $x $a
  @{ undo = (OfficeKept $rec); at = (OfficeAt $row $col); value = $got; text = ([string]$cell.Text).Trim() }
}
function XlRef($s, $r, $c) { "='" + ([string]$s.Name).Replace("'", "''") + "'!`$" + ((OfficeAt 1 $c) -replace '1$', '') + "`$$r" }
function XlChart($x, $o) {
  XlOpen $x; $s = $x.sheet; $type = switch -CaseSensitive ((OfficeWord $o.kind @('column', 'bar', 'line', 'pie'))) { 'column' { 51 } 'bar' { 57 } 'line' { 65 } 'pie' { 5 } }
  $from = OfficeInt $o.from 1 1048576; $to = OfficeInt $o.to $from 1048576; $cols = @($o.values); if ($cols.Count -lt 1 -or $cols.Count -gt 12) { OfficeStop 'cannot' 'That is not a set of columns to draw.' }; foreach ($c in $cols) { [void](OfficeInt $c 1 16384) }
  $head = OfficeInt $o.head 0 1048576; $title = (OfficeText $o.title 120).Replace("`n", ' ').TrimStart('=', '+', '-', '@', ' ', "'")
  foreach ($c in $cols) { $k = [JarvisOffice.Grid]::Figures($s.Range((OfficeArea $from $c $to $c)).Value2, 1); if ($k[0] -eq 0) { OfficeStop 'cannot' 'There are no numbers to draw.' } }
  # Beside the table, and where no other picture or chart stands.
  $right = OfficeInt $o.right 1 16380; $corner = $s.Range((OfficeAt (OfficeInt $o.top 1 1048576) ($right + 2))); $left = [double]$corner.Left; $top = [double]$corner.Top; $w = 420.0; $h = 252.0; $n = [int]$s.Shapes.Count
  for ($i = 1; $i -le [Math]::Min($n, 40); $i++) { $q = $s.Shapes.Item($i); if ($q.Left -lt $left + $w -and $q.Left + $q.Width -gt $left -and $q.Top -lt $top + $h -and $q.Top + $q.Height -gt $top) { $top = [double]$q.Top + $q.Height + 12; $i = 0; if ($top -gt $corner.Top + 6000) { break } } }
  $names = @{}; for ($i = 1; $i -le $n; $i++) { $names[[string]$s.Shapes.Item($i).Name] = 1 }; $i = 1; while ($names.ContainsKey("Jarvis chart $i")) { $i++ }; $name = "Jarvis chart $i"
  $rec = XlRec $x 'chart' $name 10; $rec.count = $n; OfficeKeep $rec
  $sh = $s.Shapes.AddChart2(-1, $type, $left, $top, $w, $h); $sh.Name = $name; $ch = $sh.Chart
  while ($ch.SeriesCollection().Count -gt 0) { [void]$ch.SeriesCollection(1).Delete() }
  foreach ($c in $cols) { $q = $ch.SeriesCollection().NewSeries(); $q.Values = $s.Range((OfficeArea $from $c $to $c)); if (OfficeHas $o 'labels') { $lc = OfficeInt $o.labels 1 16384; $q.XValues = $s.Range((OfficeArea $from $lc $to $lc)) }; if ($head) { $q.Name = XlRef $s $head $c } }
  if ($title) { $ch.HasTitle = $true; $ch.ChartTitle.Text = $title }; $ch.HasLegend = ($cols.Count -gt 1 -or $type -eq 5)
  if ([int]$s.Shapes.Count -ne $n + 1 -or [int]$ch.SeriesCollection().Count -ne $cols.Count) { OfficeStop 'check' 'The chart did not come out as it should.' }
  for ($i = 1; $i -le $cols.Count; $i++) { $k = [JarvisOffice.Grid]::Figures($s.Range((OfficeArea $from $cols[$i - 1] $to $cols[$i - 1])).Value2, 1); $sum = 0.0; foreach ($q in @($ch.SeriesCollection($i).Values)) { if ($q -is [double]) { $sum += $q } }; if (-not [JarvisOffice.Grid]::Near($sum, $k[1])) { OfficeStop 'check' 'The chart shows other numbers than the table.' } }
  $rec.after = XlChartSeal $sh; try { XlLook $x @{ r1 = [int]$sh.TopLeftCell.Row; r2 = [int]$sh.BottomRightCell.Row; c1 = [int]$sh.TopLeftCell.Column } } catch { }
  @{ undo = (OfficeKept $rec); name = $name; title = $title }
}
function XlChartSeal($sh) { $c = $sh.Chart; $t = ''; if ($c.HasTitle) { $t = [string]$c.ChartTitle.Text }; [JarvisOffice.Grid]::SealText((@([int]$c.ChartType, [int]$c.SeriesCollection().Count, $t, [Math]::Round([double]$sh.Left), [Math]::Round([double]$sh.Top), [Math]::Round([double]$sh.Width), [Math]::Round([double]$sh.Height)) -join '|')) }
# Whatever changes cells: what stood there and how it looked is kept first, and compared afterwards.
function XlCells($x, $a, $myDo) { # the names in here are its own: PowerShell shows them to the block it calls
  XlOpen $x; $mySheet = $x.sheet; $myRange = $mySheet.Range($a.at); $myLooks = New-Object System.Collections.ArrayList; XlLooks $mySheet $a.r1 $a.c1 $a.r2 $a.c2 $myLooks
  $myRec = XlRec $x 'cells' $a.at (($a.r2 - $a.r1 + 1) * ($a.c2 - $a.c1 + 1)); $myText = $myRange.Formula; $myRec.was = [JarvisOffice.Grid]::Again($myText, $myRange.Value2); $myRec.before = [JarvisOffice.Grid]::Seal($myText); $myRec.looks = $myLooks; $myRec.widths = XlWidths $mySheet $a.c1 $a.c2
  OfficeKeep $myRec; $myOut = @(& $myDo $mySheet $myRange)[-1]; $myRec.after = [JarvisOffice.Grid]::Seal($myRange.Formula); $myRec.seen = XlLooksSeal $mySheet $myLooks; XlLook $x $a; $myOut.undo = OfficeKept $myRec; $myOut
}
function XlWide($s, $a) { for ($c = $a.c1; $c -le [Math]::Min($a.c2, $a.c1 + 60); $c++) { $q = $s.Columns.Item($c); $w = [double]$q.ColumnWidth; $n = [int]$s.Range((OfficeArea $a.r1 $c $a.r2 $c)).Cells.Count; [void]$s.Range((OfficeArea $a.r1 $c $a.r2 $c)).Columns.AutoFit(); if ([double]$q.ColumnWidth -lt $w) { [JarvisOffice.Desk]::Set($q, 'ColumnWidth', $w) } elseif ([double]$q.ColumnWidth -gt 60) { [JarvisOffice.Desk]::Set($q, 'ColumnWidth', 60) } } }
# A block of values, from its upper left cell. Cells that hold something are only written over when the owner said yes to that.
function XlPut($x, $o) {
  $rows = @($o.rows); $r = OfficeInt $o.r 1 1048000; $c = OfficeInt $o.c 1 16000; if ($rows.Count -lt 1 -or $rows.Count -gt 500) { OfficeStop 'cannot' 'That is not a table I can write.' }; $wide = @($rows[0]).Count; if ($wide -lt 1 -or $wide -gt 40) { OfficeStop 'cannot' 'That is not a table I can write.' }
  $v = [Array]::CreateInstance([object], [int[]]@($rows.Count, $wide), [int[]]@(1, 1)); for ($i = 0; $i -lt $rows.Count; $i++) { $row = @($rows[$i]); if ($row.Count -ne $wide) { OfficeStop 'cannot' 'The rows are not of one length.' }; for ($k = 0; $k -lt $wide; $k++) { $q = XlValue $row[$k]; if ($q -is [string]) { $v[($i + 1), ($k + 1)] = [string]$q } else { $v[($i + 1), ($k + 1)] = $q } } }
  $a = @{ r1 = $r; c1 = $c; r2 = $r + $rows.Count - 1; c2 = $c + $wide - 1 }; $a.at = OfficeArea $a.r1 $a.c1 $a.r2 $a.c2; XlOpen $x
  if ($o.over -ne $true -and -not [JarvisOffice.Grid]::Empty($x.sheet.Range($a.at).Formula)) { OfficeStop 'full' 'There is something in those cells already.' }
  XlCells $x $a {
    param($s, $t)
    $t.Value2 = $v; $now = [JarvisOffice.Grid]::Box($t.Value2)
    for ($i = 1; $i -le $rows.Count; $i++) { for ($k = 1; $k -le $wide; $k++) { $w = $v[$i, $k]; if ($w -is [string] -and $w.StartsWith("'")) { $w = $w.Substring(1) }; $g = $now[$i, $k]; if (-not (($null -eq $w -and $null -eq $g) -or ($w -is [double] -and $g -is [double] -and [JarvisOffice.Grid]::Near($w, $g)) -or ($w -isnot [double] -and [string]$w -ceq [string]$g))) { OfficeStop 'check' 'The cells show something else than I wrote.' } } }
    if ($o.head -eq $true) { [JarvisOffice.Desk]::Set($s.Range((OfficeArea $a.r1 $a.c1 $a.r1 $a.c2)).Font, 'Bold', $true) }; if ($rows.Count -gt 1) { XlWide $s $a }; @{ rows = $rows.Count; at = $a.at; text = ([string]$s.Range((OfficeAt $r $c)).Text).Trim() }
  }
}
# A new column worked out from others, by one of these few sums and nothing else.
function XlColumn($x, $o) {
  XlOpen $x; $f = OfficeInt $o.from 2 1048576; $t = OfficeInt $o.to $f 1048576; $c = OfficeInt $o.col 1 16384; $kind = OfficeWord $o.make @('percent', 'with', 'less', 'add', 'subtract', 'multiply', 'divide', 'share'); $of = OfficeInt $o.of 1 16384; if ($of -eq $c) { OfficeStop 'cannot' 'A column cannot be worked out from itself.' }
  $x1 = OfficeAt $f $of; $n = $null; if (OfficeHas $o 'by') { $n = OfficeNum (OfficeNumber $o.by) } elseif (OfficeHas $o 'with') { $w = OfficeInt $o.with 1 16384; if ($w -eq $c) { OfficeStop 'cannot' 'A column cannot be worked out from itself.' }; $n = OfficeAt $f $w } elseif ($kind -ne 'share') { OfficeStop 'cannot' 'I need a second number.' }
  $abs = '$' + ($x1 -replace '\d+$', '') + '$'; $form = switch -CaseSensitive ($kind) { 'percent' { "=$x1*$n/100" } 'with' { "=$x1*(100+$n)/100" } 'less' { "=$x1*(100-$n)/100" } 'add' { "=$x1+$n" } 'subtract' { "=$x1-$n" } 'multiply' { "=$x1*$n" } 'divide' { "=$x1/$n" } 'share' { "=$x1/SUM($abs$f`:$abs$t)" } }
  if ($n -and $n.StartsWith('-')) { OfficeStop 'cannot' 'I only work with a number above zero there.' }; $a = @{ r1 = $f - 1; c1 = $c; r2 = $t; c2 = $c; at = (OfficeArea ($f - 1) $c $t $c) }; if (-not [JarvisOffice.Grid]::Empty($x.sheet.Range($a.at).Formula)) { OfficeStop 'full' 'There is something in the column beside the table already.' }
  $k = [JarvisOffice.Grid]::Figures($x.sheet.Range((OfficeArea $f $of $t $of)).Value2, 1); if ($k[0] -ne ($t - $f + 1)) { OfficeStop 'cannot' 'Not every cell in that column is a number.' }
  XlCells $x $a {
    param($s, $r)
    $q = $s.Range((OfficeArea $f $c $t $c)); $q.Formula = $form; $side = $s.Range((OfficeAt ($f - 1) $of)); $h = $s.Range((OfficeAt ($f - 1) $c)); $h.Value2 = XlValue (OfficeText $o.name 60)
    if ($side.Font.Bold -eq $true) { [JarvisOffice.Desk]::Set($h.Font, 'Bold', $true) }; if ([int]$side.Interior.Pattern -ne -4142) { [JarvisOffice.Desk]::Set($h.Interior, 'Color', $side.Interior.Color); [JarvisOffice.Desk]::Set($h.Font, 'Color', $side.Font.Color) }
    $nf = [string]$s.Range((OfficeArea $f $of $t $of)).NumberFormat; if ($kind -eq 'share') { [JarvisOffice.Desk]::Set($q, 'NumberFormat', ('0.0%')) } elseif ($nf -ne '') { [JarvisOffice.Desk]::Set($q, 'NumberFormat', $nf) }
    $now = [JarvisOffice.Grid]::Figures($q.Value2, 1); if ($now[0] -ne ($t - $f + 1) -or $now[7] -gt 0) { OfficeStop 'check' 'Not every row could be worked out.' }
    if ($o.by -and $kind -ne 'share') { $b = [double]$o.by; $m = $t - $f + 1; $want = switch -CaseSensitive ($kind) { 'percent' { $k[1] * $b / 100 } 'with' { $k[1] * (100 + $b) / 100 } 'less' { $k[1] * (100 - $b) / 100 } 'add' { $k[1] + $m * $b } 'subtract' { $k[1] - $m * $b } 'multiply' { $k[1] * $b } 'divide' { $k[1] / $b } }; if ([Math]::Abs($want - $now[1]) -gt 1e-6 * [Math]::Max(1, [Math]::Abs($want))) { OfficeStop 'check' 'The new column does not add up to what I worked out.' } }
    XlWide $s $a; @{ at = $a.at; sum = $now[1]; first = ([string]$s.Range((OfficeAt $f $c)).Text).Trim() }
  }
}
$XL_FORMAT = @{ rupees = ('[>=10000000]"' + [char]0x20B9 + '"##\,##\,##\,##0.00;[>=100000]"' + [char]0x20B9 + '"##\,##\,##0.00;"' + [char]0x20B9 + '"##,##0.00'); dollars = '[$$-409]#,##0.00'; euros = ('#,##0.00 "' + [char]0x20AC + '"'); pounds = ('"' + [char]0xA3 + '"#,##0.00'); number = '#,##0.00'; whole = '#,##0'; percent = '0.0%'; date = 'dd-mmm-yyyy'; plain = 'General' }
function XlDress($x, $o) {
  $a = XlArea $o 100000; $n = 0; foreach ($k in 'bold', 'italic', 'underline', 'size', 'colour', 'fill', 'format', 'align', 'fit', 'wrap') { if (OfficeHas $o $k) { $n++ } }; if (-not $n) { OfficeStop 'cannot' 'I do not know which looks you mean.' }
  XlCells $x $a {
    param($s, $r)
    if (OfficeHas $o 'bold') { [JarvisOffice.Desk]::Set($r.Font, 'Bold', (($o.bold -eq $true))) }; if (OfficeHas $o 'italic') { [JarvisOffice.Desk]::Set($r.Font, 'Italic', (($o.italic -eq $true))) }; if (OfficeHas $o 'underline') { [JarvisOffice.Desk]::Set($r.Font, 'Underline', $(if ($o.underline -eq $true) { 2 } else { -4142 })) }; if (OfficeHas $o 'size') { [JarvisOffice.Desk]::Set($r.Font, 'Size', (OfficeInt $o.size 6 100)) }
    if (OfficeHas $o 'colour') { [JarvisOffice.Desk]::Set($r.Font, 'Color', (OfficeColour $o.colour)) }; if (OfficeHas $o 'fill') { [JarvisOffice.Desk]::Set($r.Interior, 'Color', (OfficeColour $o.fill)) }; if (OfficeHas $o 'format') { [JarvisOffice.Desk]::Set($r, 'NumberFormat', ($XL_FORMAT[(OfficeWord $o.format @('rupees', 'dollars', 'euros', 'pounds', 'number', 'whole', 'percent', 'date', 'plain'))])) }
    if (OfficeHas $o 'align') { [JarvisOffice.Desk]::Set($r, 'HorizontalAlignment', $(switch -CaseSensitive ((OfficeWord $o.align @('left', 'centre', 'right'))) { 'left' { -4131 } 'centre' { -4108 } 'right' { -4152 } })) }; if (OfficeHas $o 'wrap') { [JarvisOffice.Desk]::Set($r, 'WrapText', (($o.wrap -eq $true))) }
    if ($o.fit -eq $true -or (OfficeHas $o 'format') -or (OfficeHas $o 'size')) { XlWide $s $a }
    if (((OfficeHas $o 'bold') -and $r.Font.Bold -ne ($o.bold -eq $true)) -or ((OfficeHas $o 'fill') -and [int]$r.Interior.Color -ne (OfficeColour $o.fill)) -or ((OfficeHas $o 'colour') -and [int]$r.Font.Color -ne (OfficeColour $o.colour)) -or ((OfficeHas $o 'size') -and [int]$r.Font.Size -ne [int]$o.size)) { OfficeStop 'check' 'The cells do not look as they should.' }
    @{ at = $a.at; first = ([string]$s.Range((OfficeAt $a.r2 $a.c2)).Text).Trim() }
  }
}
function XlTest($o) { # what a filter or a rule for colours asks of a cell: a sign of ours and one value
  $sign = switch -CaseSensitive ((OfficeWord $o.test @('over', 'under', 'atleast', 'atmost', 'is', 'not'))) { 'over' { '>' } 'under' { '<' } 'atleast' { '>=' } 'atmost' { '<=' } 'is' { '=' } 'not' { '<>' } }
  if ($o.value -is [string]) { if (@('=', '<>') -notcontains $sign) { OfficeStop 'cannot' 'That needs a number.' }; $t = OfficeText $o.value 100; @{ sign = $sign; text = $t; number = $null } } else { @{ sign = $sign; text = $null; number = (OfficeNumber $o.value) } }
}
function XlHits($v, $q) { $n = 0; $b = [JarvisOffice.Grid]::Box($v); for ($i = 1; $i -le $b.GetLength(0); $i++) { $g = $b[$i, 1]; $yes = $false; if ($null -ne $q.number) { if ($g -is [double]) { $yes = switch ($q.sign) { '>' { $g -gt $q.number } '<' { $g -lt $q.number } '>=' { $g -ge $q.number } '<=' { $g -le $q.number } '=' { $g -eq $q.number } '<>' { $g -ne $q.number } } } elseif ($q.sign -eq '<>') { $yes = $true } } else { $yes = ([string]$g).Trim() -eq $q.text; if ($q.sign -eq '<>') { $yes = -not $yes } }; if ($yes) { $n++ } }; $n }
function XlFilter($x, $o) {
  XlOpen $x; $s = $x.sheet; $a = XlArea $o $XL_MOST; $by = OfficeInt $o.by $a.c1 $a.c2; $q = XlTest $o; if ($a.r2 -le $a.r1) { OfficeStop 'cannot' 'There are no rows to filter.' }; $r = $s.Range($a.at); $had = [bool]$s.AutoFilterMode
  if ($had -and [string]$s.AutoFilter.Range.Address($false, $false) -ne $a.at) { OfficeStop 'cannot' 'Another table on this sheet has a filter already.' }; if ($s.FilterMode) { OfficeStop 'cannot' 'There is a filter on this table already. Say show all rows first.' }
  $rec = XlRec $x 'filter' $a.at 5; $rec.had = $had; $rec.count = 0; OfficeKeep $rec
  $crit = $q.sign + $(if ($null -ne $q.number) { OfficeNum $q.number } else { [regex]::Replace($q.text, '[~*?]', '~$0') }); [void]$r.AutoFilter(($by - $a.c1 + 1), $crit)
  $want = XlHits $s.Range((OfficeArea ($a.r1 + 1) $by $a.r2 $by)).Value2 $q; $got = 0; for ($i = $a.r1 + 1; $i -le $a.r2; $i++) { if ($a.r2 - $a.r1 -gt 3000) { $got = $want; break }; if (-not $s.Rows.Item($i).Hidden) { $got++ } }; if ($got -ne $want) { OfficeStop 'check' 'The filter shows other rows than it should.' }
  @{ undo = (OfficeKept $rec); rows = $want; of = ($a.r2 - $a.r1) }
}
function XlShowAll($x) { XlOpen $x; if (-not $x.sheet.FilterMode) { OfficeStop 'cannot' 'No row is hidden by a filter.' }; $script:touched = $true; $x.sheet.ShowAllData(); if ($x.sheet.FilterMode) { OfficeStop 'check' 'Some rows are still hidden.' }; @{ shown = $true } }
function XlFreeze($x, $o) {
  XlOpen $x; $w = $x.win; $row = OfficeInt $o.row 0 200; if (-not (OfficeSame $x.app.ActiveWindow.Hwnd $x.hwnd)) { [void]$w.Activate() }; $rec = XlRec $x 'freeze' '' 2; $rec.old = @([bool]$w.FreezePanes, [int]$w.SplitRow, [int]$w.SplitColumn); OfficeKeep $rec
  $w.FreezePanes = $false; $w.ScrollRow = 1; $w.ScrollColumn = 1; $w.SplitColumn = 0; $w.SplitRow = $row; if ($row) { $w.FreezePanes = $true }; if ([bool]$w.FreezePanes -ne ($row -gt 0)) { OfficeStop 'check' 'The line does not stay in place.' }; $rec.now = @([bool]$w.FreezePanes, [int]$w.SplitRow, [int]$w.SplitColumn); @{ undo = (OfficeKept $rec) }
}
# Cells that change their colour by themselves: over 5000 red.
function XlRule($x, $o) {
  XlOpen $x; $s = $x.sheet; $a = XlArea $o $XL_MOST; $q = XlTest $o; $r = $s.Range($a.at); $n = [int]$r.FormatConditions.Count; $rec = XlRec $x 'rule' $a.at 5; $rec.count = $n; OfficeKeep $rec; $op = @{ '>' = 5; '<' = 6; '>=' = 7; '<=' = 8; '=' = 3; '<>' = 4 }[$q.sign]
  $v = $(if ($null -ne $q.number) { '=' + (OfficeNum $q.number) } else { '="' + $q.text.Replace('"', '""') + '"' }); $f = $r.FormatConditions.Add(1, $op, $v); [JarvisOffice.Desk]::Set($f.Interior, 'Color', (OfficeColour $o.fill)); [JarvisOffice.Desk]::Set($f.Font, 'Color', (OfficeColour $o.colour))
  if ([int]$r.FormatConditions.Count -ne $n + 1) { OfficeStop 'check' 'Excel did not take the rule.' }; $rec.formula = [string]$r.FormatConditions.Item($n + 1).Formula1; @{ undo = (OfficeKept $rec); hits = (XlHits $s.Range((OfficeArea $a.r1 $a.c1 $a.r2 $a.c1)).Value2 $q) }
}
function XlPage($x, $o) {
  if (-not $x.book) { OfficeStop 'closed' 'No workbook is open.' }; if ($x.book.ProtectStructure) { OfficeStop 'cannot' 'This workbook is protected.' }; $l = $x.book.Worksheets; $name = $null; if (OfficeHas $o 'name') { $name = OfficeText $o.name 31; if ($name -match "[\\/?*\[\]:']" -or $name.Trim() -eq '') { OfficeStop 'cannot' 'A sheet cannot have that name.' }; foreach ($q in $l) { if ([string]$q.Name -eq $name) { OfficeStop 'exists' 'There is a sheet with that name already.' } } }
  $script:touched = $true; $s = $l.Add($none, $l.Item($l.Count)); $rec = XlRec $x 'page' '' 1; $rec.sheet = [string]$s.Name; $script:way = $rec; if ($name) { $s.Name = $name; $rec.sheet = [string]$s.Name; if ([string]$s.Name -cne $name) { OfficeStop 'check' 'The new sheet has another name.' } }; $x.sheet = $s; @{ undo = (OfficeKept $rec); name = [string]$s.Name }
}
function XlTell($x, $o) {
  if (-not $x.sheet) { OfficeStop 'closed' 'No workbook is open.' }; $s = $x.sheet; $fn = OfficeWord $o.fn @('sum', 'average', 'max', 'min', 'count'); $k = [JarvisOffice.Grid]::Figures($s.Range((XlTotal $o)).Value2, 1); if ($k[0] -eq 0 -and $fn -ne 'count') { OfficeStop 'cannot' 'There are no numbers in that column.' }
  if ($k[6] -gt 0 -or $k[7] -gt 0) { OfficeStop 'cannot' "$([int]($k[6] + $k[7])) of those cells hold no real number, so I do not count them silently." }; $v = switch -CaseSensitive ($fn) { 'sum' { $k[1] } 'average' { $k[1] / $k[0] } 'max' { $k[3] } 'min' { $k[2] } 'count' { $k[8] } }; $row = switch -CaseSensitive ($fn) { 'max' { $k[5] } 'min' { $k[4] } default { 0 } }; $who = ''; if ($row -and (OfficeHas $o 'labels')) { $who = ([string]$s.Range((OfficeAt ($o.from + $row - 1) (OfficeInt $o.labels 1 16384))).Text).Trim() }; @{ value = $v; who = $who }
}
function XlGrid($x, $o) { if (-not $x.sheet) { OfficeStop 'closed' 'No workbook is open.' }; $a = XlArea $o 400; $l = @(); for ($r = $a.r1; $r -le $a.r2; $r++) { $row = @(); for ($c = $a.c1; $c -le $a.c2; $c++) { $t = ([string]$x.sheet.Range((OfficeAt $r $c)).Text).Trim(); if ($t.Length -gt 300) { $t = $t.Substring(0, 300) }; $row += $t }; $l += , $row }; @{ rows = $l } }
# The chart as a picture for a slide, into Jarvis's own folder for passing files; server/office/hand.ts takes it away again, also one that a crash left.
function XlPicture($x, $o) { XlOpen $x; $n = [int]$x.sheet.ChartObjects().Count; if (-not $n) { OfficeStop 'cannot' 'There is no chart on this sheet.' }; $c = $x.sheet.ChartObjects($n).Chart; $dir = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), 'jarvis-office'); [void][System.IO.Directory]::CreateDirectory($dir); $p = [System.IO.Path]::Combine($dir, 'jarvis-chart-' + [Guid]::NewGuid().ToString('N') + '.png'); [void]$c.Export($p, 'PNG'); if (-not (Test-Path -LiteralPath $p) -or (Get-Item -LiteralPath $p).Length -eq 0) { OfficeStop 'check' 'Excel did not give me the chart.' }; $t = ''; if ($c.HasTitle) { $t = [string]$c.ChartTitle.Text }; @{ path = $p; title = $t } }
function XlNew($x) { $script:touched = $true; $b = $x.app.Workbooks.Add(); $x.book = $b; $x.win = $b.Windows.Item(1); $x.sheet = $x.win.ActiveSheet; $x.hwnd = [int64]$x.win.Hwnd; $script:touched = $false; @{ hwnd = $x.hwnd } }
function XlRead($x, $o) { if (-not $x.sheet) { OfficeStop 'closed' 'No workbook is open.' }; $c = $x.sheet.Range((OfficeAt (OfficeInt $o.r 1 1048576) (OfficeInt $o.c 1 16384))); $v = $c.Value2; if ($v -is [string] -and $v.Length -gt 2000) { $v = $v.Substring(0, 2000) }; if ($v -is [int]) { $v = $null }; @{ text = ([string]$c.Text).Trim(); value = $v } }
# Takes one change back. $sure: the change itself failed half way, so nothing is compared first.
function XlBack($x, $rec, $sure) {
  if (-not $x.book -or [string]$x.book.Name -ne $rec.book) { OfficeStop 'changed' 'That was in another workbook.' }
  $s = $null; foreach ($q in $x.book.Worksheets) { if ([string]$q.Name -ceq $rec.sheet) { $s = $q } }; if (-not $s) { OfficeStop 'changed' 'That sheet is not there any more.' }
  if ($s.ProtectContents) { OfficeStop 'cannot' 'This sheet is protected.' }
  switch -CaseSensitive ($rec.kind) {
    'cells' {
      $r = $s.Range($rec.at); if (-not $sure -and [JarvisOffice.Grid]::Seal($r.Formula) -ne $rec.after) { OfficeStop 'changed' 'Those cells were changed since.' }; if (-not $sure -and $rec.seen -and (XlLooksSeal $s $rec.looks) -ne $rec.seen) { OfficeStop 'changed' 'The looks of those cells were changed since.' }
      $script:touched = $true; $r.Formula = $rec.was; if ($rec.looks) { XlLooksBack $s $rec.looks }; if ($rec.widths) { foreach ($w in $rec.widths) { [JarvisOffice.Desk]::Set($s.Columns.Item($w[0]), 'ColumnWidth', $w[1]) } }
      if ([JarvisOffice.Grid]::Seal($r.Formula) -ne $rec.before) { OfficeStop 'check' 'Those cells do not hold what they held before.' }
    }
    'sort' {
      $r = $s.Range($rec.at); $a = $rec.area; $now = [JarvisOffice.Grid]::Seal($r.Formula); if ($sure -and $now -eq $rec.before) { return }
      if (-not $sure -and $now -ne $rec.after) { OfficeStop 'changed' 'That table was changed since.' }; if ($s.FilterMode) { OfficeStop 'cannot' 'Some rows are hidden by a filter.' }
      $script:touched = $true
      if ($rec.side -and $rec.order) {
        $n = $s.Range((OfficeArea $a.r1 ($a.c2 + 1) $a.r2 ($a.c2 + 1)))
        if ([JarvisOffice.Grid]::Empty($n.Formula)) { try { $n.Value2 = [JarvisOffice.Grid]::Column($rec.order); [void]$s.Range((OfficeArea $a.r1 $a.c1 $a.r2 ($a.c2 + 1))).Sort($s.Range((OfficeAt $a.r1 ($a.c2 + 1))), 1, $none, $none, $none, $none, $none, 2) } finally { [void]$n.ClearContents() } }
      }
      if ([JarvisOffice.Grid]::Seal($r.Formula) -ne $rec.before) { $r.Formula = $rec.was }
      if ([JarvisOffice.Grid]::Seal($r.Formula) -ne $rec.before) { OfficeStop 'check' 'The rows are not back in their old order.' }
    }
    'chart' {
      $sh = $null; for ($i = 1; $i -le [int]$s.Shapes.Count; $i++) { if ([string]$s.Shapes.Item($i).Name -ceq $rec.at) { $sh = $s.Shapes.Item($i) } }
      if ($sure) { $script:touched = $true; if ($sh) { $sh.Delete() } elseif ([int]$s.Shapes.Count -eq $rec.count + 1) { $s.Shapes.Item($rec.count + 1).Delete() }; return }
      if (-not $sh) { OfficeStop 'changed' 'That chart is not there any more.' }; if ((XlChartSeal $sh) -ne $rec.after) { OfficeStop 'changed' 'You changed that chart since.' }
      $n = [int]$s.Shapes.Count; $script:touched = $true; $sh.Delete(); if ([int]$s.Shapes.Count -ne $n - 1) { OfficeStop 'check' 'The chart is still there.' }
    }
    'filter' {
      $r = $s.Range($rec.at); if (-not $sure -and -not $s.AutoFilterMode) { OfficeStop 'changed' 'That filter is not there any more.' }; $script:touched = $true; if ($s.FilterMode) { $s.ShowAllData() }; if (-not $rec.had -and $s.AutoFilterMode) { $s.AutoFilterMode = $false }
      if ($s.FilterMode) { OfficeStop 'check' 'Some rows are still hidden.' }
    }
    'freeze' {
      $w = $x.win; $now = @([bool]$w.FreezePanes, [int]$w.SplitRow, [int]$w.SplitColumn); if ([string]$x.sheet.Name -cne $rec.sheet) { OfficeStop 'changed' 'That was on another sheet.' }; if (-not $sure -and ($now -join ',') -ne ($rec.now -join ',')) { OfficeStop 'changed' 'You changed that since.' }
      $script:touched = $true; $w.FreezePanes = $false; $w.SplitRow = $rec.old[1]; $w.SplitColumn = $rec.old[2]; if ($rec.old[0]) { $w.FreezePanes = $true }
    }
    'rule' {
      $r = $s.Range($rec.at); $n = [int]$r.FormatConditions.Count; if ($sure) { $script:touched = $true; if ($n -eq $rec.count + 1) { $r.FormatConditions.Item($n).Delete() }; return }
      if ($n -ne $rec.count + 1 -or [string]$r.FormatConditions.Item($n).Formula1 -cne $rec.formula) { OfficeStop 'changed' 'Those rules were changed since.' }; $script:touched = $true; $r.FormatConditions.Item($n).Delete(); if ([int]$r.FormatConditions.Count -ne $rec.count) { OfficeStop 'check' 'The rule is still there.' }
    }
    'page' {
      if ([int]$s.Shapes.Count -or -not [JarvisOffice.Grid]::Empty($s.UsedRange.Formula)) { OfficeStop 'changed' 'There is something on that sheet now, so I leave it.' }; $n = [int]$x.book.Worksheets.Count; $script:touched = $true; [void]$s.Delete(); if ([int]$x.book.Worksheets.Count -ne $n - 1) { OfficeStop 'check' 'The sheet is still there.' }
    }
    default { OfficeStop 'cannot' 'I do not know how to take that back.' }
  }
}


# ---- Word
$WD_PLAIN = -1; $WD_STYLE = @{ title = -63; subtitle = -75; heading = -2; heading2 = -3; bullet = -49; number = -50 }
function WdSee($app, $hwnd) {
  $win = $null; foreach ($w in $app.Windows) { if (OfficeSame $w.Hwnd $hwnd) { $win = $w; break } }
  if (-not $win) { if ($app.Documents.Count -eq 0) { return @{ app = $app; hwnd = $hwnd } }; OfficeStop 'other' 'That window is not a letter I can write in.' }
  @{ app = $app; hwnd = $hwnd; win = $win; doc = $win.Document }
}
function WdOpen($x) { if (-not $x.doc) { OfficeStop 'closed' 'No document is open.' }; if ($x.doc.ReadOnly -and $x.doc.Path -eq '') { OfficeStop 'cannot' 'This document can only be read.' }; if ([int]$x.doc.ProtectionType -ne -1) { OfficeStop 'cannot' 'This document is protected.' } }
function WdText($r) { ([string]$r.Text).Replace("`r`a", "`t").Replace("`r", "`n").Replace("`v", "`n").Replace("`a", '') }
function WdSeal($x) { [JarvisOffice.Grid]::SealText([string]$x.doc.Content.Text) }
function WdFacts($x, $o) {
  if (-not $x.doc) { return @{ app = 'word'; open = $false } }
  $d = $x.doc; $end = [int]$d.Content.End; $tail = WdText $d.Range([Math]::Max(0, $end - 2000), $end); if ($tail.EndsWith("`n")) { $tail = $tail.Substring(0, $tail.Length - 1) }
  $first = WdText $d.Paragraphs.Item(1).Range; if ($first.Length -gt 200) { $first = $first.Substring(0, 200) }; $s = $x.win.Selection
  $pages = $null; if ($o.pages -eq $true) { $d.Repaginate(); $pages = [int]$d.ComputeStatistics(2) }
  @{ pages = $pages; app = 'word'; open = $true; name = [string]$d.Name; path = [string]$d.FullName; filed = ([string]$d.Path -ne ''); saved = [bool]$d.Saved; readonly = [bool]$d.ReadOnly; locked = ([int]$d.ProtectionType -ne -1); size = ($end - 1); paragraphs = [int]$d.Paragraphs.Count; tables = [int]$d.Tables.Count; first = $first.Trim(); tail = $tail; whole = ($end -le 2000); selected = ([int]$s.End - [int]$s.Start); atEnd = ([int]$s.End -ge $end - 1) }
}
# Everything one order does to the letter is one step in Word's own list, so one Ctrl and Z takes it back too.
function WdChange($x, $myWhat, $myDo) { # the names in here are its own: PowerShell shows them to the block it calls
  WdOpen $x; $myRec = @{ app = 'word'; hwnd = $x.hwnd; doc = [string]$x.doc.Name; kind = 'word'; size = 1; before = (WdSeal $x); looks = @() }; $myUndo = $x.app.UndoRecord; $myOpen = $false; $myOut = $null
  try { $myUndo.StartCustomRecord("Jarvis: $myWhat"); $myOpen = $true } catch { OfficeStop 'noundo' 'This Word cannot take it back in one step.' }
  $script:touched = $true
  try { $myOut = @(& $myDo $myRec)[-1] } catch { $myWhy = $_; $myUndo.EndCustomRecord(); $myOpen = $false; if ((WdSeal $x) -ne $myRec.before -or $myRec.looks.Count) { [void]$x.doc.Undo(1) }; if ((WdSeal $x) -eq $myRec.before) { $script:touched = $false }; throw $myWhy } finally { if ($myOpen) { $myUndo.EndCustomRecord() } }
  $myRec.after = WdSeal $x; $myOut.undo = OfficeKept $myRec; $myOut
}
function WdLook($r) { (@($r.Font.Bold, $r.Font.Italic, $r.Font.Underline, $r.Font.Size, $r.Font.Color, $r.ParagraphFormat.Alignment) | ForEach-Object { [string]$_ }) -join ',' }
function WdBack($x, $rec) {
  if (-not $x.doc -or [string]$x.doc.Name -ne $rec.doc) { OfficeStop 'changed' 'That was in another document.' }; if ((WdSeal $x) -ne $rec.after) { OfficeStop 'changed' 'The letter was changed since.' }
  foreach ($l in $rec.looks) { if ((WdLook $x.doc.Range($l.from, $l.to)) -ne $l.after) { OfficeStop 'changed' 'The looks of that text were changed since.' } }
  $script:touched = $true; [void]$x.doc.Undo(1); $ok = (WdSeal $x) -eq $rec.before; foreach ($l in $rec.looks) { if ($ok -and (WdLook $x.doc.Range($l.from, $l.to)) -ne $l.before) { $ok = $false } }
  if (-not $ok) { [void]$x.doc.Redo(1); if ((WdSeal $x) -eq $rec.after) { $script:touched = $false }; OfficeStop 'changed' 'Something else was done in the letter since.' }
}
function WdDress($r, $o) {
  if (OfficeHas $o 'bold') { [JarvisOffice.Desk]::Set($r.Font, 'Bold', ([int]($o.bold -eq $true))) }; if (OfficeHas $o 'italic') { [JarvisOffice.Desk]::Set($r.Font, 'Italic', ([int]($o.italic -eq $true))) }; if (OfficeHas $o 'underline') { [JarvisOffice.Desk]::Set($r.Font, 'Underline', ([int]($o.underline -eq $true))) }
  if (OfficeHas $o 'size') { [JarvisOffice.Desk]::Set($r.Font, 'Size', ([double](OfficeInt $o.size 6 200))) }; if (OfficeHas $o 'colour') { [JarvisOffice.Desk]::Set($r.Font, 'Color', (OfficeColour $o.colour)) }
  if (OfficeHas $o 'align') { [JarvisOffice.Desk]::Set($r.ParagraphFormat, 'Alignment', $(switch -CaseSensitive ((OfficeWord $o.align @('left', 'centre', 'right'))) { 'left' { 0 } 'centre' { 1 } 'right' { 2 } })) }
}
function WdLike($r, $o) { # do the letters look as they were asked to
  (-not (OfficeHas $o 'bold') -or ([int]$r.Font.Bold -ne 0) -eq ($o.bold -eq $true)) -and (-not (OfficeHas $o 'italic') -or ([int]$r.Font.Italic -ne 0) -eq ($o.italic -eq $true)) -and (-not (OfficeHas $o 'underline') -or ([int]$r.Font.Underline -ne 0) -eq ($o.underline -eq $true)) -and (-not (OfficeHas $o 'size') -or [double]$r.Font.Size -eq [double]$o.size) -and (-not (OfficeHas $o 'colour') -or [int]$r.Font.Color -eq (OfficeColour $o.colour))
}
function WdShow($x, $r) { try { $x.win.ScrollIntoView($r) } catch { } }
# New paragraphs at the end. Their looks are their own: a heading before them does not make them headings.
function WdWrite($x, $o) {
  $l = @($o.lines); if ($l.Count -lt 1 -or $l.Count -gt 200) { OfficeStop 'cannot' 'That is not a text I can write.' }
  $list = @(); foreach ($q in $l) { $list += @{ text = (OfficeText $q.text 20000).Replace("`n", "`v"); style = (OfficeWord $q.style @('plain', 'title', 'subtitle', 'heading', 'heading2', 'bullet', 'number')); o = $q } }
  WdChange $x 'write' {
    param($rec)
    $d = $x.doc; $was = [int]$d.Content.End - 1; $p = $d.Paragraphs.Item($d.Paragraphs.Count).Range; $go = ($o.on -eq $true) -and ($list.Count -ge 1); $fresh = ([string]$p.Text).Trim("`r", "`a", ' ') -eq ''
    $text = ''; $from = $was
    for ($i = 0; $i -lt $list.Count; $i++) {
      $q = $list[$i]; if (-not ($i -eq 0 -and ($fresh -or $go))) { $d.Content.InsertParagraphAfter(); $text += "`r" }
      $e = [int]$d.Content.End - 1; $d.Range($e, $e).InsertAfter($q.text); $text += $q.text; $r = $d.Range($e, [int]$d.Content.End - 1)
      if (-not ($i -eq 0 -and $go)) {
        $style = [int]$r.ParagraphFormat.OutlineLevel; if ($q.style -ne 'plain') { $r.Style = $WD_STYLE[$q.style] } elseif ($style -ne 10 -or [int]$r.ListFormat.ListType -ne 0 -or $i -gt 0) { $r.Style = $WD_PLAIN }
        $r.Font.Reset(); WdDress $r $q.o; if ($q.o.page -eq $true) { $r.ParagraphFormat.PageBreakBefore = -1 } elseif ([int]$r.ParagraphFormat.PageBreakBefore -ne 0) { $r.ParagraphFormat.PageBreakBefore = 0 }
      }
    }
    $now = $d.Range($from, [int]$d.Content.End - 1); if ([string]$now.Text -cne $text -and $text -ne '') { OfficeStop 'check' 'The letter does not hold what I wrote.' }
    [void]$x.win.Selection.EndKey(6); WdShow $x $now; @{ size = $text.Length }
  }
}
# A few words into the last paragraph, `back` letters before its end; `was` is what must stand right before that place, so that a letter changed since is left alone. `take`: so many letters right after it are replaced (dots, a line to fill in).
function WdSlip($x, $o) {
  $text = OfficeText $o.text 400; $back = OfficeInt $o.back 0 2000; $take = OfficeInt $o.take 0 60; $was = OfficeText $o.was 60; if ($text -match "[`n`t]") { OfficeStop 'cannot' 'That does not fit into a sentence.' }
  WdChange $x 'insert' {
    param($rec)
    $d = $x.doc; $size = [int]$d.Content.End - 1; $at = $size - $back; $old = [string]$d.Content.Text; if ($at -lt $was.Length -or $take -gt $back -or [string]$d.Range($at - $was.Length, $at).Text -cne $was) { OfficeStop 'changed' 'The letter is not what it was a moment ago.' }
    $r = $d.Range($at, $at + $take); if ($take) { $r.Text = $text } else { $r.InsertAfter($text) }; $lead = $text.Length - $text.TrimStart().Length; $r = $d.Range($at + $lead, $at + $text.TrimEnd().Length)
    if ($take -or $o.bold -ne $true) { [JarvisOffice.Desk]::Set($r.Font, 'Bold', 0) }; if ($o.bold -eq $true) { [JarvisOffice.Desk]::Set($r.Font, 'Bold', 1) }
    if ([string]$d.Range($at, $at + $text.Length).Text -cne $text -or [int]$d.Content.End - 1 -ne $size - $take + $text.Length) { OfficeStop 'check' 'It does not stand where it should.' }; if (([int]$r.Font.Bold -ne 0) -ne ($o.bold -eq $true)) { OfficeStop 'check' 'It is there, but it does not look as asked.' }
    WdShow $x $r; $a = [Math]::Max(0, $at - 40); $b = [Math]::Min([int]$d.Content.End - 1, $at + $text.Length + 40); @{ around = (WdText $d.Range($a, $b)) }
  }
}

# The places where these words stand. Word's own search, with its special signs switched off.
function WdFind($x, $phrase, $most) {
  $l = @(); if ($phrase.Trim() -eq '' -or $phrase -match "[`n`t]") { OfficeStop 'cannot' 'I cannot look for that.' }; if ($phrase.Length -gt 200) { OfficeStop 'cannot' 'That is too long to look for.' }; $r = $x.doc.Content; $f = $r.Find; $f.ClearFormatting(); $f.Text = $phrase.Replace('^', '^^'); $f.Forward = $true; $f.Wrap = 0; $f.Format = $false; $f.MatchCase = $false; $f.MatchWildcards = $false; $f.MatchSoundsLike = $false; $f.MatchAllWordForms = $false; $f.MatchWholeWord = ($phrase -match '^[\p{L}\p{N}]+$')
  while ($l.Count -lt $most -and $f.Execute()) { if ([string]$r.Text -ne $phrase) { break }; $l += , @([int]$r.Start, [int]$r.End); $e = [int]$r.End; $r.Collapse(0); if ([int]$r.Start -lt $e) { break } }; , $l
}
function WdSeek($x, $o) { if (-not $x.doc) { OfficeStop 'closed' 'No document is open.' }; $l = WdFind $x (OfficeText $o.phrase 200) 500; @{ n = @($l).Count } }
function WdDressUp($x, $o) {
  $what = OfficeWord $o.what @('title', 'last', 'all', 'phrase', 'chosen'); $phrase = ''; if ($what -ceq 'phrase') { $phrase = OfficeText $o.phrase 200 }; $n = 0; foreach ($k in 'bold', 'italic', 'underline', 'size', 'bigger', 'colour', 'align') { if (OfficeHas $o $k) { $n++ } }; if (-not $n) { OfficeStop 'cannot' 'I do not know which looks you mean.' }; WdOpen $x; $d = $x.doc
  $at = @(); switch -CaseSensitive ($what) {
    'phrase' { $at = WdFind $x $phrase 100; if (-not @($at).Count) { OfficeStop 'cannot' 'I do not find these words in the letter.' } }
    'all' { $at = @(, @(0, [int]$d.Content.End)) } 'chosen' { $q = $x.win.Selection; if ([int]$q.End -le [int]$q.Start) { OfficeStop 'cannot' 'Nothing is marked in the letter.' }; $at = @(, @([int]$q.Start, [int]$q.End)) }
    default { $c = [int]$d.Paragraphs.Count; $i = 1; $step = 1; if ($what -ceq 'last') { $i = $c; $step = -1 }; while ($i -ge 1 -and $i -le $c -and ([string]$d.Paragraphs.Item($i).Range.Text).Trim("`r", "`a", ' ', "`t") -eq '') { $i += $step }; if ($i -lt 1 -or $i -gt $c) { OfficeStop 'cannot' 'There is no text in this document.' }; $q = $d.Paragraphs.Item($i).Range; $at = @(, @([int]$q.Start, [int]$q.End)) }
  }
  WdChange $x 'looks' {
    param($rec)
    foreach ($p in $at) { $r = $d.Range($p[0], $p[1]); $l = @{ from = $p[0]; to = $p[1]; before = (WdLook $r) }; $rec.looks += $l; WdDress $r $o; if (OfficeHas $o 'bigger') { $z = [double]$r.Font.Size; if ($z -gt 1000 -or $z -le 0) { $z = 11 }; $z = [Math]::Round($z * $(if ($o.bigger -eq $true) { 1.4 } else { 0.75 })); [JarvisOffice.Desk]::Set($r.Font, 'Size', ([Math]::Max(6, [Math]::Min(200, $z)))) }; if (-not (WdLike $r $o)) { OfficeStop 'check' 'The text does not look as it should.' }; $l.after = WdLook $r }
    WdShow $x $d.Range($at[0][0], $at[0][1]); @{ n = @($at).Count; size = [double]$d.Range($at[0][0], $at[0][1]).Font.Size }
  }
}
function WdSwap($x, $o) {
  $find = OfficeText $o.find 200; $put = OfficeText $o.put 400; $n = OfficeInt $o.n 1 500; if ($put -match "[`n`t]") { OfficeStop 'cannot' 'That does not fit into a sentence.' }; WdOpen $x; $at = WdFind $x $find 500; if ($at.Count -ne $n) { OfficeStop 'changed' 'The letter is not what it was a moment ago.' }
  WdChange $x 'replace' {
    param($rec)
    $d = $x.doc; $size = [int]$d.Content.End; for ($i = $at.Count - 1; $i -ge 0; $i--) { $r = $d.Range($at[$i][0], $at[$i][1]); $r.Text = $put; if ([string]$d.Range($at[$i][0], $at[$i][0] + $put.Length).Text -cne $put) { OfficeStop 'check' 'The new words do not stand where they should.' } }
    if ([int]$d.Content.End -ne $size + $n * ($put.Length - $find.Length)) { OfficeStop 'check' 'The letter is not as long as it should be now.' }; WdShow $x $d.Range($at[0][0], $at[0][0] + $put.Length); @{ n = $n }
  }
}
function WdTable($x, $o) {
  $rows = @($o.rows); if ($rows.Count -lt 1 -or $rows.Count -gt 60) { OfficeStop 'cannot' 'That is not a table I can write.' }; $wide = @($rows[0]).Count; if ($wide -lt 1 -or $wide -gt 12) { OfficeStop 'cannot' 'That is not a table I can write.' }; $l = @(); foreach ($q in $rows) { $row = @($q); if ($row.Count -ne $wide) { OfficeStop 'cannot' 'The rows are not of one length.' }; $l += (@($row | ForEach-Object { (OfficeText $_ 300) -replace "[`n`t]+", ' ' }) -join "`t") }
  WdChange $x 'table' {
    param($rec)
    $d = $x.doc; $n = [int]$d.Tables.Count; $p = $d.Paragraphs.Item($d.Paragraphs.Count).Range; if (([string]$p.Text).Trim("`r", ' ') -ne '') { $d.Content.InsertParagraphAfter() }; $e = [int]$d.Content.End - 1; $d.Range($e, $e).InsertAfter(($l -join "`r")); $d.Content.InsertParagraphAfter(); $r = $d.Range($e, [int]$d.Content.End - 1); $r.Style = $WD_PLAIN; $r.Font.Reset()
    $t = $d.Range($e, [int]$d.Content.End - 1).ConvertToTable("`t", $rows.Count, $wide); $t.Borders.Enable = 1; if ($o.head -eq $true) { [JarvisOffice.Desk]::Set($t.Rows.Item(1).Range.Font, 'Bold', 1) }
    if ([int]$d.Tables.Count -ne $n + 1 -or [int]$t.Rows.Count -ne $rows.Count -or [int]$t.Columns.Count -ne $wide) { OfficeStop 'check' 'The table did not come out as it should.' }; $c = ([string]$t.Cell($rows.Count, $wide).Range.Text).Trim("`r", "`a"); if ($c -cne ($l[-1] -split "`t")[-1]) { OfficeStop 'check' 'The table holds something else than I wrote.' }
    [void]$x.win.Selection.EndKey(6); WdShow $x $t.Range; @{ rows = $rows.Count }
  }
}
function WdNew($x) { $script:touched = $true; $d = $x.app.Documents.Add(); $x.doc = $d; $x.win = $d.ActiveWindow; $x.hwnd = [int64]$x.win.Hwnd; $script:touched = $false; @{ hwnd = $x.hwnd } }

# ---- files: a new name in one of the owner's folders, or the same file again. Never over another file without a yes.
function OfficeSave($x, $o) {
  $f = $x.book; if ($x.which -eq 'word') { $f = $x.doc }; if ($x.which -eq 'powerpoint') { $f = $x.deck }; if (-not $f) { OfficeStop 'closed' 'Nothing is open there.' }
  if (-not (OfficeHas $o 'path')) { if ([string]$f.Path -eq '') { OfficeStop 'cannot' 'It has no name yet.' }; if ($f.ReadOnly) { OfficeStop 'cannot' 'This file can only be read. Save it under another name.' }; $script:touched = $true; $f.Save(); if (-not $f.Saved) { OfficeStop 'check' 'It still says that it is not saved.' }; $script:touched = $false; return @{ path = [string]$f.FullName } }
  $kinds = @{ excel = @('.xlsx'); word = @('.docx'); powerpoint = @('.pptx') }; $pdf = $o.pdf -eq $true; $p = OfficePath $o.path $(if ($pdf) { @('.pdf') } else { $kinds[$x.which] })
  $there = Test-Path -LiteralPath $p; if ($there -and $o.over -ne $true) { OfficeStop 'exists' 'There is already a file with that name.' }
  if (-not $pdf -and $f.HasVBProject) { OfficeStop 'cannot' 'This file holds macros, and they would be lost.' }
  $script:touched = $true; $start = Get-Date
  if ($pdf) { switch -CaseSensitive ($x.which) { 'excel' { $x.sheet.ExportAsFixedFormat(0, $p) } 'word' { $f.ExportAsFixedFormat($p, 17) } 'powerpoint' { $f.SaveCopyAs($p, 32) } } }
  else {
    $quiet = $x.app.DisplayAlerts; try { if ($there) { $x.app.DisplayAlerts = $(if ($x.which -eq 'powerpoint') { 1 } elseif ($x.which -eq 'word') { 0 } else { $false }) }; switch -CaseSensitive ($x.which) { 'excel' { $f.SaveAs($p, 51) } 'word' { $f.SaveAs2($p, 16) } 'powerpoint' { $f.SaveAs($p, 24) } } } finally { $x.app.DisplayAlerts = $quiet }
    if ([string]$f.Name -ne [System.IO.Path]::GetFileName($p) -or -not $f.Saved) { OfficeStop 'check' 'It was not saved under that name.' }
  }
  $i = Get-Item -LiteralPath $p -ErrorAction SilentlyContinue; if (-not $i -or $i.Length -eq 0 -or $i.LastWriteTime -lt $start.AddSeconds(-3)) { OfficeStop 'check' 'I do not find the file afterwards.' }
  $script:touched = $false; @{ path = $p }
}

# ---- PowerPoint
function PpWindow($hwnd) { try { $w = [JarvisOffice.Desk]::Of([int64]$hwnd); if ($w -and $w.Presentation) { return $w } } catch { }; $null } # without the number of the window, see Desk
function PpShown($app, $hwnd) { # the show in this window, when shows do not tell their number either
  try { if ([JarvisOffice.Desk]::Kind([int64]$hwnd) -cne 'screenClass') { return $null }; $l = @($app.SlideShowWindows); if ($l.Count -eq 1) { return $l[0] }; $t = [JarvisOffice.Desk]::Title([int64]$hwnd); $l = @($l | Where-Object { $t.EndsWith([string]$_.Presentation.Name) }); if ($l.Count -eq 1) { return $l[0] } } catch { }; $null
}
function PpSee($app, $hwnd) {
  $w = PpShown $app $hwnd; if ($w) { return @{ app = $app; hwnd = $hwnd; deck = $w.Presentation; show = $w } }
  foreach ($w in $app.SlideShowWindows) { if (OfficeSame $w.HWND $hwnd) { return @{ app = $app; hwnd = $hwnd; deck = $w.Presentation; show = $w } } }
  $win = $null; if ($app.Windows.Count -and (OfficeSame $app.HWND $hwnd)) { $win = $app.ActiveWindow } else { foreach ($w in $app.Windows) { $h = $null; try { $h = $w.HWND } catch { }; if ($null -ne $h -and (OfficeSame $h $hwnd)) { $win = $w } } }; if (-not $win) { $win = PpWindow $hwnd }
  if (-not $win) { if ($app.Presentations.Count -eq 0) { return @{ app = $app; hwnd = $hwnd } }; OfficeStop 'other' 'That window is not a presentation I can work in.' }
  $x = @{ app = $app; hwnd = $hwnd; win = $win; deck = $win.Presentation }; foreach ($w in $app.SlideShowWindows) { if ([string]$w.Presentation.FullName -eq [string]$x.deck.FullName) { $x.show = $w } }; $x
}
function PpOpen($x) { if (-not $x.deck) { OfficeStop 'closed' 'No presentation is open.' }; if ([int]$x.deck.ReadOnly -ne 0 -and [string]$x.deck.Path -eq '') { OfficeStop 'cannot' 'This presentation can only be read.' } }
function PpAt($x) { if ($x.show) { return [int]$x.show.View.Slide.SlideIndex }; if ([int]$x.deck.Slides.Count -eq 0) { return 0 }; try { [int]$x.win.View.Slide.SlideIndex } catch { 0 } }
function PpKind($h) { # what a shape is for the owner
  if ([int]$h.Type -eq 14) { switch ([int]$h.PlaceholderFormat.Type) { 1 { return 'title' } 3 { return 'title' } 4 { return 'subtitle' } 2 { return 'points' } 7 { return 'points' } } }; if ([int]$h.HasTable -ne 0) { return 'table' }; if ([int]$h.HasChart -ne 0) { return 'chart' }; if (@(13, 11) -contains [int]$h.Type) { return 'picture' }; if ([int]$h.HasTextFrame -ne 0) { return 'text' }; 'other'
}
function PpText($h) { if ([int]$h.HasTextFrame -ne 0) { ([string]$h.TextFrame.TextRange.Text).Replace("`r", "`n").Replace("`v", "`n") } else { '' } }
function PpFacts($x) {
  if (-not $x.deck) { return @{ app = 'powerpoint'; open = $false } }; $d = $x.deck; $at = PpAt $x; $l = @(); if ($at) { foreach ($h in $d.Slides.Item($at).Shapes) { $t = PpText $h; if ($t.Length -gt 300) { $t = $t.Substring(0, 300) }; $l += @{ kind = (PpKind $h); text = $t }; if ($l.Count -ge 40) { break } } }
  @{ app = 'powerpoint'; open = $true; name = [string]$d.Name; path = [string]$d.FullName; filed = ([string]$d.Path -ne ''); saved = ([int]$d.Saved -ne 0); readonly = ([int]$d.ReadOnly -ne 0); slides = [int]$d.Slides.Count; at = $at; showing = ($null -ne $x.show); shapes = $l }
}
function PpSeal($s) { $b = New-Object System.Text.StringBuilder; foreach ($h in $s.Shapes) { [void]$b.Append((@([string]$h.Name, [int]$h.Type, (PpText $h), [Math]::Round([double]$h.Left), [Math]::Round([double]$h.Top), [Math]::Round([double]$h.Width), [Math]::Round([double]$h.Height)) -join '|')).Append("`n") }; [JarvisOffice.Grid]::SealText($b.ToString()) }
# For a slide we drew: also its colours and letters, so that a change by hand is noticed before it is drawn again.
function PpMark($s) { $b = New-Object System.Text.StringBuilder; [void]$b.Append((PpSeal $s)); foreach ($h in $s.Shapes) { $l = @(); try { $l += [string]$h.Fill.Visible; $l += [string]$h.Fill.ForeColor.RGB } catch { }; try { $l += [string]$h.Line.Visible; $l += [string]$h.Line.ForeColor.RGB } catch { }; try { if ($h.HasTextFrame) { $f = $h.TextFrame.TextRange.Font; $l += [string]$f.Size; $l += [string]$f.Color.RGB; $l += [string]$f.Bold; $l += [string]$f.Name } } catch { }; [void]$b.Append(($l -join '|')).Append("`n") }; [JarvisOffice.Grid]::SealText($b.ToString()) }
function PpRec($x, $kind, $s) { @{ app = 'powerpoint'; hwnd = $x.hwnd; deck = [string]$x.deck.Name; kind = $kind; slide = [int]$s.SlideID; size = 5 } }
function PpKeep($x, $rec, $s) { $rec.after = PpSeal $s; OfficeKept $rec }
function PpStart($x, $rec) { try { $x.app.StartNewUndoEntry() } catch { }; OfficeKeep $rec } # the owner's own Ctrl and Z then takes the whole order too
function PpGo($x, $n) { if ($x.show) { $x.show.View.GotoSlide($n) } else { $x.win.View.GotoSlide($n) } }
function PpHere($x) { PpOpen $x; $n = PpAt $x; if (-not $n) { OfficeStop 'cannot' 'There is no slide in front.' }; $x.deck.Slides.Item($n) }
function PpPlace($s, $where) { foreach ($h in $s.Shapes) { if ((PpKind $h) -ceq $where) { return $h } }; if ($where -ceq 'subtitle') { return (PpPlace $s 'points') }; $null }
function PpLines($o) { $l = @($o.lines); if ($l.Count -lt 1 -or $l.Count -gt 30) { OfficeStop 'cannot' 'That is not a text for a slide.' }; (@($l | ForEach-Object { (OfficeText $_ 500).Replace("`n", ' ') }) -join "`r") }
function PpPage($x, $o) {
  PpOpen $x; $n = [int]$x.deck.Slides.Count; $at = (PpAt $x) + 1; if ($o.end -eq $true) { $at = $n + 1 }; $title = (OfficeText $o.title 300).Replace("`n", ' '); $points = $null; if (OfficeHas $o 'lines') { $points = PpLines $o }; $script:touched = $true; try { $x.app.StartNewUndoEntry() } catch { }
  $s = $x.deck.Slides.Add($at, $(if ($points) { 2 } elseif ($o.first -eq $true) { 1 } else { 11 })); $rec = PpRec $x 'page' $s; $script:way = $rec
  if ($title) { $s.Shapes.Title.TextFrame.TextRange.Text = $title }; if ($points) { $h = PpPlace $s 'points'; if (-not $h) { OfficeStop 'check' 'The new slide has no place for points.' }; $h.TextFrame.TextRange.Text = $points }; PpGo $x $at
  if ([int]$x.deck.Slides.Count -ne $n + 1 -or ($title -and [string]$s.Shapes.Title.TextFrame.TextRange.Text -cne $title) -or ($points -and [string](PpPlace $s 'points').TextFrame.TextRange.Text -cne $points)) { OfficeStop 'check' 'The new slide does not hold what I wrote.' }; @{ undo = (PpKeep $x $rec $s); at = $at }
}
function PpWords($x, $o) {
  $s = PpHere $x; $where = OfficeWord $o.where @('title', 'subtitle', 'points'); $t = PpLines $o; $h = PpPlace $s $where; if (-not $h) { OfficeStop 'cannot' "This slide has no place for that." }; $r = $h.TextFrame.TextRange; $was = [string]$r.Text; if ($was.Trim() -ne '') { if ($o.add -eq $true) { $t = $was.TrimEnd("`r") + "`r" + $t } elseif ($o.over -ne $true) { OfficeStop 'full' 'Something stands there already.' } }
  $rec = PpRec $x 'words' $s; $rec.shape = [int]$h.Id; $rec.was = $was; PpStart $x $rec; $r.Text = $t; if ([string]$h.TextFrame.TextRange.Text -cne $t) { OfficeStop 'check' 'The slide does not hold what I wrote.' }; @{ undo = (PpKeep $x $rec $s) }
}
function PpDress($x, $o) { # how a text of this slide looks: one style per part, or nothing is done
  $s = PpHere $x; $h = PpPlace $s (OfficeWord $o.where @('title', 'subtitle', 'points')); if (-not $h -or (PpText $h).Trim() -eq '') { OfficeStop 'cannot' 'Nothing is written there yet.' }; $n = 0; foreach ($k in 'bold', 'italic', 'underline', 'size', 'bigger', 'colour') { if (OfficeHas $o $k) { $n++ } }; if (-not $n) { OfficeStop 'cannot' 'I do not know which looks you mean.' }
  $r = $h.TextFrame.TextRange; $f = $r.Font; $rec = PpRec $x 'looks' $s; $rec.shape = [int]$h.Id; $rec.was = @([int]$f.Bold, [int]$f.Italic, [int]$f.Underline, [double]$f.Size, [int]$f.Color.RGB, [int]$f.Color.ObjectThemeColor); if ($rec.was[0] -eq -2 -or $rec.was[1] -eq -2 -or $rec.was[2] -eq -2 -or $rec.was[3] -le 0) { OfficeStop 'noundo' 'Those words do not all look alike.' }; PpStart $x $rec
  if (OfficeHas $o 'bold') { [JarvisOffice.Desk]::Set($f, 'Bold', $(if ($o.bold -eq $true) { -1 } else { 0 })) }; if (OfficeHas $o 'italic') { [JarvisOffice.Desk]::Set($f, 'Italic', $(if ($o.italic -eq $true) { -1 } else { 0 })) }; if (OfficeHas $o 'underline') { [JarvisOffice.Desk]::Set($f, 'Underline', $(if ($o.underline -eq $true) { -1 } else { 0 })) }; if (OfficeHas $o 'colour') { [JarvisOffice.Desk]::Set($f.Color, 'RGB', (OfficeColour $o.colour)) }
  $z = $rec.was[3]; if (OfficeHas $o 'size') { $z = [double](OfficeInt $o.size 6 200) } elseif (OfficeHas $o 'bigger') { $z = [Math]::Max(6, [Math]::Min(200, [Math]::Round($z * $(if ($o.bigger -eq $true) { 1.4 } else { 0.75 })))) }; if ($z -ne $rec.was[3]) { [JarvisOffice.Desk]::Set($f, 'Size', $z) }
  if (((OfficeHas $o 'bold') -and ([int]$f.Bold -ne 0) -ne ($o.bold -eq $true)) -or ((OfficeHas $o 'colour') -and [int]$f.Color.RGB -ne (OfficeColour $o.colour)) -or [Math]::Abs([double]$f.Size - $z) -gt 0.6) { OfficeStop 'check' 'The words do not look as they should.' }; @{ undo = (PpKeep $x $rec $s); size = [double]$f.Size }
}
function PpRoom($x, $s) { # the free part of the slide under its title
  $w = [double]$x.deck.PageSetup.SlideWidth; $h = [double]$x.deck.PageSetup.SlideHeight; $top = $h * 0.08; $t = PpPlace $s 'title'; if ($t) { $top = [double]$t.Top + [double]$t.Height + 10 }; if ($top -gt $h * 0.6) { $top = $h * 0.28 }; @{ left = $w * 0.08; top = $top; width = $w * 0.84; height = $h * 0.94 - $top }
}
function PpTable($x, $o) {
  $s = PpHere $x; $rows = @($o.rows); if ($rows.Count -lt 1 -or $rows.Count -gt 25) { OfficeStop 'cannot' 'That table does not fit on a slide.' }; $wide = @($rows[0]).Count; if ($wide -lt 1 -or $wide -gt 8) { OfficeStop 'cannot' 'That table does not fit on a slide.' }; foreach ($q in $rows) { if (@($q).Count -ne $wide) { OfficeStop 'cannot' 'The rows are not of one length.' } }
  $m = PpRoom $x $s; $rec = PpRec $x 'shape' $s; $n = [int]$s.Shapes.Count; PpStart $x $rec; $high = [Math]::Min($m.height, 30 * $rows.Count); $h = $s.Shapes.AddTable($rows.Count, $wide, $m.left, $m.top, $m.width, $high); $rec.shape = [int]$h.Id; $size = 18; if ($rows.Count -gt 10) { $size = 12 }
  for ($i = 1; $i -le $rows.Count; $i++) { for ($k = 1; $k -le $wide; $k++) { $r = $h.Table.Cell($i, $k).Shape.TextFrame.TextRange; $r.Text = (OfficeText @($rows[$i - 1])[$k - 1] 300).Replace("`n", ' '); [JarvisOffice.Desk]::Set($r.Font, 'Size', $size) } }
  $need = @(); $all = 0; for ($k = 0; $k -lt $wide; $k++) { $q = 5; foreach ($row in $rows) { $q = [Math]::Max($q, [Math]::Min(40, ([string]@($row)[$k]).Length + 2)) }; $need += $q; $all += $q }; for ($k = 1; $k -le $wide; $k++) { [JarvisOffice.Desk]::Set($h.Table.Columns.Item($k), 'Width', ($m.width * $need[$k - 1] / $all)) } # as wide as their words need
  $h.Table.FirstRow = -1; $h.Table.HorizBanding = -1; for ($i = 1; $i -le $rows.Count; $i++) { [JarvisOffice.Desk]::Set($h.Table.Rows.Item($i), 'Height', ($high / $rows.Count)) } # PowerPoint's own table: a dark line of names, light rows; its colours follow those of the slides
  for ($k = 1; $k -le $wide; $k++) { $num = $rows.Count -gt 1; for ($i = 1; $i -lt $rows.Count; $i++) { if ([string]@($rows[$i])[$k - 1] -notmatch '^\W{0,3}\d[\d.,]*\s?\W{0,2}$') { $num = $false } }; for ($i = 1; $i -le $rows.Count; $i++) { $f = $h.Table.Cell($i, $k).Shape.TextFrame; [JarvisOffice.Desk]::Set($f, 'VerticalAnchor', 3); if ($num) { [JarvisOffice.Desk]::Set($f.TextRange.ParagraphFormat, 'Alignment', 3) } } } # numbers to the right
  $c = $null; for ($k = 1; $k -le $wide; $k++) { $q = [int]$h.Table.Cell(1, $k).Shape.TextFrame.TextRange.Font.Color.RGB; if ($null -eq $c) { $c = $q } elseif ($q -ne $c) { OfficeStop 'check' 'The names over the table do not look alike.' } }
  if ([int]$s.Shapes.Count -lt $n -or [int]$h.HasTable -eq 0 -or [string]$h.Table.Cell($rows.Count, $wide).Shape.TextFrame.TextRange.Text -cne (OfficeText @($rows[-1])[$wide - 1] 300).Replace("`n", ' ')) { OfficeStop 'check' 'The table did not come out as it should.' }; @{ undo = (PpKeep $x $rec $s) }
}
function PpFile($v) { $p = OfficeText $v 260; if ($p -notmatch '^[A-Za-z]:\\[^:*?"<>|/\n\t]+\.(png|jpe?g|gif|bmp)$' -or $p -match '(^|\\)\.{1,2}(\\|$)') { OfficeStop 'cannot' 'That is not a picture I can put in.' }; if (-not (Test-Path -LiteralPath $p -PathType Leaf)) { OfficeStop 'cannot' 'I do not find that picture any more.' }; $p }
function PpPicture($x, $o) {
  $p = PpFile $o.path
  $s = PpHere $x; $m = PpRoom $x $s; $n = [int]$s.Shapes.Count; $rec = PpRec $x 'shape' $s; PpStart $x $rec; $h = $s.Shapes.AddPicture($p, 0, -1, $m.left, $m.top); $rec.shape = [int]$h.Id; $h.LockAspectRatio = -1; $f = [Math]::Min($m.width / [double]$h.Width, $m.height / [double]$h.Height); [JarvisOffice.Desk]::Set($h, 'Width', ([double]$h.Width * $f)); [JarvisOffice.Desk]::Set($h, 'Left', ($m.left + ($m.width - [double]$h.Width) / 2)); [JarvisOffice.Desk]::Set($h, 'Top', $m.top); if (OfficeHas $o 'about') { $h.AlternativeText = OfficeText $o.about 200 }
  if ([int]$s.Shapes.Count -lt $n -or [double]$h.Width -le 0) { OfficeStop 'check' 'The picture is not on the slide.' }; @{ undo = (PpKeep $x $rec $s) }
}
# A slide drawn freely: whoever orders it chooses every place, colour, letter and form. The slide counts 960 wide and 540 high, whatever its real size; letters are in points of the same measure.
$PP_FORMS = @{ box = 1; diamond = 4; round = 5; triangle = 7; oval = 9; hexagon = 10; pointer = 33; chevron = 52 }
function PpInk($r, $q, $k) { # how letters look
  if (OfficeHas $q 'font') { $r.Font.Name = PpFont $q.font }; if (OfficeHas $q 'size') { [JarvisOffice.Desk]::Set($r.Font, 'Size', ([Math]::Max([double]6, [Math]::Min([double]300, (OfficeNumber $q.size))) * $k)) }
  if (OfficeHas $q 'colour') { [JarvisOffice.Desk]::Set($r.Font.Color, 'RGB', (OfficeColour $q.colour)) }; [JarvisOffice.Desk]::Set($r.Font, 'Bold', ([int]$(if ($q.bold -eq $true) { -1 } else { 0 }))); [JarvisOffice.Desk]::Set($r.Font, 'Italic', ([int]$(if ($q.italic -eq $true) { -1 } else { 0 })))
  if (OfficeHas $q 'align') { [JarvisOffice.Desk]::Set($r.ParagraphFormat, 'Alignment', ([int]@{ left = 1; middle = 2; right = 3 }[(OfficeWord $q.align @('left', 'middle', 'right'))])) }
}
function PpFont($v) { # a font this laptop has; another one would come out as something else without a word
  $f = OfficeText $v 60; if ($null -eq $script:fonts) { $script:fonts = @{}; try { Add-Type -AssemblyName System.Drawing; foreach ($q in (New-Object System.Drawing.Text.InstalledFontCollection).Families) { $script:fonts[[string]$q.Name] = $true } } catch { } }
  if ($script:fonts.Count -and -not $script:fonts.ContainsKey($f)) { [void]$script:missing.Add($f) }; $f
}
function PpFill($h, $q) {
  if (OfficeHas $q 'fill') { $h.Fill.Visible = -1; $h.Fill.Solid(); [JarvisOffice.Desk]::Set($h.Fill.ForeColor, 'RGB', (OfficeColour $q.fill)); if (OfficeHas $q 'clear') { [JarvisOffice.Desk]::Set($h.Fill, 'Transparency', ([Math]::Max([double]0, [Math]::Min([double]1, (OfficeNumber $q.clear))))) } } else { $h.Fill.Visible = 0 }
  if (OfficeHas $q 'line') { $h.Line.Visible = -1; [JarvisOffice.Desk]::Set($h.Line.ForeColor, 'RGB', (OfficeColour $q.line)); [JarvisOffice.Desk]::Set($h.Line, 'Weight', ([single]$(if (OfficeHas $q 'weight') { [Math]::Max([double]0.25, [Math]::Min([double]30, (OfficeNumber $q.weight))) } else { 1.5 }))) } else { $h.Line.Visible = 0 }
}
function PpItem($x, $s, $q, $n, $k) {
  $kind = OfficeWord $q.kind @('title', 'text', 'box', 'round', 'oval', 'triangle', 'diamond', 'hexagon', 'chevron', 'pointer', 'line', 'arrow', 'table', 'picture'); $a = @((OfficeNumber $q.x), (OfficeNumber $q.y)); foreach ($v in $a) { if ($v -lt -960 -or $v -gt 1920) { OfficeStop 'cannot' 'That is not on the slide.' } }; $l = $a[0] * $k; $t = $a[1] * $k
  if ($kind -ceq 'line' -or $kind -ceq 'arrow') {
    $h = $s.Shapes.AddConnector([int]$(if ($q.bend -eq $true) { 2 } else { 1 }), [single]$l, [single]$t, [single]((OfficeNumber $q.x2) * $k), [single]((OfficeNumber $q.y2) * $k)); [JarvisOffice.Desk]::Set($h.Line.ForeColor, 'RGB', (OfficeColour $q.colour)); [JarvisOffice.Desk]::Set($h.Line, 'Weight', ([single]$(if (OfficeHas $q 'weight') { [Math]::Max([double]0.25, [Math]::Min([double]30, (OfficeNumber $q.weight))) } else { 2 }))); if ($kind -ceq 'arrow') { $h.Line.EndArrowheadStyle = 2 }; return
  }
  $w = (OfficeNumber $q.w) * $k; $g = (OfficeNumber $q.h) * $k; if ($w -le 0 -or $g -le 0 -or $w -gt 1920 * $k -or $g -gt 1920 * $k) { OfficeStop 'cannot' 'That size is not possible.' }
  if ($kind -ceq 'picture') { $p = PpFile $q.path; $h = $s.Shapes.AddPicture([string]$p, 0, -1, [single]$l, [single]$t); $h.LockAspectRatio = -1; $f = [Math]::Min($w / [double]$h.Width, $g / [double]$h.Height); [JarvisOffice.Desk]::Set($h, 'Width', ([double]$h.Width * $f)); [JarvisOffice.Desk]::Set($h, 'Left', ($l + ($w - [double]$h.Width) / 2)); [JarvisOffice.Desk]::Set($h, 'Top', ($t + ($g - [double]$h.Height) / 2)); if (OfficeHas $q 'text') { $h.AlternativeText = OfficeText $q.text 200 }; return }
  if ($kind -ceq 'table') {
    $rows = @($q.rows); if ($rows.Count -lt 1 -or $rows.Count -gt 15) { OfficeStop 'cannot' 'That table does not fit on a slide.' }; $wide = @($rows[0]).Count; if ($wide -lt 1 -or $wide -gt 8) { OfficeStop 'cannot' 'That table does not fit on a slide.' }; foreach ($z in $rows) { if (@($z).Count -ne $wide) { OfficeStop 'cannot' 'The rows are not of one length.' } }
    $h = $s.Shapes.AddTable([int]$rows.Count, [int]$wide, [single]$l, [single]$t, [single]$w, [single]$g); for ($i = 1; $i -le $rows.Count; $i++) { for ($c = 1; $c -le $wide; $c++) {
      $u = $h.Table.Cell($i, $c).Shape; $r = $u.TextFrame.TextRange; $r.Text = (OfficeText @($rows[$i - 1])[$c - 1] 300).Replace("`n", ' '); [JarvisOffice.Desk]::Set($u.TextFrame, 'VerticalAnchor', 3); PpInk $r $q $k; if ($i -eq 1) { [JarvisOffice.Desk]::Set($r.Font, 'Bold', (-1)); if (OfficeHas $q 'headColour') { [JarvisOffice.Desk]::Set($r.Font.Color, 'RGB', (OfficeColour $q.headColour)) } }
      $fill = $(if ($i -eq 1 -and (OfficeHas $q 'headFill')) { $q.headFill } elseif (OfficeHas $q 'fill') { $q.fill } else { $null }); if ($fill) { $u.Fill.Solid(); [JarvisOffice.Desk]::Set($u.Fill.ForeColor, 'RGB', (OfficeColour $fill)) } else { $u.Fill.Visible = 0 } } }
    if ([double]$h.Height -gt $g * 1.05) { [void]$script:tight.Add("item $n (the table) needs $([Math]::Round([double]$h.Height / $k)) of height instead of $([Math]::Round($g / $k))") }; return
  }
  if ($kind -ceq 'title') { $h = $s.Shapes.Title; [JarvisOffice.Desk]::Set($h, 'Left', $l); [JarvisOffice.Desk]::Set($h, 'Top', $t); [JarvisOffice.Desk]::Set($h, 'Width', $w); [JarvisOffice.Desk]::Set($h, 'Height', $g); $h.ZOrder(0) } elseif ($kind -ceq 'text') { $h = $s.Shapes.AddTextbox(1, [single]$l, [single]$t, [single]$w, [single]$g) } else { $h = $s.Shapes.AddShape([int]$PP_FORMS[$kind], [single]$l, [single]$t, [single]$w, [single]$g) }
  PpFill $h $q; if (-not (OfficeHas $q 'text')) { if ($kind -ceq 'title') { OfficeStop 'cannot' 'The title has no words.' }; return }
  $f = $h.TextFrame; $f.AutoSize = 0; $f.WordWrap = -1; $pad = [single]$(if ($kind -ceq 'title' -or $kind -ceq 'text') { 2 } else { 8 }) * [single]$k; $f.MarginLeft = $pad; $f.MarginRight = $pad; $f.MarginTop = $pad / 2; $f.MarginBottom = $pad / 2; $words = (OfficeText $q.text 1500).Replace("`n", "`r"); $r = $f.TextRange; if ($kind -ceq 'title') { $words = $words.Replace("`r", "`v") }; $r.Text = $words; if (([string]$r.Text).Replace("`v", "`r") -cne $words.Replace("`v", "`r")) { OfficeStop 'check' 'The slide does not hold what I wrote.' } # in a title PowerPoint keeps a line break as another sign
  [JarvisOffice.Desk]::Set($f, 'VerticalAnchor', ([int]$(if (OfficeHas $q 'stand') { @{ top = 1; middle = 3; bottom = 4 }[(OfficeWord $q.stand @('top', 'middle', 'bottom'))] } elseif ($kind -ceq 'title' -or $kind -ceq 'text') { 1 } else { 3 }))); PpInk $r $q $k; if (OfficeHas $q 'space') { [JarvisOffice.Desk]::Set($r.ParagraphFormat, 'SpaceAfter', ([Math]::Max([double]0, [Math]::Min([double]100, (OfficeNumber $q.space))))) }
  if ($q.points -eq $true) { try { $r.ParagraphFormat.Bullet.Visible = -1; $r.ParagraphFormat.Bullet.Character = 8226; $f.Ruler.Levels(1).FirstMargin = 0; $f.Ruler.Levels(1).LeftMargin = 16 * $k } catch { } } elseif ($kind -cne 'title') { try { $r.ParagraphFormat.Bullet.Visible = 0 } catch { } }
  [JarvisOffice.Desk]::Set($h, 'Left', $l); [JarvisOffice.Desk]::Set($h, 'Top', $t); [JarvisOffice.Desk]::Set($h, 'Width', $w); [JarvisOffice.Desk]::Set($h, 'Height', $g); $z = [double]$r.Font.Size; if ($z -gt 0) { $now = $z; try { while ($now -gt 9 -and [double]$r.BoundHeight -gt $g + 2) { $now -= 1; [JarvisOffice.Desk]::Set($r.Font, 'Size', $now) }; if ($now -lt $z -or [double]$r.BoundHeight -gt $g + 2) { [void]$script:tight.Add("item $n has more words than room: its letters went from $([Math]::Round($z / $k)) to $([Math]::Round($now / $k))") } } catch { } }
}
function PpEmpty($s) { foreach ($h in $s.Shapes) { if ([int]$h.Type -ne 14 -or (PpText $h).Trim() -ne '') { return $false } }; $true } # nothing on it but places nobody has filled
function PpSheet($x, $o) {
  PpOpen $x; $n = [int]$x.deck.Slides.Count; $at = $n + 1; $old = $null; if (OfficeHas $o 'at') { $at = OfficeInt $o.at 1 ($n + 1); if ($at -le $n) { $old = $x.deck.Slides.Item($at) } }; if ($old -and (OfficeHas $o 'mark') -and -not ([string]$o.mark -ceq 'empty' -and (PpEmpty $old)) -and (PpMark $old) -cne [string]$o.mark) { OfficeStop 'changed' 'That slide was changed by hand, or somebody else made it, so I leave it as it is.' }; $items = @($o.items); if ($items.Count -lt 1 -or $items.Count -gt 80) { OfficeStop 'cannot' 'That is not a slide I can draw.' }; $heads = @($items | Where-Object { [string]$_.kind -ceq 'title' }).Count; if ($heads -gt 1) { OfficeStop 'cannot' 'A slide has one title.' }
  $script:tight = New-Object System.Collections.ArrayList; $script:missing = New-Object System.Collections.ArrayList; $script:touched = $true; try { $x.app.StartNewUndoEntry() } catch { }; $s = $x.deck.Slides.Add([int]$at, [int]$(if ($heads) { 11 } else { 12 })); $rec = PpRec $x 'page' $s; $script:way = $rec; PpGo $x $at
  if (OfficeHas $o 'back') { $s.FollowMasterBackground = 0; if (OfficeHas $o 'back2') { $s.Background.Fill.TwoColorGradient(1, 1); [JarvisOffice.Desk]::Set($s.Background.Fill.ForeColor, 'RGB', (OfficeColour $o.back)); [JarvisOffice.Desk]::Set($s.Background.Fill.BackColor, 'RGB', (OfficeColour $o.back2)) } else { $s.Background.Fill.Solid(); [JarvisOffice.Desk]::Set($s.Background.Fill.ForeColor, 'RGB', (OfficeColour $o.back)) } }
  $k = [double]$x.deck.PageSetup.SlideWidth / 960; $i = 0; foreach ($q in $items) { $i++; PpItem $x $s $q $i $k }; if (OfficeHas $o 'change') { try { $s.SlideShowTransition.EntryEffect = [int]@{ none = 0; fade = 3849; morph = 3954 }[(OfficeWord $o.change @('none', 'fade', 'morph'))] } catch { } }
  if ([int]$s.Shapes.Count -lt $items.Count) { OfficeStop 'check' 'Not everything is on the slide.' }; if ($old) { $old.Delete(); if ([int]$x.deck.Slides.Count -ne $n) { OfficeStop 'check' 'The old slide is still there.' } }
  $said = @{ at = $at; mark = (PpMark $s); tight = @($script:tight); missing = @($script:missing | Select-Object -Unique) }; if ($old) { $script:touched = $false } else { $said.undo = PpKeep $x $rec $s }; $said
}
function PpShot($x, $o) { # what slides look like, up to four on one picture, for the eyes of the model
  PpOpen $x; $l = @($o.slides); if ($l.Count -lt 1 -or $l.Count -gt 4) { OfficeStop 'cannot' 'One to four slides.' }; Add-Type -AssemblyName System.Drawing; $w = 800; $g = 450; $c = $(if ($l.Count -eq 1) { 1 } else { 2 }); $r = [int][Math]::Ceiling($l.Count / $c); $b = New-Object System.Drawing.Bitmap ($w * $c + 8 * ($c - 1)), ($g * $r + 8 * ($r - 1)); $d = [System.Drawing.Graphics]::FromImage($b); $was = [int]$x.deck.Saved
  try {
    $d.Clear([System.Drawing.Color]::Gray); for ($i = 0; $i -lt $l.Count; $i++) { $n = OfficeInt $l[$i] 1 ([int]$x.deck.Slides.Count); $f = [System.IO.Path]::Combine([System.IO.Path]::GetTempPath(), 'jarvis-' + [guid]::NewGuid().ToString('N') + '.png'); try { $x.deck.Slides.Item($n).Export($f, 'PNG', $w, $g); $m = [System.Drawing.Image]::FromFile($f); try { $d.DrawImage($m, ($i % $c) * ($w + 8), [int][Math]::Floor($i / $c) * ($g + 8), $w, $g) } finally { $m.Dispose() } } finally { [System.IO.File]::Delete($f) } }
    $q = New-Object System.IO.MemoryStream; $b.Save($q, [System.Drawing.Imaging.ImageFormat]::Jpeg); @{ jpeg = [Convert]::ToBase64String($q.ToArray()) }
  } finally { $d.Dispose(); $b.Dispose(); $x.deck.Saved = $was }
}
function PpNotes($x, $o) { $s = PpHere $x; $t = OfficeText $o.text 4000; $h = $null; foreach ($q in $s.NotesPage.Shapes) { if ([int]$q.Type -eq 14 -and [int]$q.PlaceholderFormat.Type -eq 2) { $h = $q } }; if (-not $h) { OfficeStop 'cannot' 'This slide has no place for notes.' }; $r = $h.TextFrame.TextRange; $was = [string]$r.Text; if ($was.Trim() -ne '') { $t = $was.TrimEnd("`r") + "`r" + $t }; $t = $t.Replace("`n", "`r"); $rec = PpRec $x 'notes' $s; $rec.was = $was; $rec.now = $t; PpStart $x $rec; $r.Text = $t; if ([string]$r.Text -cne $t) { OfficeStop 'check' 'The notes do not hold what I wrote.' }; @{ undo = (PpKeep $x $rec $s) } }
# Colours for the whole deck, by templates of ours: background, words, the lighter words, and three for charts and tables.
$PP_LOOKS = @{ blue = @('#F6F9FE', '#1B2A41', '#1F4E9E', '#1F4E9E', '#4C8DD6', '#F2A541'); green = @('#F5FAF6', '#1D3324', '#1E7B3A', '#1E7B3A', '#6BBF7B', '#E0B03A'); red = @('#FDF7F6', '#3A1B1B', '#B3261E', '#B3261E', '#E07A5F', '#81909C'); orange = @('#FEF9F4', '#3B2A1A', '#C55A11', '#C55A11', '#F2A541', '#4C7DA6'); purple = @('#F9F6FD', '#2B1F3D', '#6B3FA0', '#6B3FA0', '#A98BD0', '#E0B03A'); dark = @('#14181F', '#F2F4F7', '#8AB4F8', '#8AB4F8', '#81C995', '#FDD663') }
function PpTheme($x, $o) {
  PpOpen $x; $l = @($PP_LOOKS[(OfficeWord $o.look @('blue', 'green', 'red', 'orange', 'purple', 'dark'))] | ForEach-Object { OfficeColour $_ }); $c = $x.deck.SlideMaster.Theme.ThemeColorScheme; $was = @(); for ($i = 1; $i -le 12; $i++) { $was += [int]$c.Colors($i).RGB }; if ([int]$x.deck.Slides.Count -eq 0) { OfficeStop 'cannot' 'There is no slide yet.' }
  $rec = PpRec $x 'theme' $x.deck.Slides.Item(1); $rec.was = $was; PpStart $x $rec; [JarvisOffice.Desk]::Set($c.Colors(2), 'RGB', $l[0]); [JarvisOffice.Desk]::Set($c.Colors(1), 'RGB', $l[1]); [JarvisOffice.Desk]::Set($c.Colors(3), 'RGB', $l[2]); [JarvisOffice.Desk]::Set($c.Colors(5), 'RGB', $l[3]); [JarvisOffice.Desk]::Set($c.Colors(6), 'RGB', $l[4]); [JarvisOffice.Desk]::Set($c.Colors(7), 'RGB', $l[5]); if ([int]$c.Colors(2).RGB -ne $l[0] -or [int]$c.Colors(5).RGB -ne $l[3]) { OfficeStop 'check' 'The colours did not change.' }
  $rec.now = @(1..12 | ForEach-Object { [int]$c.Colors($_).RGB }); $h = $x.deck.SlideMaster.Shapes.Title; $rec.head = [int]$h.TextFrame.TextRange.Font.Color.RGB; $rec.obj = [int]$h.TextFrame.TextRange.Font.Color.ObjectThemeColor; [JarvisOffice.Desk]::Set($h.TextFrame.TextRange.Font.Color, 'ObjectThemeColor', 15)
  # A narrow bar at the left of every slide and a line under its title, and the slide with the title of the whole on a ground of its own colour. Only where the pattern of the deck has no ground of its own there.
  $m = $x.deck.SlideMaster; $old = $false; foreach ($q in $m.Shapes) { if ([string]$q.Name -ceq 'Jarvis bar') { $old = $true } }; $rec.bars = New-Object System.Collections.ArrayList
  if (-not $old) { $l = @(, @('Jarvis bar', 0, 0, ([double]$x.deck.PageSetup.SlideWidth * 0.014), [double]$x.deck.PageSetup.SlideHeight)); $l += , @('Jarvis line', [double]$h.Left, ([double]$h.Top + [double]$h.Height + 2), [double]$h.Width, 3); foreach ($z in $l) { $b = $m.Shapes.AddShape(1, $z[1], $z[2], $z[3], $z[4]); [void]$rec.bars.Add([int]$b.Id); $b.Name = $z[0]; $b.Line.Visible = 0; [JarvisOffice.Desk]::Set($b.Fill.ForeColor, 'ObjectThemeColor', 5) } }
  $f = $null; foreach ($q in $x.deck.Slides) { if ([int]$q.Layout -eq 1) { $f = $q.CustomLayout; break } }
  if ($f -and [int]$f.FollowMasterBackground -ne 0) {
    $rec.front = [int]$f.Index; $rec.name = [string]$f.Name; $rec.words = @(); foreach ($q in $f.Shapes) { if (@('title', 'subtitle') -ccontains (PpKind $q)) { $z = $q.TextFrame.TextRange.Font.Color; $rec.words += , @([int]$q.Id, [int]$z.ObjectThemeColor, [int]$z.RGB) } }
    $f.FollowMasterBackground = 0; $f.Background.Fill.Solid(); [JarvisOffice.Desk]::Set($f.Background.Fill.ForeColor, 'ObjectThemeColor', 5); foreach ($q in $f.Shapes) { if (@('title', 'subtitle') -ccontains (PpKind $q)) { [JarvisOffice.Desk]::Set($q.TextFrame.TextRange.Font.Color, 'ObjectThemeColor', 14) } }
    if ([int]$f.FollowMasterBackground -ne 0) { OfficeStop 'check' 'The first slide did not take the colours.' }
  }
  @{ undo = (PpKeep $x $rec $x.deck.Slides.Item(1)) }
}
function PpShow($x, $o) {
  $how = OfficeWord $o.how @('start', 'here', 'end', 'next', 'back', 'to'); if (-not $x.deck) { OfficeStop 'closed' 'No presentation is open.' }; $n = [int]$x.deck.Slides.Count; if (-not $n) { OfficeStop 'cannot' 'There is no slide yet.' }
  if ($how -ceq 'start' -or $how -ceq 'here') { # the deck may hold a wish of its own where a show begins; the order counts, and that wish stays as it was
    if ($x.show) { OfficeStop 'cannot' 'The show runs already.' }; $at = 0; if ($how -ceq 'here') { $at = PpAt $x } else { foreach ($s in $x.deck.Slides) { if ([int]$s.SlideShowTransition.Hidden -eq 0) { $at = [int]$s.SlideIndex; break } } }; if ($at -lt 1) { $at = 1 }
    $set = $x.deck.SlideShowSettings; $kind = [int]$set.RangeType; $clean = [int]$x.deck.Saved; try { if ($kind -ne 1) { $set.RangeType = 1 }; $w = $x.deck.SlideShowSettings.Run() } finally { if ($kind -ne 1) { $set.RangeType = $kind; if ($clean -ne 0) { $x.deck.Saved = -1 } } }
    $x.show = $w; $now = 0; for ($i = 0; $i -lt 30; $i++) { try { $now = PpAt $x; if ($now -eq $at) { break }; $w.View.GotoSlide($at) } catch { }; Start-Sleep -Milliseconds 40 }
    if ([int]$x.app.SlideShowWindows.Count -lt 1) { OfficeStop 'check' 'The show did not start.' }; if ($now -ne $at) { OfficeStop 'check' "The show runs, but slide $at is not on it." }; return @{ at = $at }
  }
  if ($how -ceq 'end') { if (-not $x.show) { OfficeStop 'cannot' 'No show runs.' }; $x.show.View.Exit(); $x.show = $null; return @{ at = 0 } }
  $at = PpAt $x; if ($how -ceq 'to') { $to = OfficeInt $o.to 1 5000; if ($to -gt $n) { OfficeStop 'cannot' "There are only $n slides." } } elseif ($how -ceq 'next') { if ($at -ge $n) { OfficeStop 'cannot' 'This is the last slide.' }; if ($x.show) { $x.show.View.Next(); return @{ at = (PpAt $x) } }; $to = $at + 1 } else { if ($at -le 1) { OfficeStop 'cannot' 'This is the first slide.' }; if ($x.show) { $x.show.View.Previous(); return @{ at = (PpAt $x) } }; $to = $at - 1 }
  PpGo $x $to; if ((PpAt $x) -ne $to) { OfficeStop 'check' 'Another slide is in front.' }; @{ at = $to }
}
function PpTwin($x) { $s = PpHere $x; $n = [int]$x.deck.Slides.Count; $script:touched = $true; try { $x.app.StartNewUndoEntry() } catch { }; $t = $s.Duplicate().Item(1); $rec = PpRec $x 'page' $t; $script:way = $rec; if ([int]$x.deck.Slides.Count -ne $n + 1) { OfficeStop 'check' 'The copy is not there.' }; PpGo $x ([int]$t.SlideIndex); @{ undo = (PpKeep $x $rec $t); at = [int]$t.SlideIndex } }
function PpNew($x) { $script:touched = $true; $d = $x.app.Presentations.Add(-1); [void]$d.Slides.Add(1, 1); $x.deck = $d; $x.win = $d.Windows.Item(1); $x.show = $null; $h = $null; try { $h = $x.win.HWND } catch { }; if ($null -eq $h) { $h = $x.app.HWND }
  for ($n = 0; $n -lt 40 -and $null -eq $h; $n++) { foreach ($q in [JarvisOffice.Desk]::Decks()) { $w = PpWindow $q; if ($w -and [string]$w.Presentation.FullName -ceq [string]$d.FullName) { $h = $q } }; if ($null -eq $h) { Start-Sleep -Milliseconds 50 } }; if ($null -eq $h) { OfficeStop 'other' 'The window of the new presentation does not answer.' }
  $x.hwnd = [int64]$h; $script:touched = $false; @{ hwnd = $x.hwnd } }
function PpBack($x, $rec, $sure) {
  if (-not $x.deck -or [string]$x.deck.Name -ne $rec.deck) { OfficeStop 'changed' 'That was in another presentation.' }; $s = $null; foreach ($q in $x.deck.Slides) { if ([int]$q.SlideID -eq $rec.slide) { $s = $q } }; if (-not $s) { OfficeStop 'changed' 'That slide is not there any more.' }
  if (-not $sure -and $rec.kind -cne 'theme' -and (PpSeal $s) -ne $rec.after) { OfficeStop 'changed' 'You changed that slide since.' }; $n = [int]$s.Shapes.Count
  switch -CaseSensitive ($rec.kind) {
    'page' { $c = [int]$x.deck.Slides.Count; $i = [int]$s.SlideIndex; $script:touched = $true; $s.Delete(); if ([int]$x.deck.Slides.Count -ne $c - 1) { OfficeStop 'check' 'The slide is still there.' }; if ($i -gt 1) { PpGo $x ($i - 1) } }
    'words' { foreach ($h in $s.Shapes) { if ([int]$h.Id -eq $rec.shape) { $script:touched = $true; $h.TextFrame.TextRange.Text = $rec.was; if ([string]$h.TextFrame.TextRange.Text -cne $rec.was) { OfficeStop 'check' 'The old words are not back.' }; return } }; OfficeStop 'changed' 'That text is not there any more.' }
    'shape' { if (-not $rec.shape) { return }; foreach ($h in $s.Shapes) { if ([int]$h.Id -eq $rec.shape) { $script:touched = $true; $h.Delete(); if ([int]$s.Shapes.Count -gt $n) { OfficeStop 'check' 'It is still there.' }; return } }; OfficeStop 'changed' 'That is not there any more.' }
    'looks' { foreach ($h in $s.Shapes) { if ([int]$h.Id -eq $rec.shape) { $script:touched = $true; $f = $h.TextFrame.TextRange.Font; $w = $rec.was; [JarvisOffice.Desk]::Set($f, 'Bold', $w[0]); [JarvisOffice.Desk]::Set($f, 'Italic', $w[1]); [JarvisOffice.Desk]::Set($f, 'Underline', $w[2]); [JarvisOffice.Desk]::Set($f, 'Size', $w[3]); if ($w[5] -gt 0) { [JarvisOffice.Desk]::Set($f.Color, 'ObjectThemeColor', $w[5]) } else { [JarvisOffice.Desk]::Set($f.Color, 'RGB', $w[4]) }; if ([double]$f.Size -ne $w[3] -or [int]$f.Bold -ne $w[0]) { OfficeStop 'check' 'The words do not look as before.' }; return } }; OfficeStop 'changed' 'That text is not there any more.' }
    'notes' { foreach ($q in $s.NotesPage.Shapes) { if ([int]$q.Type -eq 14 -and [int]$q.PlaceholderFormat.Type -eq 2) { if (-not $sure -and [string]$q.TextFrame.TextRange.Text -cne $rec.now) { OfficeStop 'changed' 'You changed those notes since.' }; $script:touched = $true; $q.TextFrame.TextRange.Text = $rec.was } } }
    'theme' { $c = $x.deck.SlideMaster.Theme.ThemeColorScheme; if (-not $sure) { for ($i = 1; $i -le 12; $i++) { if ([int]$c.Colors($i).RGB -ne $rec.now[$i - 1]) { OfficeStop 'changed' 'You changed the colours since.' } } }; $script:touched = $true; for ($i = 1; $i -le 12; $i++) { [JarvisOffice.Desk]::Set($c.Colors($i), 'RGB', ($rec.was[$i - 1])) }; if ($null -ne $rec.obj) { $q = $x.deck.SlideMaster.Shapes.Title.TextFrame.TextRange.Font.Color; if ($rec.obj -gt 0) { [JarvisOffice.Desk]::Set($q, 'ObjectThemeColor', $rec.obj) } else { [JarvisOffice.Desk]::Set($q, 'RGB', $rec.head) } }
      foreach ($z in @($rec.bars)) { foreach ($q in $x.deck.SlideMaster.Shapes) { if ([int]$q.Id -eq $z) { $q.Delete(); break } } }
      if ($rec.front) { $f = $null; if ($rec.front -le [int]$x.deck.SlideMaster.CustomLayouts.Count) { $f = $x.deck.SlideMaster.CustomLayouts.Item($rec.front) }; if (-not $f -or [string]$f.Name -cne $rec.name) { OfficeStop 'check' 'The first slide kept its colours.' }; foreach ($z in $rec.words) { foreach ($q in $f.Shapes) { if ([int]$q.Id -eq $z[0]) { if ($z[1] -gt 0) { [JarvisOffice.Desk]::Set($q.TextFrame.TextRange.Font.Color, 'ObjectThemeColor', $z[1]) } else { [JarvisOffice.Desk]::Set($q.TextFrame.TextRange.Font.Color, 'RGB', $z[2]) } } } }; $f.FollowMasterBackground = -1 } }
  }
}
# ---- one order: its operations one after the other, up to the first that does not work
function OfficeUndo($x, $o) {
  $id = OfficeInt $o.id 1 2147483647; $rec = $null; foreach ($q in $script:kept) { if ($q.id -eq $id) { $rec = $q } }; if (-not $rec -or $rec.app -cne $x.which) { OfficeStop 'changed' 'I no longer know how it was before.' }
  if (-not (OfficeSame $rec.hwnd $x.hwnd)) { OfficeStop 'changed' 'That was in another window.' }
  $sure = ($rec.half -eq $true); switch -CaseSensitive ($x.which) { 'excel' { $null = XlBack $x $rec $sure } 'word' { $null = WdBack $x $rec } 'powerpoint' { $null = PpBack $x $rec $sure } } # of a change that broke off nobody knows how it looked afterwards
  $script:kept.Remove($rec); @{ undone = $id }
}
function OfficeRun($x, $o) {
  $op = OfficeText $o.op 20; if ($op -ceq 'undo') { return OfficeUndo $x $o }
  switch -CaseSensitive ("$($x.which) $op") {
    'excel facts' { XlFacts $x }
    'excel sort' { XlSort $x $o }
    'excel sum' { XlSum $x $o }
    'excel chart' { XlChart $x $o }
    'excel read' { XlRead $x $o }
    'excel put' { XlPut $x $o }
    'excel column' { XlColumn $x $o }
    'excel dress' { XlDress $x $o }
    'excel filter' { XlFilter $x $o }
    'excel showall' { XlShowAll $x }
    'excel freeze' { XlFreeze $x $o }
    'excel rule' { XlRule $x $o }
    'excel page' { XlPage $x $o }
    'excel tell' { XlTell $x $o }
    'excel grid' { XlGrid $x $o }
    'excel picture' { XlPicture $x $o }
    'excel new' { XlNew $x }
    'excel save' { OfficeSave $x $o }
    'word facts' { WdFacts $x $o }
    'word write' { WdWrite $x $o }
    'word slip' { WdSlip $x $o }
    'word seek' { WdSeek $x $o }
    'word dress' { WdDressUp $x $o }
    'word swap' { WdSwap $x $o }
    'word table' { WdTable $x $o }
    'word new' { WdNew $x }
    'word save' { OfficeSave $x $o }
    'powerpoint facts' { PpFacts $x }
    'powerpoint page' { PpPage $x $o }
    'powerpoint words' { PpWords $x $o }
    'powerpoint dress' { PpDress $x $o }
    'powerpoint table' { PpTable $x $o }
    'powerpoint picture' { PpPicture $x $o }
    'powerpoint sheet' { PpSheet $x $o }
    'powerpoint shot' { PpShot $x $o }
    'powerpoint notes' { PpNotes $x $o }
    'powerpoint theme' { PpTheme $x $o }
    'powerpoint show' { PpShow $x $o }
    'powerpoint twin' { PpTwin $x }
    'powerpoint new' { PpNew $x }
    'powerpoint save' { OfficeSave $x $o }
    default { OfficeStop 'cannot' 'That is not one of my operations.' }
  }
}
function OfficeWhy($e) {
  $h = 0; for ($q = $e; $q; $q = $q.InnerException) { if ($q.Data -and $q.Data['code']) { return @{ code = [string]$q.Data['code']; say = $q.Message } }; if ($q -is [System.Runtime.InteropServices.COMException]) { $h = $q.HResult }; $last = $q }
  if (@(-2146777998, -2147418111, -2147417846) -contains $h) { return @{ code = 'busy'; say = 'The program is busy: a cell is being edited, or a window in it is open.' } }
  if (@(-2147023174, -2147417848, -2147023170) -contains $h) { return @{ code = 'closed'; say = 'The program was closed.' } }
  $m = [string]$last.Message; if ($m.Length -gt 200) { $m = $m.Substring(0, 200) }; @{ code = 'cannot'; say = $m; raw = $true }
}
function OfficeSee($which, $hwnd) {
  for ($n = 0; ; $n++) {
    try { $app = OfficeApp $which $hwnd; $x = switch -CaseSensitive ($which) { 'excel' { XlSee $app $hwnd } 'word' { WdSee $app $hwnd } 'powerpoint' { PpSee $app $hwnd } }; $x.which = $which; return $x }
    catch { if ($n -ge 3 -or (OfficeWhy $_.Exception).code -ne 'busy') { throw }; [JarvisOffice.Patient]::Patience = 0; Start-Sleep -Milliseconds 40 } # busy for a moment is not busy
  }
}
function Office($a) {
  $which = OfficeWord $a.app @('excel', 'word', 'powerpoint'); $ops = @($a.ops); $did = @(); if ($ops.Count -lt 1 -or $ops.Count -gt 40) { throw 'Need one to forty operations.' }
  if (($a.hwnd -isnot [int]) -and ($a.hwnd -isnot [long])) { throw 'Need the window.' }
  [void][JarvisOffice.Patient]::On(); [JarvisOffice.Patient]::Patience = 250; try { $x = OfficeSee $which $a.hwnd } catch { $w = OfficeWhy $_.Exception; $w.at = 0; $w.left = $false; return @{ did = @(); stop = $w } }
  [JarvisOffice.Patient]::Patience = 3000 # it has just answered: what it turns away now is only a moment of drawing
  for ($i = 0; $i -lt $ops.Count; $i++) {
    $script:touched = $false; $script:way = $null
    try { $did += , @(OfficeRun $x $ops[$i])[-1] }
    catch {
      $w = OfficeWhy $_.Exception; $w.at = $i; $w.left = $false
      if ($script:touched) { # half done: put back at once; when the program is busy, tried for a second, and then kept so that the owner can take it back later
        $w.left = $true; $way = $script:way
        if ($way) { for ($n = 0; $n -lt 6 -and $w.left; $n++) { try { switch -CaseSensitive ($which) { 'excel' { $null = XlBack $x $way $true } 'powerpoint' { $null = PpBack $x $way $true } }; $w.left = $false } catch { if ((OfficeWhy $_.Exception).code -ne 'busy') { break }; Start-Sleep -Milliseconds 200 } }; if ($w.left) { $way.half = $true; $w.undo = OfficeKept $way } }
      }
      return @{ did = $did; stop = $w }
    }
  }
  @{ did = $did }
}
# office-end
if ($Office) {
  [System.Threading.Thread]::CurrentThread.CurrentCulture = [Globalization.CultureInfo]::GetCultureInfo('en-US') # an Excel in English refuses calls from another language
  # What this process still holds of Excel is let go after each answer, or a closed Excel would live on unseen.
  Serve @{ 'office' = { param($a) Office $a }; 'ping' = { param($a) @{ pong = $true } } } { [GC]::Collect(); [GC]::WaitForPendingFinalizers() }; exit
}
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
namespace JarvisOs {
  [ComImport, Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IEndpointVolume {
    [PreserveSig] int RegisterControlChangeNotify(IntPtr n); [PreserveSig] int UnregisterControlChangeNotify(IntPtr n); [PreserveSig] int GetChannelCount(out uint c);
    [PreserveSig] int SetMasterVolumeLevel(float v, IntPtr ctx); [PreserveSig] int SetMasterVolumeLevelScalar(float v, IntPtr ctx);
    [PreserveSig] int GetMasterVolumeLevel(out float v); [PreserveSig] int GetMasterVolumeLevelScalar(out float v);
    [PreserveSig] int SetChannelVolumeLevel(uint c, float v, IntPtr ctx); [PreserveSig] int SetChannelVolumeLevelScalar(uint c, float v, IntPtr ctx);
    [PreserveSig] int GetChannelVolumeLevel(uint c, out float v); [PreserveSig] int GetChannelVolumeLevelScalar(uint c, out float v);
    [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, IntPtr ctx); [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m);
  }
  [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDevice { [PreserveSig] int Activate(ref Guid iid, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
  [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDevices { [PreserveSig] int EnumAudioEndpoints(int flow, int mask, out IntPtr d); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IDevice d); }
  [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Devices { }
  public static class Sound {
    static IEndpointVolume Get() {
      IDevice d; int hr = ((IDevices)(new Devices())).GetDefaultAudioEndpoint(0, 1, out d); if (hr != 0 || d == null) throw new Exception("There is no speaker or headphone on this computer.");
      Guid iid = typeof(IEndpointVolume).GUID; object o; Marshal.ThrowExceptionForHR(d.Activate(ref iid, 23, IntPtr.Zero, out o)); return (IEndpointVolume)o;
    }
    public static int Level() { float v; Marshal.ThrowExceptionForHR(Get().GetMasterVolumeLevelScalar(out v)); return (int)Math.Round(v * 100); }
    public static bool Muted() { bool m; Marshal.ThrowExceptionForHR(Get().GetMute(out m)); return m; }
    public static void SetLevel(int v) { Marshal.ThrowExceptionForHR(Get().SetMasterVolumeLevelScalar(Math.Max(0, Math.Min(100, v)) / 100f, IntPtr.Zero)); }
    public static void SetMuted(bool m) { int hr = Get().SetMute(m, IntPtr.Zero); if (hr < 0) Marshal.ThrowExceptionForHR(hr); }
  }
  public static class Keys {
    [DllImport("user32.dll")] static extern void keybd_event(byte k, byte s, uint f, UIntPtr e);
    [DllImport("user32.dll")] public static extern bool LockWorkStation();
    [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true)] public static extern bool SystemParametersInfo(uint what, uint n, string path, uint how);
    [DllImport("user32.dll", CharSet = CharSet.Unicode, SetLastError = true, EntryPoint = "SystemParametersInfoW")] public static extern bool ReadParametersInfo(uint what, uint n, System.Text.StringBuilder path, uint how);
    public static string Wall() { var b = new System.Text.StringBuilder(1024); return ReadParametersInfo(0x73, 1024, b, 0) ? b.ToString() : ""; }
    public static void Press(byte k) { keybd_event(k, 0, 1, UIntPtr.Zero); keybd_event(k, 0, 3, UIntPtr.Zero); }
  }
}
'@
Add-Type -AssemblyName System.Windows.Forms, System.Drawing, System.Runtime.WindowsRuntime
$asTask = @([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
# Out of the clipboard history and the cloud (a format Windows knows for that): it is only there for one paste.
function ClipOut($d) { $d.SetData('ExcludeClipboardContentFromMonitorProcessing', (New-Object System.IO.MemoryStream (,[byte[]](1)))); [System.Windows.Forms.Clipboard]::SetDataObject($d, $true, 5, 60) }
function Await($op, $type) { AwaitFor $op $type 4000 }
function AwaitFor($op, $type, $ms) { $t = $asTask.MakeGenericMethod($type).Invoke($null, @($op)); if (-not $t.Wait($ms)) { throw 'Windows did not answer in time.' }; $t.Result }
function MediaSession {
  $type = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  (Await ($type::RequestAsync()) $type).GetCurrentSession()
}
function ShellOpen($what) { $i = New-Object System.Diagnostics.ProcessStartInfo; $i.FileName = $what; $i.UseShellExecute = $true; [void][System.Diagnostics.Process]::Start($i) }
function Windows { Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } }
$script:toastId = $null
function ToastId {
  if ($script:toastId) { return $script:toastId }
  try { $k = 'HKCU:\Software\Classes\AppUserModelId\Jarvis.Assistant'; if (-not (Test-Path $k)) { [void](New-Item $k -Force) }; Set-ItemProperty $k DisplayName 'Jarvis'; $script:toastId = 'Jarvis.Assistant' }
  catch { $script:toastId = '{1AC14E77-02E7-4E5D-B744-2EB1AE5198B7}\WindowsPowerShell\v1.0\powershell.exe' }
  $script:toastId
}
function ToastXml($a) {
  $title = [System.Security.SecurityElement]::Escape($a.title); $body = [System.Security.SecurityElement]::Escape($a.body)
  $stay = ''; $button = ''; $sound = ''
  if ($a.stay) { $stay = ' scenario="reminder"'; $button = '<actions><action activationType="system" arguments="dismiss" content="OK"/></actions>' }
  if ($a.silent) { $sound = '<audio silent="true"/>' }
  '<toast' + $stay + '><visual><binding template="ToastGeneric"><text>' + $title + '</text><text>' + $body + '</text></binding></visual>' + $sound + $button + '</toast>'
}
function NoteText($n) {
  $title = ''; $body = ''; $app = 'Windows'; $at = 0; $id = ''
  try { $id = [string]$n.Id } catch { }
  try { $app = [string]$n.AppInfo.DisplayInfo.DisplayName } catch { }
  if (-not $app) { $app = 'Windows' }
  try {
    $bind = $n.Notification.Visual.GetBinding([Windows.UI.Notifications.KnownNotificationBindings]::ToastGeneric)
    if ($bind) {
      $bits = @($bind.GetTextElements() | ForEach-Object { [string]$_.Text } | Where-Object { $_ })
      if ($bits.Count -ge 1) { $title = $bits[0] }
      if ($bits.Count -ge 2) { $body = ($bits[1..($bits.Count - 1)] -join ' ') }
    }
  } catch { }
  try { $at = [int64]$n.CreationTime.ToUnixTimeMilliseconds() } catch { $at = 0 }
  @{ id = $id; app = $app; title = $title; body = $body; at = $at }
}
function Folders {
  $f = [ordered]@{ desktop = [Environment]::GetFolderPath('Desktop'); documents = [Environment]::GetFolderPath('MyDocuments'); pictures = [Environment]::GetFolderPath('MyPictures'); music = [Environment]::GetFolderPath('MyMusic'); videos = [Environment]::GetFolderPath('MyVideos') }
  try { $d = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Explorer\Shell Folders').'{374DE290-123F-4565-9164-39C4925E467B}' } catch { $d = $null }
  if (-not $d) { $d = Join-Path $env:USERPROFILE 'Downloads' }
  $f.downloads = $d; $f
}
$todo = @{
  'ping'         = { param($a) @{ ps = $PSVersionTable.PSVersion.ToString(); apartment = [Threading.Thread]::CurrentThread.GetApartmentState().ToString() } }
  'volume'       = { param($a)
    $level = [JarvisOs.Sound]::Level(); $was = @{ level = $level; muted = [JarvisOs.Sound]::Muted() }
    if ($null -ne $a.level) { [JarvisOs.Sound]::SetLevel([int]$a.level) } elseif ($null -ne $a.change) { [JarvisOs.Sound]::SetLevel($level + [int]$a.change) }
    if ($null -ne $a.mute) { [JarvisOs.Sound]::SetMuted([bool]$a.mute) } elseif ($null -ne $a.level -or $a.change -gt 0) { [JarvisOs.Sound]::SetMuted($false) }
    @{ level = [JarvisOs.Sound]::Level(); muted = [JarvisOs.Sound]::Muted(); before = $was } }
  'media'        = { param($a)
    $s = $null; try { $s = MediaSession } catch { }
    $did = $false
    if ($s) { switch ($a.do) {
      'toggle' { $did = Await ($s.TryTogglePlayPauseAsync()) ([bool]) } 'play' { $did = Await ($s.TryPlayAsync()) ([bool]) } 'pause' { $did = Await ($s.TryPauseAsync()) ([bool]) }
      'next' { $did = Await ($s.TrySkipNextAsync()) ([bool]) } 'previous' { $did = Await ($s.TrySkipPreviousAsync()) ([bool]) } 'stop' { $did = Await ($s.TryStopAsync()) ([bool]) } } }
    if ($did) { return @{ how = 'app'; app = $s.SourceAppUserModelId } }
    if (-not $s -and ($a.do -eq 'pause' -or $a.do -eq 'stop')) { throw 'Nothing is playing.' }
    [JarvisOs.Keys]::Press(@{ toggle = 0xB3; play = 0xB3; pause = 0xB3; next = 0xB0; previous = 0xB1; stop = 0xB2 }[$a.do]); @{ how = 'key' } }
  'playing'      = { param($a)
    $s = MediaSession; if (-not $s) { return @{ playing = $false } }
    $p = Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties, Windows.Media.Control, ContentType = WindowsRuntime])
    @{ playing = ($s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing'); title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle; app = $s.SourceAppUserModelId } }
  'clip.get'     = { param($a)
    if ([System.Windows.Forms.Clipboard]::ContainsText()) { return @{ kind = 'text'; text = [System.Windows.Forms.Clipboard]::GetText() } }
    if ([System.Windows.Forms.Clipboard]::ContainsFileDropList()) { return @{ kind = 'files'; files = @([System.Windows.Forms.Clipboard]::GetFileDropList()) } }
    if ([System.Windows.Forms.Clipboard]::ContainsImage()) { return @{ kind = 'picture' } }
    @{ kind = 'empty' } }
  'clip.set'     = { param($a) if ($a.text) { [System.Windows.Forms.Clipboard]::SetText($a.text) } else { [System.Windows.Forms.Clipboard]::Clear() }; @{} }
  # NOT YET RUN ON WINDOWS. What the owner had copied is kept here, in this process only, and put back by clip.back. It is never sent on or written down.
  'clip.rich'    = { param($a)
    if (-not ($script:kept -and $script:mine -eq [JarvisOs.Keys]::GetClipboardSequenceNumber())) {
      $old = [System.Windows.Forms.Clipboard]::GetDataObject(); $script:kept = New-Object System.Windows.Forms.DataObject
      if ($old) { foreach ($f in 'UnicodeText', 'Rich Text Format', 'HTML Format', 'Csv', 'FileDrop', 'Bitmap') { if ($old.GetDataPresent($f)) { $v = $old.GetData($f); if ($null -ne $v) { $script:kept.SetData($f, $v) } } } } }
    $d = New-Object System.Windows.Forms.DataObject
    if ($a.picture) { $f = [System.Drawing.Image]::FromFile($a.picture); try { $d.SetImage((New-Object System.Drawing.Bitmap $f)) } finally { $f.Dispose() } }
    if ($a.rtf) { $d.SetData([System.Windows.Forms.DataFormats]::Rtf, $a.rtf) }
    if ($a.html) { $d.SetData([System.Windows.Forms.DataFormats]::Html, $a.html) }
    if ($a.text) { $d.SetText($a.text) }
    ClipOut $d; $script:mine = [JarvisOs.Keys]::GetClipboardSequenceNumber(); @{} }
  'clip.back'    = { param($a)
    $k = $script:kept; $script:kept = $null; if (-not $k -or $script:mine -ne [JarvisOs.Keys]::GetClipboardSequenceNumber()) { return @{ back = $false } } # the owner copied something new meanwhile: that stays
    if (@($k.GetFormats($false)).Count) { ClipOut $k } else { [System.Windows.Forms.Clipboard]::Clear() }; @{ back = $true } }
  'toast'        = { param($a)
    [void][Windows.UI.Notifications.ToastNotificationManager, Windows.UI.Notifications, ContentType = WindowsRuntime]; [void][Windows.Data.Xml.Dom.XmlDocument, Windows.Data.Xml.Dom.XmlDocument, ContentType = WindowsRuntime]
    $x = New-Object Windows.Data.Xml.Dom.XmlDocument
    $x.LoadXml((ToastXml $a))
    $id = ToastId; $n = [Windows.UI.Notifications.ToastNotificationManager]::CreateToastNotifier($id); $n.Show([Windows.UI.Notifications.ToastNotification]::new($x)); @{ setting = $n.Setting.ToString(); id = $id } }
  'apps'         = { param($a) @{ apps = @(Get-StartApps | ForEach-Object { @{ name = $_.Name; id = $_.AppID } }) } }
  'open.app'     = { param($a) ShellOpen ('shell:AppsFolder\' + $a.id); @{} }
  'open'         = { param($a) ShellOpen $a.what; @{} }
  'show'         = { param($a) [void][System.Diagnostics.Process]::Start('explorer.exe', '/select,"' + $a.path + '"'); @{} }
  'windows'      = { param($a) @{ windows = @(Windows | ForEach-Object { @{ pid = $_.Id; name = $_.ProcessName; title = $_.MainWindowTitle } }) } }
  'close'        = { param($a) $p = Get-Process -Id $a.pid; if ($p.ProcessName -ne $a.name) { throw 'That app is gone.' }; [void]$p.CloseMainWindow(); @{ closed = $p.WaitForExit(2500) } }
  'lock'         = { param($a) if (-not [JarvisOs.Keys]::LockWorkStation()) { throw 'Windows did not lock.' }; @{} }
  'sleep'        = { param($a) [void][System.Windows.Forms.Application]::SetSuspendState('Suspend', $false, $false); @{} }
  'brightness'   = { param($a)
    try { $now = (Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightness | Select-Object -First 1).CurrentBrightness } catch { throw 'This screen does not let Windows change its brightness.' }
    if ($null -ne $a.level) { $m = Get-CimInstance -Namespace root/wmi -ClassName WmiMonitorBrightnessMethods | Select-Object -First 1; [void](Invoke-CimMethod -InputObject $m -MethodName WmiSetBrightness -Arguments @{ Timeout = [uint32]1; Brightness = [byte]$a.level }) }
    @{ level = $(if ($null -ne $a.level) { $a.level } else { $now }); before = $now } }
  # 20: set the picture behind the desktop. 3: keep it after a restart, and tell every window.
  'wallpaper'    = { param($a)
    $was = [JarvisOs.Keys]::Wall(); if ($a.path) { if (-not (Test-Path -LiteralPath $a.path -PathType Leaf)) { throw 'The picture is not there any more.' }; if (-not [JarvisOs.Keys]::SystemParametersInfo(20, 0, $a.path, 3)) { throw 'Windows did not take this picture.' } }
    @{ path = [JarvisOs.Keys]::Wall(); before = $was } }
  'battery'      = { param($a) $b = [System.Windows.Forms.SystemInformation]::PowerStatus; if ($b.BatteryChargeStatus.ToString() -match 'NoSystemBattery|Unknown') { return @{ has = $false } }; @{ has = $true; percent = [int][Math]::Round($b.BatteryLifePercent * 100); plugged = ($b.PowerLineStatus.ToString() -eq 'Online'); secondsLeft = $b.BatteryLifeRemaining } }
  'folders'      = { param($a) Folders }
  'bin.ok'       = { param($a) @{ bad = @($a.paths | Where-Object { (New-Object System.IO.DriveInfo ([System.IO.Path]::GetPathRoot($_))).DriveType -ne 'Fixed' }) } }
  'bin.restore'  = { param($a)
    $bin = (New-Object -ComObject Shell.Application).NameSpace(10); $left = @()
    foreach ($p in $a.paths) {
      $dir = [System.IO.Path]::GetDirectoryName($p); $hit = $null
      foreach ($i in @($bin.Items())) { if ($i.ExtendedProperty('System.Recycle.DeletedFrom') -eq $dir -and ($i.Name -eq [System.IO.Path]::GetFileName($p) -or $i.Name -eq [System.IO.Path]::GetFileNameWithoutExtension($p))) { if (-not $hit -or $i.ExtendedProperty('System.Recycle.DateDeleted') -gt $hit.ExtendedProperty('System.Recycle.DateDeleted')) { $hit = $i } } }
      if ($hit -and -not (Test-Path -LiteralPath $p)) { $hit.InvokeVerb('undelete') }
      $n = 0; while (-not (Test-Path -LiteralPath $p) -and $n -lt 20) { Start-Sleep -Milliseconds 100; $n++ }
      if (-not (Test-Path -LiteralPath $p)) { $left += $p }
    }
    @{ left = $left } }
  'notes.read' = { param($a)
    # Official listener only. Never Phone Link, Recall, or the notification database files.
    $max = 15; $hours = 24
    if ($null -ne $a.max) { $max = [Math]::Max(1, [Math]::Min(40, [int]$a.max)) }
    if ($null -ne $a.hours) { $hours = [Math]::Max(1, [Math]::Min(72, [int]$a.hours)) }
    $deny = 'Windows did not allow Jarvis to read notifications. Open Settings > Privacy & security > Notifications and allow access.'
    try {
      [void][Windows.UI.Notifications.Management.UserNotificationListener, Windows.UI.Notifications, ContentType = WindowsRuntime]
      [void][Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus, Windows.UI.Notifications, ContentType = WindowsRuntime]
      [void][Windows.UI.Notifications.NotificationKinds, Windows.UI.Notifications, ContentType = WindowsRuntime]
      [void][Windows.UI.Notifications.KnownNotificationBindings, Windows.UI.Notifications, ContentType = WindowsRuntime]
    } catch { throw 'This Windows cannot list notifications.' }
    $listener = [Windows.UI.Notifications.Management.UserNotificationListener]::Current
    $status = 'Unspecified'
    try { $status = $listener.GetAccessStatus().ToString() } catch { }
    if ($status -ne 'Allowed') {
      try { $status = (AwaitFor ($listener.RequestAccessAsync()) ([Windows.UI.Notifications.Management.UserNotificationListenerAccessStatus]) 8000).ToString() } catch { }
    }
    if ($status -ne 'Allowed') { return @{ access = $status; notes = @(); why = $deny } }
    $kind = [Windows.UI.Notifications.NotificationKinds]::Toast
    $raw = $null
    try { $raw = AwaitFor ($listener.GetNotificationsAsync($kind)) ([System.Collections.Generic.IReadOnlyList[Windows.UI.Notifications.UserNotification]]) 8000 }
    catch {
      try { $raw = AwaitFor ($listener.GetNotificationsAsync($kind)) ([Windows.UI.Notifications.UserNotification[]]) 8000 }
      catch { throw 'Windows did not give the notification list.' }
    }
    $cut = [DateTimeOffset]::UtcNow.AddHours(-$hours).ToUnixTimeMilliseconds()
    $notes = @()
    foreach ($n in @($raw)) {
      $row = NoteText $n
      if (-not $row.title -and -not $row.body) { continue }
      if ($row.at -gt 0 -and $row.at -lt $cut) { continue }
      $notes += $row
      if ($notes.Count -ge $max) { break }
    }
    @{ access = 'Allowed'; notes = $notes }
  }
  'files.search' = { param($a)
    $max = [Math]::Max(1, [Math]::Min(100, [int]$a.max))
    $words = @($a.words | ForEach-Object { [string]$_ } | Where-Object { $_ })
    $folders = @($a.folders | ForEach-Object { [string]$_ } | Where-Object { $_ })
    if (-not $words.Count -or -not $folders.Count) { throw 'Need words and folders to search.' }
    $likes = ($words | ForEach-Object { $w = ([string]$_ -replace "'", "''" -replace '\[', '[[]' -replace '%', '[%]' -replace '_', '[_]'); "System.FileName LIKE '%$w%'" }) -join ' OR '
    $scopes = ($folders | ForEach-Object { $f = ([string]$_ -replace "'", "''"); "SCOPE='file:$f'" }) -join ' OR '
    $sql = "SELECT TOP $max System.ItemPathDisplay, System.Size, System.DateModified FROM SYSTEMINDEX WHERE ($scopes) AND ($likes)"
    $conn = New-Object -ComObject ADODB.Connection
    try {
      $conn.Open("Provider=Search.CollatorDSO;Extended Properties='Application=Windows';")
      $rs = $conn.Execute($sql); $hits = @(); $epoch = [datetime]::SpecifyKind([datetime]'1970-01-01', 'Utc')
      while (-not $rs.EOF) {
        $p = [string]$rs.Fields.Item('System.ItemPathDisplay').Value
        if ($p) {
          $sz = $rs.Fields.Item('System.Size').Value; $dt = $rs.Fields.Item('System.DateModified').Value; $ms = 0
          if ($dt) { try { $ms = [int64]([DateTime]$dt).ToUniversalTime().Subtract($epoch).TotalMilliseconds } catch { $ms = 0 } }
          $hits += @{ path = $p; size = $(if ($null -ne $sz -and "$sz" -ne '') { [int64]$sz } else { 0 }); changed = $ms }
        }
        $rs.MoveNext()
      }
      $rs.Close(); @{ hits = $hits }
    } finally { if ($conn.State -ne 0) { $conn.Close() } }
  }
}
Serve $todo $null
