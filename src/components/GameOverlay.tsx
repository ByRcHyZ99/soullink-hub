import { useMemo, useRef, useState, useEffect } from 'react'
import { Camera, CameraOff, Expand, Gamepad2, Link2, MonitorUp, Wifi, WifiOff } from 'lucide-react'
import { useLiveKit, type LiveFeed } from '../hooks/useLiveKit'
import { PokemonArtwork } from './PokemonArtwork'
import { supabase } from '../services/supabase'

type Member = { user_id: string; username: string; role: string; joined_at: string }
type Pokemon = { id: string; user_id: string | null; species_id: number | null; species_name: string | null; nickname: string | null; party_slot: number | null; status: 'alive' | 'dead' }

export function GameOverlay({ runId, runName, game, members, pokemon, deathCounts, userId, onManageTeam, onEncounters }: {
  runId: string
  runName: string
  game: string
  members: Member[]
  pokemon: Pokemon[]
  deathCounts: { user_id: string; dead_count: number }[]
  userId: string
  onManageTeam: () => void
  onEncounters: () => void
}) {
  const { feeds, status, error, connect, disconnect, startCamera, stopCamera, startScreenShare, stopScreenShare } = useLiveKit(runId)
  const [actionError, setActionError] = useState('')
  const rootRef = useRef<HTMLElement>(null)
  const isConnected = status === 'connected'
  const ownFeeds = feeds.filter((feed) => feed.identity === userId)
  const ownCamera = ownFeeds.some((feed) => feed.name === 'camera')
  const ownScreen = ownFeeds.some((feed) => feed.name.startsWith('nds-source-'))
  const playerColumns = members.length >= 4 ? 2 : Math.max(1, members.length)

  async function toggleCamera() {
    setActionError('')
    if (ownCamera) await stopCamera()
    else await startCamera()
  }

  async function toggleScreen() {
    setActionError('')
    if (ownScreen) await stopScreenShare()
    else await startScreenShare('horizontal')
  }

  async function toggleFullscreen() {
    try {
      if (!document.fullscreenElement) await rootRef.current?.requestFullscreen()
      else await document.exitFullscreen()
    } catch {
      setActionError('Vollbild ist in diesem Browser nicht verfügbar.')
    }
  }

  return <section className="live-overlay" ref={rootRef}>
    <header className="overlay-toolbar">
      <div className="overlay-title"><span className="overlay-live-mark"><Gamepad2 size={18} /></span><div><span className="eyebrow">SOULLINK LIVE</span><h2>{runName}</h2><small>{game} · {members.length} {members.length === 1 ? 'Spieler' : 'Spieler'}</small></div></div>
      <div className="overlay-actions">
        <span className={`overlay-connection ${isConnected ? 'connected' : ''}`}>{isConnected ? <><Wifi size={14} /> LIVE VERBUNDEN</> : <><WifiOff size={14} /> NICHT VERBUNDEN</>}</span>
        {!isConnected ? <button className="button button-primary" type="button" onClick={() => void connect()} disabled={status === 'connecting'}><Link2 size={15} />{status === 'connecting' ? 'Verbindet…' : 'Live-Raum verbinden'}</button> : <>
          {!ownScreen && <span className="overlay-split-label">DS-Bildschirme: Nebeneinander</span>}
          <button className={`button ${ownScreen ? 'button-primary' : 'button-secondary'}`} type="button" onClick={() => void toggleScreen()}><MonitorUp size={15} />{ownScreen ? 'Bildschirm stoppen' : 'NDS-Bildschirm teilen'}</button>
          <button className={`button ${ownCamera ? 'button-primary' : 'button-secondary'}`} type="button" onClick={() => void toggleCamera()}>{ownCamera ? <CameraOff size={15} /> : <Camera size={15} />}{ownCamera ? 'Kamera stoppen' : 'Kamera starten'}</button>
          <button className="icon-button overlay-fullscreen" type="button" title="Vollbild" onClick={() => void toggleFullscreen()}><Expand size={16} /></button>
          <button className="button button-secondary" type="button" onClick={() => void disconnect()}>Trennen</button>
        </>}
      </div>
    </header>

    {(error || actionError) && <div className="notice error overlay-error" role="alert">{actionError || error}</div>}
    <div className="overlay-help"><MonitorUp size={14} /> Teile im Browser-Auswahldialog nur das melonDS-Fenster mit horizontal angeordneten DS-Bildschirmen, nicht den gesamten Monitor.</div>

    <div className={`overlay-players overlay-players-${playerColumns}`}>
      {members.map((member) => {
        const party = pokemon.filter((entry) => entry.user_id === member.user_id && entry.party_slot !== null)
          .sort((a, b) => (a.party_slot ?? 0) - (b.party_slot ?? 0))
        const playerFeeds = feeds.filter((feed) => feed.identity === member.user_id)
        return <OverlayPlayer key={member.user_id} runId={runId} member={member} party={party} feeds={playerFeeds} deathCount={deathCounts.find((entry) => entry.user_id === member.user_id)?.dead_count ?? 0} local={member.user_id === userId} />
      })}
    </div>

    <footer className="overlay-footer"><span>Pokémon-Teams live synchronisiert · Artwork: PokéAPI Official Artwork</span><div><button type="button" onClick={onManageTeam}>Teams verwalten</button><button type="button" onClick={onEncounters}>Begegnungen</button></div></footer>
  </section>
}

