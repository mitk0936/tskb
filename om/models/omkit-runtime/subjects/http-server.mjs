// A tiny HTTP server for subject:server — answers every request with "ok" until killed.
import http from "node:http";

const port = Number(process.argv[2]);
http
  .createServer((_req, res) => {
    res.writeHead(200, { "content-type": "text/plain" });
    res.end("ok");
  })
  .listen(port, "127.0.0.1", () => console.log(`listening on 127.0.0.1:${port}`));
