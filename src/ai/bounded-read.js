// Reads a reply body as JSON, refusing one larger than `maxBytes` so a misbehaving server cannot fill memory. Throws on a
// missing body, an oversized body or invalid JSON.
export async function readBoundedJson(response, maxBytes) {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing response");
  const decoder = new TextDecoder();
  let text = "";
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return JSON.parse(text + decoder.decode());
      bytes += value.byteLength;
      if (bytes > maxBytes) throw new Error("Oversized response");
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}
