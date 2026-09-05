$ErrorActionPreference = "Stop"
try {
  Add-Type -AssemblyName System.Speech
  $recognizer = New-Object System.Speech.Recognition.SpeechRecognitionEngine
  $choices = New-Object System.Speech.Recognition.Choices
  $choices.Add([string[]]@("hey max", "hey mac", "hi max"))
  $builder = New-Object System.Speech.Recognition.GrammarBuilder
  $builder.Append($choices)
  $grammar = New-Object System.Speech.Recognition.Grammar($builder)
  $recognizer.LoadGrammar($grammar)
  $recognizer.SetInputToDefaultAudioDevice()
  Register-ObjectEvent -InputObject $recognizer -EventName SpeechRecognized -SourceIdentifier "MaxWakeRecognized" | Out-Null
  $recognizer.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)
  Write-Output "READY"
  [Console]::Out.Flush()
  while ($true) {
    $wakeEvent = Wait-Event -SourceIdentifier "MaxWakeRecognized" -Timeout 1
    if ($null -ne $wakeEvent) {
      $result = $wakeEvent.SourceEventArgs.Result
      Remove-Event -EventIdentifier $wakeEvent.EventIdentifier
      if ($null -ne $result -and $result.Confidence -ge 0.70) {
        Write-Output ("WAKE|{0}|{1}" -f $result.Confidence, $result.Text)
        [Console]::Out.Flush()
        # Stay running for the next detection instead of exiting.
        # The Node.js service will kill this process when the Voice HUD opens
        # and respawn it when it closes — no cold-start delay between detections.
      }
    }
  }
} catch {
  Write-Output ("ERROR|" + $_.Exception.Message)
  [Console]::Out.Flush()
} finally {
  Unregister-Event -SourceIdentifier "MaxWakeRecognized" -ErrorAction SilentlyContinue
  if ($null -ne $recognizer) { $recognizer.RecognizeAsyncCancel(); $recognizer.Dispose() }
}
