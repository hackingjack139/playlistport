const PlaylistPreviewBtn = document.querySelector("#playlist-preview");
const PlaylistLink = document.querySelector("#playlist-link");
const PlaylistPreviewList = document.getElementsByClassName(
  "playlist-preview-list"
);
const ConvertBtn = document.querySelector("#convert-button");
const signInBtn = document.querySelector("#sign-in-button");
let bearerToken = "";
let playlistName = "";
let playlistDescription = "";
let tracksList = "";
const body = new URLSearchParams({
  grant_type: "client_credentials",
  client_id: "5face390f7834f58a1a53d9fc62bff3e",
  client_secret: "d5a3711c296549b3b4fdc1dfe0dd4748",
});
const youtubeAPIKEY = `AIzaSyBn8sMMw5T96ltiYkd_vuu6jkwvzYy_JFs`;
var GoogleAuth;
var SCOPE = "https://www.googleapis.com/auth/youtube.force-ssl";
var discoveryUrl =
  "https://www.googleapis.com/discovery/v1/youtube/drive/v3/rest";
let youtubePlaylistID = "";
let ids = [];

function authenticate() {
  return gapi.auth2
    .getAuthInstance()
    .signIn({ scope: "https://www.googleapis.com/auth/youtube.force-ssl" })
    .then(
      function () {
        console.log("Sign-in successful");
      },
      function (err) {
        console.error("Error signing in", err);
      }
    );
}
function loadClient() {
  gapi.client.setApiKey("AIzaSyBn8sMMw5T96ltiYkd_vuu6jkwvzYy_JFs");
  return gapi.client
    .load("https://www.googleapis.com/discovery/v1/apis/youtube/v3/rest")
    .then(
      function () {
        console.log("GAPI client loaded for API");
      },
      function (err) {
        console.error("Error loading GAPI client for API", err);
      }
    );
}
// Make sure the client is loaded and sign-in is complete before calling this method.
function execute(ids) {
  return gapi.client.youtube.playlists
    .insert({
      part: ["snippet,status"],
      resource: {
        snippet: {
          title: playlistName,
          description: playlistDescription,
          // tags: ["sample playlist", "API call"],
          defaultLanguage: "en",
        },
        status: {
          privacyStatus: "private",
        },
      },
    })
    .then(
      function (response) {
        // Handle the results here (response.result has the parsed body).
        console.log("Response", response);
        youtubePlaylistID = response.result.id;
        // ids.forEach((id) => {
        //   return gapi.client.youtube.playlistItems
        //     .insert({
        //       part: "snippet",
        //       resource: {
        //         snippet: {
        //           playlistId: String(youtubePlaylistID),
        //           resourceId: {
        //             kind: "youtube#video",
        //             videoId: String(id),
        //           },
        //         },
        //       },
        //     })
        //     .then(
        //       function (response) {
        //         // Handle the results here (response.result has the parsed body).
        //         console.log("Response", response);
        //       },
        //       function (err) {
        //         console.error("Execute error", err);
        //       }
        //     );
        // });
        return youtubePlaylistID;
      },
      function (err) {
        console.error("Execute error", err);
      }
    );
}

function execute2(id, youtubePlaylistID) {
  console.log(id);
  console.log(youtubePlaylistID);
  return gapi.client.youtube.playlistItems
    .insert({
      part: ["snippet"],
      resource: {
        snippet: {
          playlistId: youtubePlaylistID,
          resourceId: {
            kind: "youtube#video",
            videoId: id,
          },
        },
      },
    })
    .then(
      function (response) {
        // Handle the results here (response.result has the parsed body).
        console.log("Response", response);
      },
      function (err) {
        console.error("Execute error", err);
      }
    );
}

gapi.load("client:auth2", function () {
  gapi.auth2.init({
    client_id:
      "884856176643-n26ef0ohcm9tl1qufa625m2a8khbju89.apps.googleusercontent.com",
    plugin_name: "chat",
  });
});

fetch("https://accounts.spotify.com/api/token", {
  method: "POST",
  body: body,
  headers: {
    "Content-Type": "application/x-www-form-urlencoded",
  },
})
  .then((response) => response.json())
  .then((json) => {
    bearerToken = String(json.access_token);
  });

PlaylistPreviewBtn.addEventListener("click", (event) => {
  tracksList = "";
  var trackCount = 0;
  const playlistLink = new URL(PlaylistLink.value).pathname.split("/").pop();
  PlaylistPreviewList[0].style.maxHeight = "490px";
  fetch("https://api.spotify.com/v1/playlists/" + playlistLink, {
    method: "GET",
    headers: {
      Authorization: "Bearer " + bearerToken,
    },
  })
    .then((response) => response.json())
    .then((json) => {
      // console.log(json);
      playlistName = json.name;
      playlistDescription = json.description;
      tracks = json.tracks.items;
      // console.log(tracks);
      tracks.forEach((element) => {
        trackCount += 1;
        tracksList +=
          `<span><input type="checkbox" class="selected-tracks track` +
          trackCount +
          `" name="selected-tracks" checked><img src="` +
          element.track.album.images[2].url +
          `" alt=""></img>&emsp;` +
          element.track.name +
          `<br>&emsp;` +
          element.track.artists[0].name +
          "</span>";
      });
      PlaylistPreviewList[0].innerHTML = tracksList;
    })
    .then(() => {
      ConvertBtn.style.display = "block";
      signInBtn.style.display = "block";
      document.getElementsByClassName("playlist-name")[0].style.display =
        "block";
      document.getElementsByClassName("playlist-name")[0].innerHTML =
        "<h2>" + playlistName + "</h2>";
    });
});

ConvertBtn.addEventListener("click", (event) => {
  let playlistData = [];
  tracks.forEach((element) => {
    // console.log(element.track.name);
    playlistData.push({
      trackName: element.track.name,
      artistName: element.track.artists[0].name,
      albumName: element.track.album.name,
    });
  });

  let queries = [];
  playlistData.forEach((track) => {
    queries.push(`${track.trackName} ${track.artistName} ${track.albumName}`);
  });

  ids = [];
  queries.forEach((query) => {
    return (
      gapi.client.youtube.search
        .list({
          part: ["snippet"],
          maxResults: 1,
          q: query,
        })
        // .then(
        //   function (response) {
        //     // Handle the results here (response.result has the parsed body).
        //     console.log("Response", response);
        //   },
        //   function (err) {
        //     console.error("Execute error", err);
        //   }
        // );
        .then((response) => console.log(response.result.items[0].id.videoId))
    );
    // .then((json) => ids.push(json.items[0].id.videoId));
  });

  console.log(ids);

  // execute(ids).
  // execute2(ids[0], youtubePlaylistID);
});
