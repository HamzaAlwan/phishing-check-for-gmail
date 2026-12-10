export const ADDRESS_ROUTES = ["local", "own"];
export const DEFAULT_LOCAL_ADDRESS = "http://127.0.0.1:11434";
export const DEFAULT_API_PATH = "/v1";
export const TRANSPORTS = { thisComputer: "this-computer", https: "https", plainHttp: "plain-http" };
export const ADDRESS_COPY = {
  invalid: "Enter an address that starts with http:// or https://.",
  notThisComputer: "Local model accepts only addresses on this computer. To use another machine, choose Own server.",
  plainHttpName: "Plain http is allowed only for an IP address on your network. Use the server's IP address, or https.",
  keyOverHttp: "A key can be sent only over https or to this computer.",
};

export const LOCAL_ROUTE = "local";
const MODEL_NAME_MAX = 200;
const SERVER_KEY_MAX = 512;
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/u;
const HEXTET = /^[0-9a-f]{1,4}$/iu;
// Control, format (U+200B, U+202E), line-separator and paragraph-separator characters.
const UNSAFE_MODEL_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
const SERVER_KEY_CHARACTERS = /^[!-~]+$/u;
const CLOUD_MODEL_SUFFIX = /[:-]cloud$/iu;
const HEXTET_COUNT = 8;
const BYTE_BITS = 8;
const BYTE_MAX = 255;
const IPV4_BITS = 32;
const HEX = 16;
const TRAILING_DOT = /\.$/u;
const TRAILING_DOT_BEFORE_PORT = /\.(?=(?::\d+)?$)/u;
const LOCALHOST = "localhost";
const LOCALHOST_SUFFIX = ".localhost";
const IPV6_LOOPBACK = [0, 0, 0, 0, 0, 0, 0, 1];
// Top bits of the first hextet: fc00::/7 is unique-local, fe80::/10 is link-local.
const UNIQUE_LOCAL_PREFIX = { mask: 0xfe00, value: 0xfc00 };
const LINK_LOCAL_PREFIX = { mask: 0xffc0, value: 0xfe80 };
const MAPPED_IPV4_PREFIX = [0, 0, 0, 0, 0, 0xffff];
const LOOPBACK_IPV4_RANGE = { start: [127, 0, 0, 0], bits: 8 };
const PRIVATE_IPV4_RANGES = [
  { start: [10, 0, 0, 0], bits: 8 },
  { start: [172, 16, 0, 0], bits: 12 },
  { start: [192, 168, 0, 0], bits: 16 },
  { start: [169, 254, 0, 0], bits: 16 },
  { start: [100, 64, 0, 0], bits: 10 },
];

function parseIpv4(hostname) {
  const match = IPV4.exec(hostname);
  if (!match) return null;
  const octets = match.slice(1).map(Number);
  return octets.every((octet) => octet <= BYTE_MAX) ? octets : null;
}

function parseHextets(part) {
  if (!part) return [];
  const hextets = part.split(":");
  return hextets.every((hextet) => HEXTET.test(hextet)) ? hextets.map((hextet) => Number.parseInt(hextet, HEX)) : null;
}

function expandIpv6(hostname) {
  if (!hostname.startsWith("[") || !hostname.endsWith("]")) return null;
  const [head, tail, ...extra] = hostname.slice(1, -1).split("::");
  if (extra.length > 0) return null;
  const front = parseHextets(head);
  const back = parseHextets(tail);
  if (!front || !back) return null;
  if (tail === undefined) return front.length === HEXTET_COUNT ? front : null;
  const fillCount = HEXTET_COUNT - front.length - back.length;
  return fillCount >= 1 ? [...front, ...Array(fillCount).fill(0), ...back] : null;
}

// new URL writes an IPv4-mapped address as two hextets; judge it by its IPv4 part.
function ipv4FromMappedIpv6(hextets) {
  if (!MAPPED_IPV4_PREFIX.every((value, index) => hextets[index] === value)) return null;
  const [high, low] = hextets.slice(-2);
  return [high >> BYTE_BITS, high & BYTE_MAX, low >> BYTE_BITS, low & BYTE_MAX];
}