function OverlayPlayer({ runId, member, party, feeds, deathCount, local }: {
  runId: string
  member: Member
  party: Pokemon[]
  feeds: LiveFeed[]
  deathCount: number
  local: boolean
}) {
  const screenFeed = feeds.find((feed) => feed.name.startsWith('nds-source-'))
  const screenLayout = screenFeed?.name.endsWith('vertical') ? 'vertical' : 'horizontal'
  const cameraFeed = feeds.find((feed) => feed.name === 'camera')
  const partySlots = useMemo(() => Array.from({ length: 6 }, (_, index) => party.find((entry) => entry.party_slot === index + 1)), [party])
  const [counterError, setCounterError] = useState('')
  async function adjustDeathCount(delta: -1 | 1) {
    if (!supabase) return
    setCounterError('')
    const { error: rpcError } = await supabase.rpc('adjust_player_death_count', { p_run_id: runId, p_user_id: member.user_id, p_delta: delta })
    if (rpcError) setCounterError(`Todeszähler nicht gespeichert: ${rpcError.message}`)
  }

  return <article className="overlay-player">
    <header className="overlay-player-header"><div className="overlay-player-name"><span className="avatar">{member.username.slice(0, 1).toUpperCase()}</span><div><strong>{member.username}{local ? ' · DU' : ''}</strong><small>{party.length}/6 Pokémon im Team</small></div></div></header>
    <div className="nds-main-screen"><FeedView feed={screenFeed} screenIndex={0} screenLayout={screenLayout} title="HAUPTBILDSCHIRM" empty="Warte auf den geteilten NDS-Bildschirm" /></div>
    <div className="overlay-party" aria-label={`Team von ${member.username}`}>{partySlots.map((entry, index) => <PartySlot key={index} pokemon={entry} />)}</div>
    <div className="nds-bottom-row"><div className="nds-lower-screen"><FeedView feed={screenFeed} screenIndex={1} screenLayout={screenLayout} title="UNTERER NDS-BILDSCHIRM" empty="Der zweite Bildschirm erscheint hier" /></div><div className="nds-camera"><FeedView feed={cameraFeed} title="KAMERA" empty="Kamera noch nicht gestartet" /><div className="death-counter" aria-label={`${deathCount} tote Pokémon`}><span aria-hidden="true">🪦</span><strong>{deathCount}</strong><button type="button" title="Todeszähler verringern" aria-label="Todeszähler verringern" disabled={deathCount === 0} onClick={() => void adjustDeathCount(-1)}>−</button><button type="button" title="Todeszähler erhöhen" aria-label="Todeszähler erhöhen" onClick={() => void adjustDeathCount(1)}>+</button></div>{counterError && <span className="death-counter-error" role="status">{counterError}</span>}</div></div>
  </article>
}

function PartySlot({ pokemon }: { pokemon?: Pokemon }) {
  if (!pokemon) return <span className="party-empty-slot"><i className="pokeball-icon" /></span>
  return <span className={`party-pokemon ${pokemon.status === 'dead' ? 'dead' : ''}`} title={`${pokemon.nickname || pokemon.species_name || 'Pokémon'}${pokemon.status === 'dead' ? ' · Besiegt' : ''}`}>
    <PokemonArtwork name={pokemon.species_name} pokedexId={pokemon.species_id} />
    <span className="party-details">{pokemon.nickname || pokemon.species_name || 'Pokémon'}{pokemon.status === 'dead' ? ' · Besiegt' : ''}</span>
    {pokemon.status === 'dead' && <i className="party-dead-mark" aria-label="Besiegt">†</i>}
  </span>
}

function FeedView({ feed, title, empty, screenIndex, screenLayout }: { feed?: LiveFeed; title: string; empty: string; screenIndex?: 0 | 1; screenLayout?: 'horizontal' | 'vertical' }) {
  return <div className={`feed-view ${feed ? 'has-feed' : ''}`}>
    {feed ? <TrackVideo feed={feed} screenIndex={screenIndex} screenLayout={screenLayout} /> : <div className="feed-empty"><Gamepad2 size={20} /><span>{empty}</span></div>}
    <span className="feed-label">{title}</span>
  </div>
}

