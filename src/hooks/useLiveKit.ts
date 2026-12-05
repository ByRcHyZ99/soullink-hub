import { useCallback, useEffect, useRef, useState } from 'react'
import { Room, RoomEvent, Track, VideoPresets, type TrackPublication } from 'livekit-client'
import { requestLiveKitToken } from '../services/livekit'

export type LiveFeed = {
  identity: string
  name: string
  track: Track
  local: boolean
}

type ScreenCapture = {
  stream: MediaStream
  track: MediaStreamTrack
  publicationName: string
}

export function useLiveKit(runId: string) {
  const roomRef = useRef<Room | null>(null)
  const screenRef = useRef<ScreenCapture | null>(null)
  const [feeds, setFeeds] = useState<LiveFeed[]>([])
  const [status, setStatus] = useState<'idle' | 'connecting' | 'connected'>('idle')
  const [error, setError] = useState('')

  const upsertFeed = useCallback((identity: string, name: string, track: Track, local: boolean) => {
    setFeeds((current) => [
      ...current.filter((feed) => !(feed.identity === identity && feed.name === name)),
      { identity, name, track, local },
    ])
  }, [])

  const removeFeed = useCallback((identity: string, name: string) => {
    setFeeds((current) => current.filter((feed) => !(feed.identity === identity && feed.name === name)))
  }, [])

  const addPublication = useCallback((publication: TrackPublication, identity: string, local: boolean) => {
    if (publication.kind === Track.Kind.Video && publication.track) {
      upsertFeed(identity, publication.trackName, publication.track, local)
    }
  }, [upsertFeed])

  const connect = useCallback(async () => {
    if (roomRef.current) return
    setError('')
    setStatus('connecting')
    try {
      const credentials = await requestLiveKitToken(runId)
      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
      })
      room
        .on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
          if (track.kind === Track.Kind.Video) upsertFeed(participant.identity, publication.trackName, track, false)
        })
        .on(RoomEvent.TrackUnsubscribed, (_track, publication, participant) => removeFeed(participant.identity, publication.trackName))
        .on(RoomEvent.ParticipantDisconnected, (participant) => {
          setFeeds((current) => current.filter((feed) => feed.identity !== participant.identity))
        })
        .on(RoomEvent.LocalTrackPublished, (publication, participant) => addPublication(publication, participant.identity, true))
        .on(RoomEvent.LocalTrackUnpublished, (publication, participant) => removeFeed(participant.identity, publication.trackName))
        .on(RoomEvent.Disconnected, () => {
          roomRef.current = null
          setStatus('idle')
          setFeeds([])
        })
      await room.connect(credentials.url, credentials.token)
      roomRef.current = room
      for (const participant of room.remoteParticipants.values()) {
        for (const publication of participant.trackPublications.values()) {
          if (publication.isSubscribed) addPublication(publication, participant.identity, false)
        }
      }
      setStatus('connected')
    } catch (reason) {
      setStatus('idle')
      setError(reason instanceof Error ? reason.message : 'Live-Verbindung konnte nicht hergestellt werden.')
    }
  }, [addPublication, removeFeed, runId, upsertFeed])

  const startCamera = useCallback(async () => {
    const room = roomRef.current
    if (!room) {
      setError('Verbinde zuerst den Overlay-Raum.')
      return
    }
    setError('')
    try {
      await room.localParticipant.setCameraEnabled(true, { resolution: VideoPresets.h360.resolution }, {
        name: 'camera',
        source: Track.Source.Camera,
        // Avoid generating camera simulcast and compatibility backup layers;
        // every participant displays this camera at a small overlay size.
        simulcast: false,
        backupCodec: false,
      })
      const publication = room.localParticipant.getTrackPublication(Track.Source.Camera)
      if (publication) addPublication(publication, room.localParticipant.identity, true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Kamera konnte nicht gestartet werden.')
    }
  }, [addPublication])

  const stopCamera = useCallback(async () => {
    const room = roomRef.current
    if (!room) return
    await room.localParticipant.setCameraEnabled(false)
    removeFeed(room.localParticipant.identity, 'camera')
  }, [removeFeed])

  const stopScreenShare = useCallback(async () => {
    const capture = screenRef.current
    const room = roomRef.current
    if (!capture) return
    screenRef.current = null
    if (room) {
      await room.localParticipant.unpublishTrack(capture.track)
      removeFeed(room.localParticipant.identity, capture.publicationName)
    }
    capture.stream.getTracks().forEach((track) => track.stop())
  }, [removeFeed])

  const startScreenShare = useCallback(async (split: 'auto' | 'vertical' | 'horizontal' = 'auto') => {
    const room = roomRef.current
    if (!room) {
      setError('Verbinde zuerst den Overlay-Raum.')
      return
    }
    if (screenRef.current) return
    setError('')
    try {
      const captureOptions = {
        // Ask the browser for the emulator's full 60 Hz cadence. The browser
        // may deliver fewer frames when the source/device cannot sustain it.
        video: { frameRate: { ideal: 60, max: 60 } },
        audio: false,
        // Chromium: keep the current browser/desktop out of the picker where
        // possible, preventing the LiveKit preview from feeding back into itself.
        selfBrowserSurface: 'exclude',
        monitorTypeSurfaces: 'exclude',
        preferCurrentTab: false,
      } as DisplayMediaStreamOptions & {
        selfBrowserSurface: 'exclude'
        monitorTypeSurfaces: 'exclude'
        preferCurrentTab: false
      }
      const stream = await navigator.mediaDevices.getDisplayMedia(captureOptions)
      const track = stream.getVideoTracks()[0]
      if (!track) throw new Error('Der Browser hat keinen Video-Track für die Bildschirmfreigabe geliefert.')
      track.contentHint = 'motion'
      const sourceSettings = track.getSettings()
      const actualLayout = split === 'auto'
        ? (sourceSettings.height && sourceSettings.width && sourceSettings.height > sourceSettings.width ? 'vertical' : 'horizontal')
        : split
      const publicationName = `nds-source-${actualLayout}`
      screenRef.current = { stream, track, publicationName }
      const publication = await room.localParticipant.publishTrack(track, {
        name: publicationName,
        source: Track.Source.ScreenShare,
        // LiveKit's screen-share default is 15 fps and enables extra
        // simulcast/backup encoders. One 60 fps VP8 stream is enough for the
        // small SoulLink rooms and leaves more CPU/GPU for melonDS.
        videoCodec: 'vp8',
        backupCodec: false,
        simulcast: false,
        screenShareEncoding: { maxBitrate: 6_000_000, maxFramerate: 60 },
      })
      track.addEventListener('ended', () => { void stopScreenShare() }, { once: true })
      if (publication.track) upsertFeed(room.localParticipant.identity, publicationName, publication.track, true)
    } catch (reason) {
      await stopScreenShare()
      setError(reason instanceof Error ? reason.message : 'Bildschirmfreigabe konnte nicht gestartet werden.')
    }
  }, [stopScreenShare, upsertFeed])

  const disconnect = useCallback(async () => {
    await stopScreenShare()
    await stopCamera()
    roomRef.current?.disconnect()
    roomRef.current = null
    setFeeds([])
    setStatus('idle')
  }, [stopCamera, stopScreenShare])

  useEffect(() => () => {
    void stopScreenShare()
    void stopCamera()
    roomRef.current?.disconnect()
  }, [stopCamera, stopScreenShare])

  return { feeds, status, error, connect, disconnect, startCamera, stopCamera, startScreenShare, stopScreenShare }
}

