# NachtLogger – Nacht-Akustik- & Schlafdaten-Logger (Android, Kotlin)

Lokale App zur persönlichen Selbstbeobachtung: protokolliert nachts Schnarchen (Zeit, Anzahl, Dauer, relativer Pegel)
und akustisch ruhige Intervalle (`QUIET_GAP`, **keine** medizinisch gesicherte Apnoe) und verknüpft sie morgens mit
Schlaf- und SpO2-Daten aus Health Connect (z. B. Withings). Ersetzt keine ärztliche/schlafmedizinische Diagnostik.

**APK:** `apk/NachtLogger-1.0.apk` (Android 7.0+, mit Debug-Schlüssel signiert, „Unbekannte Quellen“ erlauben).

## Bauen
```
echo "sdk.dir=/pfad/zum/android-sdk" > local.properties
./gradlew :app:assembleRelease      # → app/build/outputs/apk/release/app-release.apk
./gradlew :app:testDebugUnitTest    # Tests der Erkennungslogik (synthetische Signale)
```

## Einrichtung am Redmi
1. App installieren, Mikrofon- und Benachrichtigungs-Berechtigung erteilen.
2. Status-Tab: „Akku-Optimierung ausschalten“, „Autostart“ (MIUI) erlauben, Akkusparer auf „Keine Einschränkungen“, App im Task-Manager sperren.
3. Standard: internes Mikrofon. Optional (Einstellungen): „Externes Mikrofon bevorzugen und prüfen“ aktivieren, sobald ein TRRS-Mikrofon vorhanden ist.
4. Kalibrieren (Umgebungsrauschen, optional Referenzpegel).
5. „Health Connect verbinden“ (Withings-App muss in Health Connect schreiben dürfen).
6. Handy ans Netzteil. Automatik: 22:00–08:00 (änderbar).

## Aufbau
- `audio/` FrameAnalyzer (RMS dBFS, Zero-Crossing, Goertzel-Bänder 70–650 Hz), EventDetector (SNORE/QUIET_GAP, Hangover), AudioInput, Calibrator
- `service/` RecordingService (Foreground, Mikrofon), Scheduler (AlarmManager `setAlarmClock`), Receiver
- `data/` Room (Sessions, Events), Prefs/CalibrationProfile, Stats (4-Stunden-Split, Stundenübersicht)
- `health/` HealthConnectSleepReader (SleepSessionRecord, OxygenSaturationRecord)
- `export/` CSV (Events + Nachtzusammenfassung) per Teilen-Dialog
- Roh-Audio wird nur im Arbeitsspeicher analysiert, nie gespeichert.