function toIpv4Octets(hostname) {
  const direct = parseIpv4(hostname);
  if (direct) return direct;
  const hextets = expandIpv6(hostname);
  return hextets ? ipv4FromMappedIpv6(hextets) : null;
}

function isInIpv4Range(octets, { start, bits }) {
  const toNumber = (parts) => parts.reduce((total, part) => total * (BYTE_MAX + 1) + part, 0);
  const hostBits = IPV4_BITS - bits;
  return Math.floor(toNumber(octets) / 2 ** hostBits) === Math.floor(toNumber(start) / 2 ** hostBits);
}

function hasPrefix(hextet, { mask, value }) {
  return (hextet & mask) === value;
}

export function isThisComputer(hostname) {
  const name = hostname.replace(TRAILING_DOT, "");
  if (name === LOCALHOST || name.endsWith(LOCALHOST_SUFFIX)) return true;
  const octets = toIpv4Octets(hostname);
  if (octets) return isInIpv4Range(octets, LOOPBACK_IPV4_RANGE);
  const hextets = expandIpv6(hostname);
  return hextets !== null && hextets.every((hextet, index) => hextet === IPV6_LOOPBACK[index]);
}

export function isPrivateNetworkIp(hostname) {
  const octets = toIpv4Octets(hostname);
  if (octets) return PRIVATE_IPV4_RANGES.some((range) => isInIpv4Range(octets, range));
  const hextets = expandIpv6(hostname);
  return hextets !== null && (hasPrefix(hextets[0], UNIQUE_LOCAL_PREFIX) || hasPrefix(hextets[0], LINK_LOCAL_PREFIX));
}

function parseUrl(text) {
  if (typeof text !== "string") return null;
  try {
    const url = new URL(text.trim());
    const isWebAddress = url.protocol === "http:" || url.protocol === "https:";
    const hasExtras = url.username || url.password || url.search || url.hash;
    return isWebAddress && !hasExtras ? url : null;
  } catch {
    return null;
  }
}

function apiPath(pathname) {
  const trimmed = pathname.replace(/\/+$/u, "");
  return trimmed === "" ? DEFAULT_API_PATH : trimmed;
}

function pickTransport(url, routeId) {
  if (isThisComputer(url.hostname)) return { transport: TRANSPORTS.thisComputer };
  if (routeId === LOCAL_ROUTE) return { error: ADDRESS_COPY.notThisComputer };
  if (url.protocol === "https:") return { transport: TRANSPORTS.https };
  if (isPrivateNetworkIp(url.hostname)) return { transport: TRANSPORTS.plainHttp };
  return { error: ADDRESS_COPY.plainHttpName };
}

export function checkAddress(routeId, text) {
  const url = ADDRESS_ROUTES.includes(routeId) ? parseUrl(text) : null;
  if (!url) return { ok: false, error: ADDRESS_COPY.invalid };
  const { transport, error } = pickTransport(url, routeId);
  if (error) return { ok: false, error };
  // Chrome match patterns with a trailing-dot host are unproven, so the dot is dropped.
  const host = url.host.replace(TRAILING_DOT_BEFORE_PORT, "");
  const origin = `${url.protocol}//${host}`;
  return { ok: true, base: `${origin}${apiPath(url.pathname)}`, origin, host, transport };
}

export function permissionFor(base) {
  const { protocol, hostname } = new URL(base);
  return { origins: [`${protocol}//${hostname.replace(TRAILING_DOT, "")}/*`] };
}

export function canSendKey(transport) {
  return transport === TRANSPORTS.https || transport === TRANSPORTS.thisComputer;
}

export function isValidModelName(name) {
  return (
    typeof name === "string" && name.length >= 1 && name.length <= MODEL_NAME_MAX && !UNSAFE_MODEL_CHARACTERS.test(name)
  );
}

export function isValidServerKey(key) {
  return typeof key === "string" && key.length <= SERVER_KEY_MAX && SERVER_KEY_CHARACTERS.test(key);
}

export function isCloudModel(name) {
  return CLOUD_MODEL_SUFFIX.test(name);
}
