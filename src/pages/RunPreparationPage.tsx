import { lazy, Suspense, useCallback, useEffect, useState, type FormEvent } from 'react'
import { Activity, ArrowLeft, BookOpen, Check, Copy, Crown, Gamepad2, LogOut, MapPin, Play, Plus, Save, Shield, Sparkles, Swords, Trash2, Users } from 'lucide-react'
import { supabase } from '../services/supabase'
import { lookupPokemon } from '../services/pokeapi'
import { isSupportedGame, searchGameLocations, type GameLocationSuggestion } from '../services/gameLocations'
import { PokemonArtwork } from '../components/PokemonArtwork'
const GameOverlay = lazy(() => import('../components/GameOverlay').then((module) => ({ default: module.GameOverlay })))

type Profile = { id: string; username: string; avatar_url: string | null }
type Run = { id: string; name: string; game: string; join_code: string; created_at: string; role: string }
type RunMember = { user_id: string; username: string; role: string; joined_at: string }
type PokemonRecord = { id: string; run_id: string | null; user_id: string | null; species_id: number | null; species_name: string | null; nickname: string | null; level: number; party_slot: number | null; status: 'alive' | 'dead'; created_at: string }
type Encounter = { id: string; run_id: string | null; user_id: string | null; location: string | null; species_name: string | null; outcome: 'pending' | 'caught' | 'failed' | 'skipped'; notes: string | null; created_at: string }
type RunRule = { id: string; label: string; enabled: boolean }
type Tab = 'overview' | 'rules' | 'team' | 'encounters' | 'play'

const defaultRules: RunRule[] = [
  { id: 'first-encounter', label: 'Erster Fang pro Route', enabled: true },
  { id: 'nickname', label: 'Jedes Pokémon erhält einen Spitznamen', enabled: true },
  { id: 'soul-link-death', label: 'Stirbt ein Link, stirbt auch sein Partner', enabled: true },
  { id: 'duplicate-clause', label: 'Duplikat-Klausel', enabled: false },
  { id: 'shiny-clause', label: 'Shiny-Klausel', enabled: true },
]

