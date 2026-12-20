#requires -Version 5.1
param(
  [Parameter(Mandatory = $false)]
  [string[]]$InputPath,

  [Parameter(Mandatory = $false)]
  [string]$OutputPath = "$PWD\formfit-output",

  [Parameter(Mandatory = $false)]
  [ValidateSet('jpeg', 'pdf')]
  [string]$OutputFormat = 'jpeg',

  [Parameter(Mandatory = $false)]
  [double]$MaxKB,

  [Parameter(Mandatory = $false)]
  [double]$MinKB,

  [Parameter(Mandatory = $false)]
  [int]$Width,

  [Parameter(Mandatory = $false)]
  [int]$Height,

  [Parameter(Mandatory = $false)]
  [int]$MaxSide = 1600,

  [switch]$Grayscale,

  [Parameter(Mandatory = $false)]
  [string]$Background = '#ffffff',

  [switch]$NoInteractive,
  [switch]$Force
)

Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'

function Get-JpegCodec {
  $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() |
    Where-Object { $_.FormatDescription -eq 'JPEG' } | Select-Object -First 1
  if (-not $codec) { throw 'JPEG encoder not found.' }
  $codec
}

function New-QualityParams {
  param([long]$Quality)
  $params = New-Object System.Drawing.Imaging.EncoderParameters(1)
  $params.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter(
    [System.Drawing.Imaging.Encoder]::Quality, $Quality)
  $params
}

function Encode-JpegBytes {
  param([System.Drawing.Bitmap]$Canvas, [double]$Quality)
  $ms = New-Object System.IO.MemoryStream
  $codec = Get-JpegCodec
  $params = New-QualityParams -Quality ([long][Math]::Round($Quality * 100))
  $Canvas.Save($ms, $codec, $params)
  $params.Dispose()
  $arr = $ms.ToArray()
  $ms.Dispose()
  , $arr
}

function Pad-JpegToMinSize {
  param([byte[]]$Bytes, [int]$MinBytes)
  if ($Bytes.Length -ge $MinBytes) { return $Bytes }

  $missing = $MinBytes - $Bytes.Length
  $segments = New-Object System.Collections.Generic.List[byte[]]
  while ($missing -gt 0) {
    $total = [Math]::Max(4, [Math]::Min($missing, 65537))
    $payload = $total - 4
    $seg = New-Object byte[] $total
    $seg[0] = 0xff
    $seg[1] = 0xfe
    $seg[2] = [byte]((($payload + 2) -band 0xFF00) -shr 8)
    $seg[3] = [byte](($payload + 2) -band 0x00FF)
    $segments.Add($seg)
    $missing -= $total
  }

  $extra = 0
  foreach ($s in $segments) { $extra += $s.Length }
  $out = New-Object byte[] ($Bytes.Length + $extra)
  [Array]::Copy($Bytes, 0, $out, 0, 2)
  $off = 2
  foreach ($s in $segments) {
    [Array]::Copy($s, 0, $out, $off, $s.Length)
    $off += $s.Length
  }
  [Array]::Copy($Bytes, 2, $out, $off, $Bytes.Length - 2)
  , $out
}

function New-GrayMatrix {
  $m = New-Object 'single[,]' 5, 5
  $vals = @(
    @(0.299, 0.299, 0.299, 0, 0),
    @(0.587, 0.587, 0.587, 0, 0),
    @(0.114, 0.114, 0.114, 0, 0),
    @(0, 0, 0, 1, 0),
    @(0, 0, 0, 0, 1)
  )
  for ($r = 0; $r -lt 5; $r++) {
    for ($c = 0; $c -lt 5; $c++) { $m[$r, $c] = $vals[$r][$c] }
  }
  $m
}

function New-Canvas {
  param([System.Drawing.Image]$Source, [int]$TargetW, [int]$TargetH, [bool]$Gray, [string]$Background)

  $bgColor = [System.Drawing.Color]::Translator.FromHtml($Background)
  $canvas = New-Object System.Drawing.Bitmap($TargetW, $TargetH)
  $g = [System.Drawing.Graphics]::FromImage($canvas)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear($bgColor)

  $srcW = $Source.Width
  $srcH = $Source.Height
  $scale = [Math]::Min($TargetW / $srcW, $TargetH / $srcH)
  $newW = [int]($srcW * $scale)
  $newH = [int]($srcH * $scale)
  $offsetX = [int](($TargetW - $newW) / 2)
  $offsetY = [int](($TargetH - $newH) / 2)
  $destRect = New-Object System.Drawing.Rectangle($offsetX, $offsetY, $newW, $newH)

  if ($Gray) {
    $attr = New-Object System.Drawing.Imaging.ImageAttributes
    $attr.SetColorMatrix((New-GrayMatrix))
    $g.DrawImage($Source, $destRect, 0, 0, $srcW, $srcH, [System.Drawing.GraphicsUnit]::Pixel, $attr)
    $attr.Dispose()
  } else {
    $g.DrawImage($Source, $destRect)
  }

  $g.Dispose()
  , $canvas
}

