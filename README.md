# playlistport

Move your playlists from one music service to another without leaving the browser.

Pick where the playlists are coming from and where they should go, log in, tick
the ones you want, and it rebuilds them on the other side. Right now it handles
Spotify, YouTube Music and Tidal, plus Jellyfin and Plex if you self-host.

## Running it

    make run

Then open http://127.0.0.1:8888. Make sure it's 127.0.0.1 and not localhost, or
the Spotify login redirect won't line up.

If you have node it'll use that, since the Plex login needs the little proxy in
server.js. No node and it just serves the files with python instead.

## Setup

A few of these want some config first:

- Spotify: add http://127.0.0.1:8888/ as a redirect URI on your app. It's PKCE,
  so there's no client secret sitting in the code.
- YouTube Music: a Google OAuth client with http://127.0.0.1:8888 as an allowed
  origin, plus a YouTube Data API key.
- Tidal: drop your client id into tidalClientId in index.js.
- Jellyfin: just type in your server address and log in when you pick it.
- Plex: nothing to do, it signs in through the proxy.

## Notes

It matches songs by ISRC when a service hands one over and falls back to a plain
search when it doesn't, so every now and then a track won't come across.

Migrating to YouTube Music leans on the YouTube Data API, which only allows
around 100 song searches a day on the default quota. Bigger runs will stop once
that runs out, so spread large libraries over a few days or raise the quota in
the Google Cloud console.
