const http = require("http");
const fs = require("fs");
const path = require("path");

const HOST = "127.0.0.1";
const PORT = 8888;

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
};

// Only Plex's auth and discovery hosts are proxied. Keeping a tight allow-list
// stops this from becoming an open relay.
const proxyAllowList = ["plex.tv"];

function allowedProxyTarget(target) {
  try {
    const url = new URL(target);
    if (url.protocol !== "https:") {
      return false;
    }
    return proxyAllowList.some(
      (host) => url.hostname === host || url.hostname.endsWith("." + host)
    );
  } catch (err) {
    return false;
  }
}

function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

async function handleProxy(req, res, target) {
  if (!target || !allowedProxyTarget(target)) {
    res.writeHead(403, { "Access-Control-Allow-Origin": "*" });
    res.end("Proxy target not allowed");
    return;
  }
  const headers = {};
  const skip = ["host", "origin", "referer", "connection", "content-length"];
  for (const name of Object.keys(req.headers)) {
    if (!skip.includes(name)) {
      headers[name] = req.headers[name];
    }
  }
  const body =
    req.method === "GET" || req.method === "HEAD"
      ? undefined
      : await readBody(req);
  try {
    const upstream = await fetch(target, { method: req.method, headers, body });
    const buffer = Buffer.from(await upstream.arrayBuffer());
    res.writeHead(upstream.status, {
      "Content-Type":
        upstream.headers.get("content-type") || "application/json",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(buffer);
  } catch (err) {
    res.writeHead(502, { "Access-Control-Allow-Origin": "*" });
    res.end("Proxy error: " + err.message);
  }
}

function serveStatic(req, res) {
  let pathname = decodeURIComponent(
    new URL(req.url, "http://" + HOST).pathname
  );
  if (pathname === "/") {
    pathname = "/index.html";
  }
  const root = process.cwd();
  const filePath = path.join(root, pathname);
  if (filePath !== root && !filePath.startsWith(root + path.sep)) {
    res.writeHead(403);
    res.end();
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404);
      res.end("Not found");
      return;
    }
    res.writeHead(200, {
      "Content-Type":
        contentTypes[path.extname(filePath)] || "application/octet-stream",
    });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://" + HOST);
  if (url.pathname === "/api/proxy") {
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "*",
      });
      res.end();
      return;
    }
    await handleProxy(req, res, url.searchParams.get("url"));
    return;
  }
  serveStatic(req, res);
});

server.listen(PORT, HOST, () => {
  console.log("PlaylistPort running at http://" + HOST + ":" + PORT + "/");
});
