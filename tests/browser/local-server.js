import { createServer } from "node:http";

const LOOPBACK = "127.0.0.1";

// A real HTTP server on the loopback address, for tests of a model that runs on the same computer. It is not
// intercepted by the browser harness, so the browser's own rules (CORS, site access) apply to it.
// `handler(request)` returns `{ status, headers?, body?, delayMs?, isHeadersFirst? }`: a string body is sent as is, an
// object is sent as JSON. With `isHeadersFirst` the headers go out at once and only the body waits `delayMs`.
export async function startLocalServer({ handler }) {
  const requests = [];
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => {
      const request = {
        method: req.method,
        url: req.url,
        headers: req.headers,
        body: Buffer.concat(chunks).toString(),
      };
      requests.push(request);
      const { status = 200, headers = {}, body = "", delayMs = 0, isHeadersFirst = false } = handler(request);
      const isJson = typeof body === "object";
      const head = { ...(isJson && { "content-type": "application/json" }), ...headers };
      const text = isJson ? JSON.stringify(body) : body;
      if (isHeadersFirst) res.writeHead(status, head);
      setTimeout(() => {
        if (!isHeadersFirst) res.writeHead(status, head);
        res.end(text);
      }, delayMs);
    });
  });
  await new Promise((resolve) => server.listen(0, LOOPBACK, resolve));
  const { port } = server.address();
  return {
    port,
    base: "http://" + LOOPBACK + ":" + port,
    requests,
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(resolve);
      }),
  };
}
