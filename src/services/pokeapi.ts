export type PokemonLookup = {
  id: number
  name: string
  artwork: string
}

const API = 'https://pokeapi.co/api/v2'
const cache = new Map<string, PokemonLookup | null>()

function slugify(name: string) {
  return name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-|-$/g, '')
}

export async function lookupPokemon(query: string): Promise<PokemonLookup | null> {
  const key = query.trim().toLowerCase()
  if (!key) return null
  if (cache.has(key)) return cache.get(key) ?? null
  if (/^\d+$/.test(key) && Number(key) > 0) {
    const result = {
      id: Number(key),
      name: `pokemon-${key}`,
      artwork: `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${key}.png`,
    }
    cache.set(key, result)
    return result
  }

  try {
    const response = await fetch(`${API}/pokemon/${encodeURIComponent(slugify(key))}`)
    if (!response.ok) {
      cache.set(key, null)
      return null
    }
    const pokemon = await response.json() as {
      id: number
      name: string
      sprites?: { other?: { 'official-artwork'?: { front_default?: string | null } } }
    }
    const result = {
      id: pokemon.id,
      name: pokemon.name,
      artwork: pokemon.sprites?.other?.['official-artwork']?.front_default
        || `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pokemon.id}.png`,
    }
    cache.set(key, result)
    cache.set(String(result.id), result)
    cache.set(result.name, result)
    return result
  } catch {
    return null
  }
}

export function officialArtworkUrl(pokedexId: number) {
  return `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/other/official-artwork/${pokedexId}.png`
}