function New-CanvasFit {
  param([System.Drawing.Image]$Source, [double]$Scale, [bool]$Gray, [string]$Background)

  $factor = [Math]::Min(1.0, 1600 / [Math]::Max($Source.Width, $Source.Height)) * $Scale
  $w = [Math]::Max(1, [int][Math]::Round($Source.Width * $factor))
  $h = [Math]::Max(1, [int][Math]::Round($Source.Height * $factor))
  $factorW = $w / $Source.Width
  $factorH = $h / $Source.Height

  $bgColor = [System.Drawing.Color]::Translator.FromHtml($Background)
  $canvas = New-Object System.Drawing.Bitmap($w, $h)
  $g = [System.Drawing.Graphics]::FromImage($canvas)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear($bgColor)

  $destW = [int]($Source.Width * $factorW)
  $destH = [int]($Source.Height * $factorH)
  $destRect = New-Object System.Drawing.Rectangle(0, 0, $destW, $destH)

  if ($Gray) {
    $attr = New-Object System.Drawing.Imaging.ImageAttributes
    $attr.SetColorMatrix((New-GrayMatrix))
    $g.DrawImage($Source, $destRect, 0, 0, $Source.Width, $Source.Height, [System.Drawing.GraphicsUnit]::Pixel, $attr)
    $attr.Dispose()
  } else {
    $g.DrawImage($Source, $destRect)
  }

  $g.Dispose()
  , $canvas
}

function Invoke-QualitySearch {
  param([scriptblock]$SizeAt, [int]$MaxBytes)
  $qMin = 0.2
  $qMax = 0.95
  $iterations = 8

  $top = & $SizeAt $qMax
  if ($top.Bytes.Length -le $MaxBytes) { return @{ Bytes = $top.Bytes; Quality = $qMax; Fits = $true } }

  $bottom = & $SizeAt $qMin
  if ($bottom.Bytes.Length -gt $MaxBytes) { return @{ Bytes = $bottom.Bytes; Quality = $qMin; Fits = $false } }

  $best = @{ Bytes = $bottom.Bytes; Quality = $qMin; Fits = $true }
  $a = $qMin; $b = $qMax
  for ($i = 0; $i -lt $iterations; $i++) {
    $m = ($a + $b) / 2
    $r = & $SizeAt $m
    if ($r.Bytes.Length -le $MaxBytes) {
      $best = @{ Bytes = $r.Bytes; Quality = $m; Fits = $true }
      $a = $m
    } else {
      $b = $m
    }
  }
  $best
}

function Invoke-ResizeAndCompress {
  param(
    [System.Drawing.Image]$Source,
    [int]$TargetW,
    [int]$TargetH,
    [double]$MaxKB,
    [double]$MinKB,
    [bool]$Gray,
    [string]$Background
  )

  $maxBytes = [int][Math]::Floor($MaxKB * 1000)
  $minBytes = [int][Math]::Ceiling($MinKB * 1024)

  $canvas = New-Canvas -Source $Source -TargetW $TargetW -TargetH $TargetH -Gray $Gray -Background $Background

  $best = Invoke-QualitySearch -SizeAt {
    param($q)
    @{ Bytes = (Encode-JpegBytes -Canvas $canvas -Quality $q) }
  } -MaxBytes $maxBytes

  $bytes = $best.Bytes
  $padded = $false
  if ($best.Fits -and $bytes.Length -lt $minBytes) {
    $bytes = Pad-JpegToMinSize -Bytes $bytes -MinBytes $minBytes
    $padded = $true
  }

  $canvas.Dispose()

  @{
    Bytes = $bytes
    Quality = $best.Quality
    Fits = $best.Fits
    Padded = $padded
    Width = $TargetW
    Height = $TargetH
    Pages = 1
    BelowMin = $best.Fits -and $bytes.Length -lt $minBytes
  }
}

