// ── MakeBot+ Mobile Web UI Server ────────────────────────────────────────────
// Lightweight HTTP server that serves mobile.html on port 4270.
// Runs alongside the WebSocket server (port 4269) in the Electron main process.
// Mobile clients load the page over HTTP, then connect to the WS server for
// live data. Works over LAN and Tailscale (persistent IP, no tunnel needed).

const http = require("http");
const fs   = require("fs");
const path = require("path");
const os   = require("os");

const PORT = 4270;

class WebUI {
  constructor() {
    this.server = null;
  }

  start() {
    const mobilePath = path.join(__dirname, "..", "public", "mobile.html");

    this.server = http.createServer((req, res) => {
      // CORS headers — mobile browser on a different origin needs these
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");

      if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }

      // Serve mobile.html for root and /mobile paths
      if (req.url === "/" || req.url === "/mobile" || req.url === "/mobile.html") {
        try {
          const html = fs.readFileSync(mobilePath, "utf8");
          res.writeHead(200, {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-cache",
          });
          res.end(html);
        } catch (e) {
          res.writeHead(500, { "Content-Type": "text/plain" });
          res.end("Mobile UI not found: " + e.message);
        }
        return;
      }

      // Manifest for PWA home-screen install
      if (req.url === "/manifest.json") {
        res.writeHead(200, { "Content-Type": "application/manifest+json" });
        res.end(JSON.stringify({
          name: "MakeBot+ Console",
          short_name: "MakeBot+",
          start_url: "/",
          display: "standalone",
          background_color: "#0e1013",
          theme_color: "#38d989",
          icons: [{
            src: "/icon-192.png",
            sizes: "192x192",
            type: "image/png",
          }, {
            src: "/icon-512.png",
            sizes: "512x512",
            type: "image/png",
          }],
        }));
        return;
      }

      // Health check endpoint
      if (req.url === "/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, ts: Date.now() }));
        return;
      }

      // 404 everything else
      res.writeHead(404, { "Content-Type": "text/plain" });
      res.end("Not found");
    });

    this.server.listen(PORT, "0.0.0.0", () => {
      const addrs = this._addresses();
      console.log(`[WebUI] Mobile UI server on :${PORT}`);
      console.log(`[WebUI] LAN:       http://${addrs.lan}:${PORT}`);
      console.log(`[WebUI] Tailscale: http://${addrs.ts}:${PORT}`);
    });

    this.server.on("error", (e) => {
      if (e.code === "EADDRINUSE") {
        console.log(`[WebUI] Port ${PORT} in use — mobile UI disabled this session`);
      } else {
        console.error("[WebUI] Server error:", e.message);
      }
    });
  }

  stop() {
    this.server?.close();
  }

  info() {
    const addrs = this._addresses();
    return {
      port: PORT,
      lan: `http://${addrs.lan}:${PORT}`,
      tailscale: addrs.ts !== "<tailscale-ip>" ? `http://${addrs.ts}:${PORT}` : null,
    };
  }

  _addresses() {
    const nets = os.networkInterfaces();
    let lan = "0.0.0.0", ts = "<tailscale-ip>";
    for (const iface of Object.values(nets)) {
      for (const n of iface) {
        if (n.family !== "IPv4" || n.internal) continue;
        if (n.address.startsWith("100.")) ts = n.address;
        else if (n.address !== "127.0.0.1") lan = n.address;
      }
    }
    return { lan, ts };
  }
}

module.exports = WebUI;
