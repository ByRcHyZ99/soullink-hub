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

Falls es fehlschlägt, zeigt das Overlay jetzt den Fehlertext der Edge Function. Häufige Ursachen sind fehlende Secrets, nicht deployte Funktion, falsche `wss://`-URL oder ein Run ohne Mitgliedschaft des angemeldeten Kontos.
