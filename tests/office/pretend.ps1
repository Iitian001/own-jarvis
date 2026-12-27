# Runs the office part of server/tools/os/host.ps1 against a pretend Office, for host.test.ts. Reads one JSON line {rows, setup, ask:[args,...]} per case and writes the answers.
# $args: the office part cut out of host.ps1, the pretend Office in C#.
$ErrorActionPreference = 'Stop'
. $args[0]
Add-Type -Path $args[1] -ReferencedAssemblies ([System.Management.Automation.PSObject].Assembly.Location), System.Linq, System.Collections, System.Text.RegularExpressions, System.Runtime, System.Linq.Expressions, Microsoft.CSharp, System.Runtime.InteropServices -IgnoreWarnings -WarningAction SilentlyContinue
function OfficeRunning($name) { if (-not $script:apps[$name]) { throw 'Operation unavailable' }; $script:apps[$name] }
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $q = $line | ConvertFrom-Json; $script:apps = @{}; [Pretend.Excel]::Log.Clear(); [Pretend.Excel]::Editing = $false; [Pretend.Excel]::Break = ''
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
    @{ said = $said; cells = $cells; red = $red; log = @([Pretend.Excel]::Log); charts = @($s.Shapes.L | ForEach-Object { @{ name = $_.Name; title = $_.Chart.ChartTitle.Text; type = $_.Chart.ChartType; series = @($_.Chart.All.L | ForEach-Object { $_.Name }) } }) } | ConvertTo-Json -Depth 9 -Compress
  } catch { @{ fail = "$($_.Exception.Message) $($_.ScriptStackTrace)" } | ConvertTo-Json -Compress }
}
