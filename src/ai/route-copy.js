import { LOCAL_ROUTE, TRANSPORTS, isCloudModel } from "./address.js";
import { describeRoute, getProvider, isAddressRoute, models } from "./providers.js";

export const ROUTE_COPY = {
  localPrivacy: "Sent only to an app on this computer.",
  httpsPrivacy: (host) => "The email is sent over https to " + host + ".",
  plainHttpWarning: "Plain http: the email travels unencrypted on your network.",
  qualityNote: "Small local models judge phishing less reliably than the cloud models. Treat the answer as a hint.",
  cloudModelNote: "This model runs on ollama.com, so the email leaves this computer.",
};

// How an own server is reached over the network; this computer has its own wording.
const OWN_SERVER_WAY = { [TRANSPORTS.https]: "over https", [TRANSPORTS.plainHttp]: "over plain http" };

// A bad or missing address gives no host, so the wording falls back to the host-free form instead of throwing.
function hostOf(address) {
  try {
    return new URL(address).host;
  } catch {
    return "";
  }
}

function addressRouteWording({ provider, model, address, transport }, isInGmail) {
  // Gmail's page can read the panel, so it never sees the address.
  if (provider === LOCAL_ROUTE) {
    return isInGmail ? `An app on this computer (${model})` : `An app on this computer at ${address} (${model})`;
  }
  const host = isInGmail ? "" : hostOf(address);
  if (transport === TRANSPORTS.thisComputer) {
    return host
      ? `Your own server on this computer at ${host} (${model})`
      : `Your own server on this computer (${model})`;
  }
  const way = OWN_SERVER_WAY[transport] ?? OWN_SERVER_WAY[TRANSPORTS.https];
  return host ? `Your own server at ${host} (${model}), ${way}` : `Your own server (${model}), ${way}`;
}

// The https sentence names the host, and Gmail never gets a host, so there it is empty (the spec words this line for Settings only).
function addressPrivacy({ provider, address, transport }, isInGmail) {
  if (provider === LOCAL_ROUTE || transport === TRANSPORTS.thisComputer) return ROUTE_COPY.localPrivacy;
  if (transport === TRANSPORTS.plainHttp) return ROUTE_COPY.plainHttpWarning;
  const host = isInGmail ? "" : hostOf(address);
  return host ? ROUTE_COPY.httpsPrivacy(host) : "";
}

// What the panel, the popup and Settings say about where a review goes. `isInGmail` hides the address.
export function routeFacts(input, { isInGmail }) {
  const { provider, model, transport } = input;
  const providerName = getProvider(provider).name;
  if (!isAddressRoute(provider)) {
    return {
      route: describeRoute(provider, model),
      account: providerName,
      modelLabel: models[model],
      providerName,
      privacy: getProvider(provider).privacy,
      warnings: [],
    };
  }
  const warnings = [];
  if (transport === TRANSPORTS.plainHttp) warnings.push(ROUTE_COPY.plainHttpWarning);
  if (isCloudModel(model)) warnings.push(ROUTE_COPY.cloudModelNote);
  return {
    route: addressRouteWording(input, isInGmail),
    account: "",
    modelLabel: model,
    providerName,
    privacy: addressPrivacy(input, isInGmail),
    warnings,
  };
}
