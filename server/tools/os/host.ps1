# Jarvis helper for Windows PowerShell 5.1. It reads one JSON request per line and answers with one JSON line.
# The script is fixed. Values only ever arrive as data, never as code.
$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'
$utf8 = New-Object System.Text.UTF8Encoding $false
$in = New-Object System.IO.StreamReader ([Console]::OpenStandardInput()), $utf8
$out = New-Object System.IO.StreamWriter ([Console]::OpenStandardOutput()), $utf8
$out.AutoFlush = $true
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
$out.WriteLine('{"id":0,"ok":true}')
while ($null -ne ($line = $in.ReadLine())) {
  if (-not $line.Trim()) { continue }
  $id = -1
  try {
    $q = $line | ConvertFrom-Json; $id = $q.id
    if (-not $todo.ContainsKey([string]$q.do)) { throw "Unknown request $($q.do)" }
    $r = & $todo[[string]$q.do] $q.args
    $out.WriteLine((@{ id = $id; ok = $true; value = $r } | ConvertTo-Json -Depth 6 -Compress))
  } catch {
    $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }
    $out.WriteLine((@{ id = $id; ok = $false; error = $e.Message } | ConvertTo-Json -Compress))
  }
}
