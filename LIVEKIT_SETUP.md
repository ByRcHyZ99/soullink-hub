# LiveKit verbinden (Windows)

Die App enthält bereits die LiveKit-Client-Verbindung, Bildschirm- und Kamera-Freigabe sowie die Supabase Edge Function `livekit-token`. Der LiveKit API Secret bleibt ausschließlich in Supabase Function Secrets; er gehört weder in `.env.local` noch in den Browser.

## 1. LiveKit Cloud Projekt

1. Erstelle ein Projekt in LiveKit Cloud.
2. Kopiere aus den Projekt-Zugangsdaten die **WebSocket URL**, **API Key** und **API Secret**. Die URL beginnt mit `wss://`.

## 2. Supabase CLI im Projekt verfügbar machen

Öffne PowerShell im Projektordner (`soullink-hub`) und prüfe Node:

```powershell
node --version
npm --version
```

Die Supabase CLI via npm benötigt Node.js 20 oder neuer. Installiere sie als Projekt-Dependency:

```powershell
npm install --save-dev supabase
npx supabase --version
```

Nutze ab dann `npx supabase` statt `supabase`, zum Beispiel:

```powershell
npx supabase login
npx supabase link --project-ref oxxvipeexvmhmnqfhste
```

Beim Login öffnet sich die Supabase CLI Authentifizierung; gib den angezeigten Zugangscode im Browser ein. Bei der Verknüpfung kann die Datenbank-Passphrase des Supabase-Projekts abgefragt werden.

## 3. LiveKit-Secrets sicher in Supabase speichern

Ersetze die Platzhalter mit den Werten aus LiveKit Cloud. Keine Anführungszeichen ergänzen, außer PowerShell verlangt es wegen Sonderzeichen; den Secret-Wert nicht in Git committen.

```powershell
npx supabase secrets set LIVEKIT_URL=wss://DEIN-LIVEKIT-HOST LIVEKIT_API_KEY=DEIN_API_KEY LIVEKIT_API_SECRET=DEIN_API_SECRET
```

## 4. Token-Funktion deployen

```powershell
npx supabase functions deploy livekit-token
```

Die Funktion verwendet die authentifizierte Supabase-Session, prüft die Run-Mitgliedschaft und erzeugt kurzlebige Tokens. API Key und Secret werden ausschließlich serverseitig gelesen.

## 5. Verbindung prüfen

1. Starte die App mit `npm run dev` und melde dich mit einem Run-Mitglied an.
2. Öffne einen gestarteten Run über **Live-Fenster öffnen**.
3. Klicke **Live-Raum verbinden**. Verbinde die anderen Run-Mitglieder ebenfalls.
4. Klicke **NDS-Bildschirm teilen** und wähle das Emulatorfenster. Für zwei übereinander angeordnete DS-Bildschirme wähle **Übereinander**, für nebeneinander angeordnete **Nebeneinander**; **Auto** erkennt anhand des Seitenverhältnisses.
5. Optional **Kamera starten**. Jeder Browser muss die jeweilige Berechtigung erteilen.

## Bildrate und Last

Die Bildschirmfreigabe fragt jetzt bis zu 60 fps an und sendet einen einzelnen VP8-Bildstrom mit bis zu 60 fps; die Auflösung des geteilten Emulatorfensters wird dabei nicht heruntergesetzt. Das ist wichtig, weil der installierte LiveKit-JS-Client standardmäßig ein 15-fps-Bildschirmprofil verwendet. Die Kamera bleibt bei 360p; zusätzliche Simulcast- und Backup-Encoder sind für Kamera und Bildschirm deaktiviert, um CPU/GPU-Last zu sparen. LiveKit führt eigene Profile für 15 und 30 fps sowie eine Originalauflösung; die App konfiguriert die hier verwendete Rate explizit.

Wenn zwei Konten samt zwei Emulatoren auf demselben Laptop laufen, konkurrieren beide Browser, Emulatoren und Kameras um dieselben CPU-, GPU- und Hardware-Encoder-Ressourcen. Das kann weiter zu Einbrüchen führen und bildet zwei getrennte Geräte nicht realistisch ab. Für den Vergleich die aktualisierte App in beiden Browsern neu laden, die LiveKit-Verbindung trennen und wieder verbinden und den Bildschirm erneut teilen. Der Sender muss die Bildschirmfreigabe nach einem Code-Update neu starten, damit die Encoder-Einstellungen greifen.

60 fps sind ein Maximum, keine Garantie: Browser, Gerät, Encoder, Netzwerk und LiveKit passen die tatsächlich erreichbare Rate an. Bei hoher Netzwerklast kann das 6-Mbit/s-Bitrate-Limit außerdem zu Bildkompression führen; die Auflösung bleibt unangetastet.

Falls es fehlschlägt, zeigt das Overlay jetzt den Fehlertext der Edge Function. Häufige Ursachen sind fehlende Secrets, nicht deployte Funktion, falsche `wss://`-URL oder ein Run ohne Mitgliedschaft des angemeldeten Kontos.
