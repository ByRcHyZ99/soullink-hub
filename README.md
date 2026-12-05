# SoulLink Hub

Eine Multiplayer-Webapp für gemeinsame Pokémon SoulLink-Runs. Die Webapp läuft im Browser; Supabase stellt Authentifizierung, PostgreSQL, RLS und Realtime bereit. LiveKit transportiert Bildschirm- und Kamerastreams.

## Funktionen

- Registrierung, E-Mail-Bestätigung, Anmeldung, Profil und Passwort-Wiederherstellung
- Runs erstellen, per Einladungscode beitreten und Lobby-Mitglieder anzeigen
- Lobby-Regeln und Run-Start; Run-Besitzer können eine noch nicht gestartete Lobby samt Daten löschen
- Pokémon-Team mit sechs Plätzen, Box und Status für lebende oder besiegte Pokémon
- Begegnungsprotokoll mit spielbezogenen Fanggebiets-Vorschlägen aus der PokeAPI
- Separates Live-Fenster mit synchronisierten Teams, melonDS-Bildschirmaufteilung und Kamera
- Supabase Edge Function `livekit-token` für kurzlebige, mitgliedschaftsgeprüfte LiveKit-Tokens

## Lokal starten

1. Node.js installieren und im Projektordner ausführen:

   ```powershell
   npm install
   Copy-Item .env.example .env.local
   ```

2. In `.env.local` die Werte aus Supabase **Project Settings → API** eintragen:

   ```env
   VITE_SUPABASE_URL=https://DEIN-PROJEKT.supabase.co
   VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_DEIN_PUBLIC_KEY
   ```

3. Die SQL-Migrationen müssen in Supabase bereits angewendet sein. Für eine neue Datenbank die Dateien aus `supabase/migrations` chronologisch im SQL Editor ausführen. Für dieses Update ist mindestens `202612050008_delete_run.sql` zusätzlich anzuwenden. Im SQL Editor den Dateiinhalt einfügen, nicht den Dateipfad.
4. In Supabase **Authentication → URL Configuration** für Entwicklung `http://localhost:5173` und `http://localhost:5173/**` als Redirects zulassen.
5. Starten:

   ```powershell
   npm run dev
   ```

Die Ortsvorschläge benötigen eine Internetverbindung zu PokeAPI. Freitext-Orte bleiben möglich.

## LiveKit

LiveKit ist für Browser-WebRTC gedacht. Die LiveKit URL, der API Key und insbesondere das API Secret gehören in die Supabase Function Secrets, nicht in `.env.local` und nicht in den Browser. Die vollständige Windows-Einrichtung steht in [LIVEKIT_SETUP.md](LIVEKIT_SETUP.md).

## Datenbank, Backups und Deployment

Die Schritt-für-Schritt-Anleitungen für RLS-Prüfung, Backups und Livegang mit Vercel oder Render stehen in [DEPLOYMENT_AND_DATABASE.md](DEPLOYMENT_AND_DATABASE.md). Eine neue SQL-Migration muss vor dem Frontend-Release in Supabase angewendet werden.

## Befehle

```powershell
npm run dev       # Entwicklung
npm run build     # TypeScript-Prüfung und Produktionsbuild nach dist/
npm run lint      # Lint-Prüfung
npm run preview   # Produktionsbuild lokal ansehen
```

Der Browser benötigt nur den öffentlichen Supabase Publishable Key. Niemals einen Supabase `service_role` Key oder LiveKit API Secret in Vite-Variablen mit `VITE_`-Präfix eintragen.
