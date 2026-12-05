import { useMemo, useRef, useState, useEffect } from 'react'
import { Camera, CameraOff, Expand, Gamepad2, Link2, MonitorUp, Wifi, WifiOff } from 'lucide-react'
import { useLiveKit, type LiveFeed } from '../hooks/useLiveKit'
import { PokemonArtwork } from './PokemonArtwork'

type Member = { user_id: string; username: string; role: string; joined_at: string }
type Pokemon = { id: string; user_id: string | null; species_id: number | null; species_name: string | null; nickname: string | null; party_slot: number | null; status: 'alive' | 'dead' }

export function GameOverlay({ runId, runName, game, members, pokemon, userId, onManageTeam, onEncounters }: {
  runId: string
  runName: string
  game: string
  members: Member[]
  pokemon: Pokemon[]
  userId: string
  onManageTeam: () => void
  onEncounters: () => void
}) {
  const { feeds, status, error, connect, disconnect, startCamera, stopCamera, startScreenShare, stopScreenShare } = useLiveKit(runId)
  const [actionError, setActionError] = useState('')
  // The user's melonDS setup shows its screens side-by-side. Let them change
  // this before sharing if their emulator layout is different.
  const [screenLayout, setScreenLayout] = useState<'auto' | 'vertical' | 'horizontal'>('horizontal')
  const rootRef = useRef<HTMLElement>(null)
  const isConnected = status === 'connected'
  const ownFeeds = feeds.filter((feed) => feed.identity === userId)
  const ownCamera = ownFeeds.some((feed) => feed.name === 'camera')
  const ownScreen = ownFeeds.some((feed) => feed.name.startsWith('nds-source-'))

  async function toggleCamera() {
    setActionError('')
    if (ownCamera) await stopCamera()
    else await startCamera()
  }

  async function toggleScreen() {
    setActionError('')
    if (ownScreen) await stopScreenShare()
    else await startScreenShare(screenLayout)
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
          {!ownScreen && <select className="overlay-split-select" aria-label="Anordnung der NDS-Bildschirme" value={screenLayout} onChange={(event) => setScreenLayout(event.target.value as typeof screenLayout)}><option value="horizontal">DS-Bildschirme: Nebeneinander</option><option value="vertical">DS-Bildschirme: Übereinander</option><option value="auto">DS-Bildschirme: Automatisch</option></select>}
          <button className={`button ${ownScreen ? 'button-primary' : 'button-secondary'}`} type="button" onClick={() => void toggleScreen()}><MonitorUp size={15} />{ownScreen ? 'Bildschirm stoppen' : 'NDS-Bildschirm teilen'}</button>
          <button className={`button ${ownCamera ? 'button-primary' : 'button-secondary'}`} type="button" onClick={() => void toggleCamera()}>{ownCamera ? <CameraOff size={15} /> : <Camera size={15} />}{ownCamera ? 'Kamera stoppen' : 'Kamera starten'}</button>
          <button className="icon-button overlay-fullscreen" type="button" title="Vollbild" onClick={() => void toggleFullscreen()}><Expand size={16} /></button>
          <button className="button button-secondary" type="button" onClick={() => void disconnect()}>Trennen</button>
        </>}
      </div>
    </header>

    {(error || actionError) && <div className="notice error overlay-error" role="alert">{actionError || error}</div>}
    <div className="overlay-help"><MonitorUp size={14} /> Teile im Browser-Auswahldialog nur das melonDS-Fenster (nicht den gesamten Monitor), damit kein Overlay-Spiegel entsteht. Wähle die Anordnung deiner beiden DS-Bildschirme.</div>

    <div className="overlay-players">
      {members.map((member) => {
        const party = pokemon.filter((entry) => entry.user_id === member.user_id && entry.party_slot !== null)
          .sort((a, b) => (a.party_slot ?? 0) - (b.party_slot ?? 0))
        const playerFeeds = feeds.filter((feed) => feed.identity === member.user_id)
        return <OverlayPlayer key={member.user_id} member={member} party={party} feeds={playerFeeds} local={member.user_id === userId} />
      })}
    </div>

    <footer className="overlay-footer"><span>Pokémon-Teams live synchronisiert · Artwork: PokéAPI Official Artwork</span><div><button type="button" onClick={onManageTeam}>Teams verwalten</button><button type="button" onClick={onEncounters}>Begegnungen</button></div></footer>
  </section>
}

