const API = 'https://pokeapi.co/api/v2'

const supportedVersions = [
  'red', 'blue', 'yellow', 'gold', 'silver', 'crystal', 'ruby', 'sapphire', 'emerald',
  'firered', 'leafgreen', 'diamond', 'pearl', 'platinum', 'heartgold', 'soulsilver',
  'black', 'white', 'black-2', 'white-2', 'x', 'y', 'omega-ruby', 'alpha-sapphire',
  'sun', 'moon', 'ultra-sun', 'ultra-moon', 'lets-go-pikachu', 'lets-go-eevee',
  'sword', 'shield', 'brilliant-diamond', 'shining-pearl', 'legends-arceus',
  'scarlet', 'violet', 'legends-za',
]

const aliases: Record<string, string> = {
  'red': 'red', 'blue': 'blue', 'yellow': 'yellow', 'gold': 'gold', 'silver': 'silver', 'crystal': 'crystal',
  'ruby': 'ruby', 'sapphire': 'sapphire', 'emerald': 'emerald', 'firered': 'firered', 'fire red': 'firered',
  'leafgreen': 'leafgreen', 'leaf green': 'leafgreen', 'diamond': 'diamond', 'pearl': 'pearl', 'platinum': 'platinum',
  'heartgold': 'heartgold', 'heart gold': 'heartgold', 'soulsilver': 'soulsilver', 'soul silver': 'soulsilver',
  'black 2': 'black-2', 'black2': 'black-2', 'white 2': 'white-2', 'white2': 'white-2', 'black': 'black', 'white': 'white',
  'omega ruby': 'omega-ruby', 'alpha sapphire': 'alpha-sapphire', 'ultra sun': 'ultra-sun', 'ultra moon': 'ultra-moon',
  'lets go pikachu': 'lets-go-pikachu', "let's go pikachu": 'lets-go-pikachu', 'lets go eevee': 'lets-go-eevee',
  'brilliant diamond': 'brilliant-diamond', 'shining pearl': 'shining-pearl', 'legends arceus': 'legends-arceus',
  'pokemon legends za': 'legends-za', 'legends za': 'legends-za', 'scarlet': 'scarlet', 'violet': 'violet',
  'sword': 'sword', 'shield': 'shield', 'sun': 'sun', 'moon': 'moon', 'x': 'x', 'y': 'y',
}

const listCache = new Map<string, Promise<ApiNamed[]>>()
const areaCache = new Map<string, Promise<LocationArea | null>>()
const locationCache = new Map<string, Promise<Location | null>>()

type ApiNamed = { name: string; url: string }
type LocationArea = { name: string; location: ApiNamed; pokemon_encounters: Array<{ version_details: Array<{ version: ApiNamed }> }> }
type Location = { name: string; region: ApiNamed | null }

export type GameLocationSuggestion = { id: string; label: string }

function versionForGame(game: string) {
  const clean = game.toLowerCase().replace(/^pok[eé]mon\s*/, '').replace(/[()]/g, '').trim()
  const entries = Object.entries(aliases)
  const alias = entries.find(([name]) => clean === name)
    ?? entries.filter(([name]) => name.length > 2 && clean.includes(name)).sort((a, b) => b[0].length - a[0].length)[0]
  return alias?.[1] ?? supportedVersions.find((version) => clean.includes(version.replaceAll('-', ' ')) || clean.includes(version.replaceAll('-', '')))
}

function humanize(value: string) {
  return value.split('-').filter(Boolean).map((part) => part.length <= 2 ? part.toUpperCase() : part[0].toUpperCase() + part.slice(1)).join(' ')
}

async function getJson<T>(url: string): Promise<T | null> {
  try {
    const response = await fetch(url)
    if (!response.ok) return null
    return await response.json() as T
  } catch { return null }
}

function loadAreas() {
  const key = 'all'
  if (!listCache.has(key)) listCache.set(key, getJson<{ results: ApiNamed[] }>(`${API}/location-area?limit=2000`).then((data) => data?.results ?? []))
  return listCache.get(key)!
}

function getArea(url: string) {
  if (!areaCache.has(url)) areaCache.set(url, getJson<LocationArea>(url))
  return areaCache.get(url)!
}

function getLocation(url: string) {
  if (!locationCache.has(url)) locationCache.set(url, getJson<Location>(url))
  return locationCache.get(url)!
}

/** Search exact PokeAPI encounter areas, filtered to the selected game version. */
export async function searchGameLocations(game: string, query: string, signal?: AbortSignal): Promise<GameLocationSuggestion[]> {
  const version = versionForGame(game)
  const term = query.trim().toLowerCase().replaceAll(' ', '-')
  if (!version || term.length < 2) return []
  const allAreas = await loadAreas()
  if (signal?.aborted) return []
  const candidates = allAreas.filter((area) => area.name.includes(term) || area.name.replace(/-area-\d+$/, '').includes(term)).slice(0, 60)
  const results: GameLocationSuggestion[] = []
  for (let index = 0; index < candidates.length && results.length < 10; index += 8) {
    const batch = await Promise.all(candidates.slice(index, index + 8).map(async (item) => {
      const area = await getArea(item.url)
      if (!area || !area.pokemon_encounters.some((pokemon) => pokemon.version_details.some((entry) => entry.version.name === version))) return null
      const location = await getLocation(area.location.url)
      if (!location) return null
      const locationLabel = humanize(location.name)
      const areaLabel = area.name.replace(`${location.name}-`, '').replace(/-area-\d+$/, '').replaceAll('-', ' ')
      const detail = areaLabel && areaLabel !== 'area' && !/^area \d+$/.test(areaLabel) ? ` · ${humanize(areaLabel)}` : ''
      return { id: `${version}:${area.name}`, label: `${locationLabel}${detail}` }
    }))
    if (signal?.aborted) return []
    for (const result of batch) if (result && !results.some((existing) => existing.label === result.label)) results.push(result)
  }
  return results
}

export function isSupportedGame(game: string) { return Boolean(versionForGame(game)) }
