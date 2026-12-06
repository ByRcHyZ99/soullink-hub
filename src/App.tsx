import { useEffect, useState, type FormEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import { Activity, ArrowRight, Check, Copy, Gamepad2, KeyRound, LogOut, Plus, Shield, Swords, Users, X } from 'lucide-react'
import { isSupabaseConfigured, supabase } from './services/supabase'
import { RunPreparationPage } from './pages/RunPreparationPage'
import { GameOverlay } from './components/GameOverlay'
import './App.css'

type Profile = { id: string; username: string; avatar_url: string | null }
type Run = { id: string; name: string; game: string; join_code: string; created_at: string; role: string }
type LiveMember = { user_id: string; username: string; role: string; joined_at: string }
type LivePokemon = { id: string; user_id: string | null; species_id: number | null; species_name: string | null; nickname: string | null; party_slot: number | null; status: 'alive' | 'dead' }

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [runs, setRuns] = useState<Run[]>([])
  const [runLoading, setRunLoading] = useState(false)
  const [authMode, setAuthMode] = useState<'login' | 'signup' | 'recover' | 'new-password'>('login')
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [username, setUsername] = useState('')
  const [runName, setRunName] = useState('')
  const [runGame, setRunGame] = useState('Pokémon Platin')
  const [joinCode, setJoinCode] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [refreshRuns, setRefreshRuns] = useState(0)
  const [copiedCode, setCopiedCode] = useState('')
  const [selectedRun, setSelectedRun] = useState<Run | null>(null)
  const liveRunId = new URLSearchParams(window.location.search).get('liveRun')
  const [liveRun, setLiveRun] = useState<Run | null>(null)
  const [liveMembers, setLiveMembers] = useState<LiveMember[]>([])
  const [livePokemon, setLivePokemon] = useState<LivePokemon[]>([])
  const [liveDeathCounts, setLiveDeathCounts] = useState<{ user_id: string; dead_count: number }[]>([])
  const [liveLoading, setLiveLoading] = useState(Boolean(liveRunId))

  useEffect(() => {
    if (!liveRunId || !session || !supabase) return
    let active = true
    const loadLive = async () => {
      const [runs, members, pokemon, deaths] = await Promise.all([
        supabase!.rpc('get_my_runs'),
        supabase!.rpc('get_run_members', { p_run_id: liveRunId }),
        supabase!.from('player_pokemon').select('id,user_id,species_id,species_name,nickname,party_slot,status').eq('run_id', liveRunId),
        supabase!.from('run_player_stats').select('user_id,dead_count').eq('run_id', liveRunId),
      ])
      if (!active) return
      const found = ((runs.data ?? []) as Run[]).find((item) => item.id === liveRunId)
      if (runs.error || !found) setError(runs.error?.message ?? 'Dieser Run ist für dein Konto nicht verfügbar.')
      else setLiveRun(found)
      if (members.error) setError(members.error.message)
      else setLiveMembers((members.data ?? []) as LiveMember[])
      if (pokemon.error) setError(pokemon.error.message)
      else setLivePokemon((pokemon.data ?? []) as LivePokemon[])
      if (deaths.error) setError(`Todeszähler: ${deaths.error.message}`)
      else setLiveDeathCounts((deaths.data ?? []) as { user_id: string; dead_count: number }[])
      setLiveLoading(false)
    }
    void loadLive()
    const channel = supabase.channel(`live-window-${liveRunId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'player_pokemon', filter: `run_id=eq.${liveRunId}` }, () => { void loadLive() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'run_player_stats', filter: `run_id=eq.${liveRunId}` }, () => { void loadLive() })
      .subscribe()
    return () => { active = false; void supabase!.removeChannel(channel) }
  }, [liveRunId, session])

  useEffect(() => {
    if (!supabase) {
      setAuthLoading(false)
      return
    }
    const client = supabase
    void client.auth.getSession().then(({ data, error: sessionError }) => {
      if (sessionError) setError(sessionError.message)
      setSession(data.session)
      setAuthLoading(false)
    })
    const { data: { subscription } } = client.auth.onAuthStateChange((event, nextSession) => {
      setSession(nextSession)
      if (event === 'PASSWORD_RECOVERY') setAuthMode('new-password')
      setError('')
    })
    return () => subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!supabase || !session) {
      setProfile(null)
      setRuns([])
      setSelectedRun(null)
      return
    }
    const client = supabase
    let active = true
    void (async () => {
      const { data, error: profileError } = await client
        .from('profiles')
        .select('id, username, avatar_url')
        .eq('id', session.user.id)
        .maybeSingle()
      if (!active) return
      if (profileError) setError(`Profil konnte nicht geladen werden: ${profileError.message}`)
      if (data) {
        setProfile(data as Profile)
        setUsername(data.username)
      } else {
        const suggested = session.user.user_metadata.username || session.user.email?.split('@')[0] || 'Trainer'
        setUsername(suggested.slice(0, 24))
      }

      setRunLoading(true)
      const { data: myRuns, error: runsError } = await client.rpc('get_my_runs')
      if (!active) return
      if (runsError) setError(`Runs konnten nicht geladen werden: ${runsError.message}`)
      else {
        setRuns((myRuns ?? []) as Run[])
      }
      setRunLoading(false)
    })()
    return () => { active = false }
  }, [session, refreshRuns])

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    setNotice('')
    let authError: { message: string } | null = null
    if (authMode === 'signup') {
      const result = await supabase.auth.signUp({
          email: authEmail.trim(),
          password: authPassword,
          options: { data: { username: username.trim() } },
        })
      authError = result.error
      if (!authError && !result.data.session) {
        setNotice('Fast geschafft: Bitte bestätige deine E-Mail über den Link in deinem Postfach.')
        setAuthMode('login')
      }
    } else if (authMode === 'login') {
      const result = await supabase.auth.signInWithPassword({ email: authEmail.trim(), password: authPassword })
      authError = result.error
    } else if (authMode === 'recover') {
      const result = await supabase.auth.resetPasswordForEmail(authEmail.trim(), { redirectTo: window.location.origin })
      authError = result.error
      if (!authError) setNotice('Wenn ein Konto zu dieser Adresse gehört, erhältst du eine E-Mail zum Zurücksetzen des Passworts.')
    } else {
      const result = await supabase.auth.updateUser({ password: authPassword })
      authError = result.error
      if (!authError) {
        setAuthMode('login')
        setAuthPassword('')
        setNotice('Dein Passwort wurde geändert. Du bist angemeldet.')
      }
    }
    setBusy(false)
    if (authError) {
      const message = authError.message.toLowerCase()
      if (message.includes('email rate limit exceeded')) {
        setError('Supabase hat sein Versandlimit erreicht (standardmäßig 2 Auth-E-Mails pro Stunde für das ganze Projekt). Warte bis das Limit zurückgesetzt ist oder richte in Supabase einen eigenen SMTP-Anbieter ein. Für dein bestätigtes Konto kannst du dich direkt anmelden; dafür wird keine E-Mail versendet.')
      } else if (authMode === 'login' && message.includes('invalid login credentials')) {
        setError('E-Mail oder Passwort stimmt nicht. Prüfe, ob du die E-Mail bestätigt hast, und verwende das Passwort dieses Kontos.')
      } else setError(authError.message)
    }
  }

  async function saveProfile(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || !session) return
    setBusy(true)
    setError('')
    const cleanName = username.trim()
    const { data, error: saveError } = await supabase
      .from('profiles')
      .upsert({ id: session.user.id, username: cleanName }, { onConflict: 'id' })
      .select('id, username, avatar_url')
      .single()
    setBusy(false)
    if (saveError) setError(saveError.message)
    else setProfile(data as Profile)
  }

  async function createRun(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    const { data: createdRuns, error: createError } = await supabase.rpc('create_run', { p_name: runName.trim(), p_game: runGame.trim() })
    setBusy(false)
    if (createError) setError(createError.message)
    else {
      setRunName('')
      setRunGame('Pokémon Platin')
      setRefreshRuns((value) => value + 1)
      const createdRun = (createdRuns?.[0] ?? null) as Omit<Run, 'role'> | null
      if (createdRun) setSelectedRun({ ...createdRun, role: 'owner' })
      else setNotice('Dein Run ist erstellt. Öffne ihn in deiner Run-Liste, um die Lobby einzurichten.')
    }
  }

  async function joinRun(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setBusy(true)
    setError('')
    const { error: joinError } = await supabase.rpc('join_run', { p_join_code: joinCode.trim().toUpperCase() })
    setBusy(false)
    if (joinError) setError(joinError.message)
    else {
      setJoinCode('')
      setNotice('Du bist dem Run beigetreten.')
      setRefreshRuns((value) => value + 1)
    }
  }

  async function signOut() {
    if (!supabase) return
    const { error: signOutError } = await supabase.auth.signOut()
    if (signOutError) setError(signOutError.message)
  }

  async function copyCode(code: string) {
    await navigator.clipboard.writeText(code)
    setCopiedCode(code)
    window.setTimeout(() => setCopiedCode(''), 1800)
  }

  if (!isSupabaseConfigured || !supabase) {
    return <main className="setup-screen"><Brand /><div className="setup-card"><span className="eyebrow">SETUP REQUIRED</span><h1>Verbinde deinen Supabase Workspace</h1><p>Lege im Projektstamm eine <code>.env.local</code> mit den folgenden Werten an und starte Vite neu:</p><pre>VITE_SUPABASE_URL=https://…supabase.co<br />VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_…</pre><p>Die Einrichtungsschritte für Tabellen und Zugriffsschutz stehen in <code>supabase/migrations</code>.</p></div></main>
  }

  if (authLoading) return <main className="loading-screen"><Brand /><div className="spinner" /><p>Deine Session wird geladen…</p></main>

  if (liveRunId) {
    if (!session) return <main className="loading-screen"><p>Bitte melde dich zuerst im Hauptfenster an.</p></main>
    if (liveLoading) return <main className="loading-screen"><div className="spinner" /><p>Live-Spielbereich wird geladen…</p></main>
    if (!liveRun) return <main className="loading-screen"><p>{error || 'Run konnte nicht geladen werden.'}</p></main>
    return <main className="live-window"><GameOverlay runId={liveRun.id} runName={liveRun.name} game={liveRun.game} members={liveMembers} pokemon={livePokemon} deathCounts={liveDeathCounts} userId={session.user.id} onManageTeam={() => window.opener?.focus()} onEncounters={() => window.opener?.focus()} /></main>
  }

  if (authMode === 'new-password') {
    return <main className="password-reset-screen"><Brand /><div className="auth-card panel"><span className="eyebrow">KONTO SICHERN</span><h2>Neues Passwort</h2><p className="muted">Wähle ein neues Passwort für dein SoulLink-Konto.</p><form className="form-stack" onSubmit={submitAuth}><label>Neues Passwort<input type="password" value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} required minLength={8} autoComplete="new-password" placeholder="Mindestens 8 Zeichen" /></label>{error && <Notice kind="error">{error}</Notice>}<button className="button button-primary full-width" type="submit" disabled={busy}>{busy ? 'Einen Moment…' : 'Passwort speichern'} <ArrowRight size={17} /></button></form></div></main>
  }

  if (!session) {
    return <main className="auth-screen">
      <div className="auth-art"><Brand /><div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="auth-art-copy"><span className="eyebrow">YOUR RUN. YOUR LEGEND.</span><h1>Gemeinsam spielen.<br /><span>Gemeinsam erinnern.</span></h1><p>Der Ort für eure Pokémon Runs, Teams und Geschichten.</p><div className="feature-pills"><span><Users size={15} /> Multiplayer Runs</span><span><Shield size={15} /> Deine Regeln</span></div></div><div className="art-footer">SOULLINK HUB <span>•</span> COMMUNITY RUNS</div></div>
      <section className="auth-panel"><div className="mobile-brand"><Brand /></div><div className="auth-card"><span className="eyebrow">{authMode === 'login' ? 'WILLKOMMEN ZURÜCK' : authMode === 'signup' ? 'DEIN ABENTEUER BEGINNT' : 'ZUGANG WIEDERHERSTELLEN'}</span><h2>{authMode === 'login' ? 'Melde dich an' : authMode === 'signup' ? 'Konto erstellen' : 'Passwort zurücksetzen'}</h2><p className="muted">{authMode === 'login' ? 'Melde dich an und setze deinen Run fort.' : authMode === 'signup' ? 'Erstelle dein Profil und lade dein Team ein.' : 'Wir senden dir einen Link zum Festlegen eines neuen Passworts.'}</p>
        <form className="form-stack" onSubmit={submitAuth}>
          {authMode === 'signup' && <label>Spielername<input value={username} onChange={(event) => setUsername(event.target.value)} required minLength={2} maxLength={24} placeholder="z. B. TrainerRot" autoComplete="nickname" /></label>}
          <label>E-Mail-Adresse<input type="email" value={authEmail} onChange={(event) => setAuthEmail(event.target.value)} required autoComplete="email" placeholder="du@beispiel.de" /></label>
          {authMode !== 'recover' && <label>Passwort<input type="password" value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} required minLength={8} autoComplete={authMode === 'login' ? 'current-password' : 'new-password'} placeholder="Mindestens 8 Zeichen" /></label>}
          {error && <Notice kind="error">{error}</Notice>}{notice && <Notice kind="success">{notice}</Notice>}
          <button className="button button-primary full-width" type="submit" disabled={busy}>{busy ? 'Einen Moment…' : authMode === 'login' ? 'Anmelden' : authMode === 'signup' ? 'Konto erstellen' : 'Reset-E-Mail anfordern'} <ArrowRight size={17} /></button>
        </form>
        {authMode === 'login' && <button className="forgot-password" type="button" onClick={() => { setAuthMode('recover'); setError(''); setNotice('') }}>Passwort vergessen?</button>}
        <p className="switch-auth">{authMode === 'signup' ? 'Du hast schon ein Konto?' : authMode === 'recover' ? 'Passwort wieder eingefallen?' : 'Noch kein Konto?'} <button type="button" onClick={() => { setAuthMode(authMode === 'signup' || authMode === 'recover' ? 'login' : 'signup'); setError(''); setNotice('') }}>{authMode === 'signup' || authMode === 'recover' ? 'Anmelden' : 'Registrieren'}</button></p>
        <div className="auth-note"><Shield size={15} /> Sicher verwaltet mit Supabase Auth</div>
      </div></section>
    </main>
  }

  if (selectedRun) {
    return <RunPreparationPage
      run={selectedRun}
      profile={profile}
      email={session.user.email ?? ''}
      userId={session.user.id}
      onBack={() => { setSelectedRun(null); setRefreshRuns((value) => value + 1) }}
      onSignOut={signOut}
    />
  }

  const needsProfile = !profile
  return <main className="app-shell">
    <aside className="sidebar"><Brand /><div className="side-label">WORKSPACE</div><div className="side-link active"><Gamepad2 size={17} /> Meine Runs</div><div className="side-label side-label-bottom">SOUL LINK HUB <span>v0.1</span></div><div className="sidebar-profile"><div className="avatar">{(profile?.username || session.user.email || 'T')[0].toUpperCase()}</div><div className="profile-meta"><strong>{profile?.username || 'Profil einrichten'}</strong><span>{session.user.email}</span></div><button className="icon-button" type="button" title="Abmelden" onClick={signOut}><LogOut size={17} /></button></div></aside>
    <section className="main-area"><header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>Meine Runs</strong></div><div className="connection"><i /> SUPABASE KONFIGURIERT</div></header>
      <div className="page-content"><div className="welcome-row"><div><span className="eyebrow">DEIN ABENTEUER</span><h1>{profile ? `Hey, ${profile.username}` : 'Willkommen bei SoulLink'}</h1><p className="muted">Deine Runs und dein Team an einem Ort.</p></div><div className="welcome-mark"><Swords size={30} /></div></div>
        {error && <Notice kind="error" onClose={() => setError('')}>{error}</Notice>}{notice && <Notice kind="success" onClose={() => setNotice('')}>{notice}</Notice>}
        {needsProfile && <section className="profile-setup panel"><div className="panel-heading"><div className="panel-icon"><Users size={18} /></div><div><h2>Richte dein Profil ein</h2><p>So erkennen dich andere Spieler in gemeinsamen Runs.</p></div></div><form className="inline-form" onSubmit={saveProfile}><input value={username} onChange={(event) => setUsername(event.target.value)} required minLength={2} maxLength={24} placeholder="Dein Spielername" /><button className="button button-primary" disabled={busy}>Speichern <Check size={16} /></button></form></section>}
        <div className="section-title"><div><h2>Deine Runs</h2><span>{runs.length} {runs.length === 1 ? 'aktiver Run' : 'aktive Runs'}</span></div><span className="live-dot"><i /> LIVE BEREIT</span></div>
        <div className="run-grid">
          <section className="create-card panel"><div className="panel-heading"><div className="panel-icon purple"><Plus size={19} /></div><div><h3>Neuen Run starten</h3><p>Erstelle einen Run und lade dein Team ein.</p></div></div><form className="form-stack compact" onSubmit={createRun}><label>Run-Name<input value={runName} onChange={(event) => setRunName(event.target.value)} required minLength={2} maxLength={60} placeholder="z. B. Platin SoulLink" /></label><label>Spiel<input value={runGame} onChange={(event) => setRunGame(event.target.value)} required minLength={2} maxLength={60} placeholder="z. B. Pokémon Platin" /></label><button className="button button-primary" disabled={busy || needsProfile}>Run erstellen <ArrowRight size={16} /></button></form></section>
          <section className="join-card panel"><div className="panel-heading"><div className="panel-icon blue"><KeyRound size={18} /></div><div><h3>Run beitreten</h3><p>Gib den Einladungscode deines Teams ein.</p></div></div><form className="form-stack compact" onSubmit={joinRun}><label>Einladungscode<input className="code-input" value={joinCode} onChange={(event) => setJoinCode(event.target.value.toUpperCase())} required minLength={6} maxLength={8} placeholder="XXXXXXXX" /></label><button className="button button-secondary" disabled={busy || needsProfile}>Mit Code beitreten <ArrowRight size={16} /></button></form></section>
        </div>
        <div className="section-title runs-title"><div><h2>Zuletzt geöffnet</h2><span>Deine Multiplayer-Runs</span></div></div>
        {runLoading ? <div className="empty-state panel"><div className="spinner" /><p>Runs werden geladen…</p></div> : runs.length ? <div className="runs-list">{runs.map((run) => <article className="run-row panel" key={run.id}><div className="run-emblem"><Gamepad2 size={21} /></div><div className="run-info"><h3>{run.name}</h3><span><i className="status-dot" /> {run.role === 'owner' ? 'Erstellt von dir' : 'Mitglied'} <span className="separator">·</span> Code <strong>{run.join_code}</strong></span></div><button type="button" className="button button-copy" onClick={() => void copyCode(run.join_code)}>{copiedCode === run.join_code ? <Check size={15} /> : <Copy size={15} />}{copiedCode === run.join_code ? 'Kopiert' : 'Code kopieren'}</button><button type="button" className="button button-open" onClick={() => setSelectedRun(run)}>Lobby öffnen <ArrowRight size={15} /></button></article>)}</div> : <div className="empty-state panel"><div className="empty-icon"><Activity size={21} /></div><h3>Dein erstes Abenteuer wartet</h3><p>Erstelle einen Run oder tritt einem bestehenden mit Einladungscode bei.</p></div>}
        <div className="coming-soon"><span className="coming-icon"><Gamepad2 size={17} /></span><span><strong>Der Run ist bereit für dein Team.</strong> Pokémon-Teams, Begegnungen und Live-Gameplay folgen als nächste Ausbaustufe.</span></div>
      </div>
    </section>
  </main>
}

function Brand() {
  return <div className="brand"><div className="brand-mark"><Swords size={20} strokeWidth={2.2} /></div><span>SOUL<span>LINK</span></span></div>
}

function Notice({ children, kind, onClose }: { children: string; kind: 'error' | 'success'; onClose?: () => void }) {
  return <div className={`notice ${kind}`} role="status">{children}{onClose && <button type="button" onClick={onClose} aria-label="Meldung schließen"><X size={15} /></button>}</div>
}

export default App
