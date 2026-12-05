# SoulLink Dashboard – Project Context

## 1. Project Overview

We are developing a custom web application for managing multiplayer Pokémon SoulLink / Nuzlocke runs.

The application should provide a shared dashboard where multiple players can manage their Pokémon runs, track encounters, connect SoulLink pairs, monitor deaths, and watch each other's gameplay.

The goal is to create a more comprehensive and modern alternative to existing SoulLink tracking tools.

**Important:** This is a multiplayer application. It must support more than two players per run.

## 2. Core Requirements

### User Accounts
- User registration and login.
- Individual user profiles.
- Username and profile picture.
- Users can participate in multiple runs.

### Multiplayer Runs
- Users can create new runs.
- Users can join existing runs through invitations or join codes.
- A run can contain multiple players.
- Each run has its own game, rules, players and progress.
- Run owners can manage settings and participants.

### Pokémon Management
Each player needs their own Pokémon management system.

Features:
- Six active party slots.
- Pokémon box for stored Pokémon.
- Pokémon levels, nicknames, species and gender.
- Pokémon types and sprites.
- Nature and ability information.
- Alive / dead status.
- Graveyard for deceased Pokémon.
- Manual Pokémon management initially.

Pokémon information such as sprites, types, abilities and other species data should be retrieved from PokéAPI where possible.

### Encounters
- Record encounters for each player.
- Associate encounters with locations.
- Record whether a Pokémon was caught, failed or skipped.
- Connect caught Pokémon to their original encounter.
- Display encounter history.

### SoulLinks
- Connect Pokémon belonging to different players.
- Display linked Pokémon together.
- Support multiple players.
- Display the status of both Pokémon.
- If one linked Pokémon dies, the linked Pokémon should also die according to the run's rules.
- Death events should be handled consistently and ideally within a database transaction.

### Badges and Progress
- Track gym badges for each player.
- Display individual player progress.
- Display overall run progress.

### Rules
Each run should have customizable rules, for example:
- First encounter per route.
- Nickname rules.
- SoulLink death rules.
- Duplicate species clause.
- Shiny clause.
- Other custom rules.

### Activity Log
Record important events:
- Pokémon caught.
- Pokémon died.
- SoulLink created.
- Badge earned.
- Encounter failed.
- Player joined or left.

The activity log should be visible to all members of the corresponding run.

## 3. Live Gameplay and Webcam

A major feature is a shared live gameplay dashboard.

Every player should be able to:
1. Open the web application.
2. Allow webcam access.
3. Share their emulator window or gameplay screen.
4. Stream both sources to the other participants.

The dashboard should display:
- Each player's gameplay.
- Each player's webcam.
- Player names.
- Current Pokémon teams.
- Relevant run information.

### Important Technical Decision

Discord is used exclusively for voice communication.

The web application should handle webcam and gameplay streaming independently.

Do not assume that the application can directly access video streams from a normal Discord call. Instead, use browser media capture and WebRTC.

Recommended solution:
- `getUserMedia()` for webcam access.
- `getDisplayMedia()` for gameplay/window sharing.
- LiveKit for WebRTC-based video and audio transport.

Gameplay and webcam should be handled as separate video tracks where possible.

## 4. Emulator Integration

The long-term goal is automatic Pokémon tracking from the emulator.

Selected emulator: **melonDS**.

Potential future functionality:
- Read the currently active Pokémon party.
- Detect party changes.
- Read Pokémon species and levels.
- Detect Pokémon deaths where possible.
- Synchronize emulator data with the web dashboard.

This will likely require a local companion application that communicates with melonDS and sends relevant data to the web application.

**Important:** Do not implement emulator integration immediately.

Start with manual Pokémon management. Automatic tracking is a later development stage.

## 5. Technology Stack

Recommended architecture:

### Frontend
- React
- TypeScript
- Vite
- Tailwind CSS
- shadcn/ui

### Backend / Database
- Supabase
- PostgreSQL
- Supabase Authentication
- Supabase Realtime
- Row Level Security (RLS)

### Video Streaming
- LiveKit
- WebRTC
- Browser Media Capture APIs

### Pokémon Data
- PokéAPI

### Hosting
- Vercel for frontend hosting.
- Supabase for database and backend services.

Prefer a clean separation between frontend components, business logic, database access and external services.

## 6. Database Structure

An initial PostgreSQL schema has already been drafted for Supabase.

The planned tables are:

| Table | Purpose |
|---|---|
| `profiles` | User profiles |
| `runs` | Individual SoulLink runs |
| `run_players` | Users participating in runs |
| `encounters` | Player encounters |
| `player_pokemon` | Pokémon owned by players |
| `soul_links` | Connections between Pokémon |
| `badges` | Gym badges |
| `run_rules` | Custom rules per run |
| `activity_log` | Run event history |

### Database Relationships

- One user can participate in multiple runs.
- One run can contain multiple players.
- Each run player can have multiple encounters.
- Each run player can own multiple Pokémon.
- Pokémon can be linked through SoulLinks.
- Each player can earn multiple badges.
- Each run can have multiple rules and activity log entries.

