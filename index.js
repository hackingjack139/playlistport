const sourceSelect = document.querySelector("#source-provider");
const destSelect = document.querySelector("#dest-provider");
const loadButton = document.querySelector("#load-button");
const ownedFilterEl = document.querySelector("#owned-filter");
const ownedOnlyCheckbox = document.querySelector("#owned-only");
const playlistListEl = document.querySelector("#playlist-list");
const migrateButton = document.querySelector("#migrate-button");
const migrateStatus = document.querySelector("#migrate-status");
const resultsEl = document.querySelector("#results");

let spotifyToken = "";
let tidalToken = "";
let jellyfinServer = "";
let jellyfinToken = "";
let jellyfinUserId = "";
let plexToken = "";
let plexServer = "";
let loadedPlaylists = [];
let playlistData = {};
let sourceId = sourceSelect.value;
let destId = destSelect.value;

const clientDeviceId = randomString(16);
const proxyBase = "/api/proxy?url=";

const spotifyClientId = "5face390f7834f58a1a53d9fc62bff3e";
const youtubeAPIKEY = "AIzaSyDR0P72dli7q3rL_womJ2-v9XmiYB7tYQU";
const googleClientId =
  "884856176643-n26ef0ohcm9tl1qufa625m2a8khbju89.apps.googleusercontent.com";
const appleDeveloperToken = "";
const spotifyScopes =
  "playlist-read-private playlist-modify-public playlist-modify-private";

const tidalClientId = "";
const tidalScopes = "playlists.read playlists.write collection.read user.read";
const tidalCountryCode = "US";

const localRedirectUri = "http://127.0.0.1:8888/";
const redirectUri =
  location.hostname === "127.0.0.1"
    ? localRedirectUri
    : location.origin + location.pathname;

gapi.load("client:auth2", function () {
  gapi.auth2.init({ client_id: googleClientId, plugin_name: "chat" });
});

function connectYouTube() {
  return gapi.auth2
    .getAuthInstance()
    .signIn({ scope: "https://www.googleapis.com/auth/youtube.force-ssl" })
    .then(function () {
      gapi.client.setApiKey(youtubeAPIKEY);
      return gapi.client.load(
        "https://www.googleapis.com/discovery/v1/apis/youtube/v3/rest"
      );
    });
}

function randomString(length) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ("0" + b.toString(16)).slice(-2)).join("");
}

async function codeChallenge(verifier) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier)
  );
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

const oauthConfig = {
  spotify: {
    authorizeUrl: "https://accounts.spotify.com/authorize",
    tokenUrl: "https://accounts.spotify.com/api/token",
    clientId: spotifyClientId,
    scope: spotifyScopes,
    setToken: (token) => {
      spotifyToken = token;
    },
  },
  tidal: {
    authorizeUrl: "https://login.tidal.com/authorize",
    tokenUrl: "https://auth.tidal.com/v1/oauth2/token",
    clientId: tidalClientId,
    scope: tidalScopes,
    setToken: (token) => {
      tidalToken = token;
    },
  },
};

const oauthState = {
  spotify: { refresh: "", expiresAt: 0 },
  tidal: { refresh: "", expiresAt: 0 },
};

async function startOAuth(provider) {
  const config = oauthConfig[provider];
  const verifier = randomString(64);
  localStorage.setItem("pkce_verifier", verifier);
  localStorage.setItem("pkce_provider", provider);
  const params = new URLSearchParams({
    client_id: config.clientId,
    response_type: "code",
    redirect_uri: redirectUri,
    code_challenge_method: "S256",
    code_challenge: await codeChallenge(verifier),
    scope: config.scope,
  });
  location.href = config.authorizeUrl + "?" + params;
}

async function finishOAuth(provider, code) {
  const config = oauthConfig[provider];
  const verifier = localStorage.getItem("pkce_verifier");
  const response = await fetch(config.tokenUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams({
      client_id: config.clientId,
      grant_type: "authorization_code",
      code: code,
      redirect_uri: redirectUri,
      code_verifier: verifier,
    }),
  });
  const json = await response.json();
  config.setToken(String(json.access_token || ""));
  const state = oauthState[provider];
  if (state) {
    state.refresh = json.refresh_token || state.refresh;
    state.expiresAt = Date.now() + (json.expires_in || 3600) * 1000 - 60000;
  }
  localStorage.removeItem("pkce_verifier");
  localStorage.removeItem("pkce_provider");
}

