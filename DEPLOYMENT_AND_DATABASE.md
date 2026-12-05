# Datenbank absichern und SoulLink veröffentlichen

## 1. Vor Änderungen ein Backup erstellen

### Im Supabase-Dashboard

1. Öffne das richtige Supabase-Projekt und prüfe oben die Projekt-ID.
2. Öffne **Database → Backups**. Prüfe, wann das letzte automatische Backup erstellt wurde und ob dein Projekt manuelle Backups anbietet.
3. Erstelle vor einer Migration einen zusätzlichen Backup-Punkt, sofern die Schaltfläche angeboten wird.
4. Verlasse dich für wichtige Daten nicht nur auf automatische Aufbewahrung: Lade zusätzlich einen logischen Dump herunter (nächster Abschnitt) und speichere ihn außerhalb des Projektordners.

### Zusätzlicher Export mit `pg_dump` (Windows)

1. Installiere die PostgreSQL Command Line Tools, falls `pg_dump --version` in PowerShell nicht funktioniert.
2. Im Supabase-Dashboard öffne **Project Settings → Database → Connection string** und wähle URI. Verwende bei Netzwerkproblemen den Session Pooler.
3. Erstelle außerhalb von Git einen Backup-Ordner und frage die URI interaktiv ab, damit das Passwort nicht in der PowerShell-Befehlszeile steht:

   ```powershell
   New-Item -ItemType Directory -Force .\backups
   $env:SUPABASE_DB_URL = Read-Host "Supabase Database URI einfügen"
   pg_dump --format=custom --no-owner --no-acl "$env:SUPABASE_DB_URL" --file ".\backups\soullink-$(Get-Date -Format yyyyMMdd-HHmm).dump"
   Remove-Item Env:\SUPABASE_DB_URL
   ```

4. Prüfe, dass die Datei existiert und nicht leer ist. Die Datei enthält vertrauliche Nutzerdaten. Nicht committen, teilen oder in ein öffentliches Cloud-Laufwerk legen.
5. Teste regelmäßig eine Wiederherstellung in ein separates Testprojekt oder eine lokale PostgreSQL-Datenbank. Ein Backup, das nie testweise wiederhergestellt wurde, ist nicht verifiziert.

Der Dump ist eine zusätzliche Sicherung, ersetzt aber nicht die von Supabase verwalteten Backups. Für Restore in ein bestehendes Produktionsprojekt nicht blind `pg_restore` ausführen; zunächst in einer getrennten Datenbank wiederherstellen und prüfen.

## 2. RLS und Schlüssel prüfen

1. Supabase **Authentication → Policies** beziehungsweise **Database → Tables** öffnen und für jede API-erreichbare Tabelle kontrollieren, dass Row Level Security (RLS) aktiv ist.
2. Besonders `profiles`, `runs`, `run_players`, `run_settings`, `player_pokemon` und `encounters` prüfen. Teste mit zwei normalen Konten: Account A darf B's Profil oder Pokémon nicht ändern; Nicht-Mitglieder dürfen Run-Daten weder lesen noch ändern.
3. Kontrolliere **Database → Advisors/Security Advisor** und behebe kritische Findings. Policies nicht pauschal für `authenticated` öffnen; sie müssen den Run und den Eigentümer/Mitgliedschaft prüfen.
4. Prüfe unter **Project Settings → API** nur den öffentlichen Publishable Key für die Browser-App. `service_role`, Datenbankpasswort und LiveKit API Secret gehören nie in Dateien mit `VITE_`-Präfix.
5. LiveKit-Secrets nur in **Supabase → Edge Functions → Secrets** hinterlegen. Supabase Auth-Mailversand vor öffentlichem Start über einen eigenen SMTP-Anbieter konfigurieren.
6. Schütze den Supabase-Dashboard-Zugang mit starkem Passwort und Zwei-Faktor-Authentifizierung. Teile keine Admin-Zugänge.

## 3. Neue Datenbankmigration anwenden

Für **Lobby verlassen** und **Run schließen** muss `supabase/migrations/202612050009_run_close_and_leave.sql` angewendet werden:

