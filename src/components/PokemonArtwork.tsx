import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { lookupPokemon, officialArtworkUrl } from '../services/pokeapi'

export function PokemonArtwork({ name, pokedexId, className = '' }: {
  name: string | null
  pokedexId?: number | null
  className?: string
}) {
  const [resolved, setResolved] = useState<{ key: string; url: string } | null>(null)
  const [failedUrl, setFailedUrl] = useState('')
  const image = pokedexId
    ? officialArtworkUrl(pokedexId)
    : resolved && resolved.key === name?.toLowerCase() ? resolved.url : ''

  useEffect(() => {
    let active = true
    if (!name || pokedexId) return () => { active = false }
    void lookupPokemon(name).then((pokemon) => {
      if (active && pokemon) setResolved({ key: name.toLowerCase(), url: pokemon.artwork })
    })
    return () => { active = false }
  }, [name, pokedexId])

  if (!image || failedUrl === image) return <span className={`pokemon-art-fallback ${className}`} aria-label={name || 'Pokémon'}><Sparkles size={20} /></span>
  return <img className={`pokemon-art ${className}`} src={image} alt={name || 'Pokémon'} loading="lazy" onError={() => setFailedUrl(image)} />
}