async function refreshOAuth(provider) {
  const config = oauthConfig[provider];
  const state = oauthState[provider];
  if (!state || !state.refresh) {
    return false;
  }
  const response = await fetch(config.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: config.clientId,
      grant_type: "refresh_token",
      refresh_token: state.refresh,
    }),
  });
  const json = await response.json();
  if (!json.access_token) {
    return false;
  }
  config.setToken(String(json.access_token));
  if (json.refresh_token) {
    state.refresh = json.refresh_token;
  }
  state.expiresAt = Date.now() + (json.expires_in || 3600) * 1000 - 60000;
  return true;
}

async function ensureAuth(provider, token) {
  if (!token) {
    return false;
  }
  const state = oauthState[provider];
  if (state && Date.now() >= state.expiresAt) {
    const refreshed = await refreshOAuth(provider);
    if (!refreshed) {
      oauthConfig[provider].setToken("");
      return false;
    }
  }
  return true;
}

function spotifyHeaders(jsonBody) {
  const headers = { Authorization: "Bearer " + spotifyToken };
  if (jsonBody) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

async function listSpotifyPlaylists() {
  const me = await (
    await fetch("https://api.spotify.com/v1/me", { headers: spotifyHeaders() })
  ).json();
  const items = [];
  let url = "https://api.spotify.com/v1/me/playlists?limit=50";
  while (url) {
    const json = await (await fetch(url, { headers: spotifyHeaders() })).json();
    items.push(...json.items);
    url = json.next;
  }
  return items.map((playlist) => ({
    id: playlist.id,
    name: playlist.name,
    image: playlist.images && playlist.images[0] ? playlist.images[0].url : "",
    count: playlist.tracks ? playlist.tracks.total : 0,
    owned: playlist.owner && playlist.owner.id === me.id,
    owner: playlist.owner ? playlist.owner.display_name : "",
  }));
}

async function readSpotifyTracks(id) {
  const items = [];
  let url = "https://api.spotify.com/v1/playlists/" + id + "/tracks?limit=100";
  while (url) {
    const json = await (await fetch(url, { headers: spotifyHeaders() })).json();
    items.push(...json.items);
    url = json.next;
  }
  return items
    .filter((item) => item.track)
    .map((item) => ({
      title: item.track.name,
      artist: item.track.artists[0].name,
      album: item.track.album.name,
      isrc: item.track.external_ids ? item.track.external_ids.isrc || "" : "",
    }));
}

function trackLabel(track) {
  return track.artist ? track.title + " by " + track.artist : track.title;
}

async function createSpotifyPlaylist(name, description, tracks) {
  const me = await (
    await fetch("https://api.spotify.com/v1/me", { headers: spotifyHeaders() })
  ).json();
  const created = await (
    await fetch("https://api.spotify.com/v1/users/" + me.id + "/playlists", {
      method: "POST",
      headers: spotifyHeaders(true),
      body: JSON.stringify({
        name: name,
        description: description,
        public: false,
      }),
    })
  ).json();
  const uris = [];
  const unmatched = [];
  for (const track of tracks) {
    const query = track.isrc
      ? "isrc:" + track.isrc
      : track.title + " " + track.artist;
    const search = await (
      await fetch(
        "https://api.spotify.com/v1/search?type=track&limit=1&q=" +
          encodeURIComponent(query),
        { headers: spotifyHeaders() }
      )
    ).json();
    const uri =
      search.tracks && search.tracks.items[0] ? search.tracks.items[0].uri : "";
    if (uri) {
      uris.push(uri);
    } else {
      unmatched.push(trackLabel(track));
    }
  }
  for (let i = 0; i < uris.length; i += 100) {
    await fetch(
      "https://api.spotify.com/v1/playlists/" + created.id + "/tracks",
      {
        method: "POST",
        headers: spotifyHeaders(true),
        body: JSON.stringify({ uris: uris.slice(i, i + 100) }),
      }
    );
  }
  return {
    url: created.external_urls.spotify,
    matched: uris.length,
    total: tracks.length,
    unmatched: unmatched,
  };
}

async function listYouTubePlaylists() {
  const items = [];
  let pageToken = "";
  do {
    const response = await gapi.client.youtube.playlists.list({
      part: ["snippet", "contentDetails"],
      mine: true,
      maxResults: 50,
      pageToken: pageToken || undefined,
    });
    response.result.items.forEach((playlist) => {
      items.push({
        id: playlist.id,
        name: playlist.snippet.title,
        image:
          playlist.snippet.thumbnails && playlist.snippet.thumbnails.default
            ? playlist.snippet.thumbnails.default.url
            : "",
        count: playlist.contentDetails ? playlist.contentDetails.itemCount : 0,
        owned: true,
        owner: "",
      });
    });
    pageToken = response.result.nextPageToken || "";
  } while (pageToken);
  return items;
}

async function readYouTubeTracks(id) {
  const tracks = [];
  let pageToken = "";
  do {
    const response = await gapi.client.youtube.playlistItems.list({
      part: ["snippet"],
      maxResults: 50,
      playlistId: id,
      pageToken: pageToken || undefined,
    });
    response.result.items.forEach((item) => {
      const snippet = item.snippet;
      tracks.push({
        title: snippet.title,
        artist: (snippet.videoOwnerChannelTitle || "").replace(/ - Topic$/, ""),
        album: "",
        isrc: "",
      });
    });
    pageToken = response.result.nextPageToken || "";
  } while (pageToken);
  return tracks;
}

function isQuotaError(err) {
  const errors =
    err && err.result && err.result.error && err.result.error.errors;
  return (
    Array.isArray(errors) && errors.some((e) => e.reason === "quotaExceeded")
  );
}

async function createYouTubePlaylist(name, description, tracks) {
  const response = await gapi.client.youtube.playlists.insert({
    part: ["snippet", "status"],
    resource: {
      snippet: { title: name, description: description, defaultLanguage: "en" },
      status: { privacyStatus: "private" },
    },
  });
  const playlistId = response.result.id;
  let matched = 0;
  const unmatched = [];
  for (const track of tracks) {
    const query = track.title + " " + track.artist;
    let search;
    try {
      search = await gapi.client.youtube.search.list({
        part: ["snippet"],
        maxResults: 1,
        q: query,
      });
    } catch (err) {
      if (isQuotaError(err)) {
        throw new Error("YouTube daily quota reached, try again tomorrow");
      }
      throw err;
    }
    const videoId = search.result.items[0]?.id?.videoId;
    if (!videoId) {
      unmatched.push(trackLabel(track));
      continue;
    }
    await gapi.client.youtube.playlistItems.insert({
      part: "snippet",
      resource: {
        snippet: {
          playlistId: String(playlistId),
          resourceId: { kind: "youtube#video", videoId: String(videoId) },
        },
      },
    });
    matched++;
  }
  return {
    url: "https://www.youtube.com/playlist?list=" + playlistId,
    matched: matched,
    total: tracks.length,
    unmatched: unmatched,
  };
}

function tidalHeaders(jsonBody) {
  const headers = {
    Authorization: "Bearer " + tidalToken,
    Accept: "application/vnd.api+json",
  };
  if (jsonBody) {
    headers["Content-Type"] = "application/vnd.api+json";
  }
  return headers;
}

const tidalBase = "https://openapi.tidal.com/v2";

async function tidalGet(path) {
  const sep = path.includes("?") ? "&" : "?";
  const response = await fetch(
    tidalBase + path + sep + "countryCode=" + tidalCountryCode,
    { headers: tidalHeaders() }
  );
  return response.json();
}

async function listTidalPlaylists() {
  const playlists = [];
  let path = "/userCollectionPlaylists/me/relationships/items?include=items";
  while (path) {
    const json = await tidalGet(path);
    const included = json.included || [];
    included
      .filter((item) => item.type === "playlists")
      .forEach((item) => {
        const attributes = item.attributes || {};
        playlists.push({
          id: item.id,
          name: attributes.name || "Untitled",
          image: "",
          count: attributes.numberOfItems || 0,
          owned: true,
          owner: "",
        });
      });
    path = json.links && json.links.next ? json.links.next : "";
  }
  return playlists;
}

async function readTidalTracks(id) {
  const tracks = [];
  let path = "/playlists/" + id + "/relationships/items?include=items.artists";
  while (path) {
    const json = await tidalGet(path);
    const included = json.included || [];
    const artistsById = {};
    included
      .filter((item) => item.type === "artists")
      .forEach((item) => {
        artistsById[item.id] = (item.attributes || {}).name || "";
      });
    included
      .filter((item) => item.type === "tracks")
      .forEach((item) => {
        const attributes = item.attributes || {};
        const rel =
          item.relationships &&
          item.relationships.artists &&
          item.relationships.artists.data;
        const artist = rel && rel[0] ? artistsById[rel[0].id] || "" : "";
        tracks.push({
          title: attributes.title || "",
          artist: artist,
          album: "",
          isrc: attributes.isrc || "",
        });
      });
    path = json.links && json.links.next ? json.links.next : "";
  }
  return tracks;
}

async function findTidalTrackId(track) {
  if (track.isrc) {
    const byIsrc = await tidalGet(
      "/tracks?filter%5Bisrc%5D=" + encodeURIComponent(track.isrc)
    );
    if (byIsrc.data && byIsrc.data[0]) {
      return byIsrc.data[0].id;
    }
  }
  const query = encodeURIComponent(track.title + " " + track.artist);
  const search = await tidalGet(
    "/searchResults/" + query + "/relationships/tracks?include=tracks"
  );
  if (search.data && search.data[0]) {
    return search.data[0].id;
  }
  return "";
}

async function createTidalPlaylist(name, description, tracks) {
  const created = await (
    await fetch(tidalBase + "/playlists?countryCode=" + tidalCountryCode, {
      method: "POST",
      headers: tidalHeaders(true),
      body: JSON.stringify({
        data: {
          type: "playlists",
          attributes: {
            name: name,
            description: description || "",
            accessType: "UNLISTED",
          },
        },
      }),
    })
  ).json();
  const playlistId = created.data.id;
  const ids = [];
  const unmatched = [];
  for (const track of tracks) {
    const trackId = await findTidalTrackId(track);
    if (trackId) {
      ids.push(trackId);
    } else {
      unmatched.push(trackLabel(track));
    }
  }
  for (let i = 0; i < ids.length; i += 20) {
    await fetch(
      tidalBase +
        "/playlists/" +
        playlistId +
        "/relationships/items?countryCode=" +
        tidalCountryCode,
      {
        method: "POST",
        headers: tidalHeaders(true),
        body: JSON.stringify({
          data: ids.slice(i, i + 20).map((trackId) => ({
            type: "tracks",
            id: trackId,
          })),
        }),
      }
    );
  }
  return {
    url: "https://tidal.com/playlist/" + playlistId,
    matched: ids.length,
    total: tracks.length,
    unmatched: unmatched,
  };
}

function jellyfinAuthValue() {
  let value =
    'MediaBrowser Client="PlaylistPort", Device="Browser", DeviceId="' +
    clientDeviceId +
    '", Version="1.0"';
  if (jellyfinToken) {
    value += ', Token="' + jellyfinToken + '"';
  }
  return value;
}

function jellyfinHeaders(jsonBody) {
  const headers = { Authorization: jellyfinAuthValue() };
  if (jsonBody) {
    headers["Content-Type"] = "application/json";
  }
  return headers;
}

async function authenticateJellyfin() {
  const server = document
    .querySelector("#jellyfin-server")
    .value.trim()
    .replace(/\/$/, "");
  const username = document.querySelector("#jellyfin-username").value;
  const password = document.querySelector("#jellyfin-password").value;
  if (!server) {
    throw new Error("Enter your Jellyfin server URL");
  }
  jellyfinServer = server;
  const response = await fetch(server + "/Users/AuthenticateByName", {
    method: "POST",
    headers: jellyfinHeaders(true),
    body: JSON.stringify({ Username: username, Pw: password }),
  });
  if (!response.ok) {
    throw new Error("Jellyfin login failed");
  }
  const json = await response.json();
  jellyfinToken = json.AccessToken || "";
  jellyfinUserId = json.User ? json.User.Id : "";
  if (!jellyfinToken) {
    throw new Error("Jellyfin login failed");
  }
}

async function listJellyfinPlaylists() {
  const json = await (
    await fetch(
      jellyfinServer +
        "/Items?IncludeItemTypes=Playlist&Recursive=true&SortBy=SortName&userId=" +
        jellyfinUserId,
      { headers: jellyfinHeaders() }
    )
  ).json();
  return (json.Items || []).map((item) => ({
    id: item.Id,
    name: item.Name,
    image:
      item.ImageTags && item.ImageTags.Primary
        ? jellyfinServer + "/Items/" + item.Id + "/Images/Primary?maxHeight=96"
        : "",
    count: item.ChildCount || 0,
    owned: true,
    owner: "",
  }));
}

async function readJellyfinTracks(id) {
  const json = await (
    await fetch(
      jellyfinServer + "/Playlists/" + id + "/Items?userId=" + jellyfinUserId,
      { headers: jellyfinHeaders() }
    )
  ).json();
  return (json.Items || []).map((item) => ({
    title: item.Name || "",
    artist: item.Artists && item.Artists[0] ? item.Artists[0] : "",
    album: item.Album || "",
    isrc: "",
  }));
}

async function createJellyfinPlaylist(name, description, tracks) {
  const ids = [];
  const unmatched = [];
  for (const track of tracks) {
    const json = await (
      await fetch(
        jellyfinServer +
          "/Items?IncludeItemTypes=Audio&Recursive=true&limit=1&userId=" +
          jellyfinUserId +
          "&searchTerm=" +
          encodeURIComponent(track.title),
        { headers: jellyfinHeaders() }
      )
    ).json();
    if (json.Items && json.Items[0]) {
      ids.push(json.Items[0].Id);
    } else {
      unmatched.push(trackLabel(track));
    }
  }
  if (!ids.length) {
    throw new Error("No matching songs in your Jellyfin library");
  }
  const created = await (
    await fetch(jellyfinServer + "/Playlists", {
      method: "POST",
      headers: jellyfinHeaders(true),
      body: JSON.stringify({
        Name: name,
        Ids: ids,
        UserId: jellyfinUserId,
        MediaType: "Audio",
      }),
    })
  ).json();
  return {
    url: jellyfinServer + "/web/#/details?id=" + (created.Id || ""),
    matched: ids.length,
    total: tracks.length,
    unmatched: unmatched,
  };
}

// Plex needs the local backend proxy (make run with Node): the plex.tv auth and
// discovery hosts do not send CORS headers, so those hops go through /api/proxy.
// The Plex Media Server itself is CORS-open and is called directly.
async function plexApi(url, options) {
  const opts = options || {};
  opts.headers = Object.assign(
    { Accept: "application/json", "X-Plex-Client-Identifier": clientDeviceId },
    opts.headers || {}
  );
  const response = await fetch(proxyBase + encodeURIComponent(url), opts);
  return response.json();
}

async function authenticatePlex() {
  const pin = await plexApi("https://plex.tv/api/v2/pins?strong=true", {
    method: "POST",
    headers: { "X-Plex-Product": "PlaylistPort" },
  });
  const authUrl =
    "https://app.plex.tv/auth#?clientID=" +
    clientDeviceId +
    "&code=" +
    pin.code +
    "&context%5Bdevice%5D%5Bproduct%5D=PlaylistPort";
  window.open(authUrl, "_blank");
  for (let i = 0; i < 60; i++) {
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const check = await plexApi("https://plex.tv/api/v2/pins/" + pin.id);
    if (check.authToken) {
      plexToken = check.authToken;
      break;
    }
  }
  if (!plexToken) {
    throw new Error("Plex authorization timed out");
  }
  const resources = await plexApi(
    "https://plex.tv/api/v2/resources?includeHttps=1&X-Plex-Token=" + plexToken
  );
  const server = (resources || []).find(
    (item) => item.provides && item.provides.indexOf("server") !== -1
  );
  if (!server) {
    throw new Error("No Plex server found on your account");
  }
  const connection =
    server.connections.find((c) => c.local) || server.connections[0];
  plexServer = connection.uri;
}

function plexParams(extra) {
  return "X-Plex-Token=" + plexToken + (extra ? "&" + extra : "");
}

async function plexGet(path) {
  const response = await fetch(plexServer + path, {
    headers: { Accept: "application/json" },
  });
  return response.json();
}

async function listPlexPlaylists() {
  const json = await plexGet("/playlists?playlistType=audio&" + plexParams());
  const items = (json.MediaContainer && json.MediaContainer.Metadata) || [];
  return items.map((item) => ({
    id: item.ratingKey,
    name: item.title,
    image: "",
    count: item.leafCount || 0,
    owned: true,
    owner: "",
  }));
}

async function readPlexTracks(id) {
  const json = await plexGet("/playlists/" + id + "/items?" + plexParams());
  const items = (json.MediaContainer && json.MediaContainer.Metadata) || [];
  return items.map((item) => ({
    title: item.title || "",
    artist: item.grandparentTitle || "",
    album: item.parentTitle || "",
    isrc: "",
  }));
}

async function findPlexTrackKey(track) {
  const terms = track.artist ? track.title + " " + track.artist : track.title;
  const json = await plexGet(
    "/search?type=10&limit=30&query=" +
      encodeURIComponent(terms) +
      "&" +
      plexParams()
  );
  const items = (json.MediaContainer && json.MediaContainer.Metadata) || [];
  if (!items.length) {
    return "";
  }
  const want = (track.artist || "").trim().toLowerCase();
  if (want) {
    const match = items.find(
      (item) => (item.grandparentTitle || "").trim().toLowerCase() === want
    );
    return match ? match.ratingKey : "";
  }
  return items[0].ratingKey;
}

async function createPlexPlaylist(name, description, tracks) {
  const identity = await plexGet("/identity");
  const machineId = identity.MediaContainer
    ? identity.MediaContainer.machineIdentifier
    : "";
  const keys = [];
  const unmatched = [];
  for (const track of tracks) {
    const key = await findPlexTrackKey(track);
    if (key) {
      keys.push(key);
    } else {
      unmatched.push(trackLabel(track));
    }
  }
  if (!keys.length) {
    throw new Error("No matching songs in your Plex library");
  }
  const base =
    "server://" + machineId + "/com.plexapp.plugins.library/library/metadata/";
  const created = await (
    await fetch(
      plexServer +
        "/playlists?type=audio&smart=0&title=" +
        encodeURIComponent(name) +
        "&uri=" +
        encodeURIComponent(base + keys[0]) +
        "&" +
        plexParams(),
      { method: "POST", headers: { Accept: "application/json" } }
    )
  ).json();
  const playlistKey = created.MediaContainer.Metadata[0].ratingKey;
  if (keys.length > 1) {
    await fetch(
      plexServer +
        "/playlists/" +
        playlistKey +
        "/items?uri=" +
        encodeURIComponent(base + keys.slice(1).join(",")) +
        "&" +
        plexParams(),
      { method: "PUT", headers: { Accept: "application/json" } }
    );
  }
  return {
    url:
      plexServer +
      "/web/index.html#!/playlist?key=" +
      encodeURIComponent("/playlists/" + playlistKey),
    matched: keys.length,
    total: tracks.length,
    unmatched: unmatched,
  };
}

const providers = {
  spotify: {
    login: async () => {
      if (!(await ensureAuth("spotify", spotifyToken))) {
        throw new Error("Connect Spotify first");
      }
    },
    listPlaylists: listSpotifyPlaylists,
    readTracks: readSpotifyTracks,
    createPlaylist: createSpotifyPlaylist,
  },
  jellyfin: {
    login: authenticateJellyfin,
    listPlaylists: listJellyfinPlaylists,
    readTracks: readJellyfinTracks,
    createPlaylist: createJellyfinPlaylist,
  },
  plexamp: {
    login: authenticatePlex,
    listPlaylists: listPlexPlaylists,
    readTracks: readPlexTracks,
    createPlaylist: createPlexPlaylist,
  },
  tidal: {
    login: async () => {
      if (!(await ensureAuth("tidal", tidalToken))) {
        throw new Error("Connect Tidal first");
      }
    },
    listPlaylists: listTidalPlaylists,
    readTracks: readTidalTracks,
    createPlaylist: createTidalPlaylist,
  },
  youtube: {
    login: connectYouTube,
    listPlaylists: listYouTubePlaylists,
    readTracks: readYouTubeTracks,
    createPlaylist: createYouTubePlaylist,
  },
  apple: {
    login: () => Promise.reject(new Error("Apple Music is not configured yet")),
    listPlaylists: () =>
      Promise.reject(new Error("Apple Music is not configured yet")),
    readTracks: () =>
      Promise.reject(new Error("Apple Music is not configured yet")),
    createPlaylist: () =>
      Promise.reject(new Error("Apple Music is not configured yet")),
  },
};

const implementedProviders = [
  "spotify",
  "youtube",
  "tidal",
  "jellyfin",
  "plexamp",
];

// Only Spotify and YouTube are wired up, so keep every other service disabled.
// Source and destination must also differ, so disable the destination option
// that matches the current source.
function syncSelects() {
  for (const option of destSelect.options) {
    if (!implementedProviders.includes(option.value)) {
      option.disabled = true;
      continue;
    }
    option.disabled = option.value === sourceId;
  }
  if (destId === sourceId) {
    const alternative = Array.from(destSelect.options).find(
      (option) => !option.disabled
    );
    if (alternative) {
      destSelect.value = alternative.value;
      destId = alternative.value;
    }
  }
}

function updatePlaylistCheckState(container) {
  const playlistCheck = container.querySelector(".playlist-check");
  const songs = container.getElementsByClassName("song-check");
  if (!songs.length) {
    return;
  }
  let checked = 0;
  for (let i = 0; i < songs.length; i++) {
    if (songs[i].checked) {
      checked++;
    }
  }
  playlistCheck.checked = checked === songs.length;
  playlistCheck.indeterminate = checked > 0 && checked < songs.length;
}

function renderSongs(playlist, container) {
  const list = container.querySelector(".track-list");
  const playlistCheck = container.querySelector(".playlist-check");
  const tracks = playlistData[playlist.id].tracks;
  list.textContent = "";
  if (!tracks.length) {
    list.textContent = "No songs";
    return;
  }
  tracks.forEach((track, index) => {
    const label = document.createElement("label");
    label.className = "song";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "song-check";
    checkbox.dataset.trackIndex = index;
    checkbox.checked = playlistCheck.checked;
    const title = document.createElement("span");
    title.className = "song-title";
    title.textContent = track.title;
    const artist = document.createElement("span");
    artist.className = "song-artist";
    artist.textContent = track.artist;
    checkbox.addEventListener("change", () =>
      updatePlaylistCheckState(container)
    );
    label.appendChild(checkbox);
    label.appendChild(title);
    label.appendChild(artist);
    list.appendChild(label);
  });
  updatePlaylistCheckState(container);
}

async function toggleExpand(playlist, container) {
  const list = container.querySelector(".track-list");
  const toggle = container.querySelector(".expand-toggle");
  if (!list.hidden) {
    list.hidden = true;
    toggle.classList.remove("open");
    return;
  }
  if (!playlistData[playlist.id].tracks) {
    list.textContent = "Loading songs...";
    list.hidden = false;
    toggle.classList.add("open");
    try {
      playlistData[playlist.id].tracks = await providers[sourceId].readTracks(
        playlist.id
      );
    } catch (err) {
      console.error("Could not load songs", err);
      list.textContent = "Could not load songs";
      return;
    }
    renderSongs(playlist, container);
    return;
  }
  list.hidden = false;
  toggle.classList.add("open");
}

function renderPlaylist(playlist, index) {
  if (!playlistData[playlist.id]) {
    playlistData[playlist.id] = { tracks: null };
  }
  const container = document.createElement("div");
  container.className = "playlist";
  container.dataset.id = playlist.id;

  const row = document.createElement("div");
  row.className = "playlist-row";

  const checkbox = document.createElement("input");
  checkbox.type = "checkbox";
  checkbox.className = "playlist-check";
  checkbox.dataset.index = index;

  const image = document.createElement("img");
  image.src = playlist.image || "";
  image.alt = "";

  const meta = document.createElement("span");
  meta.className = "track-meta";
  const title = document.createElement("span");
  title.className = "track-title";
  title.textContent = playlist.name;
  const sub = document.createElement("span");
  sub.className = "track-artist";
  sub.textContent = playlist.owned
    ? playlist.count + " tracks"
    : playlist.count + " tracks · saved from " + (playlist.owner || "someone");
  meta.appendChild(title);
  meta.appendChild(sub);

  const toggle = document.createElement("button");
  toggle.type = "button";
  toggle.className = "expand-toggle";
  toggle.textContent = "Songs";

  row.appendChild(checkbox);
  row.appendChild(image);
  row.appendChild(meta);
  row.appendChild(toggle);

  const list = document.createElement("div");
  list.className = "track-list";
  list.hidden = true;

  container.appendChild(row);
  container.appendChild(list);

  checkbox.addEventListener("change", () => {
    const songs = list.getElementsByClassName("song-check");
    for (let i = 0; i < songs.length; i++) {
      songs[i].checked = checkbox.checked;
    }
    checkbox.indeterminate = false;
  });

  toggle.addEventListener("click", () => toggleExpand(playlist, container));

  return container;
}

function visiblePlaylists() {
  return ownedOnlyCheckbox.checked
    ? loadedPlaylists.filter((playlist) => playlist.owned)
    : loadedPlaylists;
}

function renderPlaylists() {
  const playlists = visiblePlaylists();
  playlistListEl.innerHTML = "";
  playlistListEl.style.maxHeight = "460px";
  playlists.forEach((playlist, index) => {
    playlistListEl.appendChild(renderPlaylist(playlist, index));
  });
  migrateButton.style.display = playlists.length ? "block" : "none";
}

function addResult(name, result) {
  const row = document.createElement("div");
  row.className = "result";
  if (!result) {
    row.textContent = name + " (failed)";
    resultsEl.appendChild(row);
    return;
  }
  const head = document.createElement("div");
  head.className = "result-head";
  const link = document.createElement("a");
  link.href = result.url;
  link.target = "_blank";
  link.rel = "noopener";
  link.textContent = name;
  const count = document.createElement("span");
  count.className = "result-count";
  count.textContent = result.matched + "/" + result.total + " songs";
  head.appendChild(link);
  head.appendChild(count);
  row.appendChild(head);
  if (result.unmatched && result.unmatched.length) {
    const missing = document.createElement("div");
    missing.className = "result-missing";
    missing.textContent =
      "Not found: " +
      result.unmatched.slice(0, 20).join(", ") +
      (result.unmatched.length > 20 ? ", ..." : "");
    row.appendChild(missing);
  }
  resultsEl.appendChild(row);
}

async function loadPlaylists() {
  loadButton.disabled = true;
  resultsEl.innerHTML = "";
  try {
    await providers[sourceId].login();
    loadedPlaylists = await providers[sourceId].listPlaylists();
    playlistData = {};
    ownedFilterEl.style.display = loadedPlaylists.some((p) => !p.owned)
      ? "flex"
      : "none";
    renderPlaylists();
  } catch (err) {
    console.error("Could not load playlists", err);
  } finally {
    loadButton.disabled = false;
  }
}

// Spotify and Tidal authenticate through a redirect, so their token has to be
// obtained before any work starts (for source and destination alike). Returns
// the provider that still needs a redirect login, or null.
function redirectAuthNeeded() {
  for (const id of [sourceId, destId]) {
    if (id === "spotify" && !spotifyToken) {
      return "spotify";
    }
    if (id === "tidal" && !tidalToken) {
      return "tidal";
    }
  }
  return null;
}

function onLoad() {
  const provider = redirectAuthNeeded();
  if (provider) {
    localStorage.setItem(
      "pp_state",
      JSON.stringify({ sourceId: sourceId, destId: destId })
    );
    startOAuth(provider);
    return;
  }
  loadPlaylists();
}

async function onMigrate() {
  const dest = providers[destId];
  const source = providers[sourceId];
  const jobs = [];
  for (const playlist of loadedPlaylists) {
    const container = playlistListEl.querySelector(
      '.playlist[data-id="' + playlist.id + '"]'
    );
    if (!container) {
      continue;
    }
    const playlistCheck = container.querySelector(".playlist-check");
    const songChecks = container.getElementsByClassName("song-check");
    if (songChecks.length) {
      const chosen = [];
      for (let i = 0; i < songChecks.length; i++) {
        if (songChecks[i].checked) {
          chosen.push(
            playlistData[playlist.id].tracks[
              Number(songChecks[i].dataset.trackIndex)
            ]
          );
        }
      }
      if (chosen.length) {
        jobs.push({ playlist: playlist, tracks: chosen });
      }
    } else if (playlistCheck.checked) {
      jobs.push({ playlist: playlist, tracks: null });
    }
  }
  if (!jobs.length) {
    return;
  }
  migrateButton.disabled = true;
  resultsEl.innerHTML = "";
  migrateStatus.textContent = "";
  try {
    await dest.login();
    let stopped = false;
    for (let j = 0; j < jobs.length && !stopped; j++) {
      const job = jobs[j];
      migrateStatus.textContent =
        "Migrating " +
        job.playlist.name +
        " (" +
        (j + 1) +
        "/" +
        jobs.length +
        ")...";
      try {
        const tracks =
          job.tracks || (await source.readTracks(job.playlist.id));
        const result = await dest.createPlaylist(job.playlist.name, "", tracks);
        addResult(job.playlist.name, result);
      } catch (err) {
        console.error("Failed to migrate", job.playlist.name, err);
        addResult(job.playlist.name, null);
        if (String(err.message).indexOf("quota") !== -1) {
          migrateStatus.textContent = err.message;
          stopped = true;
        }
      }
    }
    if (!stopped) {
      migrateStatus.textContent = "Done.";
    }
  } catch (err) {
    console.error("Could not migrate", err);
    migrateStatus.textContent = "Migration failed, see the console.";
  } finally {
    migrateButton.disabled = false;
  }
}

function updateAuthConfigVisibility() {
  const jellyfinConfig = document.querySelector("#jellyfin-config");
  jellyfinConfig.style.display =
    sourceId === "jellyfin" || destId === "jellyfin" ? "flex" : "none";
  document.querySelector("#quota-hint").style.display =
    destId === "youtube" ? "block" : "none";
}

loadButton.addEventListener("click", onLoad);
migrateButton.addEventListener("click", onMigrate);
ownedOnlyCheckbox.addEventListener("change", renderPlaylists);
sourceSelect.addEventListener("change", () => {
  sourceId = sourceSelect.value;
  syncSelects();
  updateAuthConfigVisibility();
});
destSelect.addEventListener("change", () => {
  destId = destSelect.value;
  updateAuthConfigVisibility();
});

async function handleRedirect() {
  const code = new URLSearchParams(location.search).get("code");
  if (!code) {
    return;
  }
  const provider = localStorage.getItem("pkce_provider") || "spotify";
  await finishOAuth(provider, code);
  history.replaceState({}, document.title, redirectUri);
  const raw = localStorage.getItem("pp_state");
  if (!raw) {
    return;
  }
  localStorage.removeItem("pp_state");
  const state = JSON.parse(raw);
  sourceSelect.value = state.sourceId;
  destSelect.value = state.destId;
  sourceId = state.sourceId;
  destId = state.destId;
  syncSelects();
  onLoad();
}

syncSelects();
updateAuthConfigVisibility();
handleRedirect();