export function RunPreparationPage({ run, profile, email, userId, onBack, onSignOut }: {
  run: Run
  profile: Profile | null
  email: string
  userId: string
  onBack: () => void
  onSignOut: () => void
}) {
  const [members, setMembers] = useState<RunMember[]>([])
  const [pokemon, setPokemon] = useState<PokemonRecord[]>([])
  const [deathCounts, setDeathCounts] = useState<{ user_id: string; dead_count: number }[]>([])
  const [encounters, setEncounters] = useState<Encounter[]>([])
  const [rules, setRules] = useState<RunRule[]>(defaultRules)
  const [tab, setTab] = useState<Tab>('overview')
  const [liveWindowError, setLiveWindowError] = useState('')
  const [runStatus, setRunStatus] = useState<'lobby' | 'active'>('lobby')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [copied, setCopied] = useState(false)
  const [species, setSpecies] = useState('')
  const [nickname, setNickname] = useState('')
  const [level, setLevel] = useState('5')
  const [partySlot, setPartySlot] = useState('')
  const [location, setLocation] = useState('')
  const [showLocationSuggestions, setShowLocationSuggestions] = useState(false)
  const [locationSuggestions, setLocationSuggestions] = useState<GameLocationSuggestion[]>([])
  const [locationsLoading, setLocationsLoading] = useState(false)
  const [locationsError, setLocationsError] = useState('')
  const [encounterSpecies, setEncounterSpecies] = useState('')
  const [outcome, setOutcome] = useState<Encounter['outcome']>('pending')
  const [customRule, setCustomRule] = useState('')
  const isOwner = run.role === 'owner'
  const legacyPokemon = pokemon.filter((entry) => !entry.user_id)

  useEffect(() => {
    const query = location.trim()
    if (!showLocationSuggestions || query.length < 2) return
    const controller = new AbortController()
    const timer = window.setTimeout(() => {
      setLocationSuggestions([])
      setLocationsLoading(true)
      setLocationsError('')
      void searchGameLocations(run.game, query, controller.signal).then((results) => {
        if (!controller.signal.aborted) setLocationSuggestions(results)
      }).catch(() => {
        if (!controller.signal.aborted) setLocationsError('Fanggebiete konnten gerade nicht geladen werden. Du kannst den Ort trotzdem selbst eintragen.')
      }).finally(() => { if (!controller.signal.aborted) setLocationsLoading(false) })
    }, 250)
    return () => { window.clearTimeout(timer); controller.abort() }
  }, [location, run.game, showLocationSuggestions])

  function openLiveWindow() {
    const url = new URL(window.location.href)
    url.searchParams.set('liveRun', run.id)
    const liveWindow = window.open(url.toString(), `soullink-live-${run.id}`, 'popup,width=1600,height=1000')
    if (!liveWindow) setLiveWindowError('Der Browser hat das neue Fenster blockiert. Erlaube Pop-ups für diese App und versuche es erneut.')
    else {
      setLiveWindowError('')
      liveWindow.focus()
    }
  }

  const loadData = useCallback(async () => {
    if (!supabase) return
    const [membersResult, pokemonResult, encountersResult, settingsResult, deathsResult] = await Promise.all([
      supabase.rpc('get_run_members', { p_run_id: run.id }),
      supabase.from('player_pokemon').select('*').eq('run_id', run.id).order('party_slot', { ascending: true, nullsFirst: false }).order('created_at'),
      supabase.from('encounters').select('*').eq('run_id', run.id).order('created_at', { ascending: false }),
      supabase.from('run_settings').select('status, rules').eq('run_id', run.id).maybeSingle(),
      supabase.from('run_player_stats').select('user_id,dead_count').eq('run_id', run.id),
    ])
    if (membersResult.error) setError(`Mitspielende: ${membersResult.error.message}`)
    else setMembers((membersResult.data ?? []) as RunMember[])
    if (pokemonResult.error) setError(`Pokémon-Team: ${pokemonResult.error.message}`)
    else setPokemon((pokemonResult.data ?? []) as PokemonRecord[])
    if (encountersResult.error) setError(`Begegnungen: ${encountersResult.error.message}`)
    else setEncounters((encountersResult.data ?? []) as Encounter[])
    if (deathsResult.error) setError(`Todeszähler: ${deathsResult.error.message}`)
    else setDeathCounts((deathsResult.data ?? []) as { user_id: string; dead_count: number }[])
    if (settingsResult.error) setError(`Run-Einstellungen: ${settingsResult.error.message}`)
    else if (settingsResult.data) {
      const loadedRules = Array.isArray(settingsResult.data.rules) ? settingsResult.data.rules as RunRule[] : defaultRules
      setRules(loadedRules)
      setRunStatus(settingsResult.data.status)
      if (settingsResult.data.status === 'active' && runStatus !== 'active') setTab('play')
    } else setRunStatus('lobby')
    setLoading(false)
  }, [run.id, runStatus])

  useEffect(() => { void Promise.resolve().then(() => loadData()) }, [loadData])

  useEffect(() => {
    if (!supabase) return
    const client = supabase
    const channel = client.channel(`run-live-${run.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'player_pokemon', filter: `run_id=eq.${run.id}` }, () => { void loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'encounters', filter: `run_id=eq.${run.id}` }, () => { void loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'run_settings', filter: `run_id=eq.${run.id}` }, () => { void loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'run_players', filter: `run_id=eq.${run.id}` }, () => { void loadData() })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'run_player_stats', filter: `run_id=eq.${run.id}` }, () => { void loadData() })
      .subscribe()
    return () => { void client.removeChannel(channel) }
  }, [loadData, run.id])

  async function copyInviteCode() {
    try {
      await navigator.clipboard.writeText(run.join_code)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setError('Der Einladungscode konnte nicht in die Zwischenablage kopiert werden.')
    }
  }

  async function saveRules() {
    if (!supabase || !isOwner) return
    setSaving(true)
    setError('')
    const { error: saveError } = await supabase.from('run_settings').upsert({
      run_id: run.id,
      status: runStatus,
      rules,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'run_id' })
    setSaving(false)
    if (saveError) setError(saveError.message)
    else setNotice('Die Regeln wurden gespeichert.')
  }

  async function startRun() {
    if (!supabase || !isOwner) return
    setSaving(true)
    setError('')
    const { error: startError } = await supabase.rpc('start_run', { p_run_id: run.id })
    setSaving(false)
    if (startError) setError(startError.message)
    else {
      setTab('play')
      setRunStatus('active')
      setNotice('Der Run ist gestartet. Viel Erfolg!')
    }
  }

  async function addPokemon(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setSaving(true)
    setError('')
    const lookup = await lookupPokemon(species.trim())
    if (!lookup) {
      setSaving(false)
      setError('Pokémon nicht gefunden. Nutze den englischen Namen oder die Pokédex-Nummer direkt im Pokémon-Feld (z. B. "Turtwig" oder "387").')
      return
    }
    const { error: insertError } = await supabase.from('player_pokemon').insert({
      run_id: run.id,
      user_id: userId,
      species_id: lookup.id,
      species_name: species.trim(),
      nickname: nickname.trim() || null,
      level: Number(level),
      party_slot: partySlot ? Number(partySlot) : null,
    })
    setSaving(false)
    if (insertError) setError(insertError.message.includes('player_pokemon_party_slot_unique') ? 'Dieser Teamplatz ist bereits belegt.' : insertError.message)
    else {
      setSpecies('')
      setNickname('')
      setLevel('5')
      setPartySlot('')
      setNotice('Pokémon zum Team hinzugefügt.')
      await loadData()
    }
  }

  async function updatePokemon(entry: PokemonRecord, updates: Partial<PokemonRecord>) {
    if (!supabase) return
    setError('')
    const { error: updateError } = await supabase.from('player_pokemon').update(updates).eq('id', entry.id)
    if (updateError) setError(updateError.message)
    else await loadData()
  }

  async function removePokemon(entry: PokemonRecord) {
    if (!supabase || !window.confirm(`${entry.nickname || entry.species_name} aus deinem Team entfernen?`)) return
    const { error: deleteError } = await supabase.from('player_pokemon').delete().eq('id', entry.id)
    if (deleteError) setError(deleteError.message)
    else await loadData()
  }

  async function addEncounter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase) return
    setSaving(true)
    setError('')
    const { error: insertError } = await supabase.from('encounters').insert({
      run_id: run.id,
      user_id: userId,
      location: location.trim(),
      species_name: encounterSpecies.trim() || null,
      outcome,
    })
    setSaving(false)
    if (insertError) setError(insertError.message)
    else {
      setLocation('')
      setEncounterSpecies('')
      setOutcome('pending')
      setNotice('Begegnung wurde eingetragen.')
      await loadData()
    }
  }

  async function updateEncounter(entry: Encounter, next: Encounter['outcome']) {
    if (!supabase) return
    const { error: updateError } = await supabase.from('encounters').update({ outcome: next }).eq('id', entry.id)
    if (updateError) setError(updateError.message)
    else await loadData()
  }

  async function deleteEncounter(entry: Encounter) {
    if (!supabase || !window.confirm(`Begegnung auf „${entry.location}“ löschen?`)) return
    const { error: deleteError } = await supabase.from('encounters').delete().eq('id', entry.id)
    if (deleteError) setError(deleteError.message)
    else await loadData()
  }

  async function closeRun() {
    if (!supabase || !isOwner) return
    const confirmation = window.confirm(`„${run.name}“ samt Mitgliedern und allen Run-Daten dauerhaft löschen? Diese Aktion kann nicht rückgängig gemacht werden.`)
    if (!confirmation) return
    setSaving(true)
    setError('')
    const { error: closeError } = await supabase.rpc('delete_run', { p_run_id: run.id })
    setSaving(false)
    if (closeError) setError(closeError.message)
    else onBack()
  }

  async function leaveRun() {
    if (!supabase || isOwner) return
    if (runStatus === 'active') return
    if (!window.confirm(`„${run.name}“ wirklich verlassen? Deine Pokémon und Begegnungen aus dieser noch nicht gestarteten Lobby werden entfernt.`)) return
    setSaving(true)
    setError('')
    const { error: leaveError } = await supabase.rpc('leave_run', { p_run_id: run.id })
    setSaving(false)
    if (leaveError) setError(leaveError.message)
    else onBack()
  }

  function addCustomRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const label = customRule.trim()
    if (!label || !isOwner) return
    setRules((current) => [...current, { id: crypto.randomUUID(), label, enabled: true }])
    setCustomRule('')
  }

  const navItems: Array<{ id: Tab; label: string; icon: typeof Activity }> = [
    { id: 'overview', label: 'Übersicht', icon: Activity },
    { id: 'rules', label: 'Regeln', icon: BookOpen },
    ...(runStatus === 'active' ? [
      { id: 'play' as const, label: 'Live-Overlay', icon: Gamepad2 },
      { id: 'team' as const, label: 'Pokémon-Teams', icon: Sparkles },
      { id: 'encounters' as const, label: 'Begegnungen', icon: MapPin },
    ] : []),
  ]

  return <main className="app-shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark"><Swords size={20} /></div><span>SOUL<span>LINK</span></span></div>
      <div className="side-label">RUN WORKSPACE</div>
      {navItems.map((item) => <button key={item.id} type="button" className={`side-link ${tab === item.id ? 'active' : ''}`} onClick={() => setTab(item.id)}><item.icon size={17} /> {item.label}</button>)}
      {runStatus === 'active' && <button className="side-link live-window-launch" type="button" onClick={openLiveWindow}><Gamepad2 size={17} /> Live-Fenster öffnen</button>}
      <div className="side-label side-label-bottom">SOUL LINK HUB <span>v0.2</span></div>
      <div className="sidebar-profile"><div className="avatar">{(profile?.username || email || 'T')[0].toUpperCase()}</div><div className="profile-meta"><strong>{profile?.username || 'Trainer'}</strong><span>{email}</span></div><button className="icon-button" type="button" title="Abmelden" onClick={onSignOut}><LogOut size={17} /></button></div>
    </aside>
    <section className="main-area">
      <header className="topbar"><div className="breadcrumb"><button type="button" onClick={onBack}>Meine Runs</button><span>/</span><strong>{run.name}</strong></div><div className="connection"><i /> {tab === 'play' ? 'RUN LÄUFT' : 'LOBBY'}</div></header>
      <div className="page-content preparation-page">
        <button type="button" className="detail-back" onClick={onBack}><ArrowLeft size={15} /> Zurück zu meinen Runs</button>
        <div className="run-detail-heading"><div><span className="eyebrow">{tab === 'play' ? 'ABENTEUER AKTIV' : 'RUN LOBBY'}</span><h1>{run.name}</h1><p className="muted">{run.game} · {members.length} {members.length === 1 ? 'Mitglied' : 'Mitglieder'} · Code {run.join_code}</p></div><div className="run-heading-actions">{isOwner && runStatus === 'lobby' ? <button className="button button-danger" type="button" onClick={() => void closeRun()} disabled={saving}><Trash2 size={15} />{saving ? 'Wird geschlossen…' : 'Lobby dauerhaft löschen'}</button> : !isOwner && runStatus === 'lobby' ? <button className="button button-secondary" type="button" onClick={() => void leaveRun()} disabled={saving}><LogOut size={15} />{saving ? 'Wird verlassen…' : 'Lobby verlassen'}</button> : null}<div className="welcome-mark"><Swords size={30} /></div></div></div>
        {error && <div className="notice error" role="alert">{error}</div>}{liveWindowError && <div className="notice error" role="alert">{liveWindowError}</div>}
        {notice && <div className="notice success" role="status">{notice}<button type="button" onClick={() => setNotice('')}>×</button></div>}
        <nav className="prep-tabs" aria-label="Run-Bereiche">{navItems.map((item) => <button key={item.id} type="button" className={tab === item.id ? 'selected' : ''} onClick={() => setTab(item.id)}><item.icon size={15} />{item.label}</button>)}</nav>
        {loading ? <div className="empty-state panel"><div className="spinner" /><p>Run-Daten werden geladen…</p></div> : <>
          {tab === 'overview' && <section className="prep-content">
            <div className="prep-overview-grid">
              <article className="panel prep-card"><div className="prep-card-title"><span className="panel-icon purple"><Users size={18} /></span><div><h2>Deine Lobby</h2><p>{members.length} Spieler in diesem Run</p></div></div>
                <div className="member-list prep-members">{members.map((member) => <div className="member-row" key={member.user_id}><div className="avatar">{member.username.slice(0, 1).toUpperCase()}</div><div className="member-name"><strong>{member.username}{member.user_id === userId ? ' (du)' : ''}</strong><span>Seit {new Date(member.joined_at).toLocaleDateString('de-DE')}</span></div><span className={`role-badge ${member.role}`}>{member.role === 'owner' ? <><Crown size={13} /> Host</> : <><Users size={13} /> Mitglied</>}</span></div>)}</div>
                <div className="invite-inline"><div><span className="eyebrow">EINLADUNGSCODE</span><strong>{run.join_code}</strong></div><button className="button button-secondary" type="button" onClick={() => void copyInviteCode()}>{copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'Kopiert' : 'Code kopieren'}</button></div>
              </article>
              <article className="panel prep-card"><div className="prep-card-title"><span className="panel-icon blue"><Shield size={18} /></span><div><h2>Vorbereitung</h2><p>Alles bereit für euren Run?</p></div></div>
                <ul className="readiness-list"><li><Check size={15} /> Run erstellt: {run.game}</li><li><Check size={15} /> {members.length} {members.length === 1 ? 'Spieler' : 'Spieler'} in der Lobby</li><li className={rules.some((rule) => rule.enabled) ? '' : 'muted-item'}><Check size={15} /> {rules.filter((rule) => rule.enabled).length} aktive Regeln</li></ul>
                {isOwner && runStatus === 'lobby' ? <button className="button button-primary prep-start" type="button" onClick={() => void startRun()} disabled={saving}><Play size={16} fill="currentColor" />{saving ? 'Wird gestartet…' : 'Run starten'}</button> : runStatus === 'active' ? <button className="button button-primary prep-start" type="button" onClick={() => setTab('play')}><Gamepad2 size={16} />Zum Spielbereich</button> : <p className="muted prep-host-note">Der Host startet den Run, sobald alle bereit sind.</p>}
              </article>
            </div>
            <div className="coming-soon"><span className="coming-icon"><Gamepad2 size={17} /></span><span><strong>Vorbereitung zuerst.</strong> Pokémon-Teams und Begegnungen werden nach dem Start des Runs freigeschaltet.</span></div>
          </section>}
          {tab === 'rules' && <section className="prep-content"><div className="section-title"><div><h2>Run-Regeln</h2><span>{isOwner ? 'Der Host kann Regeln ändern.' : 'Nur der Host kann Regeln ändern.'}</span></div></div>
            <div className="panel rules-panel">{rules.map((rule) => <div className="rule-row" key={rule.id}><label className="rule-check"><input type="checkbox" checked={rule.enabled} disabled={!isOwner} onChange={(event) => setRules((current) => current.map((item) => item.id === rule.id ? { ...item, enabled: event.target.checked } : item))} /><i /></label><span>{rule.label}</span>{isOwner && !defaultRules.some((defaultRule) => defaultRule.id === rule.id) && <button type="button" className="icon-button" aria-label="Eigene Regel entfernen" onClick={() => setRules((current) => current.filter((item) => item.id !== rule.id))}><Trash2 size={15} /></button>}</div>)}
              {isOwner && <><form className="custom-rule-form" onSubmit={addCustomRule}><input value={customRule} onChange={(event) => setCustomRule(event.target.value)} maxLength={120} placeholder="Eigene Regel hinzufügen…" /><button className="button button-secondary" type="submit"><Plus size={15} />Hinzufügen</button></form><button className="button button-primary save-rules" type="button" onClick={() => void saveRules()} disabled={saving}><Save size={15} />{saving ? 'Speichert…' : 'Regeln speichern'}</button></>}
            </div>
          </section>}
          {tab === 'team' && <section className="prep-content"><div className="section-title"><div><h2>Pokémon-Teams</h2><span>Jeder Spieler verwaltet sein eigenes Team. Leere Slots zählen als Box.</span></div></div>
            <form className="panel pokemon-form" onSubmit={(event) => void addPokemon(event)}><div className="prep-card-title"><span className="panel-icon purple"><Plus size={18} /></span><div><h2>Pokémon hinzufügen</h2><p>Wähle zuerst Pokémon und Teamplatz. Spitzname und Level kannst du bei Bedarf ergänzen.</p></div></div><div className="pokemon-fields"><label>Pokémon<input value={species} onChange={(event) => setSpecies(event.target.value)} required maxLength={60} placeholder="Name oder Pokédex-Nr. (z. B. Turtwig / 387)" autoComplete="off" /></label><label>Teamplatz<select value={partySlot} onChange={(event) => setPartySlot(event.target.value)}><option value="">Box</option>{[1,2,3,4,5,6].map((slot) => <option key={slot} value={slot}>Teamplatz {slot}</option>)}</select></label><label>Spitzname<input value={nickname} onChange={(event) => setNickname(event.target.value)} maxLength={60} placeholder="Optional" /></label><label>Level<input type="number" value={level} min={1} max={100} onChange={(event) => setLevel(event.target.value)} required /></label></div><button className="button button-primary" type="submit" disabled={saving}><Plus size={15} />{saving ? 'Wird hinzugefügt…' : 'Pokémon hinzufügen'}</button></form>
            <div className="team-groups">{members.map((member) => { const playerPokemon = pokemon.filter((entry) => entry.user_id === member.user_id); return <article className="panel team-player" key={member.user_id}><header><div className="avatar">{member.username.slice(0,1).toUpperCase()}</div><div><h3>{member.username}{member.user_id === userId ? ' (du)' : ''}</h3><span>{playerPokemon.length} Pokémon</span></div></header>{playerPokemon.length ? <div className="pokemon-grid">{playerPokemon.map((entry) => <div className={`pokemon-card ${entry.status === 'dead' ? 'dead' : entry.party_slot ? 'alive' : 'boxed'}`} key={entry.id}><div className="pokemon-portrait"><PokemonArtwork name={entry.species_name} pokedexId={entry.species_id} /></div><div className="pokemon-info"><strong>{entry.nickname || entry.species_name || 'Pokémon'}</strong><small>{entry.nickname ? entry.species_name + ' · ' : ''}Lv. {entry.level}{entry.party_slot ? ` · Slot ${entry.party_slot}` : ' · Box'}</small><span className={`pokemon-status ${entry.status === 'dead' ? 'dead' : entry.party_slot ? 'alive' : 'boxed'}`}>{entry.status === 'dead' ? 'Besiegt · im Team' : entry.party_slot ? 'Im Team' : 'In der Box'}</span></div>{entry.user_id === userId && <div className="pokemon-actions"><select aria-label="Pokémon-Status" value={entry.status} onChange={(event) => { const status = event.target.value as PokemonRecord['status']; void updatePokemon(entry, { status }) }}><option value="alive">Lebendig</option><option value="dead">Besiegt</option></select><select aria-label="Teamplatz ändern" value={entry.party_slot ?? ""} onChange={(event) => void updatePokemon(entry, { party_slot: event.target.value ? Number(event.target.value) : null })}><option value="">Box</option>{[1,2,3,4,5,6].map((slot) => <option key={slot} value={slot}>Slot {slot}</option>)}</select><button className="icon-button" type="button" aria-label="Pokémon entfernen" onClick={() => void removePokemon(entry)}><Trash2 size={14} /></button></div>}</div>)}</div> : <p className="empty-team">Noch keine Pokémon eingetragen.</p>}</article> })}</div>
          </section>}
            {tab === 'team' && legacyPokemon.length > 0 && <article className="panel team-player"><header><div className="avatar">?</div><div><h3>Ältere Pokémon ohne Spielerzuordnung</h3><span>Diese bestehenden Einträge bleiben erhalten, konnten aber keinem Spieler sicher zugeordnet werden.</span></div></header><div className="mini-team">{legacyPokemon.map((entry) => <span key={entry.id}>{entry.nickname || entry.species_name || 'Pokémon'} · Lv. {entry.level}</span>)}</div></article>}
          {tab === 'encounters' && <section className="prep-content"><div className="section-title"><div><h2>Begegnungsprotokoll</h2><span>Routen, Fänge und verpasste Begegnungen im Überblick.</span></div><span className="live-dot"><i />{encounters.length} EINTRÄGE</span></div>
            <form className="panel encounter-form" onSubmit={(event) => void addEncounter(event)}><div className="prep-card-title"><span className="panel-icon blue"><MapPin size={18} /></span><div><h2>Neue Begegnung</h2><p>Pro Route gibt es einen Eintrag. Pokémon kannst du sofort oder später ergänzen.</p><span className="field-hint">Vorschläge stammen aus Fanggebieten, die PokeAPI für {run.game} aufführt.</span></div></div><div className="encounter-fields"><label className="location-picker-label">Route / Ort<input value={location} onFocus={() => setShowLocationSuggestions(true)} onBlur={() => window.setTimeout(() => setShowLocationSuggestions(false), 120)} onChange={(event) => { setLocation(event.target.value); setShowLocationSuggestions(true); if (event.target.value.trim().length < 2) { setLocationSuggestions([]); setLocationsLoading(false) } }} required maxLength={100} placeholder="Ort oder Routenname eingeben …" />{showLocationSuggestions && <div className="location-suggestions" role="listbox">{locationsLoading && <span className="location-suggestion-status">Fanggebiete werden gesucht…</span>}{locationsError && <span className="location-suggestion-status">{locationsError}</span>}{!locationsLoading && !locationsError && locationSuggestions.map((place) => <button key={place.id} type="button" role="option" onMouseDown={(event) => event.preventDefault()} onClick={() => { setLocation(place.label); setShowLocationSuggestions(false) }}>{place.label}</button>)}{!locationsLoading && !locationsError && location.length >= 2 && locationSuggestions.length === 0 && <span className="location-suggestion-status">{isSupportedGame(run.game) ? 'Keine passenden Fanggebiete gefunden. Du kannst den Ort manuell eintragen.' : 'Spiel nicht eindeutig erkannt; bitte den Fangort manuell eintragen.'}</span>}</div>}</label><label>Pokémon<input value={encounterSpecies} onChange={(event) => setEncounterSpecies(event.target.value)} maxLength={60} placeholder="Pokémon oder noch unbekannt" /></label><label>Status<select value={outcome} onChange={(event) => setOutcome(event.target.value as Encounter['outcome'])}><option value="pending">Offen / noch nicht gefangen</option><option value="caught">Gefangen</option><option value="failed">Fehlgeschlagen</option><option value="skipped">Übersprungen</option></select></label></div><button className="button button-primary" type="submit" disabled={saving}><Plus size={15} />{saving ? 'Speichert…' : 'Begegnung speichern'}</button></form>
            <div className="encounter-list">{encounters.length ? encounters.map((entry) => <article className="panel encounter-row" key={entry.id}><span className={`encounter-pin ${entry.outcome}`}><MapPin size={17} /></span><div className="encounter-location"><strong>{entry.location}</strong><span>{entry.species_name || 'Pokémon noch offen'} · {new Date(entry.created_at).toLocaleDateString('de-DE')} · {members.find((member) => member.user_id === entry.user_id)?.username || 'Trainer'}</span></div>{entry.user_id === userId ? <><select aria-label="Ergebnis ändern" value={entry.outcome} onChange={(event) => void updateEncounter(entry, event.target.value as Encounter['outcome'])}><option value="pending">Offen</option><option value="caught">Gefangen</option><option value="failed">Fehlgeschlagen</option><option value="skipped">Übersprungen</option></select><button className="icon-button" type="button" aria-label="Begegnung löschen" onClick={() => void deleteEncounter(entry)}><Trash2 size={14} /></button></> : <span className={`encounter-outcome ${entry.outcome}`}>{outcomeLabel[entry.outcome]}</span>}</article>) : <div className="empty-state panel"><div className="empty-icon"><MapPin size={20} /></div><h3>Keine Begegnungen bisher</h3><p>Der erste Eintrag erscheint hier für alle Mitspielenden.</p></div>}</div>
          </section>}
          {tab === 'play' && <Suspense fallback={<div className="empty-state panel"><div className="spinner" /><p>Live-Overlay wird geladen…</p></div>}><GameOverlay
            runId={run.id}
            runName={run.name}
            game={run.game}
            members={members}
            pokemon={pokemon}
            deathCounts={deathCounts}
            userId={userId}
            onManageTeam={() => setTab('team')}
            onEncounters={() => setTab('encounters')}
          /></Suspense>}
        </>}
      </div>
    </section>
  </main>
}

const outcomeLabel: Record<Encounter['outcome'], string> = { pending: 'Offen', caught: 'Gefangen', failed: 'Fehlgeschlagen', skipped: 'Übersprungen' }