function Build-PdfBytes {
  param([System.Drawing.Bitmap[]]$Canvases, [double]$Quality)

  $codec = Get-JpegCodec
  $jpegBytes = New-Object System.Collections.Generic.List[byte[]]
  foreach ($c in $Canvases) {
    $ms = New-Object System.IO.MemoryStream
    $params = New-QualityParams -Quality ([long][Math]::Round($Quality * 100))
    $c.Save($ms, $codec, $params)
    $params.Dispose()
    $jpegBytes.Add($ms.ToArray())
    $ms.Dispose()
  }

  $enc = New-Object System.Text.ASCIIEncoding
  $chunks = New-Object System.Collections.Generic.List[byte[]]
  $pos = 0
  $push = {
    param($data)
    $u8 = if ($data -is [string]) { $enc.GetBytes($data) } else { $data }
    $chunks.Add($u8)
    $pos += $u8.Length
  }

  $n = $Canvases.Count
  $objCount = 2 + $n * 3
  $offsets = New-Object int[] $objCount
  $startObj = {
    param($num)
    $offsets[$num - 1] = $pos
    & $push "$num 0 obj`n"
  }

  & $push "%PDF-1.4`n"
  & $push ([byte[]](0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a))

  $pageObjNum = { param($i) 3 + $i * 3 }
  $kids = (0..($n - 1) | ForEach-Object { "$((& $pageObjNum $_)) 0 R" }) -join ' '

  & $startObj 1
  & $push "<< /Type /Catalog /Pages 2 0 R >>`nendobj`n"
  & $startObj 2
  & $push "<< /Type /Pages /Kids [$kids] /Count $n >>`nendobj`n"

  for ($i = 0; $i -lt $n; $i++) {
    $pg = & $pageObjNum $i
    $content = $pg + 1
    $img = $pg + 2
    $w = $Canvases[$i].Width
    $h = $Canvases[$i].Height
    $stream = "q $w 0 0 $h 0 0 cm /Im0 Do Q"

    & $startObj $pg
    & $push "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 $w $h] /Resources << /XObject << /Im0 $img 0 R >> >> /Contents $content 0 R >>`nendobj`n"
    & $startObj $content
    & $push "<< /Length $($stream.Length) >>`nstream`n$stream`nendstream`nendobj`n"
    & $startObj $img
    & $push "<< /Type /XObject /Subtype /Image /Width $w /Height $h /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length $($jpegBytes[$i].Length) >>`nstream`n"
    & $push $jpegBytes[$i]
    & $push "`nendstream`nendobj`n"
  }

  $xrefPos = $pos
  $xref = "xref`n0 $($objCount + 1)`n0000000000 65535 f `n"
  for ($k = 0; $k -lt $objCount; $k++) {
    $xref += ('{0:D10} 00000 n `n' -f $offsets[$k])
  }
  & $push $xref
  & $push "trailer`n<< /Size $($objCount + 1) /Root 1 0 R >>`nstartxref`n$xrefPos`n%%EOF`n"

  $out = New-Object byte[] $pos
  $o = 0
  foreach ($c in $chunks) {
    [Array]::Copy($c, 0, $out, $o, $c.Length)
    $o += $c.Length
  }
  , $out
}

function New-PdfDocument {
  param(
    [System.Drawing.Bitmap[]]$Canvases,
    [double]$MaxKB,
    [double]$MinKB,
    [bool]$Gray,
    [string]$Background
  )

  $maxBytes = [int][Math]::Floor($MaxKB * 1000)
  $minBytes = [int][Math]::Ceiling($MinKB * 1024)

  $best = Invoke-QualitySearch -SizeAt {
    param($q)
    @{ Bytes = (Build-PdfBytes -Canvases $Canvases -Quality $q) }
  } -MaxBytes $maxBytes

  @{
    Bytes = $best.Bytes
    Quality = $best.Quality
    Fits = $best.Fits
    Padded = $false
    Width = $Canvases[0].Width
    Height = $Canvases[0].Height
    Pages = $Canvases.Count
    BelowMin = $best.Fits -and $best.Bytes.Length -lt $minBytes
  }
}

function Test-ImageFile {
  param([string]$Path)
  try {
    $img = [System.Drawing.Image]::FromFile($Path)
    $img.Dispose()
    $true
  } catch {
    $false
  }
}

# ---------- main ----------

