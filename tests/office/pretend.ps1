# Runs the office part of server/tools/os/host.ps1 against a pretend Office, for host.test.ts. Reads one JSON line {rows, setup, ask:[args,...]} per case and writes the answers.
# $args: the office part cut out of host.ps1, the pretend Excel in C#, the pretend Word and PowerPoint in C#. A case with `letter` has a letter with that text, one with `deck` has slides.
$ErrorActionPreference = 'Stop'
. $args[0]
foreach ($f in $args[1], $args[2]) { Add-Type -Path $f -ReferencedAssemblies ([System.Management.Automation.PSObject].Assembly.Location), System.Linq, System.Collections, System.Text.RegularExpressions, System.Runtime, System.Linq.Expressions, Microsoft.CSharp, System.Runtime.InteropServices -IgnoreWarnings -WarningAction SilentlyContinue }
# The waiting line for a busy Office exists only on Windows. Elsewhere asking for it fails, once, and that is no part of what is tested here.
if (-not $IsWindows) { try { [void][JarvisOffice.Patient]::On() } catch { } }
function OfficeRunning($name) { if (-not $script:apps[$name]) { throw 'Operation unavailable' }; $script:apps[$name] }
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $q = $line | ConvertFrom-Json; $script:apps = @{}; [Pretend.Excel]::Log.Clear(); [Pretend.Excel]::Editing = $false; [Pretend.Excel]::Break = ''
  if ($q.PSObject.Properties['drive'] -and -not (Get-PSDrive C -ErrorAction SilentlyContinue)) { [void](New-PSDrive -Name C -PSProvider FileSystem -Root $q.drive -Scope Script) }
  if ($q.PSObject.Properties['letter'] -or $q.PSObject.Properties['deck']) {
    [PretendPaper.Word]::Break = ''; [PretendPaper.Point]::Break = ''; $said = @(); $w = $null; $p = $null; if ($q.PSObject.Properties['letter']) { $w = [PretendPaper.Word]::With([string]$q.letter); $script:apps['Word.Application'] = $w } else { $p = [PretendPaper.Point]::With(); $script:apps['PowerPoint.Application'] = $p }
    try {
      foreach ($a in $q.ask) {
        if ($a.PSObject.Properties['break']) { [PretendPaper.Word]::Break = $a.break; [PretendPaper.Point]::Break = $a.break; continue }; if ($a.PSObject.Properties['range']) { $q2 = $p.Presentations.L[0]; $q2.SlideShowSettings.StartingSlide = $a.range; $q2.SlideShowSettings.RangeType = 2; $q2.Saved = -1; continue }; if ($a.PSObject.Properties['hand']) { if ($w) { $w.Documents.L[0].Content.InsertAfter($a.hand) } else { $p.Windows.L[0].View.Slide.Shapes.Title.TextFrame.TextRange.Text = $a.hand }; continue }
        if ($a.PSObject.Properties['last']) { $a.args.ops[0].id = @($said[-1].did)[$a.last].undo; $a = $a.args }
        $said += , (Office $a | ConvertTo-Json -Depth 8 -Compress | ConvertFrom-Json)
      }
      if ($w) { $d = $w.Documents.L[0]; @{ said = $said; text = $d.All.Replace("`r", '|').Replace("`a", '~'); looks = $d.Looks } | ConvertTo-Json -Depth 9 -Compress }
      else { $d = $p.Presentations.L[0]; @{ said = $said; entries = $p.Entries; at = $p.Windows.L[0].View.Slide.SlideIndex; show = $p.SlideShowWindows.Count; master = $d.SlideMaster.Looks; range = $d.SlideShowSettings.RangeType; saved = $d.Saved; theme = [int]$d.SlideMaster.Theme.ThemeColorScheme.Colors(5).RGB; slides = @($d.Slides.L | ForEach-Object { $s = $_; , @($s.Shapes.L | ForEach-Object { "$($_.Name)=$($_.TextFrame.TextRange.Text.Replace("`r", '|'))" }) }); notes = @($d.Slides.L | ForEach-Object { $_.NotesPage.Shapes.L[0].TextFrame.TextRange.Text }) } | ConvertTo-Json -Depth 9 -Compress }
    } catch { @{ fail = "$($_.Exception.Message) $($_.ScriptStackTrace)" } | ConvertTo-Json -Compress }; continue
  }
  $rows = New-Object 'System.Collections.Generic.List[object[]]'; foreach ($r in $q.rows) { $rows.Add([object[]]@($r)) }
  $x = [Pretend.Excel]::With($rows.ToArray()); $script:apps['Excel.Application'] = $x; $s = $x.Windows.L[0].ActiveSheet; $said = @()
  try {
    foreach ($a in $q.ask) {
      if ($a.PSObject.Properties['break']) { [Pretend.Excel]::Break = $a.break; continue }; if ($a.PSObject.Properties['editing']) { [Pretend.Excel]::Editing = $a.editing; continue }
      if ($a.PSObject.Properties['poke']) { $s.Put($a.poke[0], $a.poke[1], $a.poke[2]); $s.Work(); continue }; if ($a.PSObject.Properties['fill']) { $s.Range($a.fill).Interior.Color = 255.0; continue }
      if ($a.PSObject.Properties['protect']) { $s.ProtectContents = $true; continue }; if ($a.PSObject.Properties['list']) { $l = New-Object Pretend.ListObject; $l.Range = $s.Range($a.list); $s.List = $l; continue }
      if ($a.PSObject.Properties['last']) { $a.args.ops[0].id = @($said[-1].did)[$a.last].undo; $a = $a.args }
      $said += , (Office $a | ConvertTo-Json -Depth 8 -Compress | ConvertFrom-Json)
    }
    $cells = @{}; foreach ($k in $s.Cells.GetEnumerator()) { if ($k.Value.Formula -ne '') { $cells[[Pretend.Sheet]::Letters($k.Key % 100000) + [Math]::Floor($k.Key / 100000)] = $k.Value.Formula } }
    $red = @(); foreach ($k in $s.Cells.GetEnumerator()) { if ($k.Value.Look['Pattern'] -eq 1) { $red += [Pretend.Sheet]::Letters($k.Key % 100000) + [Math]::Floor($k.Key / 100000) } }
    @{ said = $said; hidden = @($s.Hidden); rules = @($s.Rules.Values | ForEach-Object { $_.L } | ForEach-Object { "$($_.Operator) $($_.Formula1)" }); pages = @($x.Windows.L[0].Parent.Worksheets.L | ForEach-Object { $_.Name }); frozen = $x.Windows.L[0].SplitRow; cells = $cells; red = $red; log = @([Pretend.Excel]::Log); charts = @($s.Shapes.L | ForEach-Object { @{ name = $_.Name; title = $_.Chart.ChartTitle.Text; type = $_.Chart.ChartType; series = @($_.Chart.All.L | ForEach-Object { $_.Name }) } }) } | ConvertTo-Json -Depth 9 -Compress
  } catch { @{ fail = "$($_.Exception.Message) $($_.ScriptStackTrace)" } | ConvertTo-Json -Compress }
}
