// A pretend Excel for host.test.ts: only the members the office part of server/tools/os/host.ps1 uses, with the habits of the real one that matter there
// (blocks count from 1, a typed text can turn into a number, a date or a formula, a property of mixed cells is null, sorting is stable and carries looks along).
// It is not Excel. What it cannot show: how the real one behaves. That is what tests/windows/office-live.ts is for.
using System; using System.Collections; using System.Collections.Generic; using System.Globalization; using System.Linq; using System.Runtime.InteropServices; using System.Text.RegularExpressions;
namespace Pretend {
  public class Cell { /** it is worked out, and not a text that looks like it */ public bool Sum; public string Formula = ""; public object Value; public Dictionary<string, object> Look = new Dictionary<string, object> { { "NumberFormat", "General" }, { "HorizontalAlignment", 1 }, { "WrapText", false }, { "Bold", false }, { "Italic", false }, { "Underline", -4142 }, { "Size", 11.0 }, { "Color", 0.0 }, { "ColorIndex", -4105 }, { "Fill", 16777215.0 }, { "Pattern", -4142 } }; public Cell Copy() { return new Cell { Sum = Sum, Formula = Formula, Value = Value, Look = new Dictionary<string, object>(Look) }; } }
  public class Items<T> : IEnumerable { public List<T> L = new List<T>(); public int Count { get { return L.Count; } } public IEnumerator GetEnumerator() { return L.GetEnumerator(); } public T Item(object i) { if (i is string) return L.First(x => (string)((dynamic)x).Name == (string)i); return L[Convert.ToInt32(i) - 1]; } }
  public class Excel {
    public static List<string> Log = new List<string>(); public static bool Editing; public static string Break = ""; // Break: which call goes wrong
    public static void Busy() { if (Editing) throw new COMException("Call was rejected by callee.", unchecked((int)0x800AC472)); }
    public Items<Win> Windows = new Items<Win>(); public long Hwnd = 7; public int Calculation = -4105; public bool DisplayAlerts = true; bool on = true;
    public bool Interactive { get { return on; } set { Busy(); on = value; } }
    public Win ActiveWindow { get { return Windows.L[0]; } } public Range ActiveCell { get { return ActiveWindow.ActiveSheet.Range(ActiveWindow.At); } } public Range Selection { get { return ActiveCell; } }
    public static Excel With(object[][] rows) { var x = new Excel(); var b = new Book { App = x }; var s = new Sheet { Name = "Sheet1", Book = b }; b.Worksheets.L.Add(s); var w = new Win { Hwnd = 7, Parent = b, ActiveSheet = s }; x.Windows.L.Add(w); b.Win = w; for (int r = 0; r < rows.Length; r++) for (int c = 0; c < rows[r].Length; c++) if (rows[r][c] != null) s.Put(r + 1, c + 1, rows[r][c]); return x; }
  }
  public class Win { public long Hwnd; public Book Parent; public Sheet ActiveSheet; public string At = "A1"; public int ScrollRow = 1, ScrollColumn = 1; public Range VisibleRange { get { return ActiveSheet.Range("A1:P30"); } } }
  public class Book { public Excel App; public Win Win; public string Name = "prices.xlsx", FullName = @"C:\Users\x\prices.xlsx", Path = @"C:\Users\x"; public bool Saved = true, ReadOnly = false; public Items<Sheet> Worksheets = new Items<Sheet>(); }
  public class Count1 { public int Count; }
  public class ColumnsIn { public Range R; public int Count { get { return R.C2 - R.C + 1; } } public object AutoFit() { return R.AutoFit(); } }
  public class ColumnOf { public Sheet S; public int C; public double ColumnWidth { get { double w; return S.Widths.TryGetValue(C, out w) ? w : 8.43; } set { S.Widths[C] = value; } } public object AutoFit() { S.Widths[C] = 20; return true; } }
  public class ColumnsOf { public Sheet S; public ColumnOf Item(int c) { return new ColumnOf { S = S, C = c }; } }
  public class Sheet {
    public string Name; public int Type = -4167; public bool ProtectContents, FilterMode; public Book Book; public Dictionary<int, double> Widths = new Dictionary<int, double>(); public SortedDictionary<long, Cell> Cells = new SortedDictionary<long, Cell>(); public Shapes Shapes; public ColumnsOf Columns { get { return new ColumnsOf { S = this }; } } public ListObject List;
    public Sheet() { Shapes = new Shapes { S = this }; }
    static long K(int r, int c) { return r * 100000L + c; }
    public Cell At(int r, int c, bool make) { Cell x; if (!Cells.TryGetValue(K(r, c), out x)) { x = new Cell(); if (make) Cells[K(r, c)] = x; } return x; }
    public void Set(int r, int c, Cell x) { Cells[K(r, c)] = x; }
    public Range Range(object a) { var m = Regex.Match((string)a, @"^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$"); if (!m.Success) throw new COMException("Exception from HRESULT: 0x800A03EC", unchecked((int)0x800A03EC)); int r = int.Parse(m.Groups[2].Value), c = Col(m.Groups[1].Value); return new Range { S = this, R = r, C = c, R2 = m.Groups[4].Success ? int.Parse(m.Groups[4].Value) : r, C2 = m.Groups[3].Success ? Col(m.Groups[3].Value) : c }; }
    public static int Col(string s) { int n = 0; foreach (var ch in s) n = n * 26 + ch - 64; return n; } public static string Letters(int c) { var s = ""; while (c > 0) { s = (char)(65 + (c - 1) % 26) + s; c = (c - 1) / 26; } return s; }
    public Range UsedRange { get { int a = int.MaxValue, b = 0, c = int.MaxValue, d = 0; foreach (var k in Cells) if (k.Value.Value != null) { int r = (int)(k.Key / 100000), q = (int)(k.Key % 100000); a = Math.Min(a, r); b = Math.Max(b, r); c = Math.Min(c, q); d = Math.Max(d, q); } return b == 0 ? Range("A1") : new Range { S = this, R = a, C = c, R2 = b, C2 = d }; } }
    public Count1 ChartObjects() { return new Count1 { Count = Shapes.Count }; }
    /// What typing does: a mark in front makes text, digits a number, "1-2" a date, "=" a formula.
    public void Put(int r, int c, object v) {
      Excel.Busy(); var x = At(r, c, true); Book.Saved = false; var s = v as string; x.Formula = ""; x.Value = null; x.Sum = false; if (v == null || s == "") return;
      if (s == null) { x.Value = v is bool ? v : Convert.ToDouble(v, CultureInfo.InvariantCulture); x.Formula = v is bool ? ((bool)v ? "TRUE" : "FALSE") : ((double)x.Value).ToString("R", CultureInfo.InvariantCulture); return; }
      double d; if (s[0] == '\'') { x.Value = x.Formula = s.Substring(1); return; } if (s[0] == '=') { x.Formula = s; x.Sum = true; Excel.Log.Add("formula " + s); Work(); return; }
      if (double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out d)) { x.Value = d; x.Formula = s; return; } if (Regex.IsMatch(s, @"^\d+[-/]\d+")) { x.Value = 45000.0; x.Formula = "45000"; x.Look["NumberFormat"] = "d-mmm"; return; } if (Regex.IsMatch(s, "^(true|false)$", RegexOptions.IgnoreCase)) { x.Value = s.ToLowerInvariant() == "true"; x.Formula = s.ToUpperInvariant(); return; } x.Value = x.Formula = s;
      if ("+-@".IndexOf(s[0]) >= 0) Excel.Log.Add("formula " + s);
    }
    public void Work() { foreach (var x in Cells.Values.ToList()) if (x.Sum) x.Value = Eval(x.Formula); }
    object Eval(string f) {
      var m = Regex.Match(f, @"^=(SUM|AVERAGE|MAX|MIN|COUNT)\(([A-Z]+\d+:[A-Z]+\d+)\)$"); if (m.Success) { var n = Range(m.Groups[2].Value).Each().Select(q => q.Value).OfType<double>().ToList(); if (Excel.Break == "sum") return 1.0; switch (m.Groups[1].Value) { case "SUM": return n.Sum(); case "AVERAGE": return n.Average(); case "MAX": return n.Max(); case "MIN": return n.Min(); default: return (double)n.Count; } }
      m = Regex.Match(f, @"^=([A-Z]+\d+|[\d.]+)([-+*/])([A-Z]+\d+|[\d.]+)$"); if (m.Success) { double a = Num(m.Groups[1].Value), b = Num(m.Groups[3].Value); switch (m.Groups[2].Value) { case "+": return a + b; case "-": return a - b; case "*": return a * b; default: return b == 0 ? (object)(-2146826281) : a / b; } }
      m = Regex.Match(f, @"^=([A-Z]+\d+)\*(?:\(100([+-])([\d.]+)\)|([\d.]+))/100$"); if (m.Success) { double a = Num(m.Groups[1].Value), n = m.Groups[4].Success ? double.Parse(m.Groups[4].Value, CultureInfo.InvariantCulture) : 100 + (m.Groups[2].Value == "+" ? 1 : -1) * double.Parse(m.Groups[3].Value, CultureInfo.InvariantCulture); return a * n / 100; }
      m = Regex.Match(f, @"^=([A-Z]+\d+)/SUM\((.+)\)$"); if (m.Success) return Num(m.Groups[1].Value) / Range(m.Groups[2].Value.Replace("$", "")).Each().Select(q => q.Value).OfType<double>().Sum();
      return -2146826259;
    }
    double Num(string s) { double d; if (double.TryParse(s, NumberStyles.Float, CultureInfo.InvariantCulture, out d)) return d; var v = Range(s).Each().First().Value; return v is double ? (double)v : 0; }
  }
  public class ListObject { public Range Range; public void Resize(Range r) { Range = r; } }
  public class Font { public Range R; public object Bold { get { return R.Get("Bold"); } set { R.Put("Bold", value); } } public object Italic { get { return R.Get("Italic"); } set { R.Put("Italic", value); } } public object Underline { get { return R.Get("Underline"); } set { R.Put("Underline", value); } } public object Size { get { return R.Get("Size"); } set { R.Put("Size", value); } } public object Color { get { return R.Get("Color"); } set { R.Put("Color", value); R.Put("ColorIndex", 3); } } public object ColorIndex { get { return R.Get("ColorIndex"); } set { R.Put("ColorIndex", value); R.Put("Color", 0.0); } } }
  public class Interior { public Range R; public object Color { get { return R.Get("Fill"); } set { R.Put("Fill", value); R.Put("Pattern", 1); } } public object Pattern { get { return R.Get("Pattern"); } set { R.Put("Pattern", value); if (Convert.ToInt32(value) == -4142) R.Put("Fill", 16777215.0); } } }
  public class Range {
    public Sheet S; public int R, C, R2, C2; public int Row { get { return R; } } public int Column { get { return C; } } public Count1 Rows { get { return new Count1 { Count = R2 - R + 1 }; } } public ColumnsIn Columns { get { return new ColumnsIn { R = this }; } } public object MergeCells = false;
    public IEnumerable<Cell> Each() { for (int r = R; r <= R2; r++) for (int c = C; c <= C2; c++) yield return S.At(r, c, false); }
    object Block(Func<Cell, object> f) { if (R == R2 && C == C2) return f(S.At(R, C, false)); var b = (object[,])Array.CreateInstance(typeof(object), new[] { R2 - R + 1, C2 - C + 1 }, new[] { 1, 1 }); for (int r = R; r <= R2; r++) for (int c = C; c <= C2; c++) b[r - R + 1, c - C + 1] = f(S.At(r, c, false)); return b; }
    static object Bare(object v) { var p = v as System.Management.Automation.PSObject; return p != null ? p.BaseObject : v; }
    void Fill(object v) { v = Bare(v); var b = v as object[,]; for (int r = R; r <= R2; r++) for (int c = C; c <= C2; c++) { var one = Bare(b == null ? v : b[r - R + b.GetLowerBound(0), c - C + b.GetLowerBound(1)]); var f = one as string; if (b == null && f != null && f.StartsWith("=") && (r > R || c > C)) one = Moved(f, r - R, c - C); S.Put(r, c, one); } S.Work(); if (S.List != null && R == S.List.Range.R2 + 1) S.List.Range = new Range { S = S, R = S.List.Range.R, C = S.List.Range.C, R2 = R2, C2 = S.List.Range.C2 }; }
    static string Moved(string f, int dr, int dc) { return Regex.Replace(f, @"\b([A-Z]+)(\d+)\b", m => Sheet.Letters(Sheet.Col(m.Groups[1].Value) + dc) + (int.Parse(m.Groups[2].Value) + dr)); }
    public object Value2 { get { return Block(x => x.Value); } set { Fill(value); } } public object Formula { get { return Block(x => x.Formula); } set { Fill(value); } }
    public string Text { get { var x = S.At(R, C, false); return x.Value is double ? ((double)x.Value).ToString("0.##", CultureInfo.InvariantCulture) : Convert.ToString(x.Value); } }
    public object Get(string k) { object o = null; bool one = true; foreach (var x in Each()) { if (one) { o = x.Look[k]; one = false; } else if (!Equals(o, x.Look[k])) return null; } return o; }
    public void Put(string k, object v) { Excel.Busy(); for (int r = R; r <= R2; r++) for (int c = C; c <= C2; c++) S.At(r, c, true).Look[k] = Bare(v); }
    public object NumberFormat { get { return Get("NumberFormat"); } set { Put("NumberFormat", value); } } public object HorizontalAlignment { get { return Get("HorizontalAlignment"); } set { Put("HorizontalAlignment", value); } } public object WrapText { get { return Get("WrapText"); } set { Put("WrapText", value); } }
    public Font Font { get { return new Font { R = this }; } } public Interior Interior { get { return new Interior { R = this }; } } public double Left { get { return (C - 1) * 48.0; } } public double Top { get { return (R - 1) * 15.0; } }
    public ListObject ListObject { get { return S.List != null && R >= S.List.Range.R && R <= S.List.Range.R2 ? S.List : null; } } public string Address(object a, object b) { return Sheet.Letters(C) + R + ":" + Sheet.Letters(C2) + R2; }
    public Count1 Cells { get { return new Count1 { Count = (R2 - R + 1) * (C2 - C + 1) }; } } public object AutoFit() { for (int c = C; c <= C2; c++) S.Widths[c] = 12; return true; } public object Calculate() { return true; } public object ClearContents() { for (int r = R; r <= R2; r++) for (int c = C; c <= C2; c++) S.Put(r, c, null); return true; }
    public object Sort(object key, object order, object a, object b, object c, object d, object e, object header) {
      Excel.Busy(); int k = ((Range)Bare(key)).C; bool down = Convert.ToInt32(order) == 2; var rows = new List<Cell[]>(); for (int r = R; r <= R2; r++) rows.Add(Enumerable.Range(C, C2 - C + 1).Select(q => S.At(r, q, false).Copy()).ToArray());
      Func<Cell[], object> of = r => r[k - C].Value; Comparison<object> cmp = (x, y) => { if (x == null || y == null) return x == y ? 0 : x == null ? 1 : -1; int n = x is double && y is double ? ((double)x).CompareTo((double)y) : x is string && y is string ? string.Compare((string)x, (string)y, StringComparison.OrdinalIgnoreCase) : x is double ? -1 : 1; return down ? -n : n; };
      var sorted = rows.OrderBy(of, Comparer<object>.Create(cmp)).ToList(); if (Excel.Break == "sort") sorted.Reverse(); if (Excel.Break == "lost") sorted[0][0].Value = "x";
      for (int i = 0; i < sorted.Count; i++) for (int j = 0; j < sorted[i].Length; j++) { var x = sorted[i][j]; if (x.Sum) x.Formula = Moved(x.Formula, i - rows.IndexOf(sorted[i]), 0); S.Set(R + i, C + j, x); } S.Work(); return true;
    }
  }
  public class Shapes { public Sheet S; public List<Shape> L = new List<Shape>(); public int Count { get { return L.Count; } } public Shape Item(int i) { return L[i - 1]; } public Shape AddChart2(object style, object type, object l, object t, object w, object h) { Excel.Busy(); var q = new Shape { All = this, Name = "Chart " + (L.Count + 1), Left = Convert.ToDouble(l), Top = Convert.ToDouble(t), Width = Convert.ToDouble(w), Height = Convert.ToDouble(h) }; q.Chart = new Chart { ChartType = Convert.ToInt32(type) }; q.Chart.All.L.Add(new Series { All = q.Chart.All }); L.Add(q); return q; } }
  public class Shape { public Shapes All; public string Name; public double Left, Top, Width, Height; public Chart Chart; public void Delete() { All.L.Remove(this); } public Range TopLeftCell { get { return All.S.Range("H2"); } } public Range BottomRightCell { get { return All.S.Range("N20"); } } }
  public class Title { public string Text = ""; }
  public class Chart { public int ChartType; public bool HasTitle, HasLegend; public Title ChartTitle = new Title(); public SeriesList All = new SeriesList(); public object SeriesCollection() { return All; } public object SeriesCollection(object i) { return All.L[Convert.ToInt32(i) - 1]; } }
  public class SeriesList { public List<Series> L = new List<Series>(); public int Count { get { return L.Count; } } public Series NewSeries() { if (Excel.Break == "chart") throw new COMException("Exception from HRESULT: 0x800A03EC", unchecked((int)0x800A03EC)); var s = new Series { All = this }; L.Add(s); return s; } }
  public class Series { public SeriesList All; object v; public object XValues; public string Name = ""; public object Values { get { return ((Range)v).Each().Select(x => x.Value ?? 0.0).ToArray(); } set { var p = value as System.Management.Automation.PSObject; v = p != null ? p.BaseObject : value; } } public object Delete() { All.L.Remove(this); return true; } }
}