if ($NoInteractive) {
  if (-not $InputPath) { Write-Error 'InputPath is required with -NoInteractive.'; exit 1 }
  if (-not $MaxKB) { Write-Error 'MaxKB is required.'; exit 1 }

  $files = @()
  foreach ($pattern in $InputPath) {
    $resolved = Resolve-Path $pattern -ErrorAction SilentlyContinue
    if ($resolved) { $files += $resolved.Path } else { Write-Warning "No files matched: $pattern" }
  }
  if (-not $files) { Write-Error 'No input files found.'; exit 1 }

  if (-not (Test-Path $OutputPath)) {
    New-Item -ItemType Directory -Path $OutputPath -Force | Out-Null
  }

  foreach ($file in $files) {
    if (-not (Test-ImageFile $file)) { Write-Warning "Skipping non-image file: $file"; continue }

    $img = [System.Drawing.Image]::FromFile($file)
    try {
      if ($OutputFormat -eq 'pdf') {
        $result = New-PdfDocument -Canvases @($img) -MaxKB $MaxKB -MinKB ($MinKB) -Gray ([bool]$Grayscale) -Background $Background
      } else {
        if ($Width -gt 0 -and $Height -gt 0) {
          $targetW = $Width
          $targetH = $Height
        } else {
          $factor = [Math]::Min(1.0, $MaxSide / [Math]::Max($img.Width, $img.Height))
          $targetW = [Math]::Max(1, [int][Math]::Round($img.Width * $factor))
          $targetH = [Math]::Max(1, [int][Math]::Round($img.Height * $factor))
        }
        $result = Invoke-ResizeAndCompress -Source $img -TargetW $targetW -TargetH $targetH -MaxKB $MaxKB -MinKB ($MinKB) -Gray ([bool]$Grayscale) -Background $Background
      }

      $baseName = [System.IO.Path]::GetFileNameWithoutExtension($file)
      $ext = if ($OutputFormat -eq 'pdf') { '.pdf' } else { '.jpg' }
      $outFile = Join-Path $OutputPath "$baseName$ext"

      if (-not $Force -and (Test-Path $outFile)) {
        Write-Warning "Exists, use -Force to overwrite: $outFile"
        continue
      }

      [System.IO.File]::WriteAllBytes($outFile, $result.Bytes)
      $kb = [Math]::Round($result.Bytes.Length / 1000, 1)
      Write-Host "OK: $file -> $outFile ($kb KB, quality $($result.Quality), fits=$($result.Fits))"
      if ($result.BelowMin) { Write-Warning 'Output is smaller than the minimum size.' }
      if (-not $result.Fits) { Write-Warning 'Could not reach the size limit.' }
    } finally {
      $img.Dispose()
    }
  }
  exit 0
}

Add-Type -AssemblyName System.WindowsForms 2>$null
Add-Type -AssemblyName System.Windows.Forms

$form = New-Object System.Windows.Forms.Form
$form.Text = 'FormFit - Fit photos and scans to portal upload rules'
$form.Size = New-Object System.Drawing.Size(720, 560)
$form.StartPosition = 'CenterScreen'
$form.FormBorderStyle = 'FixedDialog'
$form.MaximizeBox = $false

$fileButton = New-Object System.Windows.Forms.Button
$fileButton.Text = 'Choose file...'
$fileButton.Location = New-Object System.Drawing.Point(20, 18)
$fileButton.Size = New-Object System.Drawing.Size(110, 30)
$form.Controls.Add($fileButton)

$fileLabel = New-Object System.Windows.Forms.Label
$fileLabel.Location = New-Object System.Drawing.Point(140, 25)
$fileLabel.Size = New-Object System.Drawing.Size(550, 20)
$fileLabel.AutoEllipsis = $true
$form.Controls.Add($fileLabel)

$maxKBLabel = New-Object System.Windows.Forms.Label
$maxKBLabel.Text = 'Max KB:'
$maxKBLabel.Location = New-Object System.Drawing.Point(20, 60)
$maxKBLabel.Size = New-Object System.Drawing.Size(55, 20)
$form.Controls.Add($maxKBLabel)

$maxKBInput = New-Object System.Windows.Forms.TextBox
$maxKBInput.Location = New-Object System.Drawing.Point(80, 57)
$maxKBInput.Size = New-Object System.Drawing.Size(70, 20)
$form.Controls.Add($maxKBInput)

$minKBLabel = New-Object System.Windows.Forms.Label
$minKBLabel.Text = 'Min KB:'
$minKBLabel.Location = New-Object System.Drawing.Point(160, 60)
$minKBLabel.Size = New-Object System.Drawing.Size(50, 20)
$form.Controls.Add($minKBLabel)

