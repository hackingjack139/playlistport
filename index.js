const PlaylistPreviewBtn = document.querySelector("#playlist-preview");
const PlaylistLink = document.querySelector("#playlist-link");
const PlaylistPreviewList = document.getElementsByClassName(
  "playlist-preview-list"
);
const ConvertBtn = document.querySelector("#convert-button");
const signInBtn = document.querySelector("#sign-in-button");
let bearerToken = "";
let playlistName = "";
let tracksList = "";
const body = new URLSearchParams({
  grant_type: "client_credentials",
  client_id: "5face390f7834f58a1a53d9fc62bff3e",
  client_secret: "d5a3711c296549b3b4fdc1dfe0dd4748",
});
const youtubeAPIKEY = `AIzaSyBn8sMMw5T96ltiYkd_vuu6jkwvzYy_JFs`;
var GoogleAuth;
var SCOPE = "https://www.googleapis.com/auth/youtube";

// document.addEventListener("DOMContentLoaded", function (event) {
//   handleClientLoad = function () {
//     gapi.load("client:auth2", initClient);
//     console.log("Loaded");
//   };
// });

// signInBtn.addEventListener("click", (event) => {});

function handleClientLoad() {
  // Load the API's client and auth2 modules.
  gapi.load("client:auth2", initClient);
}

function initClient() {
  var discoveryUrl =
    "https://www.googleapis.com/discovery/v1/apis/drive/v3/rest";
  gapi.client
    .init({
      apiKey: "AIzaSyBn8sMMw5T96ltiYkd_vuu6jkwvzYy_JFs",
      clientId:
        "884856176643-n26ef0ohcm9tl1qufa625m2a8khbju89.apps.googleusercontent.com",
      discoveryDocs: [discoveryUrl],
      scope: SCOPE,
      plugin_name: "chat",
    })
    .then(function () {
      GoogleAuth = gapi.auth2.getAuthInstance();
      GoogleAuth.isSignedIn.listen(updateSigninStatus);
      var user = GoogleAuth.currentUser.get();
      setSigninStatus();

      $("#sign-in-button").click(function () {
        handleAuthClick();
      });
    });
}

function handleAuthClick() {
  GoogleAuth.signIn();
}

function setSigninStatus() {
  var user = GoogleAuth.currentUser.get();
  var isAuthorized = user.hasGrantedScopes(SCOPE);
  if (isAuthorized) {
    $("#sign-in-button").style.display = "none";
    getUserInfo();
  } else {
    $("#sign-in-button").html("Sign In/Authorize");
  }
}

function updateSigninStatus() {
  setSigninStatus();
}

function getUserInfo() {
  console.log(user);
}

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
      console.log(json);
      playlistName = json.name;
      tracks = json.tracks.items;
      console.log(tracks);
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
  handleAuthClick();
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

  var request = gapi.client.request({
    method: "GET",
    path: "/drive/v3/about",
    params: { fields: "user" },
  });
  // Execute the API request.
  request.execute(function (response) {
    console.log(response);
  });
  // console.log(queries);

  // let ids = [];
  // queries.forEach((query) => {
  //   fetch(
  //     `https://youtube.googleapis.com/youtube/v3/search?part=snippet&maxResults=1&key=${youtubeAPIKEY}&q=${query}`
  //   )
  //     .then((response) => response.json())
  //     .then((json) => ids.push(json.items[0].id.videoId));
  // });
});
