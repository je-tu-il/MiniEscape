param(
    [string]$Words = "eureka"
)

# Force UTF-8 Output Encoding
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8

Add-Type -AssemblyName System.Speech

try {
    $culture = [System.Globalization.CultureInfo]::GetCultureInfo("fr-FR")
    $engine = New-Object System.Speech.Recognition.SpeechRecognitionEngine($culture)
    $engine.SetInputToDefaultAudioDevice()

    # Create Grammar only with explicit target words from enabled codes
    $choices = New-Object System.Speech.Recognition.Choices
    $hasChoices = $false

    if ($Words) {
        $wordList = $Words -split ','
        foreach ($w in $wordList) {
            $clean = $w.Trim()
            if ($clean.Length -gt 0) {
                $choices.Add($clean)
                $hasChoices = $true
            }
        }
    }

    if (-not $hasChoices) {
        # Fallback keyword
        $choices.Add("eureka")
        $hasChoices = $true
    }

    # Common variations of target words without single digit noise
    $choices.Add("eureka")
    $choices.Add("eurêka")

    $gb = New-Object System.Speech.Recognition.GrammarBuilder($choices)
    $gb.Culture = $culture
    $customGrammar = New-Object System.Speech.Recognition.Grammar($gb)
    $customGrammar.Name = "EscapeVoiceGrammar"
    $engine.LoadGrammar($customGrammar)

    # Event handler for recognized speech
    Register-ObjectEvent -InputObject $engine -EventName "SpeechRecognized" -Action {
        $text = $Event.SourceEventArgs.Result.Text
        [Console]::WriteLine("VOICE_DETECTED:$text")
    } | Out-Null

    [Console]::WriteLine("VOICE_ENGINE_READY:Windows native French voice recognition listening...")

    # Start asynchronous recognition
    $engine.RecognizeAsync([System.Speech.Recognition.RecognizeMode]::Multiple)

    # Process events in loop
    while ($true) {
        Wait-Event -Timeout 1 | Out-Null
    }
} catch {
    [Console]::WriteLine("VOICE_ENGINE_ERROR:$($_.Exception.Message)")
}