$minKBInput = New-Object System.Windows.Forms.TextBox
$minKBInput.Location = New-Object System.Drawing.Point(215, 57)
$minKBInput.Size = New-Object System.Drawing.Size(70, 20)
$form.Controls.Add($minKBInput)

$widthLabel = New-Object System.Windows.Forms.Label
$widthLabel.Text = 'Width px:'
$widthLabel.Location = New-Object System.Drawing.Point(300, 60)
$widthLabel.Size = New-Object System.Drawing.Size(60, 20)
$form.Controls.Add($widthLabel)

$widthInput = New-Object System.Windows.Forms.TextBox
$widthInput.Location = New-Object System.Drawing.Point(365, 57)
$widthInput.Size = New-Object System.Drawing.Size(60, 20)
$form.Controls.Add($widthInput)

$heightLabel = New-Object System.Windows.Forms.Label
$heightLabel.Text = 'Height px:'
$heightLabel.Location = New-Object System.Drawing.Point(435, 60)
$heightLabel.Size = New-Object System.Drawing.Size(65, 20)
$form.Controls.Add($heightLabel)

$heightInput = New-Object System.Windows.Forms.TextBox
$heightInput.Location = New-Object System.Drawing.Point(505, 57)
$heightInput.Size = New-Object System.Drawing.Size(60, 20)
$form.Controls.Add($heightInput)

$formatCombo = New-Object System.Windows.Forms.ComboBox
$formatCombo.Location = New-Object System.Drawing.Point(575, 57)
$formatCombo.Size = New-Object System.Drawing.Size(105, 20)
$formatCombo.DropDownStyle = 'DropDownList'
[void]$formatCombo.Items.Add('jpg')
[void]$formatCombo.Items.Add('pdf')
$formatCombo.SelectedItem = 'jpg'
$form.Controls.Add($formatCombo)

$grayCheck = New-Object System.Windows.Forms.CheckBox
$grayCheck.Text = 'Black && white'
$grayCheck.Location = New-Object System.Drawing.Point(20, 95)
$grayCheck.Size = New-Object System.Drawing.Size(110, 24)
$form.Controls.Add($grayCheck)

$processButton = New-Object System.Windows.Forms.Button
$processButton.Text = 'Fix my file'
$processButton.Location = New-Object System.Drawing.Point(140, 92)
$processButton.Size = New-Object System.Drawing.Size(110, 30)
$processButton.Enabled = $false
$form.Controls.Add($processButton)

$statusLabel = New-Object System.Windows.Forms.Label
$statusLabel.Location = New-Object System.Drawing.Point(260, 99)
$statusLabel.Size = New-Object System.Drawing.Size(440, 20)
$form.Controls.Add($statusLabel)

$resultBox = New-Object System.Windows.Forms.TextBox
$resultBox.Location = New-Object System.Drawing.Point(20, 135)
$resultBox.Size = New-Object System.Drawing.Size(665, 290)
$resultBox.Multiline = $true
$resultBox.ReadOnly = $true
$resultBox.ScrollBars = 'Vertical'
$form.Controls.Add($resultBox)

$preview = New-Object System.Windows.Forms.PictureBox
$preview.Location = New-Object System.Drawing.Point(20, 135)
$preview.Size = New-Object System.Drawing.Size(665, 290)
$preview.SizeMode = 'Zoom'
$preview.Visible = $false
$form.Controls.Add($preview)

$saveHint = New-Object System.Windows.Forms.Label
$saveHint.Text = 'Tip: run with -NoInteractive for command-line batch mode.'
$saveHint.Location = New-Object System.Drawing.Point(20, 440)
$saveHint.Size = New-Object System.Drawing.Size(660, 20)
$saveHint.ForeColor = [System.Drawing.Color]::Gray
$form.Controls.Add($saveHint)

$script:selectedImage = $null

$fileButton.Add_Click({
  $dlg = New-Object System.Windows.Forms.OpenFileDialog
  $dlg.Filter = 'Image files (*.jpg;*.jpeg;*.png;*.bmp;*.gif)|*.jpg;*.jpeg;*.png;*.bmp;*.gif|All files (*.*)|*.*'
  if ($dlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
    try {
      if ($script:selectedImage) { $script:selectedImage.Dispose() }
      $script:selectedImage = [System.Drawing.Image]::FromFile($dlg.FileName)
      $fileLabel.Text = $dlg.FileName
      $processButton.Enabled = $true
      $statusLabel.Text = ''
      $resultBox.Clear()
      $resultBox.Visible = $true
      $preview.Visible = $false
      if ($preview.Image) { $preview.Image.Dispose(); $preview.Image = $null }
    } catch {
      $statusLabel.Text = "Could not read this file: $($_.Exception.Message)"
    }
  }
})