1. Im Supabase Dashboard **SQL Editor → New query** öffnen.
2. Den vollständigen Inhalt der Datei `supabase/migrations/202612050009_run_close_and_leave.sql` öffnen und kopieren. Nur den SQL-Inhalt einfügen, nicht den Dateipfad.
3. Projekt-ID oben kontrollieren; dann **Run** ausführen.
4. `Success` prüfen. Nur der Run-Besitzer kann den Run löschen. Mitglieder können noch nicht gestartete Lobbys verlassen; dabei werden ihre Pokémon und Begegnungen aus dieser Lobby entfernt. Bei bereits gestarteten Runs ist Verlassen über diese Aktion gesperrt.
5. Mit einem Test-Run prüfen: Besitzer kann mit mehreren Mitgliedern löschen; Mitglied kann den Run nicht löschen, kann aber die Lobby verlassen. Nach dem Verlassen verschwindet es bei den anderen Teilnehmern aus der Mitgliederliste. Erst danach echte Daten verwenden.

Vor dem öffentlichen Start sollten alle im Ordner `supabase/migrations` vorhandenen Migrationen in der vorgesehenen Reihenfolge im Projekt angewendet sein. Bereits angewendete Migrationen nicht nochmals blind ausführen.

## 4. Livegang mit Vercel (empfohlen)

Vercel hostet hier nur die statische React-App. Supabase bleibt Datenbank/Auth/Edge-Function-Host und LiveKit bleibt Streamingdienst; ein eigener Render-Node-Server wird für diese Architektur nicht benötigt.

1. Projekt in ein privates GitHub-Repository pushen. `.env.local`, Backups und Zugangsdaten nicht committen. In `.gitignore` sind `*.local`, `dist` und `node_modules` bereits ausgeschlossen.
2. Bei Vercel **Add New → Project** wählen und das Repository importieren.
3. Als Root Directory den Projektordner `soullink-hub` auswählen, falls das Repository den übergeordneten Ordner enthält.
4. Vercel erkennt Vite. Build Command `npm run build`, Output Directory `dist`.
5. Unter **Environment Variables** für Production (und optional Preview) eintragen:

   - `VITE_SUPABASE_URL` = Supabase Project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = öffentlicher Publishable Key

6. **Deploy** starten. In den Deployment-Logs muss `npm run build` erfolgreich enden.
7. Unter Supabase **Authentication → URL Configuration** die Vercel-Produktionsadresse als **Site URL** eintragen und unter **Redirect URLs** `https://DEINE-APP.vercel.app/**` ergänzen. Für eigene Domain dieselbe Domain ebenfalls ergänzen. `localhost` für lokale Entwicklung behalten.
8. Registrieren, Bestätigungslink, Passwort-Wiederherstellung, Run erstellen/beitreten und LiveKit mit zwei Accounts auf der Produktionsadresse testen.
9. Bei Frontend-Änderungen in Git pushen; Vercel baut automatisch ein neues Deployment. Neue Datenbankmigrationen weiterhin separat in Supabase ausführen.

## 5. Alternative: Render Static Site

1. In Render **New → Static Site** wählen und dasselbe Repository verbinden.
2. Root Directory auf `soullink-hub` setzen, falls erforderlich.
3. Build Command `npm install && npm run build`, Publish Directory `dist`.
4. Die beiden Vite-Variablen wie oben in Render **Environment → Environment Variables** eintragen und deployen.
5. Unter **Redirects/Rewrites** eine Rewrite-Regel `/*` → `/index.html` anlegen, falls direkte Seitenaufrufe sonst einen 404 liefern.
6. Die Render-URL in Supabase unter Auth **Site URL** und **Redirect URLs** eintragen, mit `https://` und `/**`.
7. Produktionsabläufe mit zwei Konten testen.

Vercel und Render gleichzeitig sind nicht nötig. Wähle eine Produktionsadresse als kanonische URL und trage nur diese sowie nötige Preview-/Entwicklungsadressen bei Supabase ein.

## 6. Fanggebiete

Die Ortsvorschläge werden anhand des Run-Spiels aus den Begegnungsdaten der PokeAPI gefiltert. Sie erscheinen erst nach Eingabe und berücksichtigen nur Gebiete, für die die Datenquelle Begegnungen in der gewählten Spielversion aufführt. Nicht erkannte Spiele oder fehlende PokeAPI-Einträge können weiterhin manuell als Freitext eingetragen werden. Die Vorschläge benötigen Internetzugang; PokeAPI-Verfügbarkeit und Abdeckung sind eine externe Abhängigkeit.