### Important Database Details

Supabase already provides `auth.users`.

Therefore, use `public.profiles` for additional user information rather than creating a separate duplicate user authentication table.

The `player_pokemon` table contains:
- Species ID and species name.
- Nickname.
- Level.
- Gender.
- Nature.
- Ability.
- Alive / dead status.
- Party membership.
- Party position.
- Encounter reference.
- Notes.

Party membership and Pokémon status are separate concepts:
- A living Pokémon can be in the party or in the box.
- A dead Pokémon should be displayed in the graveyard.
- Party positions range from 1 to 6.

### Existing SQL Schema

An initial SQL script containing the tables, indexes, basic RLS policies and Realtime publication setup has already been provided in the previous ChatGPT conversation.

**However, its execution has not been confirmed.**

Before relying on it:
- Check whether the schema has already been executed in Supabase.
- Inspect existing tables before creating or modifying them.
- Review the RLS policies, especially policies that query `run_players` from policies on `run_players`, as these can cause recursive policy evaluation.
- Secure run invitations and membership creation. The initial join policy is not sufficient for production.
- Ensure users cannot modify another player's Pokémon.
- Ensure SoulLinks cannot connect Pokémon from different runs or create duplicate links.
- Validate party limits and SoulLink death propagation on the backend.

Do not blindly rerun the initial SQL script if the tables already exist.

## 7. Design Direction

Preferred design: **Dark Gaming Dashboard**.

Visual direction:
- Dark background.
- Modern gaming interface.
- Clean dashboard layout.
- Clear player sections.
- Pokémon sprites and type indicators.
- Distinct visual states for alive and dead Pokémon.
- Responsive layout.
- Emphasis on live gameplay and team visibility.

The interface should feel like a dedicated gaming dashboard, not a generic business administration panel.

Potential dashboard layout:

1. Top navigation with run name and settings.
2. Player overview.
3. Live gameplay and webcam section.
4. Pokémon party overview.
5. Box and graveyard.
6. SoulLink connections.
7. Encounter history.
8. Badges and progress.
9. Activity log.

## 8. Development Roadmap

Development should happen incrementally.

### Phase 1 – Project Setup
- Inspect the existing project folder.
- Understand the current Vite / React structure.
- Install and configure required dependencies.
- Establish a clean folder structure.
- Configure Supabase connection.

### Phase 2 – Authentication
- Registration.
- Login.
- Logout.
- User profiles.

### Phase 3 – Run Management
- Create runs.
- Join runs.
- Display run participants.
- Run settings.
- Basic permissions.

### Phase 4 – Pokémon Dashboard
- Player dashboard.
- Six party slots.
- Pokémon box.
- Graveyard.
- Pokémon search using PokéAPI.
- Add, edit and remove Pokémon.

### Phase 5 – SoulLink System
- Create links between Pokémon.
- Display links.
- Handle linked deaths.
- Activity log integration.

### Phase 6 – Encounters and Progress
- Encounter tracking.
- Locations.
- Badges.
- Custom rules.
- Progress overview.

### Phase 7 – Realtime Multiplayer
- Synchronize player data.
- Display changes immediately.
- Realtime activity log.
- Live team updates.

### Phase 8 – Video Streaming
- Webcam capture.
- Gameplay screen capture.
- LiveKit integration.
- Multiple simultaneous participants.
- Separate webcam and gameplay tracks.

### Phase 9 – Emulator Integration
- Research melonDS memory access.
- Develop local companion application.
- Read party data.
- Synchronize emulator data with the dashboard.

## 9. Development Instructions for Codex

Follow these instructions throughout development:

1. **Inspect before modifying.** Always inspect the existing project structure and relevant source files before making changes.
2. Do not assume files or folders already exist.
3. Do not overwrite working code without understanding its purpose.
4. Prefer modular, reusable React components.
5. Use TypeScript properly. Avoid unnecessary `any` types.
6. Keep database operations separate from UI components.
7. Use environment variables for Supabase credentials and API keys.
8. Never expose Supabase service role keys in frontend code.
9. Implement proper loading, error and empty states.
10. Use Supabase RLS for database security.
11. Keep the application responsive.
12. Avoid implementing future features before the current phase works.
13. Explain which files are being created or modified.
14. When implementing database changes, provide the corresponding SQL migration.
15. Test important functionality before moving to the next development phase.

### Working Style

Work step by step.

Before implementing a larger feature:
- Inspect the current implementation.
- Explain the intended changes briefly.
- Implement the feature.
- Explain how to test it.
- Identify any remaining limitations.

Do not generate an entirely new project if a working project already exists.

## 10. Immediate Next Steps

Start by inspecting the current project directory.

Determine:
- Whether a Vite React TypeScript project already exists.
- Which dependencies are installed.
- Whether Tailwind is configured.
- Whether Supabase is already connected.
- Whether any frontend components already exist.
- Whether the initial SQL schema has been executed.

Then report the current state and propose the next concrete implementation steps.

**First development goal:** Get authentication and basic multiplayer run creation working before implementing the Pokémon dashboard.