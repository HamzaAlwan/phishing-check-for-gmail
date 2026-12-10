import { isSealed } from "../privacy/vault.js";
import { oneClickActive } from "../session/one-click.js";
import { canSendKey, checkAddress, isValidServerKey, permissionFor, TRANSPORTS } from "./address.js";
import {
  DEFAULT_MODEL,
  DEFAULT_PROVIDER,
  getModel,
  getProvider,
  isAddressRoute,
  providerPermission,
  savedModel,
  validCredential,
} from "./providers.js";

// The AI connection is derived from a session entry, a remembered (local) entry, the provider's host permission,
// the verified mark, the one-click consent record and the vault key. The service worker reads those and passes them
// in; these functions decide.
//
// | State                          | What decides it                              | Result                                     |
// | ------------------------------ | -------------------------------------------- | ------------------------------------------ |
// | Not connected                  | no usable entry                              | connectionFrom null; not-connected state   |
// | Connected for the session      | session entry only                           | remembered false                           |
// | Connected and remembered       | remembered entry only                        | remembered true                            |
// | Both entries                   | session and remembered entry                 | the session entry wins, remembered false   |
// | Entry without permission       | host permission not granted                  | aiStateFrom gives the not-connected state  |
// | Entry whose key is lost        | unseal fails with UnreadableRecordError      | the review asks the user to reconnect      |
// | Entry whose model was dropped  | model not on the provider's route            | savedModel's fallback, connection kept     |
// | Legacy entry                   | no provider field                            | DEFAULT_PROVIDER, purpose "token:" + id    |
// | Verified                       | verified mark equals the revision            | verified true                              |
// | One-click on                   | consent names the provider (and origin)      | oneClick true                              |
// | Storage not ready              | the worker's sessionReady failed             | the worker reads no connection             |
// | Leftover                       | an entry or a provider permission is stored, | not-connected state with leftover true:    |
// |                                | but no connection is usable                  | Settings offers Disconnect                 |
//
// The vault purpose (`token:<provider>:<id>`, `token:<provider>:<origin>:<id>` for an address route, or `"token:" + id` for a legacy entry) and the revision
// (`entry.revision ?? entry.id`) must never change: either change makes every saved token unreadable.
// What a sealed key is bound to. An address route's key is also bound to its origin, so an entry whose address was
// rewritten to another origin cannot unseal it. Cloud purposes stay as they were, so saved keys still open.
export function keyPurpose({ provider, origin, id }) {
  return isAddressRoute(provider) ? `token:${provider}:${origin}:${id}` : `token:${provider}:${id}`;
}

// The facts of one route that do not come from the entry. A cloud route has a fixed host and always has a key; an
// address route takes them from its checked address, and its key is optional.
function routeOf(provider, entry) {
  if (!isAddressRoute(provider)) {
    const endpoint = getProvider(provider).endpoint;
    return { address: endpoint, origin: new URL(endpoint).origin, transport: TRANSPORTS.https, hasKey: true };
  }
  const checked = checkAddress(provider, entry.address);
  if (!checked.ok) return null;
  return {
    address: checked.base,
    origin: checked.origin,
    transport: checked.transport,
    hasKey: isSealed(entry.sealed),
  };
}

// Whether a stored entry has the shape a connection needs. An address route may have no key; a stored key record must
// still be well formed.
export function hasUsableShape(entry) {
  if (!entry || typeof entry.id !== "string" || Object.hasOwn(entry, "token")) return false;
  return isSealed(entry.sealed) || (isAddressRoute(entry.provider) && entry.sealed === undefined);
}

export function connectionFrom(sessionEntry, rememberedEntry) {
  const remembered = !sessionEntry;
  const entry = sessionEntry ?? rememberedEntry;
  const provider = entry?.provider ?? DEFAULT_PROVIDER;
  if (!getProvider(provider) || !hasUsableShape(entry)) return null;
  // A model dropped from the catalog or its route falls back to the default instead of losing the saved connection.
  // An address route has no catalog: an invalid model name is not a connection.
  const model = savedModel(provider, entry.model);
  const route = getModel(provider, model) && routeOf(provider, entry);
  if (!route) return null;
  return {
    entry,
    provider,
    model,
    ...route,
    remembered,
    revision: entry.revision ?? entry.id,
    purpose: entry.provider ? keyPurpose({ provider, origin: route.origin, id: entry.id }) : "token:" + entry.id,
  };
}

// The host permission a connection needs: the provider's fixed host, or the origin of the server address.
export function connectionPermission(connection) {
  return isAddressRoute(connection.provider)
    ? permissionFor(connection.address)
    : providerPermission(getProvider(connection.provider));
}

// What a connection request asks for, checked again in the worker because the page that sent it is not trusted:
// the permission, the origin and (address routes) the address to store, or null. A cloud key is required; an address route's key may be
// empty, and a typed key must be well formed and may travel only over https or to this computer.
export function checkConnectRequest({ providerId, modelId, token, address }) {
  if (!getModel(providerId, modelId)) return null;
  if (!isAddressRoute(providerId)) {
    if (!validCredential(token)) return null;
    const { endpoint } = getProvider(providerId);
    return { permission: providerPermission(getProvider(providerId)), origin: new URL(endpoint).origin };
  }
  const checked = checkAddress(providerId, address);
  if (!checked.ok) return null;
  if (token && (!isValidServerKey(token) || !canSendKey(checked.transport))) return null;
  return { permission: permissionFor(checked.base), origin: checked.origin, address: checked.base };
}

// An empty key field keeps the saved key only for the same provider and the same origin: a key belongs to the exact
// server it was entered for. The key is never moved to another origin.
export function keepsKey(previous, { provider, origin, token }) {
  return !token && previous?.hasKey === true && previous.provider === provider && previous.origin === origin;
}

// The state the settings page and Gmail see. A connection counts only while its host permission is granted.
// `leftover` (only when true, and never sent to Gmail) marks a stored entry (`storedEntry`, readable or not) or a held
// provider permission (`providerPermission`) that no usable connection explains, so Settings still offers Disconnect.
// `leftoverProvider` (only with `leftover`, also never sent to Gmail) names the provider it belongs to, when known.
export function aiStateFrom({
  connection,
  hasPermission,
  verifiedRevision,
  oneClick,
  emailByDefault,
  storedEntry = false,
  providerPermission = false,
  leftoverProvider = null,
}) {
  const active = hasPermission ? connection : null;
  const leftover = !active && (storedEntry === true || providerPermission === true);
  return {
    ...(leftover && { leftover: true }),
    ...(leftover && getProvider(leftoverProvider) && { leftoverProvider }),
    connectionId: active?.revision ?? null,
    provider: active?.provider ?? DEFAULT_PROVIDER,
    model: active?.model ?? DEFAULT_MODEL,
    remembered: active?.remembered === true,
    verified: Boolean(active && verifiedRevision === active.revision),
    includeEmailByDefault: emailByDefault !== false,
    oneClick: oneClickActive(oneClick, { provider: active?.provider, origin: active?.origin }),
    // Gmail gets the transport and never the address or whether a key is stored; the extension's own pages also get both.
    ...(active && { transport: active.transport }),
    ...(active && isAddressRoute(active.provider) && { address: active.address, hasKey: active.hasKey }),
  };
}

// The provider a leftover belongs to: the one provider named by the stored entries (an entry without a provider is a
// legacy entry of DEFAULT_PROVIDER) and the held provider permissions together, or null when they name none or
// several, an entry could not be read, a permission outside the cloud hosts is held, or an entry names no known
// provider.
export function leftoverProviderOf({ entries = [], held = [], unreadable = false, hasOtherPermission = false }) {
  if (unreadable || hasOtherPermission) return null;
  const named = new Set(held);
  for (const entry of entries) {
    if (entry === undefined || entry === null) continue;
    const provider = typeof entry === "object" ? (entry.provider ?? DEFAULT_PROVIDER) : null;
    if (!getProvider(provider)) return null;
    named.add(provider);
  }
  return named.size === 1 ? [...named][0] : null;
}

// The granted origins that are neither a cloud host nor a permission the manifest always grants: the servers the user
// allowed for an address route.
export function heldAddressOrigins(granted = [], { cloud, required }) {
  return granted.filter((origin) => !cloud.includes(origin) && !required.includes(origin));
}

// The permissions "Disconnect and forget" removes: each usable entry's own, or every cloud host and every held
// address origin when an entry is unreadable or none yields a connection, so a credential is never left usable.
export function forgetPermissions({ session, remembered, unreadable, cloud, held }) {
  const entries = [session, remembered].filter((entry) => entry !== undefined && entry !== null);
  const found = [connectionFrom(session, null), connectionFrom(null, remembered)]
    .filter(Boolean)
    .map(connectionPermission);
  // An entry that gives no permission may have been granted any origin, so then everything held goes.
  if (!unreadable && found.length === entries.length && found.length > 0) return uniquePermissions(found);
  return uniquePermissions([...cloud, ...held.map((origin) => ({ origins: [origin] }))]);
}

// The permissions a new connection releases: the previous connection's own, and every granted address origin, except
// the one the new connection uses. A previous entry that could not be read would otherwise leave its site granted.
export function stalePermissions({ previous, held, kept }) {
  const stale = [
    ...(previous ? [connectionPermission(previous)] : []),
    ...held.map((origin) => ({ origins: [origin] })),
  ];
  return uniquePermissions(stale).filter(({ origins: [origin] }) => origin !== kept.origins[0]);
}

// The key of a connection, or "" for a connection without one. A keyless connection never touches the vault.
export async function readKey(connection, unseal) {
  return connection.hasKey ? unseal(connection.entry.sealed, connection.purpose) : "";
}

function uniquePermissions(permissions) {
  const seen = new Set();
  return permissions.filter(({ origins: [origin] }) => !seen.has(origin) && seen.add(origin));
}

// The fields of the AI state that a Gmail tab may read: the route, the model and whether the transport is https, plain
// http or this computer. Never the address, and never a leftover.
export function gmailAiState({ connectionId, provider, model, includeEmailByDefault, oneClick, transport }) {
  return { connectionId, provider, model, includeEmailByDefault, oneClick, transport };
}
