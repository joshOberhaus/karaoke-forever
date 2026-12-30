const db = require('../lib/Database').db
const sql = require('sqlate')
const KoaRouter = require('koa-router')
const router = KoaRouter({ prefix: '/api' })
const Media = require('../Media')
const Prefs = require('../Prefs')
const DateTime = require('../lib/DateTime')
const youtubesearchapi = require("youtube-search-api");
const getArtistTitle = require('get-artist-title')
const Lyrics = require('./Lyrics')
const log = require('../lib/Log').getLogger(`server[${process.pid}]`)

// lists underlying media for a given song
router.get('/song/:songId', async (ctx, next) => {
  // must be admin
  if (!ctx.user.isAdmin) {
    ctx.throw(401)
  }

  const songId = parseInt(ctx.params.songId, 10)

  if (Number.isNaN(songId)) {
    ctx.throw(401, 'Invalid songId')
  }

  const res = await Media.search({ songId })

  if (!res.result.length) {
    ctx.throw(404)
  }

  ctx.body = res
})

// searches YouTube for videos
router.post('/youtubesearch', async (ctx, next) => {
  const prefs = await Prefs.get()

  const containsKaraoke = ctx.request.body.toLowerCase().includes('karaoke')
  const queries = []

  // add the query as-is...
  if (prefs.isKaraokeGeneratorEnabled || containsKaraoke) {
    queries.push(ctx.request.body)
  }

  // add a query with "karaoke" added...
  if (!containsKaraoke) {
    queries.push(ctx.request.body + ' karaoke')
  }

  // add a query with "karaoke" removed...
  if (prefs.isKaraokeGeneratorEnabled && containsKaraoke) {
    queries.push(ctx.request.body.replace(/karaoke/gi, ''))
  }

  const queryPromises = queries.map(query => {
    return youtubesearchapi.GetListByKeyword(query, false, 20, [{ type: "video" }])
    .then(result => {
      // Add the original query to the result object
      result.originalQuery = query;

      //go through every item...
      result.items.forEach(item => {
        //find the best thumbnail in the thumbnail property...
        item.bestThumbnail = item.thumbnail.thumbnails.reduce((best, current) => {
          return (current.width > best.width) ? current : best;
        }, { width: 0 });

        item.duration = item.length.simpleText;
        item.url = `https://www.youtube.com/watch?v=${item.id}`;
      });
      return result;
    });
  });

  const searchResults = await Promise.all(queryPromises)

  // get videos queued in this room so we can determine which videos are queued...
  const query = sql`
    SELECT youtubeVideoId
    FROM queue
    WHERE youtubeVideoId IS NOT NULL AND roomId = ${ctx.user.roomId}
  `
  const rows = await db.all(String(query), query.parameters)
  const queuedVideoIds = rows.map(row => row.youtubeVideoId)

  const cleanResults = searchResults.map(searchResult => {
    return searchResult.items.filter((video) => {
      const karaokeSearched = searchResult.originalQuery.toLowerCase().includes('karaoke')
      const karaokeFound = video.title.toLowerCase().includes('karaoke')
      return (video.channelTitle && !video.isLive && video.bestThumbnail && DateTime.durationToSeconds(video.duration) < 600 && karaokeSearched === karaokeFound)
    }).map((video) => {
      return {
        id: video.id,
        url: video.url,
        title: video.title,
        duration: video.duration,
        thumbnail: video.bestThumbnail.url,
        channel: video.channelTitle,
        karaoke: video.title.toLowerCase().includes('karaoke'),
        queued: queuedVideoIds.includes(video.id),
      }
    })
  })

  // combine results from the queries together into one mixed set...
  const totalReturnItemsCount = 20
  const itemsFromEach = Math.ceil(totalReturnItemsCount / queries.length)
  const returnResults = []
  for (let x = 0; x < itemsFromEach; x++) {
    cleanResults.forEach(results => {
      if (results.length > x) {
        returnResults.push(results[x])
      }
    })
  }

  // remove duplicate videos and return...
  const existingIds = []
  ctx.body = returnResults.filter(video => {
    if (!existingIds.includes(video.id)) {
      existingIds.push(video.id)
      return true
    }
    return false
  })
})

// identifies song details for a YouTube video
router.post('/youtubeidentify', async (ctx, next) => {
  // in case they weren't supplied, try to extract and cleanup the artist and title from the YouTube video title
  let [artist, title] = getArtistTitle(ctx.request.body.video.title, {
    defaultArtist: ctx.request.body.video.channel
  })

  // but overwrite what we just did with any supplied artist or title
  if (ctx.request.body.artist !== undefined) artist = ctx.request.body.artist
  if (ctx.request.body.title !== undefined) title = ctx.request.body.title

  ctx.body = {
    artist: artist,
    title: title,
    songs: [],
    lyrics: ''
  }

  // if this is a pre-made karaoke video, we're done...
  if (ctx.request.body.video.karaoke) {
    return
  }

  let songs

  try {
    songs = ctx.request.body.songID
      ? [await Lyrics.get(ctx.request.body.songID)]
      : await Lyrics.search({
        artist,
        title,
        duration: DateTime.durationToSeconds(ctx.request.body.video.duration),
      })
  } catch (err) {
    log.error('Lyrics lookup failed for "%s - %s": %s', artist, title, err.message)
    ctx.body.error = `Lyrics lookup failed (LRCLIB: ${err.message})`
    return
  }

  ctx.body.songs = songs

  // if only one song was found (or a songID was provided), use it immediately...
  if (songs.length === 1) {
    ctx.body.artist = songs[0].artist.name
    ctx.body.title = songs[0].title
    ctx.body.lyrics = songs[0].lyrics
  }
})

module.exports = router
