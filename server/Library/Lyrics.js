const axios = require('axios')

const API_URL = 'https://lrclib.net/api'
const MAX_RESULTS = 20

const normalize = (str = '') => str
  .normalize('NFKD')
  .replace(/[\u0300-\u036f'’‘`]/g, '')
  .toLowerCase()
  .replace(/&/g, ' and ')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim()

const songKey = (artist, title) => normalize(artist) + '|' + normalize(title)

const toSong = track => ({
  id: track.id,
  title: track.trackName,
  artist: { name: track.artistName },
  lyrics: track.plainLyrics,
})

class Lyrics {
  static async _get (path, params) {
    const res = await axios.get(API_URL + path, {
      params,
      timeout: 20000,
      headers: { 'User-Agent': 'karaoke-forever' },
    })

    return res.data
  }

  /**
   * Get one song by its LRCLIB id
   */
  static async get (id) {
    return toSong(await Lyrics._get('/get/' + encodeURIComponent(id)))
  }

  /**
   * Search for songs with lyrics. LRCLIB has many entries per song, so these are
   * collapsed to the one closest to the given duration (in seconds). If a song matches
   * the artist and title exactly, it's the only one returned.
   */
  static async search ({ artist, title, duration }) {
    let tracks = []

    if (artist && title) {
      tracks = await Lyrics._get('/search', { artist_name: artist, track_name: title })
    }

    if (!tracks.some(track => track.plainLyrics)) {
      const q = [artist, title].filter(Boolean).join(' ')
      tracks = q ? await Lyrics._get('/search', { q }) : []
    }

    const distance = track => duration ? Math.abs(track.duration - duration) : 0
    const songs = new Map()

    tracks.filter(track => track.plainLyrics).forEach(track => {
      const key = songKey(track.artistName, track.trackName)

      if (!songs.has(key) || distance(track) < distance(songs.get(key))) {
        songs.set(key, track)
      }
    })

    const exact = songs.get(songKey(artist, title))
    return (exact ? [exact] : [...songs.values()].slice(0, MAX_RESULTS)).map(toSong)
  }
}

module.exports = Lyrics