$processButton.Add_Click({
  if (-not $script:selectedImage) { return }
  $maxKBVal = 0
  $minKBVal = 0
  if (-not [double]::TryParse($maxKBInput.Text, [ref]$maxKBVal) -or $maxKBVal -le 0) {
    $statusLabel.Text = 'Enter the maximum size in KB.'
    return
  }
  [void][double]::TryParse($minKBInput.Text, [ref]$minKBVal)
  $w = 0; $h = 0
  [void][int]::TryParse($widthInput.Text, [ref]$w)
  [void][int]::TryParse($heightInput.Text, [ref]$h)
  $fmt = if ($formatCombo.SelectedItem -eq 'pdf') { 'pdf' } else { 'jpeg' }

  $processButton.Enabled = $false
  $statusLabel.Text = 'Working...'
  [System.Windows.Forms.Application]::DoEvents()

  try {
    if ($fmt -eq 'pdf') {
      $canvas = New-CanvasFit -Source $script:selectedImage -Scale 1.0 -Gray ([bool]$grayCheck.Checked) -Background $Background
      try {
        $result = New-PdfDocument -Canvases @($canvas) -MaxKB $maxKBVal -MinKB $minKBVal -Gray ([bool]$grayCheck.Checked) -Background $Background
      } finally {
        $canvas.Dispose()
      }
    } else {
      if ($w -gt 0 -and $h -gt 0) {
        $targetW = $w; $targetH = $h
      } else {
        $factor = [Math]::Min(1.0, $MaxSide / [Math]::Max($script:selectedImage.Width, $script:selectedImage.Height))
        $targetW = [Math]::Max(1, [int][Math]::Round($script:selectedImage.Width * $factor))
        $targetH = [Math]::Max(1, [int][Math]::Round($script:selectedImage.Height * $factor))
      }
      $result = Invoke-ResizeAndCompress -Source $script:selectedImage -TargetW $targetW -TargetH $targetH -MaxKB $maxKBVal -MinKB $minKBVal -Gray ([bool]$grayCheck.Checked) -Background $Background
    }

    $kb = [Math]::Round($result.Bytes.Length / 1000, 1)
    $inRange = $result.Bytes.Length -ge [int][Math]::Ceiling($minKBVal * 1024) -and $result.Bytes.Length -le [int][Math]::Floor($maxKBVal * 1000)

    $lines = @()
    $lines += "Size: $kb KB ($($result.Bytes.Length) bytes) -- $(if ($inRange) { 'within the allowed range' } else { 'outside the allowed range' })"
    $lines += "Dimensions: $($result.Width)x$($result.Height) px"
    if ($result.Pages -gt 1) { $lines += "Pages: $($result.Pages)" }
    $lines += 'All metadata removed (location, camera, date)'
    if ($result.Padded) { $lines += 'Padded with an invisible comment block to reach the minimum size' }
    if ($result.BelowMin) { $lines += 'Warning: output is smaller than the minimum size' }
    if (-not $result.Fits) { $lines += 'Could not reach the size limit.' }
    $resultBox.Lines = $lines
    $resultBox.Visible = $true

    $ext = if ($fmt -eq 'pdf') { 'pdf' } else { 'jpg' }
    $saveDlg = New-Object System.Windows.Forms.SaveFileDialog
    $saveDlg.Filter = if ($fmt -eq 'pdf') { 'PDF files (*.pdf)|*.pdf' } else { 'JPEG files (*.jpg)|*.jpg' }
    $base = 'formfit'
    if ($fileLabel.Text) { $base = [System.IO.Path]::GetFileNameWithoutExtension($fileLabel.Text) }
    $saveDlg.FileName = "$base-fit.$ext"
    if ($saveDlg.ShowDialog() -eq [System.Windows.Forms.DialogResult]::OK) {
      [System.IO.File]::WriteAllBytes($saveDlg.FileName, $result.Bytes)
      $statusLabel.Text = "Saved: $($saveDlg.FileName)"
    } else {
      $statusLabel.Text = 'Done.'
    }
  } catch {
    $statusLabel.Text = "Error: $($_.Exception.Message)"
  } finally {
    $processButton.Enabled = $true
  }
})

$form.Add_Shown({ $form.Activate() })
[void]$form.ShowDialog()

if ($script:selectedImage) { $script:selectedImage.Dispose() }