function TrackVideo({ feed, screenIndex, screenLayout }: { feed: LiveFeed; screenIndex?: 0 | 1; screenLayout?: 'horizontal' | 'vertical' }) {
  const containerRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const element = feed.track.attach()
    element.autoplay = true
    if (element instanceof HTMLVideoElement) {
      element.playsInline = true
      element.muted = true
    }
    container.replaceChildren(element)
    let disposed = false
    let frameId = 0
      const updateCrop = () => {
      if (disposed || !(element instanceof HTMLVideoElement) || screenIndex === undefined || !screenLayout) return
      const sourceWidth = element.videoWidth
      const sourceHeight = element.videoHeight
      const box = container.getBoundingClientRect()
      if (!sourceWidth || !sourceHeight || !box.width || !box.height) {
        element.style.width = '100%'
        element.style.height = '100%'
        element.style.left = '0'
        element.style.top = '0'
        element.style.maxWidth = '100%'
        element.style.maxHeight = '100%'
        element.style.objectFit = 'contain'
        element.style.opacity = '0'
        return
      }
      const vertical = screenLayout === 'vertical'
      const combinedAspect = vertical ? 2 / 3 : 8 / 3
      const sourceAspect = sourceWidth / sourceHeight
      // For horizontal melonDS, keep the full captured width. Cropping the
      // combined frame to 8:3 trims both outer edges when the emulator window
      // itself is wider, cutting off the battle UI. If the capture is taller,
      // trim only outer letterboxing vertically; otherwise contain the whole
      // frame in the 4:3 screen viewport.
      const cropOuterSides = vertical && sourceAspect > combinedAspect
      const cropOuterBars = !vertical && sourceAspect < combinedAspect
      const regionWidth = cropOuterSides ? Math.floor(sourceHeight * combinedAspect) : sourceWidth
      const regionHeight = cropOuterBars ? Math.floor(sourceWidth / combinedAspect) : sourceHeight
      const regionX = Math.floor((sourceWidth - regionWidth) / 2)
      const regionY = Math.floor((sourceHeight - regionHeight) / 2)
      const cropWidth = vertical ? regionWidth : Math.floor(regionWidth / 2)
      const cropHeight = vertical ? Math.floor(regionHeight / 2) : regionHeight
      const cropX = vertical ? regionX : regionX + cropWidth * screenIndex
      const cropY = vertical ? regionY + cropHeight * screenIndex : regionY
      // Keep every DS screen at its native 4:3 proportion. The previous
      // cover scale cropped the top/bottom whenever the overlay card was wide.
      const scale = Math.min(box.width / cropWidth, box.height / cropHeight)
      element.style.width = `${sourceWidth * scale}px`
      element.style.height = `${sourceHeight * scale}px`
      element.style.left = `${(box.width - sourceWidth * scale) / 2 - cropX * scale}px`
      element.style.top = `${(box.height - sourceHeight * scale) / 2 - cropY * scale}px`
      element.style.maxWidth = 'none'
      element.style.maxHeight = 'none'
      element.style.objectFit = 'fill'
    }
    const revealOnNextFrame = () => {
      if (!(element instanceof HTMLVideoElement)) return
      if (element.requestVideoFrameCallback) {
        if (frameId) element.cancelVideoFrameCallback?.(frameId)
        frameId = element.requestVideoFrameCallback(() => {
          frameId = 0
          if (!disposed) element.style.opacity = '1'
        })
      } else {
        element.addEventListener('playing', () => { if (!disposed) element.style.opacity = '1' }, { once: true })
      }
    }
    const onVideoResize = () => {
      if (element instanceof HTMLVideoElement) element.style.opacity = '0'
      updateCrop()
      revealOnNextFrame()
    }
    const onTrackMute = () => { element.style.opacity = '0' }
    const onTrackUnmute = () => { element.style.opacity = '0'; updateCrop(); revealOnNextFrame() }
    const onLoadedData = () => { updateCrop(); revealOnNextFrame() }
    const resizeObserver = new ResizeObserver(updateCrop)
    resizeObserver.observe(container)
    element.addEventListener('loadedmetadata', onVideoResize)
    element.addEventListener('loadeddata', onLoadedData)
    element.addEventListener('resize', onVideoResize)
    element.addEventListener('emptied', onTrackMute)
    feed.track.mediaStreamTrack.addEventListener('mute', onTrackMute)
    feed.track.mediaStreamTrack.addEventListener('unmute', onTrackUnmute)
    updateCrop()
    revealOnNextFrame()
    return () => {
      disposed = true
      if (element instanceof HTMLVideoElement && frameId && element.cancelVideoFrameCallback) element.cancelVideoFrameCallback(frameId)
      resizeObserver.disconnect()
      element.removeEventListener('loadedmetadata', onVideoResize)
      element.removeEventListener('loadeddata', onLoadedData)
      element.removeEventListener('resize', onVideoResize)
      element.removeEventListener('emptied', onTrackMute)
      feed.track.mediaStreamTrack.removeEventListener('mute', onTrackMute)
      feed.track.mediaStreamTrack.removeEventListener('unmute', onTrackUnmute)
      feed.track.detach(element)
      element.remove()
    }
  }, [feed.track, screenIndex, screenLayout])
  return <div className="feed-video-container" ref={containerRef} />
}