function OverlayPlayer({ member, party, feeds, local }: {
  member: Member
  party: Pokemon[]
  feeds: LiveFeed[]
  local: boolean
}) {
  const screenFeed = feeds.find((feed) => feed.name.startsWith('nds-source-'))
  const screenLayout = screenFeed?.name.endsWith('vertical') ? 'vertical' : 'horizontal'
  const cameraFeed = feeds.find((feed) => feed.name === 'camera')
  const partySlots = useMemo(() => Array.from({ length: 6 }, (_, index) => party.find((entry) => entry.party_slot === index + 1)), [party])

  return <article className="overlay-player">
    <header className="overlay-player-header"><div className="overlay-player-name"><span className="avatar">{member.username.slice(0, 1).toUpperCase()}</span><div><strong>{member.username}{local ? ' · DU' : ''}</strong><small>{party.length}/6 Pokémon im Team</small></div></div><div className="overlay-party" aria-label={`Team von ${member.username}`}>{partySlots.map((entry, index) => <PartySlot key={index} pokemon={entry} />)}</div></header>
    <div className="nds-main-screen"><FeedView feed={screenFeed} screenIndex={0} screenLayout={screenLayout} title="HAUPTBILDSCHIRM" empty="Warte auf den geteilten NDS-Bildschirm" /></div>
    <div className="nds-bottom-row"><div className="nds-lower-screen"><FeedView feed={screenFeed} screenIndex={1} screenLayout={screenLayout} title="UNTERER NDS-BILDSCHIRM" empty="Der zweite Bildschirm erscheint hier" /></div><div className="nds-camera"><FeedView feed={cameraFeed} title="KAMERA" empty="Kamera noch nicht gestartet" /></div></div>
  </article>
}

function PartySlot({ pokemon }: { pokemon?: Pokemon }) {
  if (!pokemon) return <span className="party-empty-slot"><i className="pokeball-icon" /></span>
  return <span className={`party-pokemon ${pokemon.status === 'dead' ? 'dead' : ''}`} title={`${pokemon.nickname || pokemon.species_name || 'Pokémon'}${pokemon.status === 'dead' ? ' · Besiegt' : ''}`}>
    <PokemonArtwork name={pokemon.species_name} pokedexId={pokemon.species_id} />
    <small>{pokemon.nickname || pokemon.species_name || `#${pokemon.species_id ?? ''}`}</small>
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
      let lastSize = ''
      const updateCrop = () => {
      if (disposed || !(element instanceof HTMLVideoElement) || screenIndex === undefined || !screenLayout) return
      const sourceWidth = element.videoWidth
      const sourceHeight = element.videoHeight
      const box = container.getBoundingClientRect()
      if (!sourceWidth || !sourceHeight || !box.width || !box.height) return
      const vertical = screenLayout === 'vertical'
      const combinedAspect = vertical ? 2 / 3 : 8 / 3
      const sourceAspect = sourceWidth / sourceHeight
      const regionWidth = sourceAspect > combinedAspect ? Math.floor(sourceHeight * combinedAspect) : sourceWidth
      const regionHeight = sourceAspect > combinedAspect ? sourceHeight : Math.floor(sourceWidth / combinedAspect)
      const regionX = Math.floor((sourceWidth - regionWidth) / 2)
      const regionY = Math.floor((sourceHeight - regionHeight) / 2)
      const cropWidth = vertical ? regionWidth : Math.floor(regionWidth / 2)
      const cropHeight = vertical ? Math.floor(regionHeight / 2) : regionHeight
      const cropX = vertical ? regionX : regionX + cropWidth * screenIndex
      const cropY = vertical ? regionY + cropHeight * screenIndex : regionY
      const scale = Math.max(box.width / cropWidth, box.height / cropHeight)
      element.style.width = `${sourceWidth * scale}px`
      element.style.height = `${sourceHeight * scale}px`
      element.style.left = `${-cropX * scale}px`
      element.style.top = `${-cropY * scale}px`
      element.style.maxWidth = 'none'
      element.style.maxHeight = 'none'
      element.style.objectFit = 'fill'
    }
    const resizeObserver = new ResizeObserver(updateCrop)
    resizeObserver.observe(container)
    element.addEventListener('loadedmetadata', updateCrop)
    element.addEventListener('resize', updateCrop)
    updateCrop()
      const resizeCheck = window.setInterval(() => {
        const nextSize = `${element instanceof HTMLVideoElement ? element.videoWidth : 0}x${element instanceof HTMLVideoElement ? element.videoHeight : 0}`
        if (nextSize !== lastSize) { lastSize = nextSize; updateCrop() }
      }, 500)
    return () => {
      disposed = true
        window.clearInterval(resizeCheck)
      resizeObserver.disconnect()
      element.removeEventListener('loadedmetadata', updateCrop)
      element.removeEventListener('resize', updateCrop)
      feed.track.detach(element)
      element.remove()
    }
  }, [feed.track, screenIndex, screenLayout])
  return <div className="feed-video-container" ref={containerRef} />
}

