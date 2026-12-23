(() => {
  // src/settings.js
  var sensitivities = {
    high: { name: "High", suspicious: 15, likely: 55 },
    standard: { name: "Standard", suspicious: 25, likely: 65 }
  };
  var unreadSettings = {
    mode: "automatic",
    autoHeaders: false,
    autoHeadersTargeted: false,
    sensitivity: "standard",
    allowlist: [],
    warnLinks: true,
    listMarkers: true
  };
  var preferenceKeys = ["mode", "autoHeaders", "autoHeadersTargeted", "sensitivity", "warnLinks", "listMarkers"];
  var TRUSTED_SENDERS = "trustedSenders";
  var READ_SETTINGS = "read-settings";
  var READ_RETRY_DELAYS = [250, 1e3, 4e3];
  function deliver(listener, value) {
    try {
      listener(value);
    } catch (error2) {
      console.error(error2);
    }
  }
  function normalizeSensitivity(value) {
    return typeof value === "string" && Object.hasOwn(sensitivities, value) ? value : "standard";
  }
  var LABELS = {
    safe: "Safe",
    suspicious: "Suspicious",
    likely: "Likely phishing",
    unable: "Unable to check"
  };
  var STATUS = { checked: "checked", unavailable: "unavailable" };
  function isChecked(result) {
    return result?.status === STATUS.checked;
  }
  function isWarning(label) {
    return label === LABELS.suspicious || label === LABELS.likely;
  }
  var UNVOUCHED_LABEL = "Can’t vouch for this sender";
  function shownLabel(result) {
    return result?.label === LABELS.safe && result.unvouched ? UNVOUCHED_LABEL : result?.label;
  }
  function displayRiskLabel(label) {
    return label === LABELS.safe ? "No strong warning signs" : label;
  }
  function riskLabel(score, sensitivity) {
    const { suspicious, likely } = sensitivities[normalizeSensitivity(sensitivity)];
    if (score >= likely) return LABELS.likely;
    if (score >= suspicious) return LABELS.suspicious;
    return LABELS.safe;
  }

  // src/ai/address.js
  var TRANSPORTS = { thisComputer: "this-computer", https: "https", plainHttp: "plain-http" };
  var LOCAL_ROUTE = "local";
  var MODEL_NAME_MAX = 200;
  var UNSAFE_MODEL_CHARACTERS = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/u;
  var CLOUD_MODEL_SUFFIX = /[:-]cloud$/iu;
  function isValidModelName(name) {
    return typeof name === "string" && name.length >= 1 && name.length <= MODEL_NAME_MAX && !UNSAFE_MODEL_CHARACTERS.test(name);
  }
  function isCloudModel(name) {
    return CLOUD_MODEL_SUFFIX.test(name);
  }

  // src/ai/credential-check.js
  var MAX_MODEL_LIST_BYTES = 256 * 1024;

  // src/ai/providers.js
  var models = {
    "gpt-6-luna": "GPT-6 Luna",
    "claude-haiku-5.5": "Claude Haiku 5.5",
    "gpt-6.1-terra": "GPT-6.1 Terra",
    "claude-sonnet-5.5": "Claude Sonnet 5.5",
    "gpt-6.2-sol": "GPT-6.2 Sol",
    "claude-opus-5.5": "Claude Opus 5.5",
    "gpt-6.2-astra": "GPT-6.2 Astra",
    "claude-sonnet-5": "Claude Sonnet 5",
    "gpt-6.1-sol": "GPT-6.1 Sol",
    "claude-opus-5": "Claude Opus 5",
    "gpt-6-sol": "GPT-6 Sol",
    "claude-opus-4.8": "Claude Opus 4.8",
    "gpt-6-astra": "GPT-6 Astra",
    "claude-sonnet-4.6": "Claude Sonnet 4.6",
    "gpt-5.6-sol": "GPT-5.6 Sol",
    "gpt-5.6-terra": "GPT-5.6 Terra",
    "gpt-5.6-luna": "GPT-5.6 Luna"
  };
  var ADDRESS_ROUTE_VENDOR = "server";
  var ROUTED = ["openrouter"];
  var OPENAI_ONLY = ["openai"];
  var GPT_ROUTES = [...ROUTED, ...OPENAI_ONLY];
  var CLAUDE_ROUTES = [...ROUTED, "anthropic"];
  var modelRoutes = {
    "gpt-6-luna": GPT_ROUTES,
    "claude-haiku-5.5": CLAUDE_ROUTES,
    "gpt-6.1-terra": GPT_ROUTES,
    "claude-sonnet-5.5": CLAUDE_ROUTES,
    "gpt-6.2-sol": OPENAI_ONLY,
    "claude-opus-5.5": CLAUDE_ROUTES,
    "gpt-6.2-astra": OPENAI_ONLY,
    "claude-sonnet-5": CLAUDE_ROUTES,
    "gpt-6.1-sol": GPT_ROUTES,
    "claude-opus-5": CLAUDE_ROUTES,
    "gpt-6-sol": GPT_ROUTES,
    "claude-opus-4.8": CLAUDE_ROUTES,
    "gpt-6-astra": GPT_ROUTES,
    "claude-sonnet-4.6": CLAUDE_ROUTES,
    "gpt-5.6-sol": GPT_ROUTES,
    "gpt-5.6-terra": GPT_ROUTES,
    "gpt-5.6-luna": GPT_ROUTES
  };
  var vendors = {
    openai: { vendor: "openai", name: "OpenAI", hosts: ["azure"], hostName: "Azure" },
    anthropic: {
      vendor: "anthropic",
      name: "Anthropic",
      hosts: ["amazon-bedrock", "google-vertex"],
      hostName: "Amazon Bedrock or Google Vertex"
    }
  };
  var ROUTED_PRIVACY = "OpenRouter routes only to zero-data-retention hosts (Azure for GPT models; Amazon Bedrock or Google Vertex for Claude).";
  var providers = {
    openrouter: {
      name: "OpenRouter",
      label: "OpenRouter direct",
      credential: "OpenRouter API key",
      keyPage: "https://openrouter.ai/keys",
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      via: ["OpenRouter"],
      privacy: ROUTED_PRIVACY
    },
    openai: {
      name: "OpenAI",
      label: "OpenAI direct",
      credential: "OpenAI API key",
      keyPage: "https://platform.openai.com/api-keys",
      endpoint: "https://api.openai.com/v1/chat/completions",
      via: [],
      privacy: "The request disables optional response storage. OpenAI’s API retention terms apply."
    },
    anthropic: {
      name: "Anthropic",
      label: "Anthropic direct",
      credential: "Anthropic API key",
      keyPage: "https://platform.claude.com/settings/keys",
      endpoint: "https://api.anthropic.com/v1/messages",
      via: [],
      privacy: "Anthropic’s API retention terms apply."
    },
    // The address routes have no fixed host: the address, the model and the key are the user's. Their privacy line
    // depends on the address, so it comes from `route-copy.js`.
    local: {
      name: "Local model",
      label: "Local model",
      isAddressRoute: true,
      credential: "key",
      keyOptional: true,
      via: []
    },
    own: { name: "Own server", label: "Own server", isAddressRoute: true, credential: "key", keyOptional: true, via: [] }
  };
  function isAddressRoute(providerId) {
    return Object.hasOwn(providers, providerId) && providers[providerId].isAddressRoute === true;
  }
  function getProvider(id) {
    return Object.hasOwn(providers, id) ? providers[id] : null;
  }
  var vendorOf = (modelId) => modelId.startsWith("claude-") ? vendors.anthropic : vendors.openai;
  function getModel(providerId, modelId) {
    if (isAddressRoute(providerId)) return isValidModelName(modelId) ? { vendor: ADDRESS_ROUTE_VENDOR } : null;
    if (!getProvider(providerId) || typeof modelId !== "string" || !Object.hasOwn(models, modelId)) return null;
    if (!modelRoutes[modelId].includes(providerId)) return null;
    return { ...vendorOf(modelId) };
  }
  function describeRoute(providerId, modelId) {
    const model = getModel(providerId, modelId);
    const label = models[modelId];
    if (providers[providerId].via.length === 0) return `${providers[providerId].name} (${label})`;
    return `${[...providers[providerId].via, model.hostName].join(" → ")} (${model.name} ${label})`;
  }

  // src/ai/route-copy.js
  var ROUTE_COPY = {
    localPrivacy: "Sent only to an app on this computer.",
    httpsPrivacy: (host) => "The email is sent over https to " + host + ".",
    plainHttpWarning: "Plain http: the email travels unencrypted on your network.",
    qualityNote: "Small local models judge phishing less reliably than the cloud models. Treat the answer as a hint.",
    cloudModelNote: "This model runs on ollama.com, so the email leaves this computer."
  };
  var OWN_SERVER_WAY = { [TRANSPORTS.https]: "over https", [TRANSPORTS.plainHttp]: "over plain http" };
  function hostOf(address2) {
    try {
      return new URL(address2).host;
    } catch {
      return "";
    }
  }
  function addressRouteWording({ provider, model, address: address2, transport }, isInGmail) {
    if (provider === LOCAL_ROUTE) {
      return isInGmail ? `An app on this computer (${model})` : `An app on this computer at ${address2} (${model})`;
    }
    const host = isInGmail ? "" : hostOf(address2);
    if (transport === TRANSPORTS.thisComputer) {
      return host ? `Your own server on this computer at ${host} (${model})` : `Your own server on this computer (${model})`;
    }
    const way = OWN_SERVER_WAY[transport] ?? OWN_SERVER_WAY[TRANSPORTS.https];
    return host ? `Your own server at ${host} (${model}), ${way}` : `Your own server (${model}), ${way}`;
  }
  function addressPrivacy({ provider, address: address2, transport }, isInGmail) {
    if (provider === LOCAL_ROUTE || transport === TRANSPORTS.thisComputer) return ROUTE_COPY.localPrivacy;
    if (transport === TRANSPORTS.plainHttp) return ROUTE_COPY.plainHttpWarning;
    const host = isInGmail ? "" : hostOf(address2);
    return host ? ROUTE_COPY.httpsPrivacy(host) : "";
  }
  function routeFacts(input, { isInGmail }) {
    const { provider, model, transport } = input;
    const providerName = getProvider(provider).name;
    if (!isAddressRoute(provider)) {
      return {
        route: describeRoute(provider, model),
        account: providerName,
        modelLabel: models[model],
        providerName,
        privacy: getProvider(provider).privacy,
        warnings: []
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
      warnings
    };
  }

  // src/session/settings.js
  function settleSettings(previous, incoming) {
    if (!incoming?.trustedUnavailable || !previous || previous.trustedUnavailable) return incoming;
    const { trustedUnavailable: _unavailable, ...settings2 } = incoming;
    return { ...settings2, allowlist: previous.allowlist };
  }

  // src/session/extension-context.js
  var CONTEXT_LOST = "Extension context invalidated.";
  function isContextLoss(error2) {
    return /extension context invalidated/iu.test(String(error2?.message ?? ""));
  }
  function createExtensionContext(chromeOf = () => globalThis.chrome) {
    let lost = false;
    const listeners2 = /* @__PURE__ */ new Set();
    function lose() {
      if (lost) return;
      lost = true;
      for (const listener of listeners2) {
        try {
          listener();
        } catch {
        }
      }
    }
    function alive() {
      if (lost) return false;
      let id;
      try {
        id = chromeOf()?.runtime?.id;
      } catch {
        id = void 0;
      }
      if (typeof id !== "string" || id === "") lose();
      return !lost;
    }
    return {
      alive,
      get lost() {
        return lost;
      },
      // Hears the loss once, when it is first noticed.
      onLost(listener) {
        listeners2.add(listener);
      },
      // A synchronous extension call: its value, or `fallback` when the context is lost (the call is then not made) or
      // the call throws the loss. Any other error is passed on.
      call(run, fallback) {
        if (!alive()) return fallback;
        try {
          return run(chromeOf());
        } catch (error2) {
          if (!isContextLoss(error2)) throw error2;
          lose();
          return fallback;
        }
      },
      // An extension call that returns a promise. Never throws: a lost context rejects without making the call, and a
      // call that throws or rejects with the loss also marks the context lost.
      request(run) {
        if (!alive()) return Promise.reject(new Error(CONTEXT_LOST));
        const noticed = (error2) => {
          if (isContextLoss(error2)) lose();
          throw error2;
        };
        try {
          return Promise.resolve(run(chromeOf())).catch(noticed);
        } catch (error2) {
          return Promise.reject(error2).catch(noticed);
        }
      }
    };
  }
  var extensionContext = createExtensionContext();

  // src/browser.js
  var RESULTS_PORT = "gmail-phishing-check:results";
  var HEADER_PORT = "gmail-phishing-check:headers:";
  var OPEN_HEADER_IMPORT = "gmail-phishing-check:open-header-import";
  var OPEN_AI_SETTINGS = "gmail-phishing-check:open-ai-settings";
  var CHECK_MESSAGE = "check-message";
  var SHOW_HEADER_IMPORT_MESSAGE = "show-header-import-message";
  function send(message) {
    return extensionContext.request((api) => api.runtime.sendMessage(message));
  }
  async function readSettings() {
    const response = await send({ type: READ_SETTINGS });
    if (!response?.settings) throw new Error("Private settings are unavailable.");
    return response.settings;
  }
  function watchSettings(listener) {
    let revision = 0;
    let delivered = null;
    function refresh(attempt = 0) {
      const expected = ++revision;
      const retryLater = () => {
        if (extensionContext.lost) return;
        if (attempt < READ_RETRY_DELAYS.length)
          setTimeout(() => {
            if (expected === revision) refresh(attempt + 1);
          }, READ_RETRY_DELAYS[attempt]);
      };
      readSettings().then(
        (settings2) => {
          if (expected !== revision) return;
          delivered = settleSettings(delivered, settings2);
          deliver(listener, delivered);
          if (settings2.trustedUnavailable) retryLater();
        },
        () => {
          if (expected !== revision) return;
          if (!delivered) {
            delivered = unreadSettings;
            deliver(listener, unreadSettings);
          }
          retryLater();
        }
      );
    }
    extensionContext.call(
      (api) => api.storage.onChanged.addListener((changes, area) => {
        if (area === "sync" && [...preferenceKeys, "allowlist"].some((key) => changes[key]) || area === "local" && changes[TRUSTED_SENDERS])
          refresh();
      })
    );
    refresh();
  }
  function openAiSettings() {
    return send({ type: OPEN_AI_SETTINGS });
  }
  function onResultsConnection(listener) {
    extensionContext.call((api) => {
      const popup = api.runtime.getURL("popup.html");
      api.runtime.onConnect.addListener((port) => {
        if (port.name === RESULTS_PORT && port.sender?.id === api.runtime.id && port.sender.url?.split("#", 1)[0] === popup)
          listener(port);
      });
    });
  }
  function openHeaderImportFromGmail(messageId) {
    return send({ type: OPEN_HEADER_IMPORT, messageId });
  }
  function onHeaderConnection(listener) {
    extensionContext.call((api) => {
      const headerPage = api.runtime.getURL("headers.html");
      api.runtime.onConnect.addListener((port) => {
        if (!port.name.startsWith(HEADER_PORT) || port.sender?.id !== api.runtime.id || port.sender?.url?.split("#", 1)[0] !== headerPage)
          return;
        listener(port, port.name.slice(HEADER_PORT.length));
      });
    });
  }

  // src/detection/catalog.js
  var defaultCatalog = {
    brands: [
      {
        name: "Amazon",
        aliases: ["amazon"],
        domains: [
          "amazon.com",
          "amazon.co.uk",
          "amazon.de",
          "amazon.ca",
          "amazon.co.jp",
          "amazon.com.au",
          "amazon.in",
          "amazon.ae",
          "amazon.sa",
          "amazon.eg",
          "amazon.fr",
          "amazon.it",
          "amazon.es",
          "amazon.com.mx",
          "amazon.com.br",
          "amazon.nl",
          "amazon.pl",
          "amazon.se",
          "amazon.com.tr",
          "amazon.sg",
          "amazon.ie",
          "amazon.co.za",
          "com.be",
          "amzn.to",
          "amzn.com"
        ]
      },
      { name: "Apple", aliases: ["apple", "icloud", "app store"], domains: ["apple.com", "icloud.com", "apple.co"] },
      {
        name: "Google",
        aliases: ["google", "gmail", "google workspace"],
        domains: ["google.com", "gmail.com", "googlemail.com", "youtube.com"]
      },
      {
        name: "Microsoft",
        aliases: [
          "microsoft",
          "microsoft outlook",
          "outlook com",
          "outlook team",
          "microsoft 365",
          "sharepoint",
          "onedrive",
          "microsoft teams",
          "microsoft account",
          "office 365"
        ],
        domains: [
          "microsoft.com",
          "outlook.com",
          "live.com",
          "office.com",
          "microsoftonline.com",
          "microsoft365.com",
          "hotmail.com",
          "sharepointonline.com",
          "mail.microsoft",
          "aka.ms"
        ],
        contentHosts: ["sharepoint.com"]
      },
      {
        name: "PayPal",
        aliases: ["paypal"],
        domains: [
          "paypal.com",
          "paypal.me",
          "paypalobjects.com",
          "paypal.de",
          "paypal.co.uk",
          "paypal.fr",
          "paypal.it",
          "paypal.es",
          "paypal.ca",
          "paypal.com.au"
        ]
      },
      {
        name: "Dropbox",
        aliases: ["dropbox"],
        domains: [
          "dropbox.com",
          "dropboxmail.com",
          "docsend.com",
          "dropboxteam.com",
          "dropboxpartners.com",
          "dropboxapi.com",
          "dropboxstatic.com",
          "db.tt",
          "hellosign.com"
        ],
        contentHosts: ["dropboxusercontent.com"]
      },
      { name: "Netflix", aliases: ["netflix"], domains: ["netflix.com"] },
      {
        name: "DHL",
        aliases: ["dhl"],
        domains: [
          "dhl.com",
          "dhl.de",
          "dhl.cz",
          "dpdhl.com",
          "dhl-news.com",
          "dhl.co.uk",
          "dhl.nl",
          "dhl.fr",
          "dhl.it",
          "dhl.es",
          "dhl.com.au"
        ]
      },
      { name: "FedEx", aliases: ["fedex"], domains: ["fedex.com"] },
      { name: "LinkedIn", aliases: ["linkedin"], domains: ["linkedin.com"] },
      {
        name: "Meta",
        aliases: ["facebook", "instagram", "meta platforms", "facebook security", "instagram security"],
        domains: ["fb.com", "facebook.com", "facebookmail.com", "instagram.com", "meta.com", "metamail.com"]
      },
      { name: "WhatsApp", aliases: ["whatsapp"], domains: ["whatsapp.com"] },
      { name: "DocuSign", aliases: ["docusign"], domains: ["docusign.com", "docusign.net"] },
      { name: "Adobe", aliases: ["adobe", "adobe sign", "adobe acrobat"], domains: ["adobe.com", "adobesign.com"] },
      { name: "Coinbase", aliases: ["coinbase"], domains: ["coinbase.com"] },
      { name: "Wells Fargo", aliases: ["wells fargo", "wellsfargo"], domains: ["wellsfargo.com"] },
      {
        name: "Chase",
        aliases: ["chase bank", "jpmorgan chase", "chase online", "chase security"],
        domains: ["chase.com", "chase.co.uk"]
      },
      {
        name: "UPS",
        aliases: ["united parcel service", "ups express", "ups delivery", "ups tracking"],
        domains: ["ups.com", "upsemail.com"]
      },
      { name: "USPS", aliases: ["usps", "united states postal service", "us postal service"], domains: ["usps.com"] },
      {
        name: "Zoom",
        aliases: ["zoom video", "zoom meeting", "zoom video communications", "zoom workplace"],
        domains: ["zoom.us", "zoom.com"]
      },
      { name: "WeTransfer", aliases: ["wetransfer", "we transfer"], domains: ["wetransfer.com", "we.tl"] },
      { name: "Booking.com", aliases: ["booking com"], domains: ["booking.com"] },
      // Czech brands, from each organisation's own site or security page (checked 2026-11-24).
      { name: "Česká spořitelna", aliases: ["ceska sporitelna", "csas"], domains: ["csas.cz"] },
      { name: "Komerční banka", aliases: ["komercni banka"], domains: ["kb.cz"] },
      { name: "Fio banka", aliases: ["fio banka"], domains: ["fio.cz"] },
      { name: "Zásilkovna", aliases: ["zasilkovna", "packeta"], domains: ["zasilkovna.cz", "packeta.com", "packeta.sk"] },
      { name: "Česká pošta", aliases: ["ceska posta"], domains: ["ceskaposta.cz", "cpost.cz", "postaonline.cz"] },
      { name: "Alza", aliases: ["alza", "alza cz"], domains: ["alza.cz", "alza.sk"] },
      {
        name: "Steam",
        aliases: ["steam support", "steam guard", "steam community", "valve corporation"],
        domains: ["steampowered.com", "steamcommunity.com"]
      },
      // Each domain confirmed on the brand's own site or help pages (checked 2026-11-25; sources in the
      // commit message). Aliases that are ordinary words elsewhere ("wise", "ppl") are multi-word only.
      { name: "Air Bank", aliases: ["air bank", "airbank"], domains: ["airbank.cz"] },
      // PPL's own page names DHL addresses as genuine PPL senders; PPL belongs to DHL.
      { name: "PPL", aliases: ["ppl cz", "ppl parcel"], domains: ["ppl.cz", "dhl.com", "dhl.de", "dhl.cz"] },
      { name: "Wise", aliases: ["wise payments", "wise account", "wise business"], domains: ["wise.com"] },
      { name: "Spotify", aliases: ["spotify"], domains: ["spotify.com"] },
      { name: "Royal Mail", aliases: ["royal mail"], domains: ["royalmail.com", "royalmailgroup.com"] },
      { name: "PostNL", aliases: ["postnl"], domains: ["postnl.nl", "postnl.be"] },
      // laposte.net is also La Poste's own mailbox service, whose notifications come from it, so it is not listed as free mail.
      { name: "La Poste", aliases: ["la poste"], domains: ["laposte.fr", "laposte.net"] },
      // Names that are ordinary words, or one letter from one (moneta is "coin", poste is "post", rohlík is a bread
      // roll): brands.js treats their keys as generic, and the aliases are multi-word, so only a claim of the brand counts.
      { name: "Moneta", aliases: ["moneta money bank"], domains: ["moneta.cz"] },
      { name: "Revolut", aliases: ["revolut"], domains: ["revolut.com"] },
      { name: "Poste Italiane", aliases: ["poste italiane"], domains: ["poste.it", "posteitaliane.it"] },
      { name: "Rohlík", aliases: ["rohlik cz", "rohlik group"], domains: ["rohlik.cz", "rohlikgroup.com"] },
      // From each brand's own security pages (checked 2026-11-25). M&T: "email from an @mtb.com domain"
      // (mtb.com/library/article/url-spoofing-seo-poisoning-and-browser-attacks); sign-in on mtb.com. Schwab: "Check the
      // sender's domain name in the email address (john.doe@schwab.com)" (schwab.com/schwabsafe/security-knowledge-center);
      // sign-in on client.schwab.com; TD Ameritrade clients moved to Schwab (schwab.com/welcome-to-schwab), so
      // tdameritrade.com stays a Schwab domain. "Schwab" is also a surname, so its key is generic and only the full name
      // claims it. Trust Wallet: "Legitimate Trust Wallet communications come only from @trustwallet.com"
      // (support.trustwallet.com, article 717194, dated 2026-07-01).
      { name: "M&T Bank", aliases: ["m t bank", "m&t bank"], domains: ["mtb.com"] },
      { name: "Charles Schwab", aliases: ["charles schwab"], domains: ["schwab.com", "tdameritrade.com"] },
      { name: "Trust Wallet", aliases: ["trust wallet"], domains: ["trustwallet.com"] },
      // ČSOB's "trusted domains" list (csob.cz/bezpecnost) and its group page (csob.cz/skupina-csob), plus ČSOB Slovakia.
      // Group companies' own brands (Patria, usetreno.cz, Skip Pay) are left out: they don't send as ČSOB.
      {
        name: "ČSOB",
        aliases: ["csob"],
        domains: [
          "csob.cz",
          "csobleasing.cz",
          "csobstavebni.cz",
          "csobhypotecni.cz",
          "csobpoj.cz",
          "csob-penze.cz",
          "csob.sk"
        ]
      }
    ],
    freeMail: /* @__PURE__ */ new Set([
      "gmail.com",
      "googlemail.com",
      "outlook.com",
      "hotmail.com",
      "live.com",
      "yahoo.com",
      "aol.com",
      "icloud.com",
      "mail.com",
      "proton.me",
      "protonmail.com",
      "seznam.cz",
      "email.cz",
      "post.cz",
      "centrum.cz"
    ]),
    // Hosted sign-in services that companies send their staff to; a sign-in link there is not an off-domain lure.
    identityProviders: /* @__PURE__ */ new Set([
      "okta.com",
      "oktapreview.com",
      "onelogin.com",
      "auth0.com",
      "duosecurity.com",
      "pingidentity.com",
      "jumpcloud.com"
    ]),
    shorteners: /* @__PURE__ */ new Set([
      "bit.ly",
      "tinyurl.com",
      "t.co",
      "is.gd",
      "cutt.ly",
      "rb.gy",
      "rebrand.ly",
      "shorturl.at",
      "ow.ly",
      "buff.ly",
      "tiny.cc",
      "v.gd",
      "t.ly",
      "s.id",
      "bit.do",
      "qrco.de"
    ]),
    unusualSuffixes: /* @__PURE__ */ new Set(["click", "link", "top", "xyz", "zip", "mov"])
  };

  // node_modules/tldts-core/dist/es6/src/domain.js
  function shareSameDomainSuffix(hostname, vhost) {
    if (hostname.endsWith(vhost)) {
      return hostname.length === vhost.length || hostname[hostname.length - vhost.length - 1] === ".";
    }
    return false;
  }
  function extractDomainWithSuffix(hostname, publicSuffix) {
    const publicSuffixIndex = hostname.length - publicSuffix.length - 2;
    const lastDotBeforeSuffixIndex = hostname.lastIndexOf(".", publicSuffixIndex);
    if (lastDotBeforeSuffixIndex === -1) {
      return hostname;
    }
    return hostname.slice(lastDotBeforeSuffixIndex + 1);
  }
  function getDomain(suffix, hostname, options) {
    if (options.validHosts !== null) {
      const validHosts = options.validHosts;
      for (const vhost of validHosts) {
        if (
          /*@__INLINE__*/
          shareSameDomainSuffix(hostname, vhost)
        ) {
          return vhost;
        }
      }
    }
    let numberOfLeadingDots = 0;
    if (hostname.startsWith(".")) {
      while (numberOfLeadingDots < hostname.length && hostname[numberOfLeadingDots] === ".") {
        numberOfLeadingDots += 1;
      }
    }
    if (suffix.length === hostname.length - numberOfLeadingDots) {
      return null;
    }
    return (
      /*@__INLINE__*/
      extractDomainWithSuffix(hostname, suffix)
    );
  }

  // node_modules/tldts-core/dist/es6/src/domain-without-suffix.js
  function getDomainWithoutSuffix(domain, suffix) {
    return domain.slice(0, -suffix.length - 1);
  }

  // node_modules/tldts-core/dist/es6/src/extract-hostname.js
  var charCodeAt = String.prototype.charCodeAt;
  var CONTROL_CHARS = /[\t\n\r]/g;
  var HAS_CONTROL_CHAR = /[\t\n\r]/;
  var FORBIDDEN_DOMAIN_CHAR = /[\x00-\x20#%/:<>?@[\\\]^|\x7f]/;
  var extractedHostnameValidated = false;
  var extractedBracketedHost = false;
  function isValidHostnameChar(code) {
    return code >= 97 && code <= 122 || // a-z
    code >= 48 && code <= 57 || // 0-9
    code > 127 || // non-ASCII (accepted, not punycode-checked)
    code >= 65 && code <= 90 || // A-Z (becomes valid once lowercased)
    code === 45 || // '-'
    code === 95;
  }
  function noHostname(url, urlIsValidHostname, validate) {
    return HAS_CONTROL_CHAR.test(url) ? extractHostname(url.replace(CONTROL_CHARS, ""), urlIsValidHostname, validate) : null;
  }
  function isSchemeChar(code) {
    return (code | 32) >= 97 && (code | 32) <= 122 || // [a-zA-Z] (fold letters only)
    code >= 48 && code <= 57 || // [0, 9]
    code === 46 || // '.'
    code === 45 || // '-'
    code === 43;
  }
  function decodeHostname(hostname) {
    let decoded2;
    try {
      decoded2 = decodeURIComponent(hostname);
    } catch (_a) {
      return null;
    }
    if (FORBIDDEN_DOMAIN_CHAR.test(decoded2)) {
      return null;
    }
    let end = decoded2.length;
    while (end > 1 && charCodeAt.call(decoded2, end - 1) === 46) {
      end -= 1;
    }
    return decoded2.slice(0, end).toLowerCase();
  }
  function isScheme(url, start, end) {
    const first = charCodeAt.call(url, start) | 32;
    if (start === end || first < 97 || first > 122) {
      return false;
    }
    for (let i = start + 1; i < end; i += 1) {
      if (!isSchemeChar(charCodeAt.call(url, i))) {
        return false;
      }
    }
    return true;
  }
  function getSpecialScheme(url, schemeStart, colonIndex) {
    const length = colonIndex - schemeStart;
    const c0 = charCodeAt.call(url, schemeStart) | 32;
    if (length === 2) {
      return c0 === 119 && (charCodeAt.call(url, schemeStart + 1) | 32) === 115 ? 1 : 0;
    } else if (length === 3) {
      const c1 = charCodeAt.call(url, schemeStart + 1) | 32;
      const c2 = charCodeAt.call(url, schemeStart + 2) | 32;
      if (c0 === 119 && c1 === 115 && c2 === 115)
        return 1;
      if (c0 === 102 && c1 === 116 && c2 === 112)
        return 1;
      return 0;
    } else if (length === 4) {
      const c1 = charCodeAt.call(url, schemeStart + 1) | 32;
      const c2 = charCodeAt.call(url, schemeStart + 2) | 32;
      const c3 = charCodeAt.call(url, schemeStart + 3) | 32;
      if (c0 === 104 && c1 === 116 && c2 === 116 && c3 === 112)
        return 1;
      if (c0 === 102 && c1 === 105 && c2 === 108 && c3 === 101)
        return 2;
      return 0;
    } else if (length === 5) {
      return c0 === 104 && (charCodeAt.call(url, schemeStart + 1) | 32) === 116 && (charCodeAt.call(url, schemeStart + 2) | 32) === 116 && (charCodeAt.call(url, schemeStart + 3) | 32) === 112 && (charCodeAt.call(url, schemeStart + 4) | 32) === 115 ? 1 : 0;
    }
    return 0;
  }
  function extractHostname(url, urlIsValidHostname, validate = false) {
    let start = 0;
    let end = url.length;
    let hasUpper = false;
    let failedValidation = false;
    let isSpecial = true;
    extractedHostnameValidated = false;
    extractedBracketedHost = false;
    if (!urlIsValidHostname) {
      while (start < url.length && charCodeAt.call(url, start) <= 32) {
        start += 1;
      }
      if (charCodeAt.call(url, start + 4) === 58 && (charCodeAt.call(url, start) | 32) === 100 && (charCodeAt.call(url, start + 1) | 32) === 97 && (charCodeAt.call(url, start + 2) | 32) === 116 && (charCodeAt.call(url, start + 3) | 32) === 97 || charCodeAt.call(url, start + 10) === 58 && (charCodeAt.call(url, start) | 32) === 106 && (charCodeAt.call(url, start + 1) | 32) === 97 && (charCodeAt.call(url, start + 2) | 32) === 118 && (charCodeAt.call(url, start + 3) | 32) === 97 && (charCodeAt.call(url, start + 4) | 32) === 115 && (charCodeAt.call(url, start + 5) | 32) === 99 && (charCodeAt.call(url, start + 6) | 32) === 114 && (charCodeAt.call(url, start + 7) | 32) === 105 && (charCodeAt.call(url, start + 8) | 32) === 112 && (charCodeAt.call(url, start + 9) | 32) === 116) {
        return null;
      }
      while (end > start + 1 && charCodeAt.call(url, end - 1) <= 32) {
        end -= 1;
      }
      if ((charCodeAt.call(url, start) === 47 || charCodeAt.call(url, start) === 92) && (charCodeAt.call(url, start + 1) === 47 || charCodeAt.call(url, start + 1) === 92)) {
        start += 2;
        while (charCodeAt.call(url, start) === 47 || charCodeAt.call(url, start) === 92) {
          start += 1;
        }
      } else {
        let indexOfProtocol = charCodeAt.call(url, start + 4) === 115 ? start + 5 : start + 4;
        if (charCodeAt.call(url, start) !== 104 || charCodeAt.call(url, start + 1) !== 116 || charCodeAt.call(url, start + 2) !== 116 || charCodeAt.call(url, start + 3) !== 112 || charCodeAt.call(url, indexOfProtocol) !== 58 || charCodeAt.call(url, indexOfProtocol + 1) !== 47) {
          indexOfProtocol = url.indexOf(":/", start);
        }
        if (indexOfProtocol !== -1) {
          const special = getSpecialScheme(url, start, indexOfProtocol);
          if (special === 1) {
            start = indexOfProtocol + 2;
            while (charCodeAt.call(url, start) === 47 || charCodeAt.call(url, start) === 92) {
              start += 1;
            }
          } else if (special === 2) {
            start = indexOfProtocol + 1;
            let slashes = 0;
            while ((charCodeAt.call(url, start) === 47 || charCodeAt.call(url, start) === 92) && slashes < 2) {
              start += 1;
              slashes += 1;
            }
            if (slashes < 2) {
              return noHostname(url, urlIsValidHostname, validate);
            }
          } else if (!isScheme(url, start, start + 1)) {
            indexOfProtocol = -1;
          } else {
            for (let i = start; i < indexOfProtocol; i += 1) {
              const code = charCodeAt.call(url, i);
              if (!isSchemeChar(code)) {
                if (code === 9 || code === 10 || code === 13) {
                  return extractHostname(url.replace(CONTROL_CHARS, ""), urlIsValidHostname, validate);
                }
                if (code === 58 && getSpecialScheme(url, start, i) !== 1) {
                  for (let j = i; j < indexOfProtocol; j += 1) {
                    const c = charCodeAt.call(url, j);
                    if (c === 47 || c === 92 || c === 63 || c === 35) {
                      indexOfProtocol = -1;
                      break;
                    }
                  }
                  if (indexOfProtocol !== -1) {
                    return noHostname(url, urlIsValidHostname, validate);
                  }
                }
                indexOfProtocol = -1;
                break;
              }
            }
            if (indexOfProtocol !== -1) {
              if (charCodeAt.call(url, indexOfProtocol + 2) === 47) {
                isSpecial = false;
                start = indexOfProtocol + 3;
              } else {
                return noHostname(url, urlIsValidHostname, validate);
              }
            }
          }
        }
        if (indexOfProtocol === -1 && charCodeAt.call(url, start) !== 91) {
          let indexOfColon = -1;
          for (let i = start; i < end; i += 1) {
            const code = charCodeAt.call(url, i);
            if (code === 9 || code === 10 || code === 13) {
              return extractHostname(url.replace(CONTROL_CHARS, ""), urlIsValidHostname, validate);
            }
            if (code === 58) {
              indexOfColon = i;
              break;
            }
            if (code === 47 || code === 92 || code === 63 || code === 35) {
              break;
            }
          }
          if (indexOfColon !== -1) {
            const special = getSpecialScheme(url, start, indexOfColon);
            let hasIdentifier = false;
            for (let i = special === 2 ? end : indexOfColon + 1; i < end; i += 1) {
              const code = charCodeAt.call(url, i);
              if (code === 47 || code === 92 || code === 63 || code === 35) {
                break;
              }
              if (code === 64) {
                hasIdentifier = true;
                break;
              }
            }
            if (!hasIdentifier) {
              let allDigits = special === 0;
              let i = indexOfColon + 1;
              for (; i < end; i += 1) {
                const code = charCodeAt.call(url, i);
                if (code === 47 || code === 92 || code === 63 || code === 35) {
                  break;
                }
                if (code < 48 || code > 57) {
                  allDigits = false;
                  break;
                }
              }
              if (i === indexOfColon + 1) {
                allDigits = false;
              }
              if (!allDigits) {
                if (special === 0) {
                  let isBareIpv6 = false;
                  for (let j = indexOfColon + 1; j < end; j += 1) {
                    const code = charCodeAt.call(url, j);
                    if (code === 47 || code === 92 || code === 63 || code === 35) {
                      break;
                    }
                    if (code === 58) {
                      isBareIpv6 = true;
                      break;
                    }
                  }
                  const next = charCodeAt.call(url, i);
                  if (!isBareIpv6 && (isScheme(url, start, indexOfColon) || i < end && next !== 47 && next !== 92 && next !== 63 && next !== 35)) {
                    return noHostname(url, urlIsValidHostname, validate);
                  }
                } else {
                  start = indexOfColon + 1;
                  if (special === 2) {
                    let slashes = 0;
                    while ((charCodeAt.call(url, start) === 47 || charCodeAt.call(url, start) === 92) && slashes < 2) {
                      start += 1;
                      slashes += 1;
                    }
                    if (slashes < 2) {
                      return noHostname(url, urlIsValidHostname, validate);
                    }
                  } else {
                    while (charCodeAt.call(url, start) === 47 || charCodeAt.call(url, start) === 92) {
                      start += 1;
                    }
                  }
                }
              }
            }
          }
        }
      }
      let indexOfIdentifier = -1;
      let indexOfPort = -1;
      let indexOfFirstColon = -1;
      let hasControl = false;
      let vValid = validate;
      let vLastDot = start - 1;
      let vLastCode = -1;
      if (validate && start < end) {
        const c0 = charCodeAt.call(url, start);
        if (
          // Keep these parens: they scope /*@__INLINE__*/ for terser.
          // prettier-ignore
          !/*@__INLINE__*/
          (isValidHostnameChar(c0) || c0 === 46 || c0 === 95) || c0 === 45
        ) {
          vValid = false;
        }
      }
      for (let i = start; i < end; i += 1) {
        const code = charCodeAt.call(url, i);
        if (code < 64) {
          if (code === 47 || code === 35 || code === 63) {
            end = i;
            break;
          } else if (code === 58) {
            if (indexOfFirstColon === -1) {
              indexOfFirstColon = i;
            }
            indexOfPort = i;
          } else if (code === 9 || code === 10 || code === 13) {
            hasControl = true;
          } else if (validate) {
            if (code === 46) {
              if (i - vLastDot > 64 || vLastCode === 46 || vLastCode === 45) {
                vValid = false;
              }
              vLastDot = i;
            } else if (code < 48 || code > 57) {
              if (code !== 45 || vLastCode === 46) {
                vValid = false;
              }
            }
          }
        } else if (isSpecial && code === 92) {
          end = i;
          break;
        } else if (code === 64) {
          indexOfIdentifier = i;
          indexOfFirstColon = -1;
        } else if (code >= 65 && code <= 90) {
          hasUpper = true;
        } else if (validate && !/*@__INLINE__*/
        isValidHostnameChar(code)) {
          vValid = false;
        }
        if (validate) {
          vLastCode = code;
        }
      }
      if (hasControl) {
        return extractHostname(url.replace(CONTROL_CHARS, ""), urlIsValidHostname, validate);
      }
      if (indexOfIdentifier !== -1 && indexOfIdentifier >= start && indexOfIdentifier < end) {
        start = indexOfIdentifier + 1;
      }
      if (charCodeAt.call(url, start) === 91) {
        const closingBracket = url.indexOf("]", start);
        if (closingBracket !== -1 && closingBracket < end && (closingBracket + 1 === end || charCodeAt.call(url, closingBracket + 1) === 58)) {
          extractedBracketedHost = true;
          return url.slice(start + 1, closingBracket).toLowerCase();
        }
        return null;
      } else if (indexOfPort !== -1 && indexOfPort > start && indexOfPort < end && // A host:port has exactly one ':' in the host (so its first ':' is its
      // last); a bare, unbracketed IPv6 literal ("2a01:e35::1") has >= 2, so
      // its first ':' precedes the last. Only the former has a ':port' to trim.
      indexOfFirstColon === indexOfPort) {
        end = indexOfPort;
      }
      if (start >= end) {
        return noHostname(url, urlIsValidHostname, validate);
      }
      if (validate && vValid && indexOfIdentifier === -1 && indexOfPort === -1 && charCodeAt.call(url, end - 1) !== 46 && end - start <= 255 && // total length
      end - vLastDot - 1 <= 63 && // last label length
      vLastCode !== 45) {
        extractedHostnameValidated = true;
      }
      failedValidation = validate && !vValid;
    }
    while (end > start + 1 && charCodeAt.call(url, end - 1) === 46) {
      end -= 1;
    }
    const hostname = start !== 0 || end !== url.length ? url.slice(start, end) : url;
    if (failedValidation && isSpecial && hostname.includes("%")) {
      return decodeHostname(hostname);
    }
    if (hasUpper) {
      return hostname.toLowerCase();
    }
    return hostname;
  }

  // node_modules/tldts-core/dist/es6/src/ip-mapping.js
  var ipMappingFirst = /* @__PURE__ */ new Uint32Array([170, 173, 178, 185, 739, 847, 4447, 6068, 6155, 7468, 7470, 7472, 7491, 7495, 7496, 7580, 7584, 8203, 8288, 8298, 8304, 8308, 8320, 8336, 8337, 8339, 8450, 8492, 8495, 8496, 8517, 8518, 8553, 8557, 8569, 8573, 9312, 9321, 9398, 9421, 9424, 9447, 9450, 12290, 12644, 12881, 12977, 13170, 13252, 13253, 13256, 42994, 42995, 64256, 65024, 65279, 65294, 65296, 65313, 65336, 65345, 65368, 65377, 65440, 113824, 117974, 117997, 118e3, 119155, 119808, 119831, 119834, 119857, 119860, 119883, 119886, 119909, 119912, 119935, 119938, 119961, 119964, 119966, 119987, 119990, 119995, 120013, 120016, 120039, 120042, 120065, 120068, 120071, 120091, 120094, 120117, 120120, 120123, 120143, 120146, 120169, 120172, 120195, 120198, 120221, 120224, 120247, 120250, 120273, 120276, 120299, 120302, 120325, 120328, 120351, 120354, 120377, 120380, 120403, 120406, 120429, 120432, 120455, 120458, 120481, 120782, 120792, 120802, 120812, 120822, 127275, 127277, 127280, 127303, 130032, 917760]);
  var ipMappingLast = /* @__PURE__ */ new Uint32Array([170, 173, 179, 185, 739, 847, 4448, 6069, 6159, 7468, 7470, 7473, 7491, 7495, 7497, 7580, 7584, 8203, 8292, 8303, 8304, 8313, 8329, 8336, 8337, 8339, 8450, 8493, 8495, 8497, 8517, 8519, 8553, 8558, 8569, 8574, 9320, 9331, 9403, 9421, 9429, 9447, 9450, 12290, 12644, 12895, 12991, 13170, 13252, 13253, 13256, 42994, 42995, 64256, 65039, 65279, 65294, 65305, 65318, 65336, 65350, 65368, 65377, 65440, 113827, 117979, 117997, 118009, 119162, 119813, 119831, 119839, 119857, 119865, 119883, 119891, 119909, 119917, 119935, 119943, 119961, 119964, 119967, 119987, 119993, 119995, 120013, 120021, 120039, 120047, 120065, 120069, 120073, 120091, 120099, 120117, 120121, 120125, 120143, 120151, 120169, 120177, 120195, 120203, 120221, 120229, 120247, 120255, 120273, 120281, 120299, 120307, 120325, 120333, 120351, 120359, 120377, 120385, 120403, 120411, 120429, 120437, 120455, 120463, 120481, 120791, 120801, 120811, 120821, 120831, 127275, 127277, 127285, 127303, 130041, 917999]);
  var ipMappingValue = /* @__PURE__ */ new Uint16Array([97, 0, 50, 49, 120, 0, 0, 0, 0, 97, 98, 100, 97, 98, 100, 99, 102, 0, 0, 0, 48, 52, 48, 97, 101, 120, 99, 98, 101, 101, 100, 100, 120, 99, 120, 99, 49, 1010, 97, 120, 97, 120, 48, 46, 0, 1021, 1036, 25697, 25443, 25444, 25698, 99, 102, 26214, 0, 0, 46, 48, 97, 120, 97, 120, 46, 0, 0, 97, 120, 48, 0, 97, 120, 97, 120, 97, 120, 97, 120, 97, 120, 97, 120, 97, 99, 120, 97, 102, 120, 97, 120, 97, 120, 97, 100, 120, 97, 120, 97, 100, 120, 97, 120, 97, 120, 97, 120, 97, 120, 97, 120, 97, 120, 97, 120, 97, 120, 97, 120, 97, 120, 97, 120, 97, 120, 97, 120, 48, 48, 48, 48, 48, 99, 25444, 97, 120, 48, 0]);
  var ipMappingBlocks = /* @__PURE__ */ new Uint32Array([562167821, 983059, 0, 0, 0, 128, 0, 3355443200]);

  // node_modules/tldts-core/dist/es6/src/is-ip.js
  function hexValue(code) {
    if (code >= 48 && code <= 57) {
      return code - 48;
    }
    const letter = code | 32;
    return letter >= 97 && letter <= 102 ? letter - 87 : 16;
  }
  function isIpv4(hostname) {
    const end = hostname.length;
    let i = 0;
    for (let numbers = 1; numbers <= 4; numbers += 1) {
      let radix = 10;
      if (i + 1 < end && hostname.charCodeAt(i) === 48) {
        radix = 8;
        if ((hostname.charCodeAt(i + 1) | 32) === 120) {
          radix = 16;
          i += 2;
        }
      }
      const start = i;
      let value = 0;
      for (; i < end; i += 1) {
        const code = hostname.charCodeAt(i);
        if (code === 46) {
          break;
        }
        const digit = hexValue(code);
        if (digit >= radix) {
          return false;
        }
        value = value * radix + digit;
      }
      if (i === start && radix !== 16) {
        return false;
      }
      if (i === end) {
        return value <= 4294967295 >>> 8 * (numbers - 1);
      }
      if (value > 255) {
        return false;
      }
      i += 1;
    }
    return false;
  }
  function isDottedDecimal(hostname, i, end) {
    for (let numbers = 1; numbers <= 4; numbers += 1) {
      const start = i;
      let value = 0;
      for (; i < end; i += 1) {
        const digit = hostname.charCodeAt(i) - 48;
        if (digit < 0 || digit > 9) {
          break;
        }
        value = value * 10 + digit;
        if (value > 255 || value < 10 && i !== start) {
          return false;
        }
      }
      if (i === start) {
        return false;
      }
      if (numbers < 4) {
        if (hostname.charCodeAt(i) !== 46) {
          return false;
        }
        i += 1;
      }
    }
    return i === end;
  }
  function isIpv6(hostname) {
    let i = 0;
    let end = hostname.length;
    if (hostname.charCodeAt(0) === 91) {
      if (hostname.charCodeAt(end - 1) !== 93) {
        return false;
      }
      i = 1;
      end -= 1;
    }
    if (i < end && hostname.charCodeAt(i) === 58) {
      if (i + 1 === end || hostname.charCodeAt(i + 1) !== 58) {
        return false;
      }
      i += 1;
    }
    let groups = 0;
    let compressed = false;
    while (i < end && groups < 8) {
      if (hostname.charCodeAt(i) === 58) {
        if (compressed) {
          return false;
        }
        compressed = true;
        groups += 1;
        i += 1;
        continue;
      }
      const start = i;
      while (i < end && i - start < 4 && hexValue(hostname.charCodeAt(i)) !== 16) {
        i += 1;
      }
      if (i === start) {
        return false;
      }
      if (i === end) {
        return compressed || groups === 7;
      }
      if (hostname.charCodeAt(i) === 46) {
        return (compressed ? groups <= 6 : groups === 6) && isDottedDecimal(hostname, start, end);
      }
      if (hostname.charCodeAt(i) !== 58 || i + 1 === end) {
        return false;
      }
      groups += 1;
      i += 1;
    }
    return compressed && i === end;
  }
  function mapCodePoint(cp) {
    if (cp < 65536 && (ipMappingBlocks[cp >> 13] >>> (cp >> 8 & 31) & 1) === 0) {
      return "g";
    }
    let low = 0;
    let high = ipMappingFirst.length - 1;
    while (low <= high) {
      const mid = low + high >>> 1;
      if (cp < ipMappingFirst[mid]) {
        high = mid - 1;
      } else if (cp > ipMappingLast[mid]) {
        low = mid + 1;
      } else {
        const value = ipMappingValue[mid];
        const offset = cp - ipMappingFirst[mid];
        if (value === 0) {
          return "";
        }
        if (value < 128) {
          return String.fromCharCode(value + offset);
        }
        if (value < 2e3) {
          return String(value - 1e3 + offset);
        }
        return String.fromCharCode(value >> 8, value & 255);
      }
    }
    return "g";
  }
  function isMappedIp(hostname) {
    for (let i = hostname.length - 1; i >= 0; i -= 1) {
      let cp = hostname.charCodeAt(i);
      if (cp === 46) {
        break;
      }
      if (cp < 128) {
        if (hexValue(cp) === 16 && (cp | 32) !== 120) {
          return false;
        }
        continue;
      }
      if (cp < 55296 && (ipMappingBlocks[cp >> 13] >>> (cp >> 8 & 31) & 1) === 0) {
        return false;
      }
      if (cp >= 56320 && cp <= 57343 && i > 0) {
        const high = hostname.charCodeAt(i - 1);
        if (high >= 55296 && high <= 56319) {
          cp = (high - 55296) * 1024 + (cp - 56320) + 65536;
          i -= 1;
        }
      }
      const mapped = mapCodePoint(cp);
      if (mapped === "g") {
        return false;
      }
      if (mapped === ".") {
        break;
      }
    }
    if (hostname.includes(":")) {
      return false;
    }
    let ascii = "";
    for (let i = 0; i < hostname.length; i += 1) {
      const code = hostname.charCodeAt(i);
      if (code < 128) {
        ascii += hostname.charAt(i);
      } else {
        let cp = code;
        if (code >= 55296 && code <= 56319) {
          const low = hostname.charCodeAt(i + 1);
          if (low >= 56320 && low <= 57343) {
            cp = (code - 55296) * 1024 + (low - 56320) + 65536;
            i += 1;
          }
        }
        ascii += mapCodePoint(cp);
      }
    }
    let end = ascii.length;
    while (end > 1 && ascii.charCodeAt(end - 1) === 46) {
      end -= 1;
    }
    return isIp(ascii.slice(0, end));
  }
  function isNonAsciiIp(hostname) {
    for (let i = 0; i < hostname.length; i += 1) {
      if (hostname.charCodeAt(i) >= 128) {
        return isMappedIp(hostname);
      }
    }
    return null;
  }
  function isIp(hostname) {
    const last = hostname.length - 1;
    let i = last;
    let code = hostname.charCodeAt(i);
    while (code >= 48 && code <= 57) {
      i -= 1;
      code = hostname.charCodeAt(i);
    }
    const decimal = i;
    while (hexValue(code) !== 16) {
      i -= 1;
      code = hostname.charCodeAt(i);
    }
    if (code === 58 || code === 93) {
      return isIpv6(hostname);
    }
    if (i === decimal && i !== last && (code === 46 || i === -1) || (code | 32) === 120 && hostname.charCodeAt(i - 1) === 48 && (i === 1 || hostname.charCodeAt(i - 2) === 46)) {
      return isIpv4(hostname) || isIpv6(hostname) ? true : isNonAsciiIp(hostname);
    }
    return code >= 128 || (code | 32) === 120 && (hostname.charCodeAt(i - 1) >= 128 || hostname.charCodeAt(i - 2) >= 128) ? isMappedIp(hostname) : false;
  }

  // node_modules/tldts-core/dist/es6/src/is-special-use.js
  var SPECIAL_USE_DOMAINS = [
    "test",
    // RFC 6761
    "localhost",
    // RFC 6761
    "invalid",
    // RFC 6761
    "example",
    // RFC 6761
    "example.com",
    // RFC 6761
    "example.net",
    // RFC 6761
    "example.org",
    // RFC 6761
    "local",
    // RFC 6762 (mDNS)
    "onion",
    // RFC 7686 (Tor)
    "alt",
    // RFC 9476
    "home.arpa",
    // RFC 8375
    "ipv4only.arpa",
    // RFC 8880
    "resolver.arpa",
    // RFC 9462
    "service.arpa",
    // RFC 9665
    "6tisch.arpa",
    // RFC 9031
    "eap.arpa"
    // RFC 9965
  ];
  function isSpecialUse(hostname) {
    for (const name of SPECIAL_USE_DOMAINS) {
      if (hostname.endsWith(name) && (hostname.length === name.length || hostname.charCodeAt(hostname.length - name.length - 1) === 46)) {
        return true;
      }
    }
    return false;
  }

  // node_modules/tldts-core/dist/es6/src/is-valid.js
  var charCodeAt2 = String.prototype.charCodeAt;
  function isValidAscii(code) {
    return code >= 97 && code <= 122 || code >= 48 && code <= 57 || code > 127;
  }
  function is_valid_default(hostname) {
    if (hostname.length > 255) {
      return false;
    }
    if (hostname.length === 0) {
      return false;
    }
    if (
      /*@__INLINE__*/
      !isValidAscii(charCodeAt2.call(hostname, 0)) && charCodeAt2.call(hostname, 0) !== 46 && // '.' (dot)
      charCodeAt2.call(hostname, 0) !== 95
    ) {
      return false;
    }
    let lastDotIndex = -1;
    let lastCharCode = -1;
    const len = hostname.length;
    for (let i = 0; i < len; i += 1) {
      const code = charCodeAt2.call(hostname, i);
      if (code === 46) {
        if (
          // Check that previous label is < 63 bytes long (64 = 63 + '.')
          i - lastDotIndex > 64 || // Check that previous character was not already a '.'
          lastCharCode === 46 || // Check that the previous label does not end with '-' (RFC 1035 §2.3.1 LDH).
          // '_' is intentionally NOT restricted: DNS allows any octet (RFC 2181 §11) and
          // WHATWG URL does not treat '_' as a forbidden host code point.
          lastCharCode === 45
        ) {
          return false;
        }
        lastDotIndex = i;
      } else if (
        // A forbidden character in the label...
        // Keep these parens: they scope /*@__INLINE__*/ for terser.
        // prettier-ignore
        !/*@__INLINE__*/
        (isValidAscii(code) || code === 45 || code === 95) || // ...or a '-' starting a label (the byte right after a '.'). A label must
        // not begin with a hyphen (RFC 1034 §3.5 / RFC 1035 §2.3.1 LDH, as amended
        // by RFC 1123 §2.1; cf. UTS #46 CheckHyphens). The first label is covered by
        // the leading-character guard above; mirrors the trailing-'-' rule below.
        code === 45 && lastCharCode === 46
      ) {
        return false;
      }
      lastCharCode = code;
    }
    return (
      // Check that last label is shorter than 63 chars
      len - lastDotIndex - 1 <= 63 && // Check that the last character is an allowed trailing label character.
      // Since we already checked that the char is a valid hostname character,
      // we only need to check that it's different from '-'.
      lastCharCode !== 45
    );
  }

  // node_modules/tldts-core/dist/es6/src/lookup/extra-suffixes.js
  function extraSuffixLookup(hostname, options, isException, out) {
    const suffix = out.publicSuffix;
    if (suffix === null) {
      return;
    }
    const none = hostname.length + 1;
    let exception = none;
    let exceptionIsIcann = false;
    let rule = none;
    let ruleIsIcann = false;
    const extra = options.extraSuffixes;
    for (let section = 0; section < 2; section += 1) {
      const isIcann = section === 0;
      const rules = isIcann ? options.allowIcannDomains && extra.icann : options.allowPrivateDomains && extra.private;
      if (!Array.isArray(rules)) {
        continue;
      }
      for (const r of rules) {
        if (typeof r !== "string") {
          continue;
        }
        const exceptionRule = r.startsWith("!");
        const wildcard = r.startsWith("*.");
        const body = exceptionRule ? r.slice(1) : wildcard ? r.slice(2) : r;
        if (body === "" || exceptionRule && !body.includes(".") || !shareSameDomainSuffix(hostname, body)) {
          continue;
        }
        let start = hostname.length - body.length;
        if (exceptionRule) {
          if (start < exception) {
            exception = start;
            exceptionIsIcann = isIcann;
          }
          continue;
        }
        if (wildcard && start > 1 && hostname.charCodeAt(start - 2) !== 46) {
          start = hostname.lastIndexOf(".", start - 2) + 1;
        }
        if (start < rule) {
          rule = start;
          ruleIsIcann = isIcann;
        }
      }
    }
    const suffixStart = hostname.length - suffix.length;
    const builtin = isException ? hostname.lastIndexOf(".", suffixStart - 2) + 1 : suffixStart;
    if (exception <= rule && (isException ? exception < builtin : exception <= builtin)) {
      out.publicSuffix = hostname.slice(hostname.indexOf(".", exception) + 1);
      out.isIcann = exceptionIsIcann;
      out.isPrivate = !exceptionIsIcann;
    } else if (rule < builtin || rule === builtin && !out.isIcann && !out.isPrivate) {
      out.publicSuffix = hostname.slice(rule);
      out.isIcann = ruleIsIcann;
      out.isPrivate = !ruleIsIcann;
    }
  }

  // node_modules/tldts-core/dist/es6/src/options.js
  function setDefaultsImpl({ allowIcannDomains = true, allowPrivateDomains = false, detectIp = true, detectSpecialUse = false, extraSuffixes = null, extractHostname: extractHostname2 = true, mixedInputs = true, validHosts = null, validateHostname = true }) {
    return {
      allowIcannDomains,
      allowPrivateDomains,
      detectIp,
      detectSpecialUse,
      extraSuffixes,
      extractHostname: extractHostname2,
      mixedInputs,
      validHosts,
      validateHostname
    };
  }
  var DEFAULT_OPTIONS = (
    /*@__INLINE__*/
    setDefaultsImpl({})
  );
  function setDefaults(options) {
    if (options === void 0 || options === null) {
      return DEFAULT_OPTIONS;
    }
    return (
      /*@__INLINE__*/
      setDefaultsImpl(options)
    );
  }

  // node_modules/tldts-core/dist/es6/src/subdomain.js
  function getSubdomain(hostname, domain) {
    if (domain.length === hostname.length) {
      return "";
    }
    return hostname.slice(0, -domain.length - 1);
  }

  // node_modules/tldts-core/dist/es6/src/factory.js
  function getEmptyResult() {
    return {
      domain: null,
      domainWithoutSuffix: null,
      hostname: null,
      isIcann: null,
      isIp: null,
      isPrivate: null,
      isSpecialUse: null,
      publicSuffix: null,
      subdomain: null
    };
  }
  function parseImpl(url, step, suffixLookup2, partialOptions, result) {
    const options = (
      /*@__INLINE__*/
      setDefaults(partialOptions)
    );
    if (typeof url !== "string") {
      return result;
    }
    let urlIsValid = false;
    if (!options.extractHostname) {
      let end = url.length;
      while (end > 1 && url.charCodeAt(end - 1) === 46) {
        end -= 1;
      }
      result.hostname = end === url.length ? url : url.slice(0, end);
    } else if (options.mixedInputs) {
      urlIsValid = is_valid_default(url);
      result.hostname = extractHostname(url, urlIsValid, options.validateHostname);
    } else {
      result.hostname = extractHostname(url, false, options.validateHostname);
    }
    if (options.extractHostname && extractedBracketedHost && result.hostname !== null) {
      if (isIp(result.hostname) !== true || !result.hostname.includes(":")) {
        result.hostname = null;
        return result;
      }
      if (options.detectIp) {
        result.isIp = true;
        return result;
      }
    }
    if (options.detectIp && result.hostname !== null) {
      const isIpAddress = isIp(result.hostname);
      result.isIp = isIpAddress === true;
      if (result.isIp) {
        return result;
      }
      if (isIpAddress === null && options.validateHostname && options.extractHostname) {
        result.hostname = null;
        return result;
      }
    }
    if (options.validateHostname && options.extractHostname && result.hostname !== null && // Skip the re-scan when `url` was already validated and extractHostname
    // returned it unchanged (same reference => identical string, still valid).
    !(urlIsValid && result.hostname === url) && // Skip the re-scan when extractHostname already validated the host inline
    // (a confirmed-valid simple authority — see extract-hostname.ts).
    !extractedHostnameValidated && !is_valid_default(result.hostname)) {
      result.hostname = null;
      return result;
    }
    if (step === 0 || result.hostname === null) {
      return result;
    }
    if (step === 5 && options.detectSpecialUse) {
      result.isSpecialUse = isSpecialUse(result.hostname);
    }
    const isException = suffixLookup2(result.hostname, options, result);
    if (options.extraSuffixes !== null) {
      extraSuffixLookup(result.hostname, options, isException === true, result);
    }
    if (step === 2 || result.publicSuffix === null) {
      return result;
    }
    result.domain = getDomain(result.publicSuffix, result.hostname, options);
    if (step === 3 || result.domain === null) {
      return result;
    }
    result.subdomain = getSubdomain(result.hostname, result.domain);
    if (step === 4) {
      return result;
    }
    result.domainWithoutSuffix = getDomainWithoutSuffix(result.domain, result.publicSuffix);
    return result;
  }

  // node_modules/tldts-core/dist/es6/src/lookup/fast-path.js
  function fast_path_default(hostname, options, out) {
    if (!options.allowPrivateDomains && options.allowIcannDomains && hostname.length > 3) {
      const last = hostname.length - 1;
      const c3 = hostname.charCodeAt(last);
      const c2 = hostname.charCodeAt(last - 1);
      const c1 = hostname.charCodeAt(last - 2);
      const c0 = hostname.charCodeAt(last - 3);
      if (c3 === 109 && c2 === 111 && c1 === 99 && c0 === 46) {
        out.isIcann = true;
        out.isPrivate = false;
        out.publicSuffix = "com";
        return true;
      } else if (c3 === 103 && c2 === 114 && c1 === 111 && c0 === 46) {
        out.isIcann = true;
        out.isPrivate = false;
        out.publicSuffix = "org";
        return true;
      } else if (c3 === 117 && c2 === 100 && c1 === 101 && c0 === 46) {
        out.isIcann = true;
        out.isPrivate = false;
        out.publicSuffix = "edu";
        return true;
      } else if (c3 === 118 && c2 === 111 && c1 === 103 && c0 === 46) {
        out.isIcann = true;
        out.isPrivate = false;
        out.publicSuffix = "gov";
        return true;
      } else if (c3 === 116 && c2 === 101 && c1 === 110 && c0 === 46) {
        out.isIcann = true;
        out.isPrivate = false;
        out.publicSuffix = "net";
        return true;
      } else if (c3 === 101 && c2 === 100 && c1 === 46) {
        out.isIcann = true;
        out.isPrivate = false;
        out.publicSuffix = "de";
        return true;
      }
    }
    return false;
  }

  // node_modules/tldts/dist/es6/src/data/trie.js
  var nodeFlags = /* @__PURE__ */ new Uint8Array([1, 2, 1, 1, 1, 1, 1, 1, 2, 0, 1, 1, 1, 1, 2, 2, 2, 0, 2, 2, 2, 2, 0, 2, 2, 2, 1, 2, 2, 2, 1, 1, 1, 1, 1, 1, 1, 0, 2, 0, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 2, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 0, 0, 2, 0, 0, 0, 1, 1, 1, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 0, 2, 2, 0, 0, 2, 2, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 2, 1, 1, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 2, 2, 0, 2, 2, 0, 0, 2, 0, 0, 2, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 0, 0, 0, 1, 0, 2, 2, 0, 0, 0, 2, 0, 1, 1, 0, 2, 0, 2, 2, 2, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 2, 2, 0, 2, 2, 0, 0, 0, 0, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 0, 2, 2, 0, 2, 2, 2, 2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 2, 2, 0, 0, 0, 2, 2, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 2, 2, 0, 0, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 2, 2, 1, 2, 1, 1, 1, 2, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 2, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 0, 1, 1, 1, 1, 1, 2, 1, 1, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0]);
  var edgeStart = /* @__PURE__ */ new Uint16Array([0, 0, 0, 10, 11, 18, 106, 111, 117, 118, 119, 128, 134, 141, 150, 151, 152, 153, 154, 155, 157, 158, 160, 161, 162, 164, 166, 242, 255, 257, 258, 259, 274, 276, 283, 284, 287, 288, 289, 292, 294, 313, 314, 316, 325, 330, 347, 348, 351, 352, 354, 356, 392, 393, 395, 398, 399, 403, 405, 409, 412, 444, 447, 460, 461, 469, 470, 472, 482, 496, 497, 498, 499, 508, 509, 546, 551, 567, 587, 593, 635, 637, 638, 639, 640, 667, 694, 695, 843, 849, 852, 853, 854, 859, 864, 873, 895, 896, 897, 898, 899, 900, 901, 921, 923, 924, 927, 929, 930, 932, 934, 949, 966, 971, 972, 974, 975, 976, 977, 978, 980, 983, 988, 989, 990, 992, 993, 996, 999, 1e3, 1001, 1014, 1016, 1028, 1039, 1047, 1049, 1089, 1092, 1096, 1097, 1099, 1102, 1113, 1115, 1125, 1127, 1133, 1135, 1136, 1138, 1141, 1142, 1143, 1196, 1198, 1200, 1220, 1221, 1222, 1223, 1225, 1236, 1267, 1278, 1279, 1292, 1302, 1311, 1319, 1320, 1325, 1339, 1350, 1362, 1374, 1388, 1389, 1400, 1434, 1435, 1436, 1452, 1468, 1480, 1553, 1554, 1556, 1557, 1593, 1612, 1613, 1614, 1615, 1617, 1618, 1619, 1622, 1626, 1629, 1631, 1665, 1666, 1674, 1675, 1676, 1677, 1678, 1680, 1682, 1684, 1685, 1689, 1690, 1691, 1693, 1695, 1696, 1698, 1699, 1700, 1711, 1713, 1714, 1718, 1719, 1722, 1729, 1730, 1735, 1739, 1740, 1742, 1743, 1744, 1745, 1746, 1747, 1748, 1749, 1750, 1751, 1752, 1753, 1754, 1755, 1757, 1758, 1759, 1760, 2228, 2231, 2232, 2234, 2241, 2248, 2258, 2262, 2273, 2274, 2275, 2287, 2288, 2290, 2292, 2293, 2300, 2301, 2303, 2304, 2306, 2307, 2308, 2309, 2310, 2385, 2387, 2408, 2409, 2410, 2412, 2413, 2415, 2416, 2471, 2472, 2473, 2480, 2486, 2496, 2506, 2559, 2560, 2561, 2571, 2585, 2586, 2589, 2596, 2597, 2605, 2607, 2608, 2609, 2610, 2621, 2622, 2623, 2625, 2626, 2628, 2629, 2638, 2650, 2656, 2658, 2690, 2694, 2696, 2697, 2699, 2700, 2712, 2713, 2715, 2723, 2730, 2736, 2741, 2742, 2748, 2751, 2757, 2764, 2771, 2779, 2780, 2781, 2819, 2825, 2829, 2845, 2846, 2851, 2869, 2900, 2918, 2920, 2923, 2931, 2933, 2940, 2992, 3016, 3017, 3018, 3019, 3020, 3021, 3022, 3029, 3030, 3031, 3032, 3033, 3034, 3036, 3037, 3041, 3125, 3138, 3139, 3576, 3580, 3594, 3646, 3674, 3696, 3754, 3776, 3791, 3854, 3905, 3943, 3979, 4004, 4146, 4192, 4243, 4262, 4296, 4311, 4331, 4361, 4392, 4415, 4446, 4476, 4508, 4535, 4610, 4632, 4670, 4680, 4714, 4733, 4759, 4801, 4851, 4877, 4946, 4947, 4949, 4972, 4995, 5031, 5062, 5079, 5136, 5149, 5173, 5202, 5204, 5238, 5254, 5282, 5587, 5596, 5606, 5613, 5630, 5634, 5640, 5641, 5680, 5682, 5689, 5696, 5705, 5712, 5713, 5714, 5727, 5730, 5745, 5746, 5755, 5756, 5765, 5774, 5780, 5782, 5783, 5784, 5822, 5823, 5825, 5833, 5840, 5853, 5857, 5859, 5860, 5866, 5873, 5887, 5897, 5902, 5910, 5918, 5924, 5925, 5929, 5931, 5932, 5944, 6016, 6017, 6018, 6019, 6021, 6022, 6025, 6027, 6030, 6034, 6035, 6036, 6042, 6043, 6044, 6046, 6048, 6050, 6051, 6052, 6055, 6057, 6060, 6061, 6063, 6261, 6268, 6269, 6270, 6280, 6285, 6302, 6316, 6325, 6326, 6327, 6331, 6332, 6334, 6336, 6342, 6343, 6346, 6347, 6349, 6350, 6351, 7251, 7254, 7258, 7276, 7285, 7288, 7294, 7295, 7297, 7298, 7299, 7301, 7353, 7354, 7357, 7358, 7477, 7478, 7489, 7508, 7515, 7518, 7527, 7528, 7529, 7544, 7599, 7791, 7793, 7795, 7796, 7798, 7803, 7816, 7817, 7833, 7840, 7849, 7852, 7855, 7862, 7870, 7874, 7875, 7876, 7890, 7895, 7904, 7905, 7906, 7910, 7945, 7946, 7967, 7974, 7982, 7983, 7988, 7996, 8040, 8041, 8047, 8050, 8063, 8068, 8069, 8071, 8073, 8114, 8115, 8121, 8128, 8129, 8139, 8148, 8163, 8167, 8169, 8221, 8222, 8227, 8228, 8231, 8233, 8234, 8235, 8244, 8258, 8266, 8280, 8291, 8292, 8294, 8296, 8318, 8329, 8335, 8336, 8348, 8360, 8447, 8459, 8466, 8469, 8475, 8500, 8503, 8504, 8505, 8506, 8508, 8511, 8514, 8525, 8527, 8529, 8557, 8631, 8638, 8642, 8643, 8652, 8674, 8675, 8680, 8681, 8763, 8765, 8766, 8775, 8779, 8785, 8791, 8797, 8807, 8812, 8813, 8831, 8842, 8847, 8852, 8862, 8868, 8872, 8878, 8884, 10490, 10491, 10492, 10499, 10501]);
  var edgeLength = /* @__PURE__ */ new Uint8Array([3, 3, 3, 3, 3, 3, 3, 3, 5, 8, 8, 2, 2, 3, 3, 3, 3, 3, 8, 5, 5, 5, 5, 5, 3, 3, 5, 5, 9, 12, 19, 8, 19, 8, 11, 9, 9, 8, 7, 7, 6, 8, 9, 16, 10, 7, 7, 11, 8, 6, 6, 9, 7, 11, 7, 14, 4, 4, 4, 4, 4, 4, 10, 7, 6, 6, 6, 6, 10, 10, 6, 10, 10, 22, 11, 9, 10, 10, 10, 9, 10, 8, 7, 7, 7, 8, 21, 13, 11, 11, 9, 10, 9, 13, 10, 8, 8, 9, 12, 9, 7, 10, 7, 7, 13, 7, 3, 3, 3, 3, 3, 2, 3, 3, 3, 3, 3, 1, 4, 3, 3, 3, 3, 3, 8, 7, 4, 6, 3, 3, 3, 3, 3, 3, 2, 5, 3, 3, 3, 3, 7, 2, 2, 2, 2, 2, 2, 3, 3, 3, 1, 7, 8, 5, 2, 2, 7, 4, 5, 7, 2, 2, 1, 4, 1, 11, 9, 9, 5, 5, 8, 5, 5, 5, 5, 5, 5, 5, 3, 3, 3, 3, 3, 5, 5, 11, 9, 9, 8, 9, 9, 13, 7, 14, 7, 6, 6, 6, 7, 6, 6, 6, 6, 6, 6, 10, 7, 11, 9, 4, 4, 4, 4, 4, 6, 6, 6, 6, 13, 6, 8, 7, 10, 10, 9, 9, 7, 9, 8, 8, 9, 8, 7, 10, 6, 9, 8, 10, 9, 10, 7, 8, 1, 9, 10, 12, 12, 12, 10, 9, 9, 10, 10, 9, 9, 1, 1, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 6, 6, 6, 4, 2, 3, 3, 3, 3, 7, 4, 4, 4, 3, 3, 6, 7, 3, 4, 1, 2, 2, 2, 6, 1, 2, 2, 2, 2, 2, 12, 5, 3, 8, 9, 13, 4, 4, 13, 9, 9, 11, 7, 3, 12, 9, 2, 2, 2, 3, 3, 3, 3, 3, 8, 2, 2, 3, 3, 3, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 3, 7, 10, 15, 15, 7, 15, 20, 15, 9, 10, 10, 12, 14, 14, 14, 12, 12, 12, 12, 12, 14, 14, 10, 10, 10, 10, 14, 9, 9, 9, 9, 10, 14, 14, 14, 13, 13, 14, 9, 9, 9, 9, 9, 9, 7, 8, 6, 8, 8, 6, 8, 13, 8, 8, 6, 13, 8, 11, 13, 8, 6, 13, 8, 6, 9, 10, 10, 12, 14, 14, 14, 12, 12, 12, 12, 14, 14, 10, 10, 10, 10, 9, 9, 9, 10, 14, 14, 11, 13, 13, 9, 9, 9, 9, 9, 9, 2, 6, 9, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 2, 3, 3, 3, 3, 3, 3, 7, 7, 2, 3, 2, 2, 5, 3, 3, 3, 3, 3, 3, 4, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 4, 5, 7, 4, 2, 2, 12, 8, 10, 8, 10, 7, 18, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 5, 2, 2, 3, 3, 3, 5, 5, 3, 8, 8, 6, 8, 6, 6, 4, 6, 7, 7, 7, 10, 11, 2, 5, 5, 3, 3, 3, 3, 3, 3, 5, 5, 6, 11, 10, 7, 7, 7, 4, 4, 4, 2, 3, 3, 3, 3, 3, 2, 2, 7, 5, 5, 3, 3, 3, 3, 3, 3, 3, 3, 7, 7, 7, 11, 7, 6, 9, 6, 6, 8, 10, 8, 6, 8, 13, 4, 4, 4, 4, 4, 10, 8, 11, 8, 8, 8, 10, 10, 7, 5, 4, 4, 4, 10, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 1, 1, 2, 2, 2, 2, 2, 2, 5, 5, 5, 5, 5, 5, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 7, 10, 13, 7, 8, 7, 11, 8, 8, 6, 9, 8, 8, 6, 6, 6, 8, 8, 6, 6, 6, 6, 6, 9, 7, 6, 4, 4, 4, 4, 4, 4, 4, 6, 6, 6, 9, 7, 8, 10, 8, 8, 2, 3, 3, 3, 3, 3, 2, 8, 9, 9, 2, 2, 2, 3, 3, 3, 2, 3, 3, 3, 9, 2, 2, 3, 3, 3, 3, 3, 3, 5, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 12, 5, 5, 3, 5, 4, 2, 3, 2, 4, 3, 9, 2, 2, 2, 2, 2, 5, 5, 3, 3, 3, 8, 8, 13, 6, 10, 9, 4, 7, 9, 11, 2, 3, 7, 3, 3, 4, 1, 3, 4, 2, 9, 3, 3, 12, 5, 3, 7, 10, 10, 7, 4, 4, 6, 14, 7, 9, 7, 13, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 8, 15, 4, 4, 2, 3, 3, 3, 7, 4, 9, 9, 2, 3, 3, 3, 5, 3, 2, 2, 7, 2, 7, 6, 6, 7, 2, 4, 2, 2, 2, 2, 2, 2, 8, 8, 8, 9, 5, 2, 3, 3, 3, 3, 3, 3, 10, 7, 4, 4, 4, 4, 3, 4, 2, 3, 3, 3, 3, 3, 10, 7, 4, 4, 4, 4, 2, 3, 3, 3, 3, 10, 7, 4, 4, 4, 4, 3, 9, 6, 6, 6, 9, 13, 9, 2, 2, 2, 8, 7, 9, 5, 3, 3, 3, 5, 5, 13, 12, 9, 10, 7, 8, 7, 8, 6, 11, 12, 7, 10, 4, 4, 4, 7, 8, 11, 6, 7, 9, 8, 7, 10, 8, 9, 15, 7, 8, 5, 4, 7, 2, 3, 3, 3, 2, 14, 10, 2, 14, 10, 2, 14, 3, 9, 13, 13, 10, 14, 16, 17, 11, 2, 14, 2, 14, 3, 9, 13, 10, 14, 16, 17, 11, 14, 10, 14, 2, 7, 3, 10, 7, 14, 10, 2, 14, 10, 9, 9, 17, 6, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 10, 10, 10, 12, 9, 4, 10, 10, 11, 8, 8, 8, 7, 9, 5, 3, 3, 3, 3, 3, 3, 3, 3, 5, 8, 4, 4, 4, 4, 4, 4, 6, 16, 3, 3, 14, 3, 14, 2, 14, 9, 13, 10, 10, 14, 16, 17, 11, 6, 9, 10, 10, 12, 14, 14, 14, 12, 12, 12, 12, 14, 14, 10, 10, 10, 10, 14, 9, 9, 9, 10, 14, 14, 14, 9, 9, 9, 9, 9, 9, 2, 14, 9, 13, 10, 10, 14, 16, 17, 11, 6, 14, 2, 14, 9, 17, 13, 10, 10, 14, 17, 16, 17, 11, 6, 2, 14, 9, 13, 10, 14, 17, 16, 17, 11, 2, 14, 9, 13, 10, 14, 16, 17, 11, 2, 14, 9, 13, 10, 17, 16, 11, 17, 2, 14, 10, 19, 7, 2, 14, 9, 13, 10, 19, 10, 7, 14, 17, 16, 17, 11, 6, 2, 14, 9, 13, 10, 19, 7, 14, 16, 17, 11, 2, 14, 9, 13, 10, 10, 14, 17, 16, 17, 11, 6, 2, 14, 9, 13, 10, 10, 14, 17, 16, 17, 11, 6, 2, 14, 9, 13, 17, 13, 10, 10, 14, 17, 16, 17, 11, 6, 3, 2, 14, 9, 13, 10, 10, 14, 16, 17, 11, 6, 9, 10, 12, 14, 14, 14, 12, 12, 12, 12, 12, 14, 14, 14, 10, 10, 10, 14, 9, 9, 9, 9, 14, 14, 14, 13, 13, 14, 9, 9, 9, 9, 9, 9, 4, 11, 2, 14, 9, 13, 17, 13, 10, 19, 10, 7, 14, 17, 16, 17, 11, 6, 2, 14, 9, 13, 17, 13, 10, 19, 10, 7, 14, 17, 16, 17, 11, 6, 2, 14, 9, 13, 10, 19, 7, 14, 17, 16, 17, 11, 2, 9, 10, 10, 7, 17, 3, 3, 12, 12, 16, 15, 15, 12, 14, 14, 14, 20, 20, 13, 12, 12, 12, 12, 12, 12, 20, 25, 14, 14, 12, 12, 10, 10, 10, 10, 14, 9, 9, 9, 25, 4, 9, 17, 10, 7, 14, 16, 21, 13, 13, 14, 20, 14, 13, 17, 24, 9, 12, 13, 25, 13, 21, 20, 17, 9, 9, 9, 9, 9, 9, 12, 17, 4, 4, 9, 9, 9, 10, 10, 12, 14, 14, 14, 12, 12, 12, 12, 12, 14, 14, 10, 10, 10, 10, 14, 9, 9, 9, 9, 10, 14, 14, 14, 13, 13, 14, 9, 9, 9, 9, 9, 9, 9, 10, 14, 12, 12, 14, 14, 10, 9, 9, 9, 10, 14, 14, 14, 9, 9, 9, 9, 2, 1, 5, 1, 6, 5, 8, 7, 11, 11, 1, 3, 3, 3, 5, 3, 3, 4, 8, 9, 10, 10, 12, 14, 14, 14, 12, 12, 12, 12, 14, 14, 10, 10, 10, 10, 14, 9, 9, 9, 10, 14, 14, 14, 13, 13, 14, 9, 9, 9, 9, 9, 9, 7, 4, 4, 4, 4, 4, 4, 4, 4, 10, 2, 2, 6, 7, 6, 2, 3, 2, 3, 6, 2, 7, 6, 10, 7, 4, 9, 12, 6, 14, 4, 12, 7, 2, 2, 1, 2, 7, 6, 4, 4, 4, 6, 8, 8, 7, 2, 2, 13, 2, 2, 2, 2, 6, 2, 8, 12, 2, 7, 7, 6, 8, 10, 12, 2, 2, 2, 3, 3, 13, 2, 2, 3, 3, 6, 7, 6, 4, 5, 6, 3, 3, 3, 3, 4, 16, 8, 5, 4, 3, 3, 3, 5, 7, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 11, 12, 7, 7, 13, 9, 10, 17, 12, 8, 9, 7, 17, 17, 8, 5, 12, 10, 13, 14, 5, 5, 5, 13, 5, 5, 5, 3, 3, 3, 5, 16, 5, 5, 5, 5, 7, 12, 14, 8, 12, 8, 10, 12, 9, 11, 7, 9, 7, 10, 7, 13, 13, 9, 7, 12, 8, 17, 7, 7, 16, 10, 13, 13, 8, 10, 10, 14, 17, 7, 16, 16, 15, 8, 10, 10, 12, 17, 17, 7, 17, 14, 7, 10, 17, 8, 7, 7, 7, 8, 15, 15, 7, 14, 10, 10, 10, 11, 11, 7, 7, 13, 8, 10, 7, 16, 7, 8, 7, 14, 17, 12, 10, 11, 21, 8, 9, 7, 13, 9, 8, 6, 13, 6, 12, 7, 6, 13, 10, 10, 10, 8, 18, 9, 17, 13, 10, 12, 6, 13, 6, 11, 8, 13, 10, 13, 18, 10, 13, 11, 13, 8, 16, 7, 10, 8, 16, 12, 10, 8, 8, 14, 11, 8, 15, 8, 8, 7, 7, 12, 7, 8, 9, 14, 15, 8, 9, 10, 9, 15, 7, 8, 8, 12, 13, 12, 9, 10, 15, 13, 7, 10, 10, 20, 7, 6, 9, 6, 6, 14, 11, 14, 11, 12, 9, 10, 16, 16, 12, 7, 11, 28, 8, 11, 10, 7, 21, 8, 7, 9, 4, 4, 4, 17, 7, 8, 6, 9, 6, 6, 13, 6, 6, 6, 6, 18, 20, 14, 8, 11, 12, 9, 10, 13, 15, 15, 19, 8, 9, 12, 7, 10, 16, 12, 9, 9, 9, 14, 12, 11, 10, 9, 12, 11, 18, 9, 9, 9, 10, 7, 7, 16, 8, 9, 7, 13, 12, 10, 14, 18, 7, 8, 11, 10, 7, 7, 8, 8, 13, 7, 7, 7, 11, 15, 13, 11, 7, 8, 15, 11, 7, 8, 18, 8, 14, 13, 18, 15, 10, 12, 12, 9, 7, 11, 11, 8, 7, 10, 8, 14, 12, 10, 18, 7, 10, 9, 7, 8, 13, 10, 14, 10, 8, 8, 23, 7, 7, 11, 12, 12, 17, 7, 7, 11, 11, 17, 16, 16, 25, 7, 8, 11, 14, 14, 8, 10, 7, 15, 7, 16, 16, 13, 9, 11, 9, 15, 15, 11, 11, 7, 7, 14, 7, 9, 7, 7, 16, 10, 13, 10, 11, 14, 7, 11, 10, 11, 7, 11, 10, 11, 15, 10, 11, 15, 10, 12, 10, 14, 13, 11, 11, 12, 13, 10, 7, 13, 16, 12, 21, 15, 9, 10, 10, 7, 11, 14, 17, 7, 7, 8, 11, 13, 12, 8, 15, 14, 14, 8, 17, 12, 10, 10, 7, 9, 19, 11, 7, 10, 7, 11, 18, 7, 11, 7, 12, 11, 8, 8, 14, 12, 7, 8, 15, 3, 7, 7, 5, 2, 9, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 2, 5, 3, 3, 3, 3, 3, 3, 4, 4, 3, 3, 3, 3, 3, 3, 5, 11, 6, 4, 7, 10, 7, 7, 11, 1, 10, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 5, 7, 3, 5, 6, 3, 3, 5, 2, 2, 5, 3, 4, 13, 11, 3, 3, 6, 3, 5, 14, 2, 2, 3, 8, 2, 2, 12, 5, 18, 5, 3, 3, 3, 3, 16, 5, 5, 5, 10, 7, 13, 12, 13, 9, 12, 14, 19, 9, 9, 21, 9, 9, 10, 6, 9, 6, 15, 10, 6, 12, 8, 6, 10, 15, 4, 4, 6, 6, 9, 9, 12, 16, 14, 23, 7, 7, 7, 14, 9, 7, 7, 11, 14, 10, 7, 10, 10, 10, 12, 6, 11, 10, 13, 11, 15, 11, 7, 12, 10, 3, 7, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 4, 3, 7, 5, 1, 5, 2, 2, 2, 5, 5, 5, 5, 5, 5, 3, 3, 3, 3, 3, 5, 5, 10, 9, 11, 8, 7, 12, 8, 9, 7, 6, 13, 11, 6, 13, 7, 9, 9, 4, 4, 4, 4, 4, 6, 10, 7, 8, 13, 11, 8, 8, 9, 14, 7, 14, 10, 7, 9, 7, 7, 9, 6, 9, 2, 12, 5, 3, 3, 13, 4, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 3, 3, 3, 3, 3, 3, 3, 3, 4, 5, 5, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 8, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 9, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 2, 2, 2, 5, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 1, 7, 6, 4, 12, 3, 3, 3, 3, 3, 8, 7, 3, 3, 3, 3, 3, 3, 4, 4, 11, 15, 14, 2, 8, 3, 5, 5, 8, 10, 8, 6, 4, 7, 17, 7, 4, 5, 2, 6, 3, 5, 4, 2, 2, 12, 5, 5, 3, 15, 13, 8, 11, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 5, 3, 3, 3, 3, 4, 2, 3, 18, 2, 12, 5, 3, 3, 3, 3, 3, 5, 16, 8, 8, 9, 6, 6, 4, 4, 4, 4, 31, 6, 6, 10, 11, 21, 10, 9, 7, 10, 7, 7, 2, 4, 4, 4, 4, 6, 5, 3, 3, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 6, 6, 4, 6, 2, 2, 2, 5, 3, 3, 3, 7, 7, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 3, 3, 3, 3, 8, 2, 3, 3, 3, 3, 3, 5, 9, 11, 3, 3, 3, 3, 4, 4, 3, 3, 3, 3, 3, 5, 10, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 2, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 11, 10, 10, 10, 10, 10, 11, 10, 11, 10, 11, 10, 9, 9, 11, 3, 3, 3, 3, 3, 3, 2, 2, 3, 3, 5, 5, 3, 7, 8, 7, 6, 6, 11, 4, 4, 4, 4, 7, 8, 9, 9, 2, 3, 7, 4, 4, 2, 5, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 4, 2, 2, 5, 5, 5, 5, 5, 3, 3, 5, 5, 5, 7, 7, 6, 6, 6, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 6, 6, 8, 8, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 4, 4, 6, 9, 12, 3, 7, 10, 7, 2, 2, 3, 3, 3, 3, 3, 4, 3, 3, 2, 2, 2, 2, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 5, 5, 8, 8, 6, 6, 8, 6, 7, 4, 4, 4, 4, 4, 4, 6, 7, 5, 5, 20, 19, 8, 10, 9, 7, 10, 6, 8, 11, 6, 6, 6, 6, 13, 12, 8, 6, 7, 14, 11, 9, 2, 5, 3, 6, 2, 3, 2, 2, 2, 2, 2, 2, 2, 5, 4, 3, 7, 6, 4, 7, 4, 3, 6, 4, 7, 2, 2, 7, 7, 7, 5, 5, 5, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 5, 9, 10, 10, 10, 11, 7, 8, 20, 7, 9, 8, 9, 8, 12, 6, 6, 6, 8, 9, 8, 12, 6, 6, 8, 13, 10, 12, 6, 6, 7, 7, 9, 6, 4, 4, 4, 4, 4, 4, 10, 6, 6, 6, 7, 14, 11, 10, 7, 8, 10, 8, 11, 14, 11, 11, 9, 7, 9, 8, 11, 13, 9, 17, 10, 9, 2, 2, 2, 9, 3, 3, 3, 3, 15, 14, 9, 5, 5, 2, 8, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 15, 12, 22, 19, 17, 18, 18, 19, 21, 7, 16, 16, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 7, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 9, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 5, 7, 16, 11, 11, 7, 7, 7, 7, 17, 7, 8, 12, 15, 9, 19, 7, 19, 8, 21, 11, 12, 19, 14, 22, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 7, 16, 16, 19, 24, 12, 7, 14, 7, 12, 7, 8, 10, 10, 13, 7, 12, 12, 7, 7, 10, 18, 15, 12, 16, 7, 14, 12, 17, 10, 16, 17, 12, 17, 25, 7, 7, 7, 13, 6, 9, 6, 9, 18, 6, 6, 11, 20, 10, 6, 6, 6, 6, 6, 6, 17, 6, 6, 6, 15, 6, 6, 6, 6, 6, 8, 14, 11, 12, 11, 15, 13, 19, 17, 21, 7, 18, 8, 13, 13, 8, 12, 8, 6, 6, 13, 6, 15, 15, 16, 6, 6, 16, 6, 6, 6, 14, 6, 18, 6, 6, 6, 17, 18, 9, 13, 15, 8, 19, 8, 15, 15, 18, 14, 16, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 6, 11, 10, 11, 6, 21, 23, 12, 17, 12, 11, 14, 13, 22, 15, 15, 11, 12, 14, 12, 7, 12, 8, 12, 14, 12, 18, 10, 8, 16, 19, 17, 12, 14, 15, 8, 19, 17, 12, 13, 13, 15, 18, 13, 23, 24, 23, 21, 17, 24, 8, 21, 8, 14, 14, 16, 20, 14, 8, 8, 15, 20, 8, 19, 21, 9, 8, 13, 12, 13, 15, 11, 8, 11, 9, 9, 8, 11, 8, 21, 14, 21, 15, 15, 13, 7, 19, 7, 7, 7, 7, 7, 7, 16, 12, 17, 18, 7, 7, 11, 11, 7, 9, 9, 2, 2, 3, 3, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 5, 5, 5, 5, 5, 5, 5, 5, 3, 3, 10, 10, 7, 9, 7, 7, 7, 6, 8, 6, 6, 6, 6, 6, 6, 6, 7, 6, 8, 6, 6, 9, 7, 7, 7, 4, 4, 4, 4, 4, 4, 4, 4, 8, 9, 8, 7, 8, 7, 8, 10, 7, 5, 5, 5, 5, 5, 5, 3, 9, 7, 7, 8, 6, 6, 6, 6, 6, 6, 6, 6, 9, 6, 6, 9, 11, 13, 7, 8, 9, 9, 5, 5, 5, 7, 8, 6, 6, 6, 6, 6, 6, 6, 7, 8, 9, 7, 10, 9, 10, 7, 8, 5, 5, 5, 5, 5, 5, 7, 7, 9, 8, 7, 7, 6, 6, 6, 6, 6, 6, 10, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 9, 10, 4, 4, 4, 4, 8, 7, 7, 10, 10, 9, 8, 8, 15, 9, 8, 8, 8, 8, 8, 9, 10, 9, 10, 7, 8, 13, 5, 5, 5, 5, 5, 3, 3, 7, 7, 8, 6, 6, 6, 4, 4, 11, 9, 7, 8, 9, 10, 7, 5, 5, 5, 5, 5, 3, 3, 7, 6, 6, 13, 7, 9, 8, 7, 5, 5, 5, 5, 5, 5, 5, 5, 3, 3, 3, 3, 7, 8, 7, 8, 13, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 8, 8, 6, 6, 6, 6, 7, 6, 7, 6, 6, 9, 7, 4, 4, 4, 4, 4, 4, 4, 7, 8, 7, 8, 9, 8, 8, 8, 7, 10, 7, 8, 5, 5, 5, 5, 5, 5, 5, 5, 3, 7, 7, 7, 7, 9, 7, 10, 9, 6, 6, 6, 6, 6, 8, 8, 6, 6, 6, 7, 6, 6, 6, 9, 9, 4, 4, 13, 7, 10, 9, 9, 12, 7, 8, 8, 10, 8, 8, 8, 8, 8, 8, 5, 5, 5, 5, 3, 7, 7, 11, 7, 9, 8, 8, 6, 6, 10, 6, 8, 8, 8, 6, 7, 6, 6, 12, 4, 4, 4, 4, 4, 4, 4, 4, 4, 9, 8, 8, 16, 8, 9, 8, 7, 5, 5, 5, 5, 5, 3, 3, 7, 7, 7, 10, 15, 8, 9, 8, 9, 9, 6, 6, 6, 6, 6, 6, 7, 4, 8, 7, 8, 8, 7, 8, 11, 8, 5, 5, 5, 5, 5, 3, 7, 7, 6, 11, 16, 7, 6, 4, 4, 4, 4, 9, 9, 8, 8, 8, 13, 12, 8, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 11, 7, 8, 8, 9, 13, 7, 7, 7, 9, 8, 8, 9, 12, 7, 12, 7, 12, 8, 7, 10, 12, 9, 9, 6, 6, 8, 8, 6, 6, 6, 6, 6, 6, 6, 9, 8, 9, 11, 8, 6, 6, 6, 6, 6, 12, 7, 6, 6, 6, 9, 7, 7, 6, 6, 6, 6, 6, 11, 9, 6, 6, 6, 6, 6, 7, 9, 4, 4, 4, 4, 4, 4, 4, 4, 9, 9, 9, 9, 7, 7, 7, 7, 7, 11, 7, 7, 8, 8, 8, 8, 8, 8, 9, 8, 9, 9, 7, 7, 11, 11, 7, 12, 8, 8, 8, 8, 8, 7, 8, 8, 8, 8, 8, 13, 12, 8, 8, 8, 8, 7, 7, 7, 9, 5, 5, 5, 5, 5, 5, 5, 3, 3, 7, 7, 11, 7, 8, 8, 8, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 10, 11, 6, 7, 9, 4, 4, 4, 4, 4, 4, 9, 9, 8, 9, 8, 8, 8, 7, 7, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 3, 3, 11, 7, 7, 7, 9, 6, 6, 11, 8, 10, 6, 6, 6, 12, 8, 8, 7, 6, 6, 8, 7, 4, 4, 4, 4, 4, 4, 4, 4, 9, 10, 9, 9, 8, 10, 9, 11, 8, 5, 5, 5, 7, 6, 6, 8, 7, 4, 4, 4, 4, 8, 7, 7, 8, 7, 8, 8, 5, 5, 5, 5, 7, 7, 8, 8, 8, 6, 6, 6, 6, 6, 10, 8, 9, 13, 6, 7, 6, 6, 8, 7, 8, 4, 4, 4, 4, 11, 8, 8, 8, 10, 5, 5, 8, 7, 8, 13, 8, 7, 6, 8, 6, 9, 7, 8, 7, 5, 5, 5, 5, 5, 5, 3, 3, 7, 8, 9, 6, 4, 8, 10, 10, 8, 12, 9, 13, 2, 7, 5, 5, 5, 5, 5, 7, 7, 10, 6, 6, 6, 6, 6, 6, 6, 8, 4, 4, 9, 8, 8, 8, 14, 8, 8, 8, 9, 8, 5, 5, 5, 5, 5, 3, 3, 9, 6, 6, 6, 6, 10, 12, 6, 6, 6, 6, 6, 6, 6, 4, 4, 4, 4, 11, 8, 7, 8, 8, 8, 5, 5, 3, 3, 3, 3, 7, 7, 6, 8, 6, 8, 11, 7, 6, 6, 6, 7, 4, 8, 11, 9, 10, 5, 5, 5, 3, 3, 3, 7, 7, 8, 9, 8, 15, 9, 6, 6, 6, 6, 6, 6, 11, 11, 4, 4, 4, 4, 4, 7, 9, 9, 10, 8, 7, 5, 5, 5, 5, 5, 5, 3, 3, 8, 6, 6, 6, 6, 6, 6, 6, 6, 6, 9, 7, 4, 4, 4, 4, 4, 9, 9, 8, 8, 10, 13, 5, 5, 5, 3, 17, 7, 7, 7, 7, 7, 8, 6, 8, 13, 6, 6, 6, 6, 6, 6, 6, 6, 4, 4, 4, 9, 10, 8, 8, 8, 5, 5, 5, 5, 3, 7, 7, 7, 8, 8, 6, 6, 6, 8, 8, 8, 9, 10, 8, 4, 8, 10, 9, 8, 8, 8, 9, 13, 10, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 3, 3, 7, 8, 9, 9, 7, 7, 7, 10, 9, 9, 8, 9, 8, 8, 8, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 8, 12, 6, 6, 6, 6, 6, 6, 6, 6, 6, 12, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 11, 8, 8, 9, 9, 10, 8, 9, 7, 7, 5, 5, 5, 5, 5, 5, 3, 7, 8, 7, 6, 6, 8, 6, 6, 10, 4, 7, 8, 9, 12, 8, 7, 7, 5, 5, 5, 5, 5, 5, 3, 3, 7, 14, 7, 9, 8, 8, 6, 6, 8, 12, 12, 6, 6, 7, 7, 10, 4, 4, 4, 4, 4, 9, 9, 14, 9, 13, 8, 7, 5, 5, 5, 6, 6, 6, 7, 4, 8, 7, 5, 5, 5, 5, 5, 5, 5, 5, 3, 3, 7, 7, 7, 8, 6, 6, 6, 6, 6, 6, 12, 6, 6, 6, 6, 4, 4, 9, 9, 8, 8, 11, 7, 7, 7, 5, 5, 5, 3, 9, 8, 6, 6, 7, 4, 4, 4, 4, 4, 4, 8, 8, 11, 5, 5, 5, 7, 7, 7, 9, 6, 6, 6, 6, 6, 6, 9, 8, 4, 4, 4, 4, 7, 12, 9, 8, 8, 8, 7, 10, 10, 5, 5, 5, 5, 5, 5, 5, 3, 11, 14, 8, 7, 8, 8, 6, 6, 6, 6, 6, 8, 7, 6, 6, 6, 7, 6, 8, 9, 4, 4, 4, 7, 8, 9, 7, 9, 7, 7, 9, 8, 5, 5, 5, 5, 5, 5, 5, 5, 5, 11, 3, 9, 7, 7, 12, 14, 8, 6, 6, 12, 11, 8, 6, 6, 6, 6, 6, 6, 6, 6, 6, 15, 7, 4, 4, 4, 16, 9, 9, 9, 8, 9, 9, 9, 9, 9, 8, 8, 8, 13, 11, 8, 5, 5, 5, 5, 3, 7, 6, 6, 8, 8, 8, 6, 6, 7, 10, 7, 4, 4, 4, 4, 9, 7, 8, 7, 7, 7, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 3, 7, 7, 7, 9, 6, 6, 6, 6, 6, 8, 8, 7, 7, 9, 6, 6, 6, 7, 6, 6, 6, 6, 6, 15, 4, 4, 4, 4, 4, 8, 8, 7, 8, 12, 9, 8, 8, 8, 8, 8, 9, 8, 8, 10, 8, 8, 8, 8, 16, 9, 10, 2, 5, 5, 5, 5, 5, 5, 5, 9, 7, 6, 8, 9, 4, 4, 4, 4, 4, 7, 8, 8, 8, 9, 8, 11, 10, 5, 5, 5, 5, 3, 7, 8, 6, 6, 6, 6, 6, 8, 6, 6, 6, 6, 4, 12, 10, 12, 7, 7, 7, 7, 7, 7, 7, 5, 5, 5, 5, 3, 3, 7, 7, 10, 8, 9, 7, 6, 10, 7, 6, 6, 4, 4, 8, 9, 7, 9, 9, 9, 9, 8, 8, 8, 8, 10, 5, 5, 5, 5, 5, 5, 8, 7, 6, 6, 6, 10, 6, 7, 10, 7, 4, 4, 4, 4, 4, 4, 4, 12, 9, 10, 7, 7, 10, 8, 10, 5, 12, 9, 6, 6, 6, 6, 6, 7, 6, 4, 4, 4, 10, 9, 9, 8, 7, 7, 5, 5, 5, 5, 5, 5, 3, 3, 13, 7, 7, 9, 7, 7, 7, 8, 9, 9, 7, 8, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 7, 13, 9, 15, 15, 4, 4, 4, 4, 4, 10, 10, 9, 8, 9, 8, 8, 9, 7, 8, 7, 8, 5, 5, 7, 6, 6, 6, 4, 4, 4, 7, 8, 11, 8, 5, 5, 5, 5, 5, 5, 5, 7, 6, 6, 6, 6, 6, 6, 9, 11, 10, 7, 4, 4, 4, 9, 8, 8, 5, 5, 5, 5, 5, 9, 9, 6, 6, 6, 6, 6, 6, 6, 9, 9, 4, 4, 4, 4, 8, 8, 8, 9, 9, 8, 8, 8, 13, 2, 4, 2, 7, 5, 5, 5, 5, 5, 5, 9, 9, 6, 6, 6, 6, 10, 8, 8, 8, 6, 6, 6, 4, 4, 9, 8, 10, 8, 9, 8, 8, 8, 9, 8, 8, 5, 3, 3, 3, 11, 6, 6, 6, 7, 6, 6, 6, 4, 4, 9, 8, 5, 5, 5, 5, 5, 3, 11, 8, 6, 6, 6, 6, 6, 9, 7, 4, 4, 14, 10, 9, 8, 12, 8, 8, 8, 11, 15, 8, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 11, 11, 11, 10, 10, 7, 7, 3, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 3, 3, 3, 7, 11, 7, 7, 11, 11, 7, 8, 9, 10, 7, 7, 9, 9, 9, 9, 7, 7, 10, 8, 13, 8, 8, 8, 8, 11, 10, 6, 6, 8, 10, 11, 14, 14, 6, 6, 6, 6, 6, 6, 9, 11, 7, 7, 6, 8, 12, 11, 11, 6, 6, 10, 6, 6, 6, 6, 6, 10, 7, 7, 6, 6, 11, 6, 6, 6, 11, 8, 9, 7, 6, 10, 11, 9, 10, 11, 7, 11, 8, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 8, 6, 6, 8, 9, 10, 9, 6, 6, 6, 10, 6, 6, 6, 6, 11, 10, 11, 10, 9, 8, 7, 7, 7, 7, 11, 14, 8, 10, 9, 9, 8, 8, 7, 11, 8, 8, 8, 11, 11, 10, 10, 9, 10, 8, 11, 10, 8, 11, 9, 12, 8, 10, 8, 11, 8, 9, 9, 11, 11, 10, 11, 13, 8, 7, 8, 8, 9, 7, 8, 8, 8, 8, 7, 8, 2, 2, 2, 2, 2, 2, 2, 4, 4, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 2, 3, 3, 3, 3, 3, 3, 3, 3, 8, 6, 4, 4, 4, 11, 7, 11, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 6, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 5, 5, 5, 5, 3, 3, 3, 3, 8, 7, 7, 8, 8, 4, 8, 7, 7, 7, 9, 7, 8, 9, 8, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 6, 3, 3, 3, 3, 3, 3, 3, 3, 4, 2, 2, 3, 3, 3, 3, 3, 3, 4, 5, 5, 3, 3, 8, 6, 8, 6, 9, 4, 4, 10, 7, 3, 3, 3, 2, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 3, 2, 2, 2, 3, 3, 3, 3, 3, 4, 10, 2, 3, 3, 3, 3, 3, 3, 3, 4, 2, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 3, 3, 3, 5, 2, 4, 2, 6, 2, 2, 9, 5, 5, 3, 3, 3, 3, 3, 3, 3, 3, 5, 5, 5, 9, 8, 7, 9, 6, 6, 11, 4, 4, 4, 4, 4, 4, 4, 4, 6, 6, 7, 7, 11, 8, 8, 6, 5, 11, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 2, 2, 3, 3, 3, 3, 3, 3, 6, 4, 4, 4, 4, 3, 3, 3, 3, 5, 7, 2, 3, 3, 3, 3, 3, 8, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 6, 4, 4, 4, 4, 2, 2, 3, 3, 3, 3, 3, 3, 3, 4, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 2, 2, 3, 3, 3, 3, 3, 3, 2, 3, 3, 3, 3, 3, 6, 3, 3, 8, 10, 3, 4, 4, 1, 1, 1, 1, 1, 1, 1, 8, 9, 10, 7, 7, 1, 14, 18, 13, 18, 13, 10, 10, 16, 13, 18, 16, 13, 16, 18, 13, 22, 16, 16, 16, 14, 21, 16, 9, 14, 16, 9, 9, 14, 10, 10, 14, 12, 14, 19, 12, 11, 18, 13, 17, 15, 15, 15, 15, 16, 14, 13, 19, 18, 15, 19, 18, 12, 18, 12, 11, 20, 14, 15, 10, 17, 17, 16, 19, 20, 21, 15, 13, 16, 15, 15, 15, 1, 1, 3, 8, 7, 7, 8, 8, 8, 1, 6, 1, 1, 6, 3, 3, 4, 7, 3, 3, 5, 5, 4, 4, 4, 4, 4, 2, 7, 7, 8, 12, 3, 4, 5, 1, 3, 4, 4, 10, 4, 3, 3, 3, 8, 7, 7, 2, 2, 2, 2, 2, 2, 2, 2, 2, 12, 9, 20, 7, 5, 5, 5, 9, 13, 5, 5, 5, 5, 5, 3, 3, 3, 16, 5, 5, 5, 13, 7, 8, 8, 11, 8, 7, 9, 7, 11, 12, 9, 9, 8, 8, 11, 10, 14, 7, 12, 10, 11, 13, 7, 9, 11, 17, 17, 14, 13, 7, 8, 7, 10, 10, 7, 16, 13, 7, 8, 17, 12, 9, 8, 6, 7, 10, 6, 6, 12, 6, 8, 10, 8, 8, 8, 6, 8, 6, 14, 6, 6, 6, 13, 6, 10, 6, 6, 7, 14, 8, 6, 6, 10, 11, 10, 9, 9, 7, 7, 6, 6, 6, 9, 9, 7, 9, 10, 9, 13, 12, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 6, 6, 6, 8, 8, 6, 8, 9, 10, 9, 7, 10, 10, 8, 7, 8, 7, 10, 12, 9, 8, 15, 8, 7, 8, 8, 7, 7, 15, 13, 7, 10, 9, 14, 18, 16, 7, 24, 7, 8, 10, 11, 16, 8, 14, 7, 9, 9, 9, 13, 19, 14, 15, 14, 11, 7, 13, 9, 10, 7, 13, 9, 10, 11, 12, 8, 9, 2, 3, 5, 8, 7, 4, 4, 15, 10, 5, 3, 3, 3, 3, 3, 5, 4, 4, 4, 2, 2, 2, 2, 2, 1, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 2, 12, 5, 3, 8, 10, 15, 6, 7, 2, 3, 2, 5, 5, 12, 2, 5, 5, 5, 5, 2, 2, 5, 5, 12, 9, 5, 2, 2, 9, 5, 5, 12, 12, 5, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 9, 12, 5, 8, 8, 9, 5, 5, 5, 8, 19, 7, 16, 15, 14, 9, 9, 9, 9, 7, 11, 11, 11, 7, 14, 10, 10, 5, 5, 5, 5, 5, 5, 5, 5, 5, 15, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 9, 9, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 14, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 15, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 5, 5, 5, 5, 5, 5, 5, 12, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 9, 9, 12, 9, 9, 12, 12, 12, 15, 7, 11, 7, 14, 11, 18, 13, 8, 18, 15, 18, 12, 14, 12, 8, 8, 8, 8, 9, 9, 9, 12, 7, 10, 10, 8, 8, 12, 12, 12, 7, 12, 12, 9, 7, 7, 7, 7, 7, 8, 15, 12, 9, 10, 10, 7, 10, 10, 13, 11, 10, 9, 22, 11, 9, 8, 8, 8, 8, 8, 13, 18, 13, 9, 15, 19, 9, 7, 7, 10, 7, 7, 7, 11, 8, 13, 17, 7, 7, 10, 10, 10, 7, 20, 16, 7, 7, 7, 7, 7, 7, 11, 21, 12, 12, 13, 11, 14, 16, 8, 8, 13, 11, 7, 7, 13, 7, 7, 14, 15, 15, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 13, 10, 18, 6, 6, 6, 6, 6, 6, 6, 6, 6, 11, 8, 8, 12, 12, 11, 11, 8, 12, 9, 9, 9, 13, 13, 9, 9, 9, 9, 9, 9, 6, 10, 12, 6, 6, 6, 6, 17, 11, 7, 7, 7, 7, 14, 14, 12, 6, 7, 7, 6, 6, 15, 10, 13, 10, 6, 8, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 7, 13, 9, 9, 15, 13, 6, 12, 12, 6, 19, 11, 10, 7, 7, 16, 8, 19, 17, 9, 9, 9, 9, 9, 6, 6, 6, 10, 8, 16, 8, 6, 6, 9, 6, 6, 6, 6, 6, 6, 6, 6, 8, 8, 8, 6, 7, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 14, 6, 6, 6, 6, 20, 6, 9, 6, 14, 9, 9, 9, 6, 9, 8, 8, 12, 9, 8, 8, 8, 8, 7, 8, 12, 7, 8, 8, 8, 6, 8, 6, 6, 6, 6, 6, 6, 6, 9, 8, 8, 6, 6, 13, 9, 12, 13, 12, 14, 13, 12, 11, 11, 6, 8, 8, 8, 6, 13, 12, 11, 11, 12, 6, 11, 12, 11, 13, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 15, 6, 6, 6, 6, 6, 6, 6, 13, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 8, 8, 8, 8, 6, 18, 6, 12, 13, 13, 13, 9, 10, 15, 9, 12, 6, 6, 6, 6, 6, 6, 6, 6, 9, 15, 10, 9, 10, 13, 9, 19, 8, 18, 17, 10, 10, 8, 8, 6, 6, 6, 6, 6, 6, 10, 14, 8, 16, 16, 9, 8, 15, 8, 8, 10, 12, 14, 7, 7, 8, 8, 7, 7, 7, 7, 8, 13, 13, 11, 9, 9, 9, 12, 10, 17, 8, 11, 9, 7, 7, 14, 8, 14, 14, 7, 7, 7, 7, 7, 7, 14, 7, 7, 7, 7, 7, 10, 10, 8, 14, 7, 7, 7, 7, 8, 8, 8, 8, 8, 17, 9, 7, 15, 7, 8, 12, 7, 9, 14, 7, 7, 7, 9, 13, 8, 14, 7, 16, 18, 13, 15, 14, 12, 13, 10, 15, 9, 7, 7, 7, 10, 13, 15, 15, 9, 9, 9, 9, 19, 11, 7, 11, 11, 13, 8, 8, 8, 8, 7, 12, 19, 17, 9, 9, 13, 7, 7, 7, 9, 7, 7, 7, 12, 13, 15, 10, 8, 8, 14, 15, 12, 13, 13, 8, 12, 14, 7, 11, 7, 14, 15, 13, 12, 8, 8, 8, 8, 11, 13, 15, 15, 8, 13, 12, 8, 8, 8, 13, 10, 16, 14, 11, 8, 8, 12, 12, 9, 15, 15, 12, 12, 13, 8, 8, 9, 12, 13, 9, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 11, 12, 11, 7, 14, 7, 13, 13, 13, 12, 18, 16, 7, 12, 11, 10, 10, 15, 9, 9, 9, 21, 7, 7, 7, 11, 16, 8, 8, 11, 11, 7, 7, 7, 7, 7, 19, 7, 7, 7, 7, 7, 7, 7, 7, 7, 12, 8, 9, 12, 14, 11, 9, 9, 9, 22, 12, 3, 3, 4, 8, 8, 15, 4, 2, 2, 5, 5, 3, 3, 3, 3, 3, 3, 6, 6, 4, 4, 4, 12, 7, 10, 2, 3, 3, 3, 3, 3, 3, 3, 6, 7, 3, 7, 5, 14, 4, 4, 7, 10, 4, 1, 3, 3, 6, 2, 4, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 4, 2, 2, 5, 3, 4, 2, 2, 2, 2, 2, 2, 2, 11, 5, 5, 5, 11, 5, 5, 3, 5, 5, 5, 5, 11, 14, 13, 9, 11, 9, 12, 8, 11, 11, 8, 11, 16, 9, 9, 7, 10, 9, 12, 8, 15, 6, 6, 7, 6, 6, 13, 10, 8, 11, 8, 6, 6, 6, 12, 16, 6, 11, 7, 8, 9, 18, 6, 6, 9, 4, 4, 6, 13, 6, 6, 6, 6, 8, 8, 9, 16, 7, 7, 14, 7, 8, 8, 8, 7, 7, 7, 7, 7, 7, 15, 13, 7, 10, 7, 7, 10, 12, 16, 15, 7, 9, 9, 14, 11, 11, 10, 9, 10, 8, 12, 7, 8, 7, 7, 10, 12, 7, 12, 8, 7, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 5, 5, 3, 3, 5, 5, 5, 10, 8, 7, 4, 4, 4, 8, 7, 10, 9, 7, 9, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 1, 3, 3, 3, 3, 3, 3, 3, 7, 4, 5, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 5, 5, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 5, 6, 6, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 9, 8, 2, 2, 2, 8, 12, 7, 7, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 8, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 5, 5, 5, 7, 11, 9, 8, 8, 8, 7, 8, 9, 7, 7, 9, 7, 7, 7, 10, 7, 7, 10, 9, 10, 6, 6, 6, 6, 6, 6, 15, 7, 8, 9, 9, 8, 6, 6, 10, 9, 6, 8, 13, 9, 7, 6, 6, 6, 6, 6, 6, 12, 6, 6, 7, 6, 7, 6, 6, 6, 10, 10, 7, 6, 6, 6, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 6, 14, 6, 6, 7, 7, 9, 6, 6, 6, 6, 9, 9, 8, 9, 10, 9, 8, 9, 12, 7, 7, 7, 8, 7, 10, 12, 11, 9, 10, 7, 7, 7, 9, 10, 10, 8, 12, 9, 7, 7, 9, 8, 8, 8, 10, 7, 7, 8, 9, 9, 7, 7, 7, 8, 2, 4, 2, 4, 6, 3, 4, 2, 3, 3, 3, 3, 2, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 4, 5, 5, 3, 3, 3, 3, 3, 3, 3, 3, 5, 5, 8, 6, 4, 7, 3, 3, 3, 3, 3, 3, 3, 12, 3, 3, 3, 3, 3, 3, 4, 4, 2, 3, 5, 3, 4, 7, 3, 3, 3, 3, 3, 3, 4, 3, 3, 3, 3, 3, 3, 3, 4, 3, 3, 6, 4, 3, 4, 2, 2, 2, 5, 3, 3, 3, 3, 3, 5, 4, 4, 4, 4, 2, 7, 6, 8, 9, 2, 2, 2, 2, 3, 3, 3, 5, 7, 2, 3, 3, 8, 7, 7, 2, 2, 8, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 5, 5, 8, 8, 7, 7, 6, 10, 6, 9, 7, 11, 4, 6, 8, 8, 7, 8, 4, 2, 5, 5, 5, 5, 3, 3, 3, 11, 8, 9, 6, 6, 8, 7, 4, 4, 7, 6, 8, 7, 2, 2, 3, 3, 3, 3, 4, 3, 3, 3, 3, 3, 3, 3, 3, 7, 2, 2, 5, 3, 3, 2, 3, 3, 3, 3, 3, 3, 4, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 12, 5, 5, 3, 3, 3, 5, 10, 12, 6, 15, 4, 6, 6, 7, 14, 9, 3, 3, 3, 3, 3, 8, 2, 2, 3, 5, 5, 3, 3, 3, 3, 3, 3, 8, 8, 6, 8, 7, 5, 8, 4, 6, 11, 2, 2, 7, 3, 3, 2, 9, 8, 8, 5, 5, 5, 3, 3, 3, 5, 5, 5, 7, 7, 6, 6, 10, 6, 8, 6, 8, 9, 7, 4, 4, 4, 4, 4, 7, 6, 6, 8, 7, 7, 10, 9, 9, 8, 11, 8, 3, 3, 3, 3, 3, 4, 4, 2, 3, 3, 3, 3, 3, 7, 6, 2, 5, 5, 6, 7, 6, 4, 8, 9, 11, 2, 2, 3, 3, 3, 3, 3, 3, 3, 2, 2, 5, 3, 3, 3, 3, 3, 9, 9, 6, 4, 8, 7, 7, 5, 9, 8, 6, 2, 6, 8, 7, 8, 5, 5, 5, 5, 5, 3, 3, 3, 16, 8, 7, 7, 7, 8, 7, 7, 7, 7, 9, 6, 9, 6, 10, 7, 7, 7, 6, 10, 8, 9, 11, 11, 8, 4, 4, 10, 8, 8, 6, 9, 6, 11, 8, 8, 8, 15, 7, 8, 9, 5, 3, 3, 3, 3, 3, 5, 2, 2, 3, 8, 9, 10, 3, 2, 2, 2, 2, 2, 2, 3, 6, 4, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 2, 3, 3, 3, 3, 3, 3, 3, 11, 5, 3, 3, 3, 3, 3, 3, 3, 3, 6, 7, 4, 4, 2, 3, 3, 3, 3, 3, 3, 3, 12, 7, 4, 12, 4, 6, 5, 4, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 2, 3, 3, 3, 3, 3, 3, 3, 3, 4, 4, 11, 10, 6, 4, 6, 10, 8, 3, 3, 3, 3, 3, 3, 3, 3, 5, 4, 4, 4, 2, 2, 2, 2, 2, 2, 2, 2, 5, 3, 4, 4, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 10, 5, 5, 5, 5, 5, 5, 3, 3, 3, 3, 3, 3, 3, 3, 7, 8, 8, 7, 13, 12, 10, 10, 8, 8, 7, 7, 9, 12, 11, 6, 6, 8, 8, 9, 7, 7, 7, 10, 15, 10, 4, 4, 4, 4, 4, 11, 8, 8, 9, 7, 9, 14, 14, 12, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 12, 5, 5, 11, 10, 7, 9, 3, 8, 7, 3, 15, 13, 11, 4, 4, 2, 2, 2, 19, 7, 5, 5, 3, 3, 3, 3, 3, 3, 3, 5, 22, 18, 6, 14, 17, 4, 4, 19, 16, 18, 2, 3, 3, 7, 2, 3, 2, 3, 3, 6, 4, 2, 3, 3, 2, 5, 3, 3, 3, 3, 3, 3, 3, 9, 9, 2, 3, 2, 2, 2, 3, 3, 3, 5, 7, 14, 7, 7, 12, 9, 13, 6, 11, 6, 10, 9, 7, 7, 8, 12, 12, 8, 8, 8, 10, 7, 7, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 5, 10, 7, 8, 11, 8, 12, 9, 4, 14, 7, 7, 9, 13, 2, 3, 3, 3, 3, 3, 3, 2, 3, 3, 3, 1, 2, 2, 3, 3, 3, 3, 3, 3, 5, 2, 2, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 8, 4, 4, 4, 3, 2, 3, 3, 3, 3, 5, 2, 2, 2, 2, 2, 2, 2, 5, 5, 5, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 7, 7, 7, 7, 7, 8, 8, 8, 8, 8, 12, 9, 8, 8, 9, 8, 6, 17, 6, 6, 6, 8, 8, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 7, 4, 4, 8, 8, 9, 9, 9, 7, 7, 7, 7, 7, 7, 7, 9, 9, 9, 7, 8, 8, 8, 10, 7, 13, 10, 8, 9, 3, 3, 5, 3, 3, 3, 3, 3, 7, 7, 6, 6, 10, 13, 11, 11, 8, 8, 9, 8, 9, 9, 10, 10, 10, 11, 10, 10, 13, 13, 16, 15, 11, 12, 9, 9, 10, 9, 11, 10, 9, 9, 14, 7, 8, 3, 10, 7, 7, 3, 2, 2, 2, 5, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 6, 7, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 4, 11, 6, 7, 4, 6, 2, 2, 3, 3, 3, 1, 3, 3, 3, 3, 3, 3, 6, 4, 4, 2, 2, 2, 3, 3, 3, 3, 4, 4, 6, 6, 6, 6, 5, 4, 4, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 9, 11, 6, 10, 9, 12, 7, 7, 11, 14, 9, 7, 12, 3, 3, 7, 12, 11, 12, 7, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 9, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 3, 3, 3, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 11, 5, 5, 5, 5, 5, 5, 5, 5, 11, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 5, 5, 5, 5, 5, 5, 5, 3, 3, 3, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 3, 3, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 6, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 3, 10, 3, 3, 3, 11, 3, 5, 9, 11, 8, 12, 14, 9, 7, 8, 7, 7, 11, 11, 7, 7, 10, 9, 8, 10, 9, 7, 7, 7, 7, 7, 7, 8, 8, 7, 11, 8, 8, 8, 7, 7, 10, 8, 7, 13, 12, 7, 17, 10, 8, 8, 11, 7, 11, 11, 14, 7, 11, 7, 8, 6, 9, 20, 8, 7, 9, 16, 7, 10, 6, 11, 10, 8, 9, 7, 16, 11, 11, 9, 8, 9, 8, 8, 8, 11, 8, 15, 8, 8, 9, 7, 8, 8, 11, 10, 7, 5, 7, 10, 10, 15, 7, 7, 7, 8, 7, 8, 8, 10, 11, 10, 10, 10, 11, 11, 7, 8, 6, 8, 8, 10, 6, 8, 6, 6, 7, 8, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 16, 6, 15, 6, 7, 11, 11, 7, 9, 10, 11, 13, 10, 6, 16, 8, 10, 12, 11, 6, 6, 6, 6, 6, 6, 6, 10, 6, 10, 7, 7, 7, 11, 7, 11, 6, 6, 6, 6, 6, 6, 17, 7, 7, 6, 6, 12, 22, 6, 6, 6, 6, 6, 8, 6, 6, 6, 6, 7, 6, 6, 5, 6, 6, 8, 11, 6, 9, 14, 11, 9, 11, 7, 7, 8, 6, 6, 6, 8, 10, 9, 6, 6, 6, 6, 9, 7, 6, 6, 6, 6, 6, 15, 6, 4, 4, 4, 6, 4, 17, 8, 11, 6, 6, 9, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 7, 6, 6, 6, 6, 10, 6, 10, 6, 6, 6, 6, 12, 8, 6, 6, 6, 6, 6, 6, 6, 6, 6, 9, 6, 6, 6, 6, 18, 6, 6, 6, 8, 9, 10, 7, 8, 9, 10, 11, 7, 13, 6, 8, 8, 6, 6, 14, 7, 7, 7, 7, 10, 7, 14, 9, 6, 6, 9, 15, 9, 7, 14, 6, 11, 14, 13, 7, 12, 8, 7, 7, 7, 7, 7, 12, 7, 10, 9, 16, 6, 8, 6, 5, 17, 6, 8, 10, 4, 6, 4, 10, 15, 17, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 4, 8, 4, 4, 11, 7, 4, 4, 7, 7, 7, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 19, 17, 6, 10, 11, 6, 6, 6, 6, 18, 6, 6, 11, 4, 4, 4, 5, 6, 6, 6, 9, 5, 6, 4, 6, 6, 4, 6, 6, 6, 6, 10, 6, 6, 4, 6, 6, 10, 6, 10, 6, 6, 6, 6, 11, 6, 6, 10, 6, 6, 8, 6, 6, 6, 8, 6, 11, 4, 11, 9, 10, 9, 11, 4, 8, 4, 11, 12, 7, 9, 8, 6, 7, 7, 8, 12, 12, 11, 13, 10, 11, 7, 7, 7, 9, 7, 11, 10, 7, 7, 7, 16, 11, 10, 11, 17, 9, 9, 8, 8, 7, 7, 7, 9, 7, 7, 7, 14, 7, 13, 9, 11, 10, 14, 10, 10, 12, 11, 10, 7, 10, 5, 14, 8, 8, 8, 9, 7, 8, 7, 7, 9, 8, 7, 8, 7, 7, 7, 7, 7, 7, 7, 11, 8, 10, 8, 7, 8, 14, 11, 8, 9, 9, 9, 8, 24, 10, 10, 12, 7, 7, 15, 11, 8, 8, 12, 11, 8, 9, 9, 7, 8, 9, 10, 11, 10, 11, 7, 12, 7, 7, 11, 9, 8, 14, 13, 12, 8, 11, 10, 8, 8, 7, 7, 14, 9, 10, 8, 9, 11, 7, 14, 8, 8, 13, 8, 8, 12, 7, 10, 14, 14, 11, 9, 10, 9, 9, 7, 7, 11, 11, 13, 9, 13, 5, 5, 5, 7, 9, 5, 11, 12, 14, 8, 7, 7, 11, 10, 9, 7, 8, 8, 7, 10, 11, 11, 5, 5, 7, 5, 5, 5, 7, 7, 15, 7, 7, 8, 7, 15, 12, 12, 10, 7, 8, 7, 11, 7, 7, 7, 23, 11, 8, 8, 11, 10, 7, 8, 11, 7, 19, 7, 7, 6, 9, 9, 9, 11, 3, 4, 7, 8, 6, 6, 4, 10, 8, 2, 2]);
  var edgeChild = /* @__PURE__ */ new Uint16Array([0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 8, 9, 1, 0, 0, 0, 0, 0, 0, 0, 1, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 8, 1, 1, 1, 1, 1, 18, 1, 1, 1, 1, 1, 1, 8, 1, 8, 1, 8, 14, 1, 1, 1, 1, 8, 1, 8, 1, 1, 1, 1, 1, 15, 24, 1, 1, 1, 1, 1, 1, 21, 1, 1, 1, 1, 22, 8, 1, 1, 1, 1, 1, 1, 1, 1, 23, 1, 1, 1, 17, 19, 1, 1, 16, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 25, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 20, 1, 1, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 1, 27, 28, 29, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 1, 1, 8, 8, 8, 8, 1, 36, 0, 0, 0, 1, 1, 1, 1, 39, 38, 1, 1, 1, 1, 1, 37, 1, 1, 1, 1, 41, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 42, 0, 0, 0, 0, 43, 44, 0, 0, 0, 0, 8, 1, 1, 1, 8, 1, 1, 1, 47, 49, 49, 49, 47, 49, 47, 47, 48, 49, 47, 49, 47, 47, 47, 47, 47, 47, 49, 47, 47, 48, 47, 47, 47, 47, 49, 50, 50, 48, 49, 47, 47, 47, 47, 47, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 53, 55, 53, 53, 53, 55, 53, 54, 53, 56, 53, 54, 54, 53, 53, 53, 54, 56, 54, 56, 53, 54, 54, 8, 58, 58, 57, 59, 54, 56, 53, 53, 51, 52, 60, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 63, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 1, 1, 70, 71, 8, 1, 1, 69, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 8, 8, 80, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 85, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 83, 86, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 84, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 8, 1, 1, 1, 1, 96, 1, 98, 1, 1, 1, 1, 1, 1, 1, 1, 101, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 104, 104, 1, 1, 8, 1, 107, 1, 1, 1, 1, 1, 1, 1, 105, 1, 106, 1, 108, 1, 1, 1, 1, 1, 109, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 117, 118, 1, 1, 1, 1, 1, 1, 120, 120, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 128, 129, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 129, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 129, 1, 1, 1, 1, 1, 1, 1, 1, 1, 133, 130, 132, 127, 1, 131, 1, 1, 121, 1, 1, 1, 1, 124, 1, 134, 1, 1, 1, 1, 1, 1, 126, 1, 115, 116, 1, 8, 135, 113, 119, 1, 1, 8, 1, 1, 1, 114, 122, 1, 8, 8, 8, 125, 123, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 1, 8, 8, 1, 1, 1, 1, 1, 8, 141, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 143, 1, 1, 1, 1, 1, 1, 1, 1, 144, 145, 8, 8, 142, 140, 49, 49, 147, 53, 53, 146, 149, 148, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 152, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 150, 0, 0, 0, 0, 1, 0, 151, 139, 1, 0, 1, 1, 8, 8, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 155, 154, 23, 1, 1, 8, 8, 1, 23, 8, 8, 1, 1, 1, 1, 1, 141, 1, 1, 159, 1, 1, 1, 1, 160, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 1, 1, 143, 1, 1, 159, 1, 1, 1, 1, 160, 1, 1, 1, 141, 1, 1, 1, 159, 1, 164, 1, 1, 1, 160, 1, 1, 141, 1, 1, 1, 164, 1, 1, 1, 1, 1, 141, 1, 1, 1, 1, 1, 1, 1, 1, 141, 1, 1, 164, 1, 1, 164, 1, 1, 1, 1, 1, 1, 1, 170, 1, 1, 1, 159, 1, 1, 164, 1, 1, 1, 160, 1, 1, 170, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 143, 1, 1, 159, 1, 164, 1, 1, 1, 160, 1, 1, 141, 1, 1, 159, 1, 164, 1, 1, 1, 160, 1, 1, 141, 1, 1, 1, 1, 159, 1, 164, 1, 1, 1, 160, 1, 1, 1, 141, 1, 1, 159, 1, 1, 1, 1, 176, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 1, 179, 1, 1, 170, 1, 1, 1, 1, 1, 159, 1, 1, 164, 1, 1, 1, 160, 1, 1, 170, 1, 1, 1, 1, 1, 159, 1, 1, 164, 1, 1, 1, 160, 1, 1, 170, 1, 1, 1, 1, 1, 164, 1, 1, 1, 1, 174, 166, 166, 8, 1, 8, 178, 1, 1, 1, 1, 1, 167, 167, 167, 161, 1, 1, 1, 165, 167, 171, 177, 1, 1, 1, 1, 165, 165, 1, 1, 163, 161, 174, 165, 169, 182, 173, 182, 1, 1, 180, 1, 173, 162, 165, 1, 1, 1, 1, 165, 1, 168, 1, 1, 1, 8, 1, 183, 1, 172, 1, 1, 1, 172, 171, 175, 181, 163, 174, 1, 1, 1, 1, 1, 1, 185, 185, 185, 185, 185, 185, 185, 185, 185, 185, 185, 185, 185, 185, 185, 185, 185, 185, 185, 186, 185, 185, 186, 185, 185, 185, 185, 187, 187, 185, 185, 186, 185, 186, 185, 185, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 189, 8, 1, 1, 8, 1, 8, 8, 8, 8, 1, 8, 8, 8, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 203, 1, 205, 206, 204, 203, 203, 1, 1, 209, 1, 210, 208, 1, 8, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 221, 203, 203, 203, 203, 221, 1, 1, 1, 1, 224, 225, 223, 1, 1, 1, 1, 1, 1, 227, 227, 1, 1, 1, 227, 227, 229, 230, 228, 1, 232, 1, 1, 1, 1, 8, 238, 239, 240, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 207, 211, 1, 1, 1, 1, 158, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 235, 1, 1, 1, 9, 1, 1, 1, 1, 246, 1, 1, 243, 1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 194, 218, 1, 1, 1, 214, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 201, 1, 1, 1, 1, 1, 1, 1, 219, 1, 1, 1, 1, 234, 1, 1, 1, 1, 184, 1, 222, 1, 217, 1, 1, 1, 220, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 199, 1, 8, 1, 1, 1, 8, 1, 1, 1, 1, 202, 1, 1, 1, 216, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 248, 1, 1, 1, 1, 1, 192, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 233, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 191, 193, 1, 1, 1, 196, 8, 1, 1, 1, 1, 1, 1, 1, 237, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 195, 1, 1, 1, 1, 1, 1, 1, 242, 1, 1, 1, 200, 1, 1, 1, 215, 1, 193, 1, 231, 212, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 219, 1, 1, 1, 1, 198, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 188, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 213, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 244, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 245, 1, 1, 193, 1, 1, 1, 1, 197, 1, 1, 1, 213, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 236, 1, 1, 1, 190, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 226, 1, 1, 1, 8, 8, 1, 1, 1, 1, 1, 1, 1, 247, 1, 1, 241, 1, 1, 8, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 258, 0, 0, 0, 0, 0, 259, 0, 0, 0, 0, 0, 0, 1, 8, 1, 1, 1, 263, 1, 1, 1, 0, 264, 261, 262, 1, 1, 1, 1, 1, 1, 269, 1, 271, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 267, 1, 1, 1, 1, 1, 273, 1, 1, 8, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 272, 1, 1, 1, 8, 1, 1, 1, 1, 268, 1, 1, 1, 266, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 270, 1, 1, 1, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 8, 1, 8, 1, 1, 1, 1, 8, 1, 1, 279, 1, 1, 14, 1, 1, 1, 8, 8, 276, 277, 1, 1, 1, 1, 278, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 281, 1, 1, 8, 17, 1, 1, 1, 1, 1, 1, 282, 1, 1, 1, 280, 8, 8, 1, 1, 1, 1, 1, 1, 1, 282, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 291, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 295, 295, 1, 0, 0, 0, 0, 0, 1, 8, 0, 0, 0, 0, 0, 0, 0, 0, 185, 1, 300, 301, 1, 8, 1, 1, 1, 1, 8, 303, 1, 1, 302, 1, 1, 305, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 310, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 8, 1, 1, 1, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 1, 1, 1, 1, 1, 0, 1, 0, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 8, 0, 322, 0, 0, 323, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 1, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 339, 1, 1, 1, 1, 1, 1, 0, 0, 63, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 1, 0, 347, 0, 0, 0, 0, 0, 0, 0, 0, 0, 349, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 365, 365, 366, 365, 0, 1, 213, 1, 1, 14, 361, 1, 359, 0, 0, 0, 0, 0, 0, 0, 362, 1, 1, 367, 1, 1, 243, 1, 1, 1, 1, 360, 1, 1, 357, 1, 363, 1, 355, 1, 364, 1, 356, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 8, 358, 358, 1, 1, 1, 9, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 354, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 370, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 305, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 410, 410, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 402, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 1, 1, 0, 1, 378, 389, 1, 1, 377, 412, 1, 383, 1, 1, 375, 407, 1, 1, 393, 374, 379, 1, 1, 1, 386, 417, 395, 1, 1, 1, 1, 1, 1, 396, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 1, 0, 405, 409, 0, 0, 86, 1, 1, 0, 403, 380, 416, 381, 384, 391, 1, 406, 0, 1, 0, 86, 400, 398, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 419, 1, 1, 390, 1, 86, 1, 0, 1, 1, 1, 422, 1, 0, 0, 86, 397, 0, 1, 376, 1, 1, 1, 0, 1, 1, 399, 1, 0, 1, 1, 1, 0, 1, 424, 387, 1, 1, 0, 1, 0, 0, 415, 0, 1, 1, 1, 86, 408, 1, 1, 404, 401, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 382, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 414, 0, 86, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0, 0, 1, 1, 418, 1, 1, 1, 0, 0, 421, 0, 0, 0, 1, 394, 1, 0, 86, 420, 1, 0, 0, 0, 0, 423, 1, 1, 0, 0, 1, 0, 1, 0, 392, 0, 388, 0, 1, 1, 1, 0, 1, 1, 0, 411, 385, 413, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 432, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 8, 1, 1, 1, 8, 440, 440, 1, 1, 1, 8, 8, 1, 440, 1, 1, 8, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 452, 1, 1, 0, 1, 1, 1, 1, 243, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 470, 470, 1, 1, 0, 0, 355, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 483, 1, 482, 1, 1, 1, 1, 1, 1, 1, 1, 1, 487, 1, 8, 8, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 495, 1, 1, 1, 497, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 494, 1, 489, 1, 1, 1, 1, 476, 1, 1, 1, 1, 1, 1, 1, 1, 490, 8, 1, 1, 1, 1, 496, 1, 1, 1, 491, 485, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 355, 1, 473, 1, 1, 8, 493, 1, 1, 355, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 478, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 496, 1, 1, 1, 1, 355, 1, 492, 1, 1, 1, 486, 480, 1, 1, 1, 1, 1, 481, 1, 498, 484, 1, 1, 1, 1, 1, 479, 1, 1, 1, 1, 1, 1, 1, 1, 1, 474, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 488, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 477, 1, 1, 1, 1, 1, 475, 1, 258, 499, 1, 1, 1, 1, 1, 8, 1, 1, 1, 1, 8, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 0, 1, 0, 0, 1, 0, 1, 0, 1, 1, 0, 0, 0, 505, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 8, 1, 71, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 509, 0, 509, 509, 509, 509, 509, 509, 509, 0, 509, 509, 509, 509, 509, 1, 509, 509, 509, 0, 509, 509, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 514, 513, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 518, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 511, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 512, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 520, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 509, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 517, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 510, 0, 0, 521, 516, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 515, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 509, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 510, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 509, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 519, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 531, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 237, 237, 1, 535, 1, 1, 1, 534, 1, 1, 1, 1, 1, 530, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 532, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 536, 1, 1, 533, 1, 1, 1, 1, 1, 1, 1, 1, 410, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 537, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 548, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 1, 1, 8, 1, 551, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 556, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 8, 8, 1, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 1, 1, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1, 63, 1, 1, 8, 8, 8, 8, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 571, 1, 1, 1, 1, 1, 1, 1, 572, 1, 1, 1, 1, 1, 1, 1, 570, 1, 1, 1, 8, 1, 1, 574, 277, 1, 1, 1, 8, 8, 1, 1, 8, 1, 8, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 578, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 1, 1, 1, 584, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 139, 1, 1, 8, 589, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 114, 1, 1, 1, 8, 1, 1, 1, 1, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 594, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 0, 151, 1, 1, 1, 266, 1, 1, 8, 34, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 619, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 258, 1, 366, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 624, 1, 1, 1, 1, 0, 626, 0, 86, 0, 625, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 8, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 633, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 628, 628, 0, 632, 630, 628, 628, 628, 628, 628, 634, 628, 628, 638, 628, 628, 628, 628, 628, 628, 628, 628, 628, 628, 635, 632, 628, 628, 632, 628, 628, 628, 628, 628, 628, 628, 628, 628, 628, 628, 628, 628, 630, 628, 628, 628, 628, 628, 636, 628, 628, 628, 628, 628, 628, 0, 0, 0, 1, 637, 1, 1, 1, 631, 1, 1, 1, 1, 1, 629, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 8, 642, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 0, 0, 1, 8, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 8, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 8, 1, 1, 8, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 103, 68, 319, 345, 451, 580, 0, 4, 72, 274, 293, 321, 346, 372, 426, 453, 0, 542, 564, 581, 644, 11, 0, 64, 95, 437, 449, 469, 622, 0, 540, 563, 577, 659, 0, 34, 6, 0, 504, 543, 649, 607, 74, 0, 7, 324, 294, 427, 506, 456, 583, 86, 645, 0, 623, 348, 458, 508, 11, 112, 327, 549, 6, 34, 0, 350, 86, 429, 86, 526, 12, 6, 138, 287, 313, 0, 660, 553, 0, 610, 0, 67, 6, 6, 290, 102, 2, 472, 438, 450, 643, 0, 6, 0, 6, 325, 110, 6, 608, 544, 585, 0, 507, 428, 311, 326, 10, 75, 111, 646, 588, 430, 351, 338, 459, 153, 78, 329, 592, 554, 648, 611, 373, 368, 522, 6, 79, 156, 13, 314, 288, 567, 593, 612, 559, 597, 617, 658, 40, 6, 299, 333, 371, 343, 256, 34, 573, 600, 256, 45, 254, 304, 334, 344, 446, 463, 524, 312, 0, 77, 609, 0, 443, 457, 337, 86, 286, 86, 0, 627, 591, 547, 331, 461, 86, 431, 425, 0, 0, 0, 11, 602, 618, 255, 0, 464, 447, 576, 561, 620, 662, 92, 256, 46, 335, 435, 465, 616, 0, 555, 332, 315, 86, 253, 87, 31, 428, 34, 6, 433, 369, 342, 651, 639, 569, 596, 558, 0, 297, 88, 34, 445, 462, 0, 34, 466, 0, 257, 640, 562, 11, 448, 467, 256, 287, 93, 260, 641, 621, 604, 525, 468, 436, 289, 265, 94, 62, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 667, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 454, 0, 0, 0, 0, 0, 0, 0, 0, 89, 0, 136, 0, 0, 550, 595, 0, 0, 0, 0, 0, 0, 0, 30, 0, 598, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 454, 0, 0, 0, 0, 546, 0, 296, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 285, 0, 0, 0, 0, 0, 0, 0, 664, 0, 0, 0, 0, 0, 663, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 434, 0, 0, 0, 527, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 73, 0, 0, 0, 0, 0, 0, 538, 0, 0, 0, 0, 0, 0, 444, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 249, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 560, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 539, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 308, 320, 0, 0, 0, 0, 0, 575, 316, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 557, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 500, 0, 0, 0, 353, 0, 0, 0, 0, 81, 0, 292, 0, 0, 0, 0, 0, 0, 26, 0, 0, 0, 0, 615, 0, 0, 0, 0, 647, 566, 0, 0, 0, 0, 283, 0, 0, 0, 0, 0, 0, 502, 0, 0, 523, 0, 0, 0, 0, 0, 65, 0, 0, 0, 306, 61, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 82, 0, 0, 0, 0, 0, 0, 0, 285, 0, 0, 0, 0, 0, 318, 657, 0, 76, 0, 0, 0, 0, 0, 0, 0, 0, 0, 666, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 157, 0, 317, 0, 0, 0, 0, 0, 0, 614, 0, 0, 0, 0, 0, 0, 568, 0, 0, 0, 0, 0, 0, 0, 0, 0, 613, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 66, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 251, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 91, 0, 545, 0, 0, 0, 0, 0, 601, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 91, 90, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 529, 0, 528, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 298, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 501, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 328, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 582, 0, 0, 0, 0, 0, 0, 0, 0, 336, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 73, 275, 0, 0, 0, 0, 0, 0, 0, 0, 0, 91, 0, 653, 0, 0, 599, 0, 0, 0, 0, 0, 0, 0, 0, 0, 284, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 656, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 565, 0, 0, 0, 91, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 541, 0, 661, 0, 0, 471, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 442, 0, 0, 0, 590, 0, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 35, 0, 0, 0, 0, 0, 0, 33, 99, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 330, 0, 0, 0, 252, 0, 0, 0, 0, 0, 0, 605, 0, 0, 0, 0, 137, 0, 0, 0, 0, 0, 606, 0, 0, 0, 0, 0, 0, 0, 454, 460, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 439, 0, 352, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 309, 0, 0, 340, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 579, 0, 0, 0, 455, 0, 0, 441, 0, 0, 0, 0, 0, 0, 650, 0, 0, 0, 586, 0, 0, 97, 0, 587, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 552, 503, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 32, 0, 0, 32, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 307, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 454, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 655, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 654, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 665, 0, 0, 0, 0, 0, 603, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 341, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 652, 0, 0, 250, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 670, 670, 670, 670, 670, 670, 670, 669, 671]);
  var labelText = "orgmilcomschnetedugovdrrformsfeedbackofficialaccoorgmilschnetgovmagazinemediaunioncargopilotgroupcaarespressworksaerodromeworkinggroupair-traffic-controlaircraftaccident-preventioneducatormarketplaceambulanceinsurancecateringairportrepbodyenginesoftwaremodellingair-surveillanceconsultingchartertrainermaintenanceservicesdesignflightskydivingfreightassociationstudentgroundhandlingdgcafuelclubtaxicrewshowballooningexpresstraderbrokerauthoragentsairtrafficjournalistsafetyconsultantmicrolightaccident-investigationparachutingequipmentproductionfederationrecreationscientistnavigationengineertradingglidingleasingresearchpassenger-associationentertainmentparaglidinghangglidingaerobaticrotorcraftemergencycertificationgovernmentaeroclubexchangelogisticschampionshiphomebuiltcouncilconferencecontrolairlinecivilaviationjournalorgcomnetedugovcoorgcomnomnetobj*appsofforgcomnetuwukiloappsairoappdevsframerorgmilcomnetedugovcoradio2naorgcomnetcommuneedogpbcoitgvorgedugovspreviewfrontendrelayononstagingauthcloudsandboxupid*mtls*privatelinktypedreamdeveloperbravemochawindsurfaivenmirenupsunwnextbegetngrokclerkwale2bwebcsbrunputercrbtsflutterflowcloudzyrospawnbasesliplanemodelenceshiptodaymagicpatternsnetlifyondigitaloceanrailwayhostedclaudehasurabotdashretoolvercelgithubluyanigadgetreplitcloudflaretelebitedgecomputeevervaultexponyatnoopencrpplxzeaburwasmerframerzeropsrocketpreviewconvexmedusajsspritesagilevibesonherculeseasypanelstreamlitglideossnowflakefastedgemesserliloginlinehackclubcodepennorthflankbase44corespeedleapcellngrok-freeblacktopsclerkstagelovableon-fleek*us-west-3ap-south-2us-central-2us-central-1eu-central-1ap-south-1us-west-2us-east-2eu-north-1ap-north-1us-west-1us-east-1*rcloudintsegorgmilcomgobbetnetintedugovturmusicasenasamutualcoopv6dnsip6uriurnin-addre164homeirisgovdixdaemoncloudnssthwien*inexexkunden4accogvormymyspreadshop4lima2ixortsinfofuturecmsfuturehosting12hpprivfuturemailinglima-cityfunkfeuer123webseitednshomemelmyspreadshopcloudletswasantqldvicactnswtascatholicwasaqldvictasidwasantozqldorgcomvicasnactnetedugovnswtasconfcomairflowlambda-urltransfer-webapptransfer-webappairflowtransfer-webapptransfer-webapp-fipstransfer-webappeu-west-3ap-south-2eu-south-2eu-central-2ap-southeast-3ap-southeast-4ap-northeast-3eu-central-1mx-central-1me-central-1ca-central-1il-central-1ap-northeast-1ap-southeast-1me-south-1af-south-1eu-south-1ap-south-1ap-southeast-7us-west-2eu-west-2ap-east-2us-east-2eu-north-1ap-southeast-2ap-northeast-2ap-southeast-5us-gov-west-1us-gov-east-1ap-southeast-6ca-west-1us-west-1eu-west-1us-east-1ap-east-1sa-east-1privatenotebookstudiolabelingnotebookstudionotebooknotebook-fipslabelingnotebookstudionotebook-fipsnotebookstudio-fipsnotebook-fipsnotebookstudionotebook-fipsnotebookstudioeu-west-3ap-south-2eu-south-2eu-central-2ap-southeast-3ap-southeast-4ap-northeast-3eu-central-1me-central-1ca-central-1il-central-1ap-northeast-1ap-southeast-1me-south-1af-south-1eu-south-1ap-south-1us-west-2eu-west-2us-east-2eu-north-1ap-southeast-2ap-northeast-2experimentsus-gov-west-1us-gov-east-1ca-west-1us-west-1eu-west-1us-east-1ap-east-1sa-east-1onrepostsagemakercopporgmilcompronetintedugovbiznameinfoshoprsorgmilcomnetedugovbrendlyresolvenzauscotvstoreorgcomnetedugovbizinfoidacaicoittvorgmilcomschnetedugovinfocloudezproxysiteacmymyspreadshopkuleuvenwebhostingtransurl123websitecloudnsinterhostsolutionsddns5476103298edgfacbmlonihkjutwvqpsryxzbarsycoororgcomedumyftpno-iporxcloud-ipfor-somemmafanfor-morewebhopselfipjozidyndnscloudnsdscloudfor-thefor-betteractivetrailcoeconorestooteorgcomeconeteduassurmoneyafricaarchitectesrestaurantloisirstourismavocatsinfoagrounivcoorgcomnetedugoviatvdeportesaludtksatorgmilcomwebgobnetinteducienciaboliviarevistacooperativaempresanombreindustriamusicapatriamedicinademocraciapoliticapuebloindigenaplurinacionalarteblogwikiinfoagrotransportenoticiasprofesionalacademiaeconomiaecologiamovimientotecnologianaturalpagesappsgroksailsimplesitecepesebamapadfmgalampbacscpirngorotomtrjspaprrprrsesmscepesebamapadfmgalampbacscpirngorotomtrjspaprrprrsesms*biaamfmtcmptvfeirasampajampanatalbelemananiradiog12medindfndbmdtrdthepoaggfjdfdefinfenflegsegongengcngorgzlgslglogppgmillelqslcimcomnomadmjabimbbibbsbabcrectecsjcetcpscpvhudieticriapipsiecnbiorioecogeoteoodoproatoartfstmatvetdetbetnetcntnotfotgrueduajuespappreptmpemparqsrvadvdevgovntrturagrjorfarjusmusdesvixxyzcozfozslzbhzmaringasantamariacampinagrandegoianiasorocabafloripasaobernardocuritibaboavistarecifeaparecidasaogoncasalvadorcuiabamorenamacapalondrinacontagemsocialfortalmaceioleilaoosascoriobranconiteroi9guacutcheblogflogvlogwikitaxicoopmanauspalmascaxiasjoinvillebaruericampinassantoandreribeiraoriopretoweorgcomnetedugovv0windsurfshiptodaycloudsitecoaccoorgnetgovofmilcomgovmediatechzacoorgcomnetedugsjgovmydnspenfnlabnbmbgcbcqconcontnuyksknsmyspreadshopno-ipawdevboxbarsyonidatemfuinabusavinstanceseceuguukussryzespawnpvfloccsxcloud-ipmyphotosfantasyleaguetwmailcleverappsscrappingccwucloudnsftpaccessgame-serverccgovobjectsrmalpgcust*svcalp1aeappenginermalpgmyspreadshop4lima2ixsquare7cloudscale123websitefirenet12hpflowgotdnslinkyard-cloudcloudnslima-citydnskingobjectstorageedaccogooruskzorgcomnetinteduxyzaéroportxn--aroport-byaassogouvcomilgobgovcloudnses-1eu-west-1us-east-1euvipit1eurarubait1s3lbwebsites3websiteru-spbru-mskelasticcsrunstnukukcaukusnl-ams-1fr-par-1fr-par-2functionsnodess3ddlwhmrdbfnck8sifrs3-websitecockpitscblmgdbdtwhkafkpubprivs3ddlwhmrdbk8sifrs3-websitecockpitscblmgdbdtwhkafks3ddlrdbk8sifrs3-websitecockpitscblmgdbdtwhkafkk8sscalebookpl-wawfr-parnl-amsbaremetalsmartlabelinginstancesdechk2kuleuvenlaravelvoorloperurownoxazapscwhstgrvaporonline-serverobservablehqelementorantagonistreclaimjoteluluencowayjelasticmatlabmagentositetrendhostingaxarnetjenv-arubajelejotehostravendbemergenttrafficplexconvexkeliwebserveboltbegetcdnstaticson-rancherprimetelonstackitunison-servicesdnshomelinkyardbarsyjelecloudnscocomnetgovmycn-northwest-1cn-north-1s3s3-accesspoints3-websites3s3-accesspointrdsdualstacks3-deprecatedemrappui-prods3-websiteemrstudio-prods3-object-lambdaemrnotebooks-prodexecute-apis3s3-accesspoints3s3-accesspointrdsdualstackemrappui-prods3-websiteemrstudio-prods3-object-lambdaemrnotebooks-prodexecute-apicn-northwest-1cn-north-1cn-northwest-1ebcomputeelbcn-north-1airflowcn-northwest-1cn-north-1oncn-northwest-1cn-north-1amazonawssagemakeramazonwebservicesdirectasgdsdhehahljlnmhbacscahqhshhihnlnynsnmofjbjzjxjtjhkcqtwgsjssxnxjxgxxzgz網絡网络公司orgmilcomnetedugovxn--55qx5dcanva-appsxn--io0a7iquickconnectcanvasitekhsjxn--od0algcanva-codemyqnapcloudsrvrlessclustersrealtimestorageleadpagescarrdcrdorgmilcomnomnetedugovhidnssupabaserdpareplmypiumsoxmitotaplpagesfirewalledreplitowodevwebview-assetsvfswebview-assetss3s3-accesspointdualstackemrappui-prods3-websiteaws-cloud9emrstudio-prods3-object-lambdaemrnotebooks-prodexecute-apicloud9eu-west-3ap-south-2eu-south-2eu-central-2ap-southeast-3ap-southeast-4ap-northeast-3eu-central-1me-central-1ca-central-1il-central-1ap-northeast-1ap-southeast-1me-south-1af-south-1eu-south-1ap-south-1ap-southeast-7us-west-2eu-west-2us-east-2eu-north-1ap-southeast-2ap-northeast-2ap-southeast-5ca-west-1us-west-1eu-west-1us-east-1ap-east-1sa-east-1s3s3-accesspointdualstackemrappui-prods3-websiteaws-cloud9emrstudio-prods3-object-lambdaemrnotebooks-prodexecute-apicloud9consent-portals3s3-accesspointdualstackanalytics-gatewayemrappui-prods3-websiteaws-cloud9emrstudio-prodbedrock-agentcores3-object-lambdaemrnotebooks-prodexecute-apicloud9s3s3-accesspointdualstackemrappui-prods3-websiteemrstudio-prodbedrock-agentcores3-object-lambdaemrnotebooks-prodexecute-apis3s3-accesspointdualstackemrappui-prods3-websiteemrstudio-prods3-object-lambdaemrnotebooks-prodexecute-apis3s3-accesspointdualstacks3-deprecateds3-websitebedrock-agentcores3-object-lambdaexecute-apibedrock-agentcores3s3-accesspoints3-websites3-accesspoint-fipss3-fipss3s3-accesspointdualstackemrappui-prods3-websites3-accesspoint-fipsaws-cloud9s3-fipsemrstudio-prodbedrock-agentcores3-object-lambdaemrnotebooks-prodexecute-apicloud9s3s3-accesspointdualstackemrappui-prods3-websites3-accesspoint-fipss3-fipsemrstudio-prods3-object-lambdaemrnotebooks-prodexecute-apis3s3-accesspointdualstackemrappui-prods3-websiteaws-cloud9emrstudio-prodbedrock-agentcores3-object-lambdaemrnotebooks-prodexecute-apicloud9s3s3-accesspointdualstackemrappui-prods3-websiteaws-cloud9emrstudio-prodbedrock-agentcores3-object-lambdaemrnotebooks-prodexecute-apicloud9s3s3-accesspointdualstacks3-deprecatedanalytics-gatewayemrappui-prods3-websiteaws-cloud9emrstudio-prodbedrock-agentcores3-object-lambdaemrnotebooks-prodexecute-apicloud9vfss3s3-accesspointdualstackemrappui-prods3-websiteaws-cloud9emrstudio-prods3-object-lambdaemrnotebooks-prodexecute-apicloud9eu-west-3ap-south-2eu-central-2ap-southeast-3ap-southeast-4ap-northeast-3eu-central-1mx-central-1me-central-1ca-central-1il-central-1ap-northeast-1us-northeast-1ap-southeast-1me-south-1af-south-1ap-south-1ap-southeast-7us-west-2eu-west-2ap-east-2us-east-2ap-southeast-2ap-northeast-2ap-southeast-5us-gov-west-1us-gov-east-1ap-southeast-6ca-west-1us-west-1eu-west-1us-east-1ap-east-1sa-east-1mrapaccesspoints3s3-accesspointdualstacks3-deprecatedanalytics-gatewayemrappui-prods3-websites3-accesspoint-fipsaws-cloud9s3-fipsemrstudio-prodbedrock-agentcores3-object-lambdaemrnotebooks-prodexecute-apicloud9s3s3-accesspointdualstacks3-deprecatedanalytics-gatewayemrappui-prods3-websites3-accesspoint-fipsaws-cloud9s3-fipsemrstudio-prodbedrock-agentcores3-object-lambdaemrnotebooks-prodexecute-apicloud9s3s3-accesspointdualstackemrappui-prods3-websites3-accesspoint-fipss3-fipsemrstudio-prodbedrock-agentcores3-object-lambdaemrnotebooks-prodexecute-apis3eu-west-3ap-south-2eu-south-2computes3-ap-northeast-2elbrdss3-ap-east-1s3-sa-east-1s3-us-gov-west-1s3-eu-central-1s3-ca-central-1eu-central-2ap-southeast-3ap-southeast-4ap-northeast-3s3-website-us-west-2s3-website-eu-west-1s3-external-1eu-central-1me-central-1ca-central-1il-central-1s3-us-west-1s3-eu-west-1s3-website-sa-east-1s3-website-ap-southeast-2ap-northeast-1ap-southeast-1s3-us-west-2s3-eu-west-2me-south-1af-south-1eu-south-1ap-south-1ap-southeast-7us-west-2eu-west-2us-east-2s3-website-ap-southeast-1s3-1s3-globals3-ap-northeast-3eu-north-1airflowap-southeast-2s3-us-gov-east-1s3-fips-us-gov-east-1s3-me-south-1s3-ap-south-1ap-northeast-2s3-website-us-west-1ap-southeast-5s3-eu-north-1s3-ap-southeast-1s3-website-us-gov-west-1compute-1s3-eu-west-3us-gov-west-1s3-website-ap-northeast-1us-gov-east-1s3-fips-us-gov-west-1s3-website-us-east-1s3-ap-southeast-2ca-west-1us-west-1eu-west-1us-east-1ap-east-1sa-east-1s3-us-east-2s3-ap-northeast-1authauthauth-fipsauth-fipseu-west-3ap-south-2eu-south-2eu-central-2ap-southeast-3ap-southeast-4ap-northeast-3eu-central-1mx-central-1me-central-1ca-central-1il-central-1ap-northeast-1ap-southeast-1me-south-1af-south-1eu-south-1ap-south-1ap-southeast-7us-west-2eu-west-2ap-east-2us-east-2eu-north-1ap-southeast-2ap-northeast-2ap-southeast-5us-gov-west-1us-gov-east-1ap-southeast-6ca-west-1us-west-1eu-west-1us-east-1ap-east-1sa-east-1eu-west-3eu-south-2ap-southeast-3eu-central-1ca-central-1ap-northeast-1ap-southeast-1ap-south-1us-west-2eu-west-2us-east-2eu-north-1ap-southeast-2ap-northeast-2ap-southeast-5eu-west-1us-east-1ap-east-1sa-east-1csrsites*sharedframeservicesbuilderstg-builderdev-builder*ociocpocsazuregcpawsdemoinstanceeu-west-3ap-south-2eu-south-2eu-central-2ap-southeast-3ap-southeast-4ap-northeast-3eu-central-1me-central-1ca-central-1il-central-1ap-northeast-1ap-southeast-1me-south-1af-south-1eu-south-1ap-south-1ap-southeast-7us-west-2eu-west-2us-east-2eu-north-1ap-southeast-2ap-northeast-2ap-southeast-5us-gov-west-1us-gov-east-1ap-southeast-6ca-west-1us-west-1eu-west-1us-east-1ap-east-1sa-east-1previeweu-4us-4us-1eu-1us-2eu-2us-3eu-3s3-websitekrkrobjectprivateobjectkrkrskrkrsobjectkrprivateobjectkr-privatecomputepaasrag-cloudrag-cloud-chjcloudjcloud-ver-jpcdemonodebalancermembersipeuxvsoncillaocelotonzayalilynxsphinxfentigercustomercaracalsgkrobjectstoragedesgkrusobjectkrkr-naverkr-naver-devkrprivatewebsiteobjectkr-naverkr-privatekr-naver-devjpjpkrjp4jp5s3-website-jpjpkrjp4jp5objectprivateobjecto365cloudstaticxendevapp001testcode-builder-stgplatformmediasiteprojedrydpagesstagingjsx0desazacncoitrueu4uhkukgrbrushatenadiarymyspreadshopfrom-flfrom-wvwebspace-hosttheworkpchatenablogcursorusercontentservesarcasmapplinzisakuratanwixsitefin-ncloudstoragegov-ncloudstorageappchizigiizeis-into-carsdnsiskinkyadobeaemcloudis-a-therapistpgfogmyvncdojinis-an-actress1kappfldrvkozowqa2jpnmexprgmrfirewall-gatewaydynnscafjsfbsbxooguyfrom-gawoltlab-demois-a-anarchistwiardwebteaches-yogadattowebtb-hostinglive-websiteservegamegotpantheonfrom-nhsubsc-payfrom-ohvipsinaappfrom-cadyndns-officeztna-dingtalkhomelinuxfrom-mahercules-appservebbsstreakusercontentfrom-okfrom-wyfastly-terrariumis-a-llamaqualyhqportalserveexchangeon-vaporvivenushopciscofreakgrayjayleaguesmetaaiusercontentfrom-iais-a-libertariansaves-the-whalestaveusercontentyolasiteoperaunitepoint2thisis-a-catererclaudeusercontentlinodeusercontentfrom-vagithubusercontentsells-for-lesshosteurcanva-appsplaystation-cloudddnsfreefrom-pafrom-prfrom-waddnskingoutsystemscloudhotelwithflightmydattois-a-nascarfanmydbserverminiserverdamnserverservehumouris-a-playerfrom-nvfrom-nmemergentagentgentappsamplifyappfrom-kyis-an-accountantnfshostserveircfrom-akpythonanywherestackhero-networkpostman-echolikescandydyndns-mailobservableusercontentserveftpfreeboxosfrom-utcdn77-storageamazonawsneat-urlnclouddyndns-serverlinodeis-a-teacherfrom-vtgleezemythic-beastsus1-pleniteu1-plenitla1-plenitpaywhirlservecounterstrikejdevcloudhealth-carereformis-into-animegoogleapisis-a-painterafricaisa-hockeynutatmetais-an-actora2hostedis-a-democratdatadetectest-le-patrondigitaloceanspacesonhomemadeis-a-designeris-a-hunterlinodeobjectstemp-dnsissmarterthanyoufrom-arsimplesiteevennodetownnews-stagingis-a-liberalgooglecodejelasticservemp3qualyhqpartnerdyndns-free1cooldnsest-a-la-masiondrayddnsdynuddnsfrom-orfrom-miis-a-bloggerfrom-himydobisscanvacodeis-an-engineerest-a-la-maisonupsunappdevinappswafflecellmyasustorwpenginepoweredfrom-ctservep2psame-appmyshopblocksthingdustdataaspirethemeslikes-piediscordsezis-with-thebandlpusercontentis-leetshopitsite3utilitiesis-a-personaltrainersinaappladeskis-a-cheflogoipselfipbase44-sandboxnospamproxyalibabacloudcsmesswithdnsauthgearappsiamallamawithgooglelutrausercontentmochausercontentframercanvasmytabitdyndns-homew-credentialless-staticblitzcpserverdiscordsaysis-a-nurseappspotatlassian-isolated-3premotewdfrom-mtwixstudiocode0emm180rmyactivedirectoryawsappsmytuleapdnsabrpolyspaceqbuserrenderbuiltwithdarkboutirgotdnsabrdnsdopaascanva-hosted-embedawsglobalacceleratorhomesecuritypcmyiphostditchyouripclever-clouddyndns-ipon-aptibleis-a-musicianhosted-by-filessecuritytacticsappspaceusercontenthomeunixstrapiappsame-previewcf-ipfsmycloudnaselasticbeanstalkis-certifieddontexistkasserverik-serverdrive-platformatlassian-3pfirebaseappncpstorageherokuappawsapprunnerbarsycenteris-a-cubicle-slaveservehttpmyshopifyis-a-guruquicksytessiiitesorsitesmagicpatternsappis-a-cpameteorappfrom-wiis-a-rockstarbumbleshrimpdattolocaldatabricksappsreadthedocs-hostedfrom-rifamilydsdyndns-picsmyoxypagesplesknsbplaceddnsaliasdynaliasdyndns-remotedoomdnsip-ddnsblogdnsis-a-doctorroutingthecloudamazoncognitobarsyonlinedsmynasddnsgurucloudflare-ipfsdeus-canvasfrom-idsmushcdnpagespeedmobilizergcorecdndyndns-at-homeunusualpersonhosted-by-previderis-a-republicandyn-o-saurstreamlitappworkisboringonthewificprapidqualifioappis-uberleetis-slickgetmyipwpdevcloudtypeformdyndns-at-workgentlentapismynascloudw-corp-staticblitzfrom-ingeekgalaxyservebeerfrom-mdonrenderspace-to-rentaivencloudappspacehostedwafaicloudcodespotblogspotatlassian-3p-us-gov-modfrom-ndfrom-msis-a-techieis-a-studentcustomer-ociis-a-photographerdurumisfrom-ksmassivegriddyndns-wikiis-an-entertaineris-a-hard-workermysecuritycameraprairielearn-user-contentfrom-mnrackmazedyndns-blogis-a-bulls-fanwritesthisblogfreemyipsimple-urlfrom-sdninjaneer-sitesreservdauthgear-stagingest-mon-blogueuris-into-gamesrice-labsxtooldevicesakurawebis-an-anarchistoraclecloudappsdyndns-worksells-for-urhcloudfrom-dcfastvps-serverwpmucdnis-a-geekscrysecfrom-txis-into-cartoonsmodelscapetrycloudflarelocaltonetstreak-linkbalena-devicesfrom-njforgeblocksfreebox-oswebadorsitefrom-ncdoesntexisthobby-sitestreaklinkshomesecuritymacshipstaticownprovidertuleap-partnersdattorelaywphostedmailservequakeis-a-socialistservehalflifepivohostingdynuhostingquipelementsw-staticblitzdyndns-webfrom-deproject-studyis-not-certifiedhercules-devis-a-financialadvisoramazonlightsailservepicsis-a-greenloseyouripfrom-ilwithyoutubemwcloudnonprodwiredbladehostingdnsdojofrom-tnpixolinomyqnapcloudncloudstorageis-an-artisthostedpiis-a-landscaperauiusercontentoaiusercontenton-forgeis-a-conservativedreamhostersnet-freaksapps-1and1is-goneencoreapiwordsmithmcpcontentfastly-edgefrom-nesalesforcefrom-scdeployagentoraclegovcloudappsfrom-alis-a-lawyercechirevultrobjectsstufftoreadisa-geekddnsgeeklovableprojecttry-snowplowfrom-moblogsyteis-a-bookkeepernogmyforumravendbmyboxdeelementoredsaacficogoorinforgcomgobnatneteduidstoreorgcomnetintedudevnomepublorgcomneteduathgovtestscalculatorspaynowinfoquizzesresearchedcloudnsfunnelsassessmentsjscaleforcetmacltdorgmilcompronetgovbizpresseklogesrsccloudcustomfltusrcloude4corealmgovmunicontentproxy9metacentrumdyndyndyndnsdynpagespages-researchitionoccustomercomymyspreadshopipv64diskussionsbereich4limacomrubgov2ixfirewall-gatewayddnssspdnsbarsykeymachinesquare7myhome-serverspeedpartnercommunity-proschuldockxenonconnectgünstigliefernbwcloud-os-instancedyndnssecmy-routerxn--gnstigliefern-wobin-butterl-o-g-i-nisteingeekin-dslin-berlinin-brbfuettertdasnetzleitungsenin-vpnlcube-serverdyn-ip24logoipdyn-berlinruhr-uni-bochum12hpgoipsrvdnsfruskygit-repossvn-reposinternet-dnsgünstigbestellenhome-webserverxn--gnstigbestellen-zvbbplacedheimdnscosidnswebspaceconfiglima-citydyndns1istmeinvirtualuserschulplattformmy-gatewayddnsseclebtimnetztest-iservmein-iservvirtual-userhome64iservschuletaifun-dnstraeumtgeradeschulserverdynamisches-dns123webseitednshomehs-heilbronndnsupdaterbssgraphicdwadpdwdaepeweaawapaafpfwfabwbpbacwcpcciwebuserapiobjectssites*teamst3r2lpuncldabymebravepanelngrokiservstglclcrmerpflypagesbarsyvivenushoplocalcertlocalplayerbearbloggatewaydeno-stagingis-not-ais-a-goodbotdashvercelmocha-sandboxplatter-appreplitgithubpreviewworkersinbrowserevervaultis-ahrsndenoxmitmodxmyaddrstorageapipayloadgrebedocruncontainersreliantlabsstgstagelclstageloginlineis-a-fullstackcodepenreliantpreviewngrok-freeis-coolpagelemonstoragewebharemediatechlibp2pdiscoursecomyspreadshopstoreregbiz123hjemmesidefirmcoorgcomnetedugovsldorgmilcomwebgobartnetedugovtmorgpolcomsocartnetedugovassoagrondiscoodontk12medcuegyecpaabgengorgmilgalsaltulcomadmesmgobpubdocmonfindgnriouioproartlatvetnetfotedulojgovntrturibrbarxxxofficialbasechefprofmktgpsictechinfoarqtcontdentrrpppsiqgit-pagesritmedfieorgcomlibprieduaipgovriikmeactvsportorgmilcomscieunnetedugovnameinfopintouchtawktotawkmyspreadshoporgcomnomgobedu123miwebcomputeorgcomnetedugovbiznameinfocognito-idptransfer-webappeusc-de-east-1onjelasticnxaspdnsbarsydirectwpdeuxfleurstransurldogadoprvwcloudnsamazonwebservicesdnshomeuserpartycokoobinmkmspaceviewfidymyspreadshopalandkapsiikixn--hkkinen-5wacloudplatformhäkkinen123kotisivuidacorgmilcompronetedugovbiznameinforadioorgcomneteduusercocomexperts-comptablestmmyspreadshopgretaprdcomnomynhccifbxoshuissier-justicenotairesaeroportfreeboxoson-webavocatassoportgouvkdnschirurgiens-dentistes-en-franceavouesfbx-os123sitewebveterinairechirurgiens-dentistespharmacienchambagrimedecinfreebox-osdediboxgoupilemszicpyicpvicppleysheezypagesedugovcnpyorgcomcybllcpvtnetedugovtnxonlineschoolddnsdaemond6atcopanelorgnetplybotdashstackitkaasorgmilcomnetedugovbizmodltdorgcomedugovcoorgcomneteduappwriteacorgcomnetedugovcloudtranslateusercontentorgcomnetedumobiassoorgcomnetedugovbarsysimplesiteindorgmilcomgobneteduorgcomwebnetedugovguaminfonxhra教育敎育網絡网絡组織組織网络網络组织組织公司政府個人个人箇人ltdorgcomincneteduidvgovxn--uc0ay4axn--55qx5dxn--mk0axixn--io0a7ixn--uc0atvxn--zf0avxxn--lcvr32dxn--od0algxn--wcvs22dxn--gmqw5axn--od0aq3bxn--mxtq1mxn--ciqpnxn--tn0agxn--gmq050iorgmilcomgobnetedufngocdnappvoatiiservwp2tempurlfreesitewpmudevmyfastgadgetcloudaccessjeleambahalfboltfastvpsemergenteasypanelopencraftizcombrendlynamefromrtpersoadultmedorgpolrelcomproartnetedufirminfoassoshopcoopgouvtmcomediahotelforumvideosportorgsexagrargameslakaseroticaerotikatozsdereklamcasino2000filmsuliinfoboltshopprivnewsszexcityutazasjogaszkonyveloingatlaneacaicogoormyᬩᬮᬶmilwebschnetkopbizzonedesaponpesxn--9tfkymyspreadshopgovmytabittabitorderravpageaccok12idforgnetgovmuniltdplcaccotttvorgcomnetmeca6g5gpgamubacaicniocoukuptverdruscsdelhiindorgmilcomwebnicfingenpronetintedugovresbizbiharbarsyinternetbusinessschooltravelsupabasealumnigujaratfirminfoaeropostbankcoopindevscloudnsno-ipbarsybarrell-of-knowledgebarrel-of-knowledgensupdategroks-thisdnsupdatefor-ourknowsitalldvrcammittwalddynamic-dnsv-infowebhopselfipdyndnshere-for-moreilovecollegemayfirstforumzcloudnsmittwaldservertypo3servergroks-theeusekd1cdndyndnsidrawsainaueuapjpusstagemocksysdevicesclientcustreservdcustdevdisrecprodtestingcowzbeebyteutwenteboxfusebravepstmndedynngrokorgmilcomnomnetedugovqcxqzzbarsythingdustmailerpagemo-siemensrb-hostingfh-muenstergitbookbluebitecloudbeesusercontentnodeartterramindkiloappsforgerockdarklangresinstagingapigeebubbleb-datascryptedhypernodedappnodepantheonsitegitlabgithubkeeneticvirtualservercleverappshostyhostingon-rioedugitticketstelebitwixstudioon-k3sicp0icp12038jeleqotolairbubbleappsmyaddrstolosmyrdbxwebflowdrive-platformbeagleboardhasura-applolipopdefinimavaporcloudmusicianwebflowtestazurecontainerresindevicereadthedocsloginlineeditorxmoonscalesandcatsbasicserversubscribepagewebthingsbrowsersafetymarkbeebyteappbitbucketidaccovistablogorgschnetgovxn--mgba3a4f16axn--mgba3a4fraarvanedgeايرانایرانjclaspeziapdudcefegelemeperetevebacanatavaparasabgagfgogrgpgalclblimfmrmcbmbvbfclcmcvcrcpcchlimifibicivipirisimncnbnanenrnpntnnolomobocoaogorosopotoptvtatctbtmtltotpusulunutpspapaqsvpvvvtvavvrtrsrprgrfrcrbrarorkrvstsssbscsmsispzczbzbozen-suedtirolmyspreadshopxn--bulsan-sdtirol-nsbxn--valledaoste-ebbtrentinoaltoadigetrentin-sued-tirolxn--forlcesena-c8axn--forl-cesena-fcbxn--bozen-sdtirol-2obtriestetrentinsuedtiroltrentino-s-tirollecceudineaostesienaparmaluccapaviagenoapaduaaostamonzaabruzzoternirietiturinmilanbozenlaziofermoleccocuneonuoropratola-speziavdataaligfvgpugmolcalcamlomumbsicpmnvenvaoedugovabrsarmaremrbastoslazibxosfirenzetrentinosüdtirolval-d-aostavalle-aostamessinacremonaravennatoscanatrentin-suedtirolbolognacalabriaurbinopesarofriuli-v-giuliaogliastraxn--valle-aoste-ebblaquilaandriatranibarlettasyncloudxn--valle-d-aoste-ehbaostavalleyvalled-aostatrentino-alto-adigevallee-d-aostexn--balsan-sdtirol-nsbpistoiasicilialucaniacataniaiserniaperugiabresciaveneziagorizialiguriaimperiabulsan-suedtirolbalsan-suedtirolbarlettatraniandriaxn--trentino-sdtirol-szbforlì-cesenatuscanyvallée-d-aostemantovavallée-aostecasertapiemontevalleaostaval-daostafriulivgiuliatrevisoforli-cesenavalléedaosteferrarapescaravald-aostatrentino-altoadigefriuli-vegiuliavallee-aostecarboniaiglesiastarantomediocampidanovalleedaostetrentinosud-tirolcampobassotrentinsüd-tiroltrentinosüd-tirolmonzabrianzatrentino-südtirolxn--trentino-sd-tirol-c3bpotenzacosenzavicenzaemiliaromagnavenicefrosinonemarchepordenonetrentinosued-tirolvaresemolisevalléeaostefriuli-veneziagiuliabasilicatalatinaanconasavonaveronamodenabiellabolzano-altoadigepugliafoggiaumbriatrentino-stirolgenovapadovamateranovararagusapiacenzatrentinostirolvalleeaostetempio-olbiasudsardegnatrentinsudtirolmassa-carrarafriuliveneziagiuliatrentinosuedtirolandria-barletta-tranitrapanixn--cesenaforl-i8amaceratacaltanissettaascoli-picenobrindisicarraramassacagliaririmininapolivibo-valentiachietibulsan-sudtirolbalsan-sudtiroltrentino-a-adigebulsanbalsaniglesiascarboniamilanotorinoteramodell-ogliastraarezzotrentinoalto-adigerovigotrentovenetoiglesias-carboniatrentino-sud-tirolaltoadigereggio-emiliareggio-calabriasardegnatranibarlettaandriapiedmontxn--sdtirol-n2amedio-campidanotrentino-süd-tirolfriuli-vgiuliafriuli-ve-giuliaromeennaromapisa32-b16-b64-blodiastibarineencomonaplesforlicesenailiadboxosalessandriasicilytrani-barletta-andriaxn--trentin-sdtirol-7vbpesarourbinotrentinsued-tirolcesena-forliforlìcesenaemilia-romagnamonzaebrianzaxn--trentinsdtirol-nsbtrentinos-tiroltrentinsüdtirolvalledaostaolbia-tempiocampidanomediovibovalentiasassarivalle-daostalombardysud-sardegnafriulivegiuliareggioemiliamonzaedellabrianzaalto-adigevercellitrentin-sudtiroltraniandriabarlettatrentino-sudtirolascolipicenobozen-südtirolfriulive-giuliaflorencexn--cesena-forl-mcbcarbonia-iglesiasaosta-valleycarrara-massadellogliastratrentinoa-adigexn--valleaoste-e7apesaro-urbinoxn--trentinosdtirol-7vbxn--trentin-sd-tirol-rzbxn--trentinsd-tirol-6vbtrani-andria-barlettatrentin-süd-tirolxn--trentinosd-tirol-rzbgrossetomonza-e-della-brianzasüdtirolreggiocalabriatrentinoaadigetrentin-südtirolverbano-cusio-ossolafriuliv-giuliaverbaniacampaniatrentino-aadigefriulivenezia-giuliasardiniaandriabarlettatranibarletta-trani-andriacatanzarooristanourbino-pesarocesena-forlìvalle-d-aostacampidano-medio123homepagesiracusatempioolbiasuedtirollombardiaavellinocesenaforlìtrentinofriuli-venezia-giuliabozen-sudtirolandria-trani-barlettabulsan-südtirolbalsan-südtirolmonza-brianzabolzanotrentino-sued-tirolbellunosalernolivornocrotonesondriodnshometrentinsud-tirolmassacarraratrentin-sud-tiroltrentino-suedtirolviterbobergamocesenaforliolbiatempiopalermobeneventoagrigentoofcoorgnetfmaitvphdengorgmilcomschnetedugovperagrikanieasukehandachitatokaiaisaikonanoharuamaobuhigashiuraowariasahiinuyamatobishimaiwakurashitarainazawatoyonegamagorimihamatoyotataharakariyayatomioguchikomakimiyoshinishiotokonamekiyosuchiryutoyohashiokazakiisshikikasugaikotakiratoeianjotogofusosetohazutsushimashinshirotakahamanisshinshikatsuhekinantoyokawaichinomiyatoyoakeodateogataakitaikawakyowahonjoogayurihonjonoshirokamiokakatagamimitanegojomeyokotekosakadaisenkazunonikahohonjyomoriyoshimisatohappoukamikoanihachirogatahigashinarusesembokufujisatokitaakitaitayanagiowanitakkomutsutsurutahirosakigonoheoirasetowadamisawanohejiaomorishingohiranairokunohehashikamitsugarushichinohehachinohenakadomarisannohekuroishisakaeisumiasahiotakiinzaiabikomatsudoyachiyomutsuzawakujukuriomigawakashiwatoganemihamanaritasakuranagaramobarahanamigawachoshishiroichoseikozakishisuikatorimidorichonankyonanfuttsuonjukufunabashinagareyamanodasosatakochuotohnoshourayasukimitsuyokaichibayotsukaidosodegauratateyamakamagayayokoshibahikariyachimatakatsuuratomisatokisarazukamogawaichikawanarashinoichinomiyashimofusaminamibososhirakoichiharaoamishirasatoikatahonaiainansaijoseiyoiyoozuuwajimaniihamanamikatamasakiuchikokihokutobetoonshikokuchuomatsuyamaimabarikamijimakumakogenyawatahamamatsunosabaeikedaobamasakaifukuiohionotsurugamihamawakasaminamiechizeneiheijikatsuyamatakahamaechizensoedaukihaomutaokawanishiogoribuzenonojosueumiokiotochikugosasagurisaigawamizumakishinyoshitomikurumekurateyamadakasuganakamamiyamanogatatakatahakataiizukakawaratagawakasuyaashiyainatsukimunakataminamitsuikishonaikurogifukuchikeisenhigashimiyakoshinguyukuhashiokagakiyamekogaongausuikahotohochuotoyotsumiyawakadazaifuhisayamatachiaraiyanagawanakagawahirokawachikujochikushinochikuhochikuzennamieotamaokumashowateneiiwakikoorinangoononishigoshimogoomotegomishimafukushimaasakawakagamiishishirakawaiitatefutabahiratayugawahanawakitakatakawamatakunimiyabukibandaihigashihironoyamatomiharuyamatsuriaizubangedatesomaaizuwakamatsuyanaizuaizumisatonishiaizuizumizakikitashiobarataishinkaneyamakoriyamainawashirotanagurafurudonosamegawasukagawaishikawatamakawaikedaogakitaruiginanenahashimahichisonakatsugawaibigawashirakawamizunamiminokamomitakekawauesekigaharatomikasakahogikitagatayamagatatajimianpachimotosuyaotsukakamigaharahidakanisekitokigujominogodoyorogifukasamatsutakayamawanouchihigashishirakawakasaharashimonitatsumagoichiyodakannakanrashowameiwakiryuotaoratomiokafujiokaitakuranaganoharahigashiagatsumatakasakishibukawaminakamikatashinatsukiyonokawabanumataannakaoizumimidorishintoisesakiuenoyoshiokakusatsutakayamanakanojonanmokutamamuratatebayashimaebashiotakekaitadaiwahongofuchukuietajimashobaramiharahatsukaichihigashihiroshimamiyoshikumanokurenakasakaseraseranishiasaminamifukuyamashinichionomichiosakikamijimajinsekikogentakeharaotobenanaeikedatohmaozoraobiraabirakyowaeniwataikibibaisharirebunerimohiroooketootarupippunishiokoppechitosefurubirahakodateshiranukakitahiroshimakushiroobihironanporoiwamizawaniikappukunneppufukushimanakasatsunaitoyourakuromatsunaiakabirakamisunagawashibechaurakawakamifuranonakatombetsuasahikawashimokawakayabeokoppebiratoriabashirisaromaatsumanumatahidakabifukamukawamikasahorokanaitoyotomisarufutsuhigashikawaishikarikitamiyoichiesashiiwanaitomariminamifuranoakkeshifuranotoyakoyakumootoineppushikaoishiraoinemuronayorohaboroashorobihororishirifujiutashinaihokutotakasuebetsuurausuassabukikonaishimamakinaiedatetoyabieinikiesanuryuoumuteshikagarikubetsuashibetsukimobetsuaibetsutobetsusobetsuembetsushimizuchippubetsurishirihokuryuhoronobeshintokutsubetsushibetsuhonbetsumombetsutsukigatakuriyamakoshimizushiriuchikutchanmurorannoboribetsukamishihorowassamushinshinotsukembuchiwakkanaikamoenaikiyosatotakinoueshikabesunagawafukagawanakagawatakikawakamikawahigashikagurahamatonbetsumatsumaemoseushirankoshishakotanimakanemashikeotofuketomakomaisandatambaitamiawajikasaiasagoshisoonoakoyashirotoyookaminamiawajiinagawafukusakitakasagokamigorikasugaharimayokawaashiyahimejiakashitaishiaogakisannantakinosumototakarazukanishinomiyashingugoshikinishiwakiyokatakaaioimikisayoyabukawanishiamagasakisasayamashinonsenkakogawaichikawakamikawatatsunotsukubaiwamaogawaasahisakaitokaioaraiitakobandodaigosuifuinaamikasumigaurakashimaomitamayachiyoshimodatetomobetoridehitachinakainashikisakuragawakasamayawaramoriyahitachiomiyanamegatayamagatahitachikamisuushikutakahagiibarakitonekoganakasowayukimihojosomitoryugasakishimotsumafujishirotsuchiurachikuseihitachiotashirosatotamatsukuriuchiharashikahakuinanaotsubatawajimakahokukawakitatsurugikaganominotosuzuuchinadakomatsuanamizunakanotohakusannonoichikanazawaiwateshiwafudaikawaimoriokaofunatohanamakikuzumakikitakamininohekunoheyamadayahabasumitaichinosekitanohatahiraizumirikuzentakatajobojiotsuchihironomiyakoiwaizumikarumaiichinohenodakujitonooshushizukuishifujisawamizusawakamaishikanegasakimannoutazukotohiraayagawazentsujihigashikagawauchinomikanonjisanukimarugamemitoyotakamatsutadotsunaoshimatonoshoakuneamamiizumihiokiyusuikinkoisasookouyamanakatanekagoshimakanoyaisenkawanabeminamitanemakurazakitarumizunishinoomotematsumotosatsumasendaioimatsudaayaseebinamiurazushinakaiodawaraiseharasagamiharahakoneaikawakaiseiatsugitsukuihadanoyamatoyamakitazamaoisochigasakininomiyayokosukakamakuraminamiashigarafujisawasamukawakiyokawahiratsukayugawaraokawaumajikochitsunootoyoakiinonishitosayasudahidakamiharasakawaniyodogawahigashitsunokagamigeiseisusakiotsukinaharisukumomurototosakamiochitoyotosashimizumotoyamanankokunakamurakitagawayusuharaogunichoyoukiasoutoozugyokutoamakusamifunetakamoriyamagaminamataminamiogunikikuchisumotoyamatonagasumashikiaraokumamotokamiamakusanishiharayatsushiroayabeseikasakyoideineujinakagyokameokakyotangokyotanabekyotambaminamiyamashiroyamashinatanabeyawatawazukaminaminantanmiyazuhigashiyamafukuchiyamakitamukokamojoyokizumaizuruujitawaraoyamazakinagaokakyokumiyamakawagoeinabeshimameiwaasahitaikiudonoisetsukisosakikuwanamihamamiyamasuzukatamakimisuginabarikumanokomonominamiisewataraitobakiwatakikihotadomatsusakayokkaichikameyamaureshinoishinomakishichikashukuohirataiwaosakizaohigashimatsushimashikamaiwanumashibataogawaraonagawakawasakiseminemarumoriminamisanrikukakudamuratawakuyatomiyanatoriwataritagajomisatotomekamirifushiroishimatsushimayamamotoshiogamafurukawahyugaebinotsunosaitoayakushimanobeokakitauramiyazakitakazakigokaseshiibamimatashintomikunitomikitakatakobayashikawaminamitakaharukijotakanabemiyakonojonishimeranichinankitagawakadogawamorotsukakisofukushimaminamimakisakaeobuseikedaogawamiasaokayaasahiotakiotarichinoinaomichikumakomaganechikuhokukaruizawayasuokaooshikaikusakaminamiaikitogakushimatsukawakawakamitateshinatakamorikitaaikishiojirimiyadahakubaiizunaiijimaiiyamamiyotasuzakayasakatoguraookuwanagawaminowahirayayamagataminamiminowafujimiomachisakakitakaginaganonakanosakuhokomoronagisoshinanomachiwadauedaiidaharasuwatomiachiaokianankisosakunozawaonsenagematsutakayamashimosuwamatsumotoyamanouchinakagawamochizukiazuminotatsunoobamaomuraseihiunzenosetofutsuikichijiwanagasakiisahayahasamisaikaikawatanasasebohiradokuchinotsugototogitsutsushimashimabarashinkamigotomatsuurayamazoekashibaikomakawaitenrioyodosangokoryoudaojiikarugayamatokoriyamatenkawakatsuragikurotakikawakamimiyakemitsuetakatorikamikitayamayamatotakadahegurishinjokanmakisakuraitawaramotogoseoudanarasoniandokawanishishimoichihigashiyoshinokashiharashimokitayamanosegawayoshinomintsivorytopazsakuragehirnsumomoaseinetopalmail-boxmokurenyoitamuikaojiyagosensanjoaganomyokoseiroagaomishibataniigatanagaokamurakamiuonumayuzawakariwatagamitainaitsunanminamiuonumatochioyahikojoetsuseiroukamosadoizumozakitokamachiitoigawasekikawakashiwazakitsubamemitsukekokonoesaikiusukibeppuusahimeshimakunisakihasamataketatsukumihitaoitahijikusuyufukujukamitsuebungoonobungotakadaibaraniimibizentsuyamaokayamakasaokahayashimayakagemaniwaakaiwamisakishinjotamanotakahashikibichuowakesojanagishookumenannishiawakurakurashikiasakuchisetouchikagaminosatoshotomigusukunakagusukuyaeseizenaurumaiheyaaguniogiminanjokinminamidaitokitanakagusukuyonaguniokinawaishigakikunigamiurasoekadenataramahiraraginozataketomishimojizamamitonakiitomanhigashimotobuyonabarugushikamionnanahanagohaebarukumejimakitadaitonakijinnishiharayomitanginowantokashikiishikawaikedasuitaminohizuminishisakaikananabenodaitoosakasayamayaokishiwadatadaokakaizukatondabayashichihayaakasakakumatorikadomasayamahigashiosakashijonawatehirakatataishimisakitajirihannansennankatanotoyonominatosettsuhigashiyodogawaibarakinosekitachuohigashisumiyoshifujiiderakashiwaraizumiotsutoyonakamatsubaramoriguchiizumisanoshimamototakatsukineyagawahabikinotakaishikawachinaganoyoshinogarikamiminearitaouchiimarihizenogikashimaariakekiyamafukudomikitagatakitahataomachigenkaikanzakinishiaritakyuragisagataratosutakushiroishikaratsuhamatamakouhokukawagoeyoshidasatteogoseirumaasakaurawaogawaniizaomiyayoriiotakishikihonjooganohannohanyuinasaitamaokegawaarakawayoshikawayokozehasudasayamahidakafukayachichibuiwatsukiryokamiyoshimikamiizumifujimiwarabiranzanmiyoshiminanoyashiosakadosugitomisatohigashichichibutodasokakukiyonokazoshiraokakasukabekounosukawajimatsurugashimamiyashirokitamotohatoyamamoroyamahatogayakumagayakawaguchinagatorokamisatomatsubushinamegawatokigawakamikawafujiminohigashimatsuyamakoshigayatokorozawas3isk01isk02ryuohkoseikonanaishorittotakashimamaibarahikonetorahimenishiazaikokagamokotoyasuotsukusatsunagahamamoriyamatoyosatotakatsukinotogawaomihachimanhigashiomiakagiunnanizumogotsuamayatsukakakinokimatsuehamadamasudahikawahikimiokuizumoyasugiyakumomisatotamayuohdahigashiizumookinoshimanishinoshimatsuwanoshimaneshimadafujiedayoshidashimodagotembaiwataatamikosaiyaizuitoizumishimahaibaramakinoharaomaezakikawanehonkannamisusonohigashiizufukuroinumazukawazufujiaraishizuokahamamatsushimizuizunokunimatsuzakimorimachiminamiizunishiizukikugawakakegawafujikawafujinomiyaujiietsugaoyamayaitaohiranikkoashikagakuroisokanumasakurashioyakarasuyamamotegiichikaikaminokawatochigihagamokanogisanobatonasumibunasushiobaranishikatautsunomiyaiwafunemashikoshimotsukeohtawaratakanezawaitanokomatsushimatokushimaichibaminamiaizumiwajikikainanmiyoshinarutomimamugiananmatsushigesanagochishishikuinakagawamachidachiyodakomaefussainagitaitochofufuchuomeotahigashiyamatotoshimaokutamaaogashimakodairaedogawaarakawahachiojishinagawatachikawashibuyasuginamihinodekiyosesumidaoshimanerimamitakahamuraadachinakanomizuhobunkyomegurominatokoganeihigashikurumekokubunjihigashimurayamamusashimurayamatamakitahinochuokotokatsushikakouzushimaogasawaraakishimakunitachishinjukusetagayamusashinohachijoitabashiakirunohinoharachizunanbukotouramisasawakasayonagokogehinoyazutottorinichinansakaiminatokawaharaoyabetairainamiasahinantoimizufuchutakaokakurobeyamadajohanatoyamatonaminyuzenfunahashinakaniikawanamerikawaunazukitogahimiuozufukumitsutateyamakamiichiiwadearidayuasainamitaijikatsuragiaridagawatanabemihamahidakakainankiminomisatoshingushirahamakamitondayurakozakoyagobokitayamawakayamakudoyamahashimotokushimotokozagawahirogawakinokawanachikatsuurarsuseroeoishidasagaeoguniasahinagaitendonanyoobanazawanishikawasakataohkuratozawamikawamamurogawayamagatafunagatatakahatashonaishinjokahokuiideyuzakawanishitsuruokakaminoyamayamanobeshiratakamurayamanakayamakaneyamahigashineyonezawasakegawamitouubeyuuabushimonosekitabuseoshimatoyotaiwakunihikarishunannagatohagihofukudamatsutokuyamashowadoshitsurunanbukoshukaiminami-alpsnirasakikosugeotsukioshinohokutominobuyamanashifuefukichuokofuichikawamisatoyamanakakonakamichitabayamanishikatsuranarusawafujikawahayakawafujiyoshidafujikawaguchikouenohara長野京都岐阜大阪三重群馬千葉滋賀佐賀奈良adednelgaccogogror秋田愛知高知埼玉沖縄栃木熊本岩手青森山梨新潟島根鳥取長崎香川宮城石川大分宮崎茨城山口兵庫山形徳島広島福島福岡岡山富山静岡愛媛福井東京xn--4it168dhatenadiaryxn--vgu402ckawaiishophatenablogcocottenamaste北海道penneehimeiwateversestabachibashigagonnagunmapermahaccaakitaosakauh-ohblushkochiaichifukuikuroncapooitigohyogotokyokyotopunyuthickcheap0t00g00j0mie2-ddaapyawjg0amfemsubxiiboomoobutchueekpgwrgrherskrboyrdyupperunderflierchipsmydnsheavyangryhippygirlyrulez神奈川鹿児島和歌山bambinaxn--nit225kokayamasaitamaxn--k7yn95exn--1lqs03nsapporoparasitelolipopmcxn--efvn9sniigatafukuokatokushimafukushimahiroshimakagoshimafakefurokinawaxn--8pvr4ucoolblogxn--0trq7p7nnkawasakinagasakimiyazakichilloutxn--8ltr62kxn--klty5xpeeweezombiecutegirlxn--rny31hxn--uuwu58axn--ntso0iqx3axn--djrs72d6uytoyamanikitanyantakagawamimozanagoyaboyfriendxn--2m4a15egreaterchowderegoismyamagatafashionstorexn--elqq16hxn--pssu33lsendaimiyagixn--rht27zpecoriaomorisaloonwatsonvivianxn--djty4knobushipigboatnaganopinokoxn--f6qx53asadistvelvetsecretxn--5js045dchicappayamanashiibarakidigickgirlfriendxn--1lqs71dmongolianxn--c3s14mxn--qqqt11mtochigixn--5rtq34kparallelo0o0mondkobesagabonadecaoitanarafoolkilldecimainhiholomosblokilociaoundopupugifutankcrapflopnooroopsmodsholyjeezstripperpepperbittershizuokaxn--rht3dkitakyushureadymadeicurusversusmatrixxn--rht61ehungryfloppygloomycrankyhandcraftedlittlestarxn--klt787dxn--kltx9awhitesnowsunnydaytottorilovepoptheshopbuyshopxn--5rtp49cxn--d5qv7z876cwebaccelxn--kbrq7oxn--4pvxsxn--1ctwolovesickkumamotocatfoodxn--tor131oyokohamawakayamatonkotsuxn--ehqz56nxn--uist22hxn--6btw5axn--kltp7dyamaguchifrenchkisspussycatxn--4it797kxn--uisz3gbabybluexn--zbx025dnetgamersxn--7t0a264ckanagawaxn--6orx2rishikawaxn--ntsq17ghalfmoonschoolbusjellybeanxn--mkru45iusercontentlolitapunkxn--32vp30hsakurastoragehokkaidoshimanecandypopbabymilksupersaleweblikeraindropbackdropwebsozaikikirarahateblodaynightmeneacsccogoormobiinfoaefjusxxorgmilcomnetedugovorgcomnetedugovbizinfotmprdorgmilcomnomedugovassnotairespresseassocoopgouvveterinairemedecinpharmaciensorgnetedugovtraorgcomedurepgovipdiskmeneperekgacscaiiocogoitoresmshsseoulbusanulsandaeguc01milvkimmvchungnamjeonnamjeonbukeliv-dnsgyeonggijejueliv-cdnincheondaejeongangwongyeongbukgwangjuchungbukgyeongnameliv-apicoeduindorgcomembnetedugovorgmilcomnetedugovjcloudorgcomnetintedugovperbnrinfocooyorgcomnetedugovethipfscanvamypepethw3sstorachafaablekeeneticjoinmcinbrowserdwebcyonnftstoragemyfritzaemewphlxachotelltdorgcomwebsocschngonetintedugrpgovassnomgacsccoorgnetedugovbizinfo123websiteidorgmilcomasnnetedugovconfidmedorgcomplcschnetedugovaccoorgnetgovpresstmassoirseproxaccosoundcasthoptocraftvp4c66orgnetedugovitsxwxmcdirmyboxbarsyedgestacksynologylogintoopencloudnohostwebhopdiskstationi234tcp4hoocgroknoipprivmydsddnsdnsforlohmustransipdscloudfilegear-sgbrasiliafilegearframerbarsybarsyonlinecoprdorgmilcomnomedugovinforgcomnetedugovnameacprorgcomartnetedugovpresseinfoassoinstgouvorgnycedugovbarsydscloudjuorgcomnetedugovminisiteaccoororgcomnetgovorgmilcompronetintedugovbizmuseumnameinfoaerocoopaccoorgcomnetintedugovbizcooporgcomgobneteduorgmilcomnetedugovbiznameaccoorgmilneteduadvgovcoorgcomnetaltgovforgotherhiskeeneticispmanagernomassoprod5476132eastasiacentraluswesteuropewestus2eastus2pnortheurope-01newzealandnorth-01southindia-01southcentralus2-01norwaywest-01eastus2-01westus2-01australiaeast-01italynorth-01israelnorthwest-01swedencentral-01westeurope-01centraluseuap-01taiwannorthwest-01uaecentral-01northcentralusstage-01israelcentral-01mexicocentral-01canadacentral-01austriaeast-01germanywestcentral-01francecentral-01ukwest-01denmarkeast-01polandcentral-01eastus-01westus-01swedensouth-01eastus3-01westus3-01brazilsouth-01centralus-01francesouth-01australiacentral-01westindia-01uaenorth-01jioindiacentral-01canadaeast-01belgiumcentral-01spaincentral-01koreacentral-01chilecentral-01qatarcentral-01westcentralus-01eastus2euap-01norwayeast-01southafricanorth-01brazilsoutheast-01germanynorth-01switzerlandnorth-01switzerlandwest-01japanwest-01southafricawest-01japaneast-01eastasia-01indiasouthcentral-01taiwannorth-01centralindia-01uksouth-01southcentralus-01northcentralus-01eastasiastage-01indonesiacentral-01australiacentral2-01australiasoutheast-01malaysiawest-01koreasouth-01southeastasia-01southeastus5-01northeastus5-01jioindiawest-01rucdnwest1-usfra1-desandboxjls-sto1jls-sto3jls-sto2aglobalabglobalsslmapprodfreetlsmapvpslon-1lon-2ny-1fr-1sg-1ny-2paassnwebpaashostingjelasticnordeste-idcsocuserpagescwebfileblobservicebuscoreatlricnjsjelasticwebsitestoragesezagbinruhuukjptsmyspreadshopmynetnameakamaiorigin-stagingfrom-coipv64dynv6cdn77serveblogadobeaemcloudhicamsprytdnsupno-ipownipde5ovhicpfirewall-gatewaysytesmypsxbarsyusgovcloudapimyamazemyradwebakamaihdsaveincloudfastlylbfrom-lasubsc-paysquare7in-the-bandblackbaudcdnhomelinuxoninfernoctfcloudservebbsdns-dynamiccloudfrontakamai-stagingipifonyham-radio-opsenseeringclickrisingcommunity-profrom-nylocalcertgrafana-devedgesuite-stagingcloudflareanycasteating-organicatlassian-devmydattofeste-iplocaltotorprojectknx-serveredgekeycloudflareglobalcloudyclustercasacamserveftpakamaized-stagingakamaiorigindns-cloudmyeffectboomlabotdashbuyshousestwmailhetemlazure-mobilein-dslthruhereredirectmedynuddnsbouncemesupabaseluyanicloudappakamaicloudfunctionsdebiannhlfanpgafanstatic-accessin-vpnmysynologymafeloappudohomeftptrafficmanagersiteleafseidatmemsetcloudflarecloudaccesskeyword-onazure-apiis-a-chefdoes-itgets-itwebhopselfiphomeipkicks-assedgesuitewindowsserver-ontunnelmolemydissentscrapper-sitecloudflarecnuni5srcfggffiobbzabchrsndenodynuopikddnsvpndnsakadnselastxkinghostvps-hostfastlyhomeunixazureedgeshopselectdontexistmyfritzcloudjiffyalwaysdatasells-itsquaresbroke-itazurefddattolocalat-band-campmeinforumfamilydsazurestaticappsdefinimabplaceddnsaliasdynaliasnow-dnsblogdnsroutingthecloudendofinternetdsmynasakamaiedgemymediapcadobeio-staticakamaiedge-stagingakamaihd-stagingddns-ipprivatizehealthinsurancelive-onkrellianschokokeksmassivegridmysecuritycamerarackmazeserveminecraftfrom-azis-a-geekakamaizedmoonscaleoffice-on-theusgovtrafficmanageradobeioruntimeedgekey-stagingreserve-onlinechannelsdvrdnsdojousgovcloudappcdn77-sslapps-1and1podzoneazurewebsitesdynathomescaleforceyandexcloudvusercontentisa-geekcdn-edgescoaemalcesappwriteazimuthtlonarvobuiltwithrocketnoticeablestorecomwebrecnetperotherfirminfoartslgdloncogoiltdorgmilcolcomplcschgenngonetedugovbiznamefirmmobiacincoorgmilcomnomwebgobnetintedubizinfocomyspreadshopdemongovtransurl123websitehosting-clusterkhplaycistrongsnesosvalervålerxn--vler-qoaossandeheroysandeherøybøboheroyherøyxn--hery-iraxn--b-5gavalerbøboxn--b-5gasandesandexn--hery-iraxn--vler-qoavålerhåreålaahavaofsfvfhlolnlalrlhmfmtmahcostntbuåstrmreigersundmyspreadshopgálsáeidsvolltingvollgildeskalflorøvadsøvardøvanylvenxn--bhccavuotna-k7astrandaxn--kvnangen-k0axn--sknland-fxaxn--mosjen-eyarakkestadhyllestadnannestadvevelstadvaapstenordre-landsondre-landsøndre-landtjieltexn--vrggt-xqadsør-aurdalsor-aurdalheradstordmoldefordeførdeseljefedjeryggehemnexn--krehamn-dxasognegranesøgnebrynetjomevallebykletokkegiskedovretjømehobølvoldasaudatolgasømnaviknadønnasomnadonnatranafrananesnaraumasmolatrænafrænalesjasmølaørstaorstahitrafloraaukraloppafrøyarissasnasahalsagalsaromsaraisaráisafroyasnåsagronghobolfjelltydalårdalardalaskimharamkraanghkekråanghkesorumbarumhurumbærumsørummodumsálátbálátfrognbjugnvåganvagangulenskienløtenlotenstrynvefsnxn--merker-kuaskaunsveiobømlobomloskjåkvardoflorovadsosalatbalatsálatklæbuklabuselbubarduulvikskjakklepprisørxn--nttery-byaeflåeidflahofmilgolholsellomskifetvikdepvgsfhsaskerrisorhamarasnesåsnesrørosrorosxn--slat-5namasoynaroyvaroyluroydyroyaskoyradoyandoyrodoymeloyradøyandøyrødøymeløyaskøylurøydyrøymåsøyværøynærøyhoylandethøylandetdivtasvuodnalørenskoglorenskognesoddtangenxn--tjme-hraxn--smla-hraxn--stjrdal-s1aunjargalillehammerunjárgaxn--hamary-fyadavvenjargaxn--bearalvhki-y4a123hjemmesidegjerdrumxn--brnnysund-m8acxn--tnsberg-q1axn--mlatvuopmi-s4axn--snsa-roaxn--skierv-utaxn--brum-voatysfjordkvafjordeidfjordkvæfjordsongdalenmjondalenmjøndalenxn--gls-elackragerogáŋgaviikagangaviikasørreisasorreisasør-varangersor-varangerxn--risr-iraskiervaxn--frna-woaxn--trna-woakvinesdalleksvikleirvikrøyrvikroyrviksvelvikvenneslaevje-og-hornnessandnessjøenmarnardalvindafjordsandefjordenebakksnillfjordullensvangxn--trany-yuabrønnøysundnamsskoganaustevollxn--stjrdalshalsen-sqbnord-aurdalnord-frontrøgstadtrogstadgrimstadflakstadgjerstadxn--sandy-yuaxn--leagaviika-52bnore-og-uvdalvegarsheixn--rlingen-mxaxn--ggaviika-8ya47hvegårsheikarlsoykvitsoymasfjordenhamaroyinderoyosteroydavvenjárgasauheradguovdageaidnuxn--vre-eiker-k8abronnoysiellakkrødsheradkrodsheradkvinnheradbrønnøyxn--mtta-vrjjat-k7afxn--lrenskog-54akvitsøyvárggátkarlsøyosterøyinderøyhamarøybronnoysundxn--aurskog-hland-jnbbahccavuotnabáhccavuotnagiehtavuoatnastor-elvdalmidtre-gauldalxn--gildeskl-g0akarasjokevenassixn--bievt-0qaxn--yer-znalebesbynessebyxn--hbmer-xqamalselvmålselvxn--unjrga-rtamøre-og-romsdalmore-og-romsdalhareidmelandørlandorlandstrandålgårdsolundalgardafjordåfjorddielddanuorrikautokeinoxn--stre-toten-zcbskodjeaejriestangeliernebamblestokkefauskesnåasesnaasekongsvingerlangevagberlevagxn--flor-jrahattfjelldalostre-totenøstre-totenvestfoldxn--mely-iraálaheadjualaheadjunordreisaxn--troms-zuaxn--lgrd-poacporsangerflatangerstavangerleikangerbremangersamnangergieldakarasjohkaxn--rdy-0nabfrostautsirasnoasatromsaxn--sr-aurdal-l8aflekkefjordjølsterjolsteraremarkhedmarknååmesjevuemienaamesjevuemiexn--vard-jrarollagmeråkermerakerorskogørskogxn--bdddj-mrabdákŋoluoktaxn--osyro-wuaaknoluoktatrysilskjervøymandaljondalbindalrindalmeldalsuldalorkdalsigdalalvdallærdalhurdalsirdalverdallerdallardaloppdalåseralaseralhadselkragerødivttasvuotnaoverhallasteinkjerxn--hnefoss-q1askedsmokorsettromsøxn--dyry-iravestre-totenmuseumxn--sandnessjen-ogbrahkkeravjufylkesbiblbájddarbajddarxn--laheadju-7yarennesøyxn--koluokta-7ya57hxn--hgebostad-g3aleirfjordstorfjordbalsfjordbåtsfjordbatsfjordmuosátbievátloabátkárášjohkanøtterøyxn--mjndalen-64anordkappláhppilahppialstahaugsiljanverranrøykenroykenhaldenlyngenbergenhortenhønefosshonefosstroandinbeiarnvarggatosoyroosøyrotromsoidrettmuosatbievatruovatloabatvoagattynsetnessetxn--indery-fyaskánitskanitraholtråholtxn--ystre-slidre-ujbandebusarpsborgbearduxn--karlsy-fyahordalandjorpelandjørpelanddeatnuringsakersør-odalsor-odalxn--slt-elabringerikeaudnedalnittedalnissedalhemsedalslattumsurnadalxn--blt-elabelverumstjørdalnaustdalhjartdalgjøvikfyresdalhasviknarviklarvikgjovikmalvikgamviklenvikporsgrunnstjordalengerdaldrobakdrøbakxn--msy-ula0hvestvagoyxn--vgan-qoaxn--ryken-vuaxn--lten-graxn--stfold-9xaxn--hpmir-xqaxn--lury-iramálatvuopmimalatvuopmitysværkirkenesbirkenesmoskenesbáidárxn--fjord-lraxn--rdal-poabahcavuotnabáhcavuotnaxn--frde-gralindåsbearalvahkixn--hobl-iraráhkkerávjuxn--loabt-0qavågåáltábodøsundlundraderådeetnetimeholeauregrueoddavagavegaranatanaarnasolasulaaltalekafusavangbergkvamåmliamlibokntinnroangranosenoslobodorøstroststatåmotamotivguprivøyeroyerliermossvossxn--nvuotna-hwalusterlunnermarkerhábmerhabmerhvalerfjalerxn--rholt-mratysvarbaidarfitjargaularhápmirhapmirmelhusfosnesøksnesoksnestysneshemnesevenesflesbergeidsbergtonsbergtønsberglindasxn--sndre-land-0cbnamsosxn--srum-graøystre-slidreoystre-slidrevestre-slidretrondheimbalestrandxn--langevg-jxaaustrheimxn--skjk-soavagsoyaveroysandoykarmoyfinnoytranoyvestbytranbysykkylvenxn--hyanger-q1aspjelkavikandasuoloxn--fl-ziaxn--drbak-wuastathellexn--sr-varanger-ggbtelemarkxn--bhcavuotna-s4axn--porsgu-sta26fčáhcesuolocahcesuoloakrehamnåkrehamnsandøykarmøyfinnøytranøyvågsøyaverøynamdalseidxn--lesund-huabadaddjaxn--vegrshei-c0axn--btsfjord-9zagildeskålporsanguxn--trgstad-r1anávuotnanavuotnahammerfestxn--sgne-graxn--brnny-wuacibestadharstadnarviikaevenáššivestnesgjemnessandnesagdenesrennesoyxn--avery-yuaxn--tysvr-vrabearalváhkikongsbergspydebergrandabergxn--andy-iradavvesiidaxn--krdsherad-m8aporsáŋgufredrikstadbjerkreimringeburennebuaurskog-holandnotteroyxn--vgsy-qoa0jxn--rmskog-byaskierváivelandbyglandfrolandaurlandforsandxn--bjddar-ptamidsundålesundalesundfetsundfarsundovre-eikerøvre-eikerakershusxn--moreke-juasørfoldøstfoldostfoldsorfoldhøyangerhoyangerlevangerorkangertanangerxn--vestvgy-ixa6olillesandulsteinxn--rennesy-v1agranvinskjervoyxn--klbu-woalavagisxn--h-2faxn--ryrvik-byakafjordkåfjordseljordfolkebiblxn--gjvik-wuajevnakerxn--kfjord-iuabudejjuxn--kranghke-b0axn--davvenjrga-y4axn--rland-uuaxn--ldingen-q1axn--mlselv-iuaxn--rady-iraxn--linds-prabrumunddalxn--ygarden-p1amo-i-ranaeidskogrømskogromskoghjelmelandxn--finny-yuaxn--sr-odal-q1axn--skjervy-v1aballangenkvanangenkvænangengratangenxn--hmmrfeasta-s4acvossevangensuohkanxn--rde-ulaxn--mli-tlaxn--ksnes-uuanordlandskanlandskånlandsortlandfuoiskuxn--rros-graxn--hcesuolo-7ya35bxn--eveni-0qa01gagaivuotnagáivuotnaxn--seral-lradrammenmodalenmosjoenjan-mayentorskensteigengloppenxn--snes-poamatta-varjjatxn--sr-fron-q1aomasvuotnajessheimbådåddjåxn--krager-gyaxn--kvfjord-nxaxn--asky-iraxn--snase-nraxn--bidr-5nacholtålenxn--vads-jraxn--jlster-byamosjøenxn--rst-0nastavernxn--ostery-fyaxn--oppegrd-ixaxn--sknit-yqaxn--risa-5naoppegårdskiptvetrendalenholtalenxn--mot-tlaxn--lhppi-xqaxn--holtlen-hxaxn--srreisa-q1akopervikxn--muost-0qaxn--bmlo-grahokksundkvalsundegersundxn--karmy-yuaullensakerxn--hylandet-54axn--kvitsy-fyaxn--bod-2nalangevågberlevågkristiansandxn--rsta-frahornindalstjørdalshalsenstjordalshalsensandnessjoenhámmárfeastaxn--lrdal-srasør-fronsor-fronnord-odalkristiansundmátta-várjjatvestvågøynesoddennotoddenbuskerudøygardenoygardensalangenlavangenralingenrælingenlodingenlødingenleaŋgaviikalaakesvuemieleangaviikauenorgexn--srfold-byaaskvollxn--rskog-uuaxn--nry-yla5gxn--vry-yla5ghammarfeastaxn--rhkkervju-01afxn--givuotna-8yakommunekrokstadelvanedre-eikerhagebostadhægebostadxn--berlevg-jxakviteseidxn--s-1faxn--l-1faxn--nmesjevuemie-tcbafuosskomoårekemoarekexn--lt-liacxn--jrpeland-54asvalbardoppegardholmestrandtvedestrandsogndalsokndalarendalsunndalfolldalxn--krjohka-hwab49jlyngdaletnedalnorddalsaltdalgausdalskedsmovaksdalgjesdalstordalxn--frya-hraaarbortedrangedalxn--smna-graaurskog-hølandxn--vg-yiabtjeldsundhaugesundlindesnesxn--mre-og-romsdal-qqbxn--dnna-gradyntmpheremerseineshacknetenterprisecloudmineaccomaorimāoriorgmilcriiwigennetschoolhealthkiwigovtgeekxn--mori-qsacloudnsparliamentcomedorgcompronetedugovmuseumwebsitekinservicebarsywebsitebuildereerobookheimdnseero-stagetechcrscsslorigingohomecdbedeeeiemesecabgngilnlalplchfisiincnnoroptatitmtltruauhulumkdkukskjplvtrgrfrkrhrusesismycynzcznetinteduassoososcloudstgbetaaezaeuhkusjswzhatenadiarycdn77hoptozaptois-a-knightmyftpno-ipjpnddnssdpdnsspdnsbarsysweetpepperis-a-bruinsfanis-very-sweetservegameis-a-soxfanhomelinuxcdn77-secureservebbsmisconfusedwebredirectblogsitefreedesktopcouchpotatofriestoolforgeaccesscamis-lostreadmyblogsmall-webfedorapeopleserveftpis-a-celticsfaniptimemywirepotagertwmailin-dslsellsyourhomeread-booksfreeddnscable-modemis-savednflfanufcfanmlbfanstuff-4-saleendoftheinternetin-vpnmy-firewallhomeftpis-localis-a-chefboldlygoingnowherewebhopselfipkicks-assroxatunkcamdvrfedoraprojectgotdnsdvrdnsdyndnspubtlspimientahomeunixdontexistfedorainfracloudwmflabsfspagesbmoattachmentsteckidsfamilydsdnsaliasdynaliasnow-dnscloudnsdoomdnsduckdnsblogdnshomednsroutingthecloudendofinternetdsmynasip-dynamicpoivronhttpbinmyfirewallis-very-evilmysecuritycamerais-a-linux-userwmcloudis-a-geektuxfamilyis-a-candidatedoesntexistis-very-badhobby-sitegame-hostaltervistais-foundis-a-patsfandnsdojohepforgepodzonedynservcollegefanis-very-goodfrom-meis-very-niceisa-geeknerdpolacmedsldingorgcomnomgobabonetedugintapleskaemhlxmyboxrockyprvcydeuxfleurssolidresvibekitprodomgspdnscodebergheyflowstatichostlinkyhostmymagicblacktopsorgmilcomnomgobneteduorgcomeduiorgmilcomngonetedugovcloudns1337ngrokacorggogfamcomwebgobnetedugokgopgkpgovgosbizpasaugumicsopozpapuwmwsrprusiskwpspkppspkmpspokeoiawsawifoumsdnskokwpmuppuppsppiwwiwoowuzswkzoschrzpisdnwzmiuwwitdpssewsseumigugimoirmpinbwinbwiihupporzgwgriwupowwskrwioswuozstarostwokonsulattmpccopruszkowmyspreadshopostrodakartuzyopolegminamediaustkazgorajgoraolawailawalomzawloclradombytomjaworznotargilubinkoninzagantorunkutnokepnonakloczestsopotsanokturekplockslasksklepzarowlukowmedaidgdaorgmilrelcomnomatmgsmartneteduelkgovwawsossexbiztgorysejnytychypomorzeboleslawiechomesklepsdscloudunicloudzakopanelegnicarawa-mazbydgoszczswidnikkrasnikwloclawekbielawamragowograjeworealestatebeskidykaszubymalopolskaprzeworskswiebodzinlecznadfirmaszkolawarmiagdyniamiastakazimierz-dolnymalborkswidnicadlugolekaostrolekapodlasieelblagtravelsimplesitezachpomormielecszczecinnieruchomosciwalbrzychlezajsklublinbedzinpoznanwielunmielnooleckostarachowicedkontopowiatwroclawrybniksuwalkileborkslupskgdanskostrowwlkptarnobrzegtourismwegrowkrakowglogowyou2pilanysamailwrocinfoagroautobeepshoppriviqhslapypiszlodzcfolksecommerce-shopmazurypulawyskoczowrzeszowpomorskiezgierzkaliszolkuszlowiczostrowiecsosnowiecmazowszewodzislawbialowiezazgorzeleckatowicepabianicejelenia-gorawolominkarpaczsieradznowarudaczeladzkonskowolaskierniewiceswinoujscieturystykabieszczadycieszynketrzynolsztynbialystokbabia-goraprochowicewarszawastalowa-wolapolkowicegorlicegliwiceponiatowalimanowalubartowaugustowkobierzyceopocznognieznoszczytnokolobrzegshoparenapodhalebielskoklodzkostargardcoshipatwithplayitownnamecoorgnetedugovacorgcomproestnetedugovbiznameislaprofinfoprodrechtngrokmedaaaacacpaenglawjurbarenterbarsykeeneticavocatacctcloudnsorgcomsecplonetedugov123paginaweborgcomnetintedugovnomepublidkinbarsygovx443cloudnsorgmilcomnetedugovcooporgmilcomschnetedugovnamecomcannetlibassoaemclantmcontstoreorgcomnomrecwwwbarsyfirminfoshopartsv6stackitmyddnswebspacelima-cityacincooxorgedugovbarsybrendlyhbvpsvpsspectrumlandinghostingacppmordoviamcprecbgorgmilcomspbnetintedumsknovgovbirrasmcdirmytismircloudvladimirnalchikadygeyamarinepyatigorskmyjinobashkiriaeurodirvladikavkazna4ugroznykustanaikalmykiacldmaildagestaniransmbuildcloudcanvaliaravalrwxwixdevelopmentappwritemigrationneedleverceldatabasestackitcodereplravendbsanityonporterlovableaccoorgmilnetgovcoopmedorgcompubschnetedugovservicemecomygovorggovtvmedorgcomnetedugovinfoedgfacbmlonihkutwpsryxzbdtmacfhppmyspreadshopbrandpartiorgcomfhvpress123minsidaitcouldbeworlanbibkommunalforbundfhskiopsyskomvuxkomforbnaturbruksgymnloginlineorgcomnetedugovenscaledeuusentsurgebotdaorgmilcomnetgovnowteleporthashbangbearlyplatformlovablebarsyshopwarebasehoplixbarsyonlinemsf5gitpagewawamscofigma-govgreybullcaffeinefigmacanvaceerosoltstscwputernippybarsysupportchatgptsquareomniweopensocialcpanelplaycodenotionnovecorewpsquaredpreviewjelecyonbyensrhtklivfastvpspieboxconvexmedusajsjouwwebheyflowplatformshdocsflowyloginlinemadethissourcecraftclouderaorgorgcomartedugouvunivmeorgcomnetedugovsurveysstatichfheiyumanusxs4allprojectmyfastubervibehostapp-ionosdeployagentmecoorgcomschnetedugovbizcncostoreorgmilcomneteduembaixadaconsuladokiraranohoprincipesaotomeheliohobarsystorebaseshopwaresellfyaisanityabkhaziavologdamordoviapenzalenugsochinavoiexnetspbmsknovnorth-kazakhstanashgabadkareliaarmeniageorgiavladimirnalchikivanovobukharaadygeyakhakassiakalugakrasnodarjambylaktyubinsktroitskbryanskobninskkurganazerbaijanpokrovskbashkiriatselinogradvladikavkazmurmansktulatuvamangyshlaktashkentchimkentgroznykaragandatermezarkhangelskkustanaikalmykiabalashoveast-kazakhstankaracoldagestantogliattibarsyredorgcomgobedumirenaccoorgjelasticdiscoursecleverappsschacmiincogoornetonlineshopcogoorgmilcomwebnicnetintedugovbiznametestcoorgmilcomnomnetedugovorangecloudpersoindorgcomfinnatnetgovensmincomtourismintlinfox0611orgmilcomnetedugovquickconnectvpnplusnettprequalifymeaddrmyaddrntdllwadlnctvavdrk12orgmilpolbeltelcomwebgennetedutskkepgovbbsbiznameinfocoorgmilcompronetedugovbiznameinfobetter-thanworse-thansakurafromdyndnson-the-webmymailerorgmilurlcomneteduidvgovmydnsgameclubebizmeneacsccogotvorhotelmilmobiinfovodteiflgplkmsmsbcckhincndnvncoztltmkckppzpdprvcvkvlvcrkrkscxuzchernovtsyrivneyaltaodesavolynrovnolutskltdinforgcomnetedugovbizvinnicazhitomirternopilpoltavakropyvnytskyizaporizhzhiasevastopolsebastopoluzhgoroduzhhorodkharkovkharkivvinnytsiakhmelnytskyizaporizhzhecrimeaodessazhytomyrnikolaevcherkassydonetskluganskluhanskkirovogradivano-frankivskchernivtsikrymkievkyivlvivsumyzakarpattiamykolaivcherkasychernigovkhersonchernihivdnipropetrovskdnepropetrovskkhmelnitskiyneacsccogoorusorgmilcomedugovmyspreadshopno-ipbarsybarsyonlinelayershiftnh-servretrosnubapicampaignservicelugaffinitylotteryweeklylotteryraffleentrygluglugsmeaccoindependent-inquestnimsitecopropymntltdorgplcschnetgovnhsbarsyindependent-commissionindependent-reviewpolicepublic-inquiryindependent-panelconnhospindependent-inquiryroyal-commissionoraclegovcloudappscck12libaws-govccphxcclibpvtparochchtrcck12libcceatonk12coglibtecgendstmusann-arborwashtenawcck12glghcck12sealibforksolympiabainbridge-islkeyporthoquiamyarrow-pointcentraliaport-townsendsequimport-ludlowrentonsilverdalebremertonredmondsheltonbellevueport-orchardport-angeleskingstonchehalisaberdeengig-harborseattlepoulsboidmdndsddemenegacalamaiavawapailalflnmdcncscohnhmihiviwiriinmntnmocoutvtctmtgunjokakwvnvprarorasmskstxwynykyazisadninsnngosrvis-byservernamepointtoenscaledland-4-salefreeddnsstuff-4-saleazure-apinoipdatabricksappscloudnsgolffanheliohostazurewebsitesgvorgmilcomgubneteducoorgcomnetd0egvorgmilcomnetedugovmydnsiacostoree12orgmilcomnomwebgobbibrectecnetintedugovraremprendefirminfoartseducok12orgcomnethidnsadidacaionioapsonlahanamhanoicamauhueorgcompronetintedugovbizbacninhtayninhhoabinhnamdinhtravinhhaiphongvinhlonghaiduongquangnamquangtrithuathienhuequangninhbacgianghaugiangquangbinhsoctrangbentrethanhphohochiminhdanangkontumhatinhkhanhhoathanhhoahealthgialailaocaiyenbaibackanngheanlonganphuyenphuthocanthodaklakdongnainameinfovinhphucdongthapkiengiangtiengiangquangngailaichaulangsonlamdongdaknonghagiangangiangcaobangbinhduongninhthuanbinhthuanbaclieuthaibinhninhbinhbinhdinhtuyenquanghungyenbaria-vungtauthainguyendienbienbinhphuocschbizputerorgcomnetedugovcloud66advisormypetsdyndnsxn--8dbq2axn--4dbgdty6cxn--5dbhl8dxn--hebda8bxn--80auxn--d1atxn--c1avgxn--o1acxn--o1achxn--90azhxn--55qx5dxn--uc0atvxn--od0algxn--wcvs22dxn--gmqw5axn--mxtq1mxn--12c1fe0brxn--h3cuzk1dixn--12co0c3b4evaxn--12cfi8ixb8lxn--o3cyx2axn--m3ch0j3axn--j1adpxn--90amcxn--90a1afxn--h1ahnxn--j1ael8bxn--h1alizxn--c1avgxn--j1aefxn--80aaa0cvacxn--41acaffeineexeopentunnelbotdashtelebitorgtmaccoagricorgmilnomwebnicngonetaltedugovlawnisschoolgrondaraccoorgmilcomschnetedugovbizinfoprg1-zeropstritonstackitlimazeropsaccoorgmilgovяспборгкоммскбизмирсамаракрымсочиакодпроргобрупрצהלממשלישובאקדמיהองค์กรธุรกิจรัฐบาลศึกษาทหารเน็ต教育網絡組織公司政府個人닷넷한국澳门新闻澳門联通家電嘉里招聘通販닷컴삼성コムგეбгрфеюadcdbdgdidmdsdtdaebedeeegeiejekemenepereseveyegabacalamanauavapaqasazacfbfafgfnfpfwftfbgcgagggegkgngmgsgpgvgtgugilmlnlalclglplsltlhmimjmkmmmomambmcmdmfmgmzmpmsmtmgbbblbsbecccacnclcmcvctcscmhkhghchbhthphshlinikifigiaibicivisikninhnmncnbngnsnpnvntnjoionomobocoaofodorosotoptstttytatbtetgtithtmtltrusuvuaucueuguhulumunufjdjbjtjsjlkmkhkfkdkcktkukskpkgpmpnpkpjpgqaqmqiqsvtvcvbvmvlvrwpwtwzwbwcwawgwkwmwtrsrprgrfrercrbrarnrmrlrkrirhrwsusrssspsgsesbsaslsmsissxmxaxcxuypysylymykygybycyuztzsznzmzkzdzczbzazελευ世界台灣购物公益点看臺灣网络書籍在线网站手机机构大拿游戏信息台湾谷歌慈善商标香港中国餐厅网址中國商城食品微博政务移动集团公司八卦商店健康网店政府时尚佛山中信娱乐广东企业homedepotengineeringاماراتrepublicankuokgroupversicherungchannelcitadelxn--pgbs0dhxn--b4w605ferdstatebankwebsitexn--mgb9awbf亚马逊淡马锡alibabaxn--ngbc5azdxn--mgbbh1axn--45br5cyltoshibabuildworldcloudtradeguideplacespacedancemoviephoneprimesmilebiblestyleappleazurestoreskypegripexn--l1accdrivelottehorsehouseleasechasereisestadahondaomegaaetnaamicaninjanokiamediadeltavodkaedekaosakapizzaslingemailgmailtirolshelltmallfinallegaltotalhotelamfamforumrehabmusicciticricohcoachwatchboschearthfaithirishmiamiarchidubaiguccipraxiみんなストアセールcanonsalononionnikonepsonkoelngreensevencrownikanoradioaudioweiboglobopromogalloyahoociscorodeovideomangobingotokyovolvolottokyotophotosmartsportquesttrusthyattjetztadultcymrubaidutushuxn--kprw13dubankclickblackmerckgroupsharpcheapnowtvxn--h2brj9cקוםհայоргсрбмонкомбелмкдқазрусукрمصرقطرعربكومdadcfdmedwedredphdthdbidpidkrdmsdltdiceonewmeglemoerwecfageacbanbambaaaammakianraspacpaaxawtfbcgaegongingaigvigorgdogdhlmilrilonlaolloluoljllcalgalnflafltelsrlfrllplkimibmcamcombommomifmabbjcbscbwebcabnabtabmlbpubabcbbcnecincpncllcstcwtcpwcnyckfhbzhovhmoiskiobisbitcifyituipinvinwinxincbnbcnmanfangdnmenrenkpnmtnyunrunfununobiojioriohbogmofooboooooacoecoceongoproartistottnttbbtcateatlatvetpetbetnethktmitfitintjothotgotdotbotprueduicujnjyouinknhktdkappsapgapmapdnptopgopllpjmpzipvipripesqtrvdtvitvdevmovgovhivnrwlawsewnewbmwwownowhowdvrftrmtrsfrbarcartvscrseusawsupsubssbsadsddsldssasbmsmlsxxxboxfoxgmxtjxsextaxbuyflydiysoyjoyskypaydaygayxyzanzbizwebersenerpokerlameractortatarsolarລາວคอมไทยtourslocusnexuslexusgiftsbeatsboatspartspressglassswissकॉमनेटtiresgivescodeshomesgamestunesshoescardswalesloansvegastoolsdealsautosparisファッションworkssucksrocksxeroxforexfedexpartylillymoneystudyrugbytoraytoday中文网xn--unup4y天主教飞利浦新加坡enterprises我爱你嘉里大酒店christmasxn--fct429kholdingsxn--8y0a063axn--mgbx4cd0ablifestyleabogadoallstatenetbankكاثوليكxn--s9brj9cxn--gk3at1ebestbuycharityxn--55qx5dmicrosoftpropertybasketballhomegoodscorsicajewelrygallerygrocerysurgerycountrybrusselsverisignferreroxn--czr694bhdfcbankcommbanksoftbankپاكستانپاکستانnextdirectالسعوديهالعليانxn--h2brj9c8cxn--80adxhksshikshaxn--mgbai9azgqp6jcuisinellabarclayscatholicxn--kpry57dcompanyxn--xhq521bblackfridayxn--mgba3a3ejtsandvikxn--d1acj3bacademydownloadمليسياxn--j1amhxn--w4r85el8fhu5dnraipirangaathletaxn--fhbeixn--mgbqly7cvafrzuerichxn--c2br7gஇலங்கைcontractorsxn--io0a7igraphicsinsurancetemasekxn--xkc2al3hye2amotorcyclesphotographydirectoryplumbingxn--vhquvclothingtrainingcleaningwilliamhilllightingxn--mgba3a4f16ashoppingcateringeducationokinawapicturesventuresproductionsxn--9et52uwalmartഭാരതംsupportrealestatecapitalonexn--nqv7fs00emaauspostfloristdentistxn--qxamgodaddybradescobargainsmitsubishikerryhotelsxn--9dbq2axn--3pxu8kimmobilienxn--fjq720axn--mgbtx2bholidaymckinseymadridbusinessbuildersxn--4gbrimмоскваالسعودیةcoffeedegreelacaixapartnersalsaceofficeabbvievoyageorangegeorgeonlinechromemobilekindlegoogleoraclecircleschulesecureinsurexn--mgba7c0bbn0aestatexn--mgbc0a9azcgcruisehangoutxn--vuq861bxn--42c2d9arexrothfirestoneuniversityxn--nnx388alifeinsuranceextraspaceонлайнvermögensberatersoftwarexn--fiqs8sxn--mgbab2bdxn--w4rs40ltiendaभारतम्africatoyotaotsukasakuracameracreditcardnagoyaconsultingnetworktheatermonsterprogressivepioneerxn--55qw42gracingdatingvotingvikinglivinggivingxn--bck1b9a5dre4cbrotherweatherjoburgفلسطينlplfinancialxn--clchc0ea0b2g2a9gcdfutbolschoolsocialglobaldentalwoodsidechanelairtelmatteltravelrealtorwebcamstreamభారత్unicomalstomxn--nodexn--6frz82gmuseumfurniturexn--rvc1e0am3exn--mix891faccenturexn--11b4c3dismailineustardiscountquebeccomsecclinicservicesxn--y9a3aqxn--c1avgswatchchurchsearchالاردنmarketingcontacthealthmonashshoujisanofitaipeiamericanexpresssuzukiアマゾンクラウドポイントbhartiグーグルxn--mgberp4a5d4armemorialxn--1qqw23alondonmormoninstitutevisionbostonnortoncouponmaisonamazonvirginberlindesigndurbanolayannissananquanhitachikaufengardenreisenbayerntechnologydatsunxn--90a3aclatinocasinostudiophysioxn--ngbe9e0apharmacytattootaobaoaramcoexpertreportabbottdirectselectimamatfairwindspictettargetmarketintuittravelersinsurancecreditdupontryukyusuppliesxn--tckwebnpparibasschmidtmerckmsdyodobashirestaurantbridgestonecricketxn--fpcrj9c3dbostikbroadwayattorneylefrakemerckxn--fiq228c5hscareersfarmerswinnersflowersxn--wgbh1cguitarsxn--54b7fta0ccxn--p1acfmakeupgalluplandroverxn--kcrx77d1x4agoldpointbauhausxn--mgbayh7gpahiphopplaystationxn--mgba3a4fraxn--eckvdtc9dhyundaixn--gckr3f0fistanbulticketsmarketsflightschintaireviewsxn--3e0b707ewindowsxn--fiqz9sfinancialxn--fzys8d69uvgmابوظبيdiscoverreviewবাংলাxn--5su34j936bgsgmoscowobserverapartmentsдетиارامكوсайтeurovisionxn--i1b6b1a6a2exn--xkc2dl3a5ee0hتونسموقعبارتڀارتشبكةعمانبيتكعراقreadkredbondlandbandfundfoodprodgoldfordtubecafesafelifeggeeieeefreefagepagegugezonewinememenamegamesaleablebikenikelikecarecbreherefiresaveloveliveblueartedatesitevotecaseluxebofamodaltdaasdatiaayogasinavanashiaasiajavabbvatevavivadatazaraarpacasavisasncfprofmaifsurfgolfdvagsongbingpingwangkpmggoogblogpohlfailcooldellcalldeallidlsarlfilmteamroomfarmimdbarabclubhdfcicbchsbcgmbhrichtechfishdishcashminiernikddiaudiwikimobitaxicitikiwidesiqponskinloanakdnwienopenporncerntownimmolimoolloinfonicofidolegosaxozeroaerovivoautovotomotofastbestresthostpostnextlgbtchatseatgiftmeetdietreitmintrentgentspotscotguruitausohumenucyoubanklinkpinkdclktalksilkbookseekworkrsvpaarpjeepshopcoophelpcamppccwshowbeerstarruhrflirweirhaircarsparsjprshausplusnewstipstoysjobskidsfanspicsdocsxboxamexsexynavycitysonyarmyallybabyplaydeliverybuzzgbizlamborghiniphilipsලංකාಭಾರತfitnessexpresslanxesspfizercenterwalterlawyersoccercareerkosherbrokerlockerdealerdoctorauthorxn--mgbqly7c0a67fbcvermögensberatungjaguarxn--pssy2uxn--hxt814eflickrrepairrogersairbusxn--mgbai9a5eva00beventsyachtsxn--t60b56aভাৰতভারতभारतभारोतviajeshermeshughesxn--j1aefसंगठनvillasଭାରତclaimshotelsભારતzapposphotosjuegoscondostatamotorsgratistennisਭਾਰਤtkmaxxtjmaxxschaeffleryandexxn--80aswgrealtysafetybeautyluxuryxn--3ds443gsupplyfamilyxn--o3cw4hhockeysydneyxn--90aenissayalipayenergycomputeragencyxn--rovu88b電訊盈科xn--gecrj9cstatefarmaccountantaquarelleolayangroup香格里拉xn--p1ai组织机构xn--1ck2e1bxn--mgbt3dhdschwarzموريتانياabudhabinowruzkomatsufujitsuhospitalxn--80asehdbxn--mgbtf8flxn--j6w193gxn--yfro4i67oprudentialxn--flw351ecruisescoursesrecipesxn--e1a4cferrarixn--ses554gxn--wgbl6awatchesstaplessinglesxn--mgbcpq6gpa1axn--otu796dpropertiescreditunionxn--mgbah1a3hjkrdstockholmhisamitsuالسعوديةstcgroupdomainsoriginscouponsbloombergclubmedfroganslimitedxn--80aqecdr1aexposedinternationalequipmentbarclaycardxn--q7ce6axn--mgbi4ecexpprotectionassociatesconstructionxn--cck2b3bxn--45q11candroidfoundationישראלxn--mgbca7dzdocliniqueboutiqueengineerxn--qxa6asystemsfirmdalefashionauctionxn--nqv7finfinitirentalsreliancetradingweddingfishinghostinggentingbookingcookingxn--3hcrj9cgraingerxn--czrs0tdemocratsamsungyokohamaxn--h2breg3evexn--nyqy26alundbeckmelbournevacationssolutionsfrontierxn--vermgensberatung-pwbmanagementxn--cg4bkixn--mgb2ddeslincolnhamburgsandvikcoromantblockbusterairforcebarefootxn--4dbrk0ceinvestmentsfeedbackcommunityxn--ngbrxالبحرينdiamondsamsterdamhealthcareredumbrellaxn--mxtq1mxn--2scrj9cagakhanxn--mgbpl2fhкатоликcaravanசிங்கப்பூர்richardlimortgageamericanfamilyxn--fzc2c9e2cscholarshipssaarlandxn--imr513nvlaanderensamsclubgoodyearkitchenஇந்தியாweatherchannelallfinanzxn--kput3iالسعودیۃxn--90aisxn--efvy88hالجزائرxn--mgbaam7a8hexchangejpmorganxn--tiq49xqyjfidelitysecurityxn--mk1bu44cwanggouxn--fiq64bxn--6qq986b3xlxn--mgbbh1a71exn--80ao21amarshallsxn--5tzm5gtravelerspanasoniclatrobeyoutubeaccountantsxn--rhqv96gxn--cckwcxetdanalyticsxn--ygbi2ammxبازاربھارتسوريةorganicfreseniusسورياxn--9krt00axn--qcka1pmcxn--jlq480n2rgdeloittesciencefinancexn--jvr189mxn--30rr7yhomesensehotmailbaseballfootballleclercboehringerxn--q9jyb4cxn--mix082fاليمنهمراهpolitieسودانايرانایرانnetflixyamaxunxn--lgbbat1ad8jcollegestoragecapetowncolognekerrypropertiesxn--mgbgu82axn--ogbpf8flxn--czru2dwhoswhociprianilasallexn--g2xx48cforsalebanamexaudiblexn--vermgensberater-ctbxn--zfr164bericssonvanguardxn--45brj9cindustriestheatremarriottxn--3bst00mcomparexn--mgberp4a5d4a87gcapitaldigitalالمغربbarcelonashangrilaxn--d1alfcalvinkleinwwwcitysapporokawasakinagoyasendaikobekitakyushuyokohamackjp";
  var rulesRoot = 668;
  var exceptionsRoot = 672;

  // node_modules/tldts/dist/es6/src/suffix-trie.js
  var charCodeAt3 = String.prototype.charCodeAt;
  var numberOfNodes = nodeFlags.length;
  var numberOfEdges = edgeLength.length;
  var edgeOffset = new Uint32Array(numberOfEdges);
  var edgeHash = new Uint32Array(numberOfEdges);
  var wildcardEdge = new Int32Array(numberOfNodes).fill(-1);
  for (let node = 0, offset = 0; node < numberOfNodes; node += 1) {
    for (let edge = edgeStart[node]; edge < edgeStart[node + 1]; edge += 1) {
      edgeOffset[edge] = offset;
      const end = offset + edgeLength[edge];
      let hash = 5381;
      for (let i = end - 1; i >= offset; i -= 1) {
        hash = hash * 33 ^ labelText.charCodeAt(i);
      }
      edgeHash[edge] = hash >>> 0;
      if (edgeLength[edge] === 1 && labelText.charCodeAt(offset) === 42) {
        wildcardEdge[node] = edge;
      }
      offset = end;
    }
  }
  var matchNode = -1;
  var matchStart = 0;
  var matchEnd = 0;
  function labelEquals(edge, hostname, start, length) {
    if (edgeLength[edge] !== length) {
      return false;
    }
    const offset = edgeOffset[edge];
    for (let i = 0; i < length; i += 1) {
      if (labelText.charCodeAt(offset + i) !== hostname.charCodeAt(start + i)) {
        return false;
      }
    }
    return true;
  }
  function findEdge(node, hash, hostname, start, length) {
    let lo = edgeStart[node];
    let hi = edgeStart[node + 1];
    while (lo < hi) {
      const mid = lo + hi >>> 1;
      const value = edgeHash[mid];
      if (value < hash) {
        lo = mid + 1;
      } else if (value > hash) {
        hi = mid;
      } else {
        for (let e = mid; e >= lo && edgeHash[e] === hash; e -= 1) {
          if (labelEquals(e, hostname, start, length))
            return e;
        }
        for (let e = mid + 1; e < hi && edgeHash[e] === hash; e += 1) {
          if (labelEquals(e, hostname, start, length))
            return e;
        }
        return -1;
      }
    }
    return -1;
  }
  function walk(hostname, root, allowedMask) {
    let node = root;
    let end = hostname.length;
    let hash = 5381;
    matchNode = -1;
    for (let i = hostname.length - 1; i >= 0; i -= 1) {
      const code = charCodeAt3.call(hostname, i);
      if (code === 46) {
        const start = i + 1;
        let edge2 = findEdge(node, hash >>> 0, hostname, start, end - start);
        if (edge2 === -1 && end !== start) {
          edge2 = wildcardEdge[node];
        }
        if (edge2 === -1) {
          return matchNode !== -1;
        }
        node = edgeChild[edge2];
        if ((nodeFlags[node] & allowedMask) !== 0) {
          matchNode = node;
          matchStart = start;
          matchEnd = end;
        }
        end = i;
        hash = 5381;
      } else {
        hash = hash * 33 ^ code;
      }
    }
    let edge = findEdge(node, hash >>> 0, hostname, 0, end);
    if (edge === -1 && end !== 0) {
      edge = wildcardEdge[node];
    }
    if (edge !== -1) {
      node = edgeChild[edge];
      if ((nodeFlags[node] & allowedMask) !== 0) {
        matchNode = node;
        matchStart = 0;
        matchEnd = end;
      }
    }
    return matchNode !== -1;
  }
  function suffixLookup(hostname, options, out) {
    if (fast_path_default(hostname, options, out)) {
      return false;
    }
    const allowedMask = (options.allowPrivateDomains ? 2 : 0) | (options.allowIcannDomains ? 1 : 0);
    if (walk(hostname, exceptionsRoot, allowedMask)) {
      out.isIcann = (nodeFlags[matchNode] & 1) !== 0;
      out.isPrivate = (nodeFlags[matchNode] & 2) !== 0;
      out.publicSuffix = hostname.slice(matchEnd + 1);
      return true;
    }
    if (walk(hostname, rulesRoot, allowedMask)) {
      out.isIcann = (nodeFlags[matchNode] & 1) !== 0;
      out.isPrivate = (nodeFlags[matchNode] & 2) !== 0;
      out.publicSuffix = hostname.slice(matchStart);
      return false;
    }
    out.isIcann = false;
    out.isPrivate = false;
    const lastDot = hostname.lastIndexOf(".");
    out.publicSuffix = lastDot === -1 ? hostname : hostname.slice(lastDot + 1);
    return false;
  }

  // node_modules/tldts/dist/es6/index.js
  var RESULT = getEmptyResult();
  function parse(url, options) {
    return parseImpl(url, 5, suffixLookup, options, getEmptyResult());
  }

  // src/detection/domains.js
  function describeHostname(hostname) {
    const host = hostname.toLowerCase().replace(/\.$/u, "");
    const parsed = parse(host, { allowPrivateDomains: true });
    return { ...parsed, host, organization: parsed.domain ?? host };
  }
  function senderDomain(address2) {
    const match = /^[^@\s<>]+@([^@\s<>/:?#\\%]+)$/u.exec(address2?.trim() ?? "");
    if (!match) return null;
    if (/^\[(?:\d{1,3}\.){3}\d{1,3}\]$/u.test(match[1])) {
      const domain = describeHostname(match[1].slice(1, -1));
      return domain.isIp ? domain : null;
    }
    try {
      const domain = describeHostname(new URL("https://" + match[1]).hostname);
      return domain.domain || domain.isIp ? domain : null;
    } catch {
      return null;
    }
  }

  // src/detection/normalize.js
  var CONFUSABLES = /* @__PURE__ */ new Map([
    ["0", "o"],
    ["1", "l"],
    ["а", "a"],
    ["е", "e"],
    ["о", "o"],
    ["р", "p"],
    ["с", "c"],
    ["х", "x"],
    ["у", "y"],
    ["і", "i"],
    ["ј", "j"],
    ["ѕ", "s"],
    ["ԁ", "d"],
    ["ӏ", "l"],
    ["α", "a"],
    ["ε", "e"],
    ["ι", "i"],
    ["ο", "o"],
    ["ρ", "p"],
    ["τ", "t"],
    ["χ", "x"],
    ["ı", "i"],
    ["ɩ", "i"],
    ["ɡ", "g"],
    ["ɑ", "a"],
    ["һ", "h"],
    ["ԛ", "q"],
    ["ԝ", "w"],
    ["ν", "v"],
    ["κ", "k"],
    ["м", "m"],
    ["к", "k"],
    ["т", "t"],
    ["н", "h"]
  ]);
  var CAPITAL_CONFUSABLES = /* @__PURE__ */ new Map([
    ["А", "A"],
    ["В", "B"],
    ["Е", "E"],
    ["К", "K"],
    ["М", "M"],
    ["Н", "H"],
    ["О", "O"],
    ["Р", "P"],
    ["С", "C"],
    ["Т", "T"],
    ["Х", "X"],
    ["Ѕ", "S"],
    ["І", "I"],
    ["Ј", "J"],
    ["Ү", "Y"],
    ["Α", "A"],
    ["Β", "B"],
    ["Ε", "E"],
    ["Ζ", "Z"],
    ["Η", "H"],
    ["Ι", "I"],
    ["Κ", "K"],
    ["Μ", "M"],
    ["Ν", "N"],
    ["Ο", "O"],
    ["Ρ", "P"],
    ["Τ", "T"],
    ["Υ", "Y"],
    ["Χ", "X"]
  ]);
  function cleanText(value) {
    if (typeof value !== "string") return "";
    return value.normalize("NFKC").replace(new RegExp("\\p{Cf}", "gu"), "").replace(/[。．｡]/gu, ".");
  }
  var ANY_CAPITAL_CONFUSABLE = /[\u0391-\u03a7\u0405\u0406\u0408\u0410-\u0425\u04ae]/u;
  function capitalsToLatin(value) {
    if (!ANY_CAPITAL_CONFUSABLE.test(value)) return value;
    return value.replace(
      /[\u0391-\u03a7\u0405\u0406\u0408\u0410-\u0425\u04ae]/gu,
      (character) => CAPITAL_CONFUSABLES.get(character) ?? character
    );
  }
  function foldConfusables(value) {
    return Array.from(
      capitalsToLatin(cleanText(value).normalize("NFKD")).toLowerCase().replace(new RegExp("\\p{M}", "gu"), ""),
      (character) => CONFUSABLES.get(character) ?? character
    ).join("").replaceAll("rn", "m").replaceAll("vv", "w");
  }
  function sameShapeLatin(value) {
    return String(value ?? "").replace(new RegExp("(?<=\\p{Ll}I{0,3})I", "gu"), "l").replace(new RegExp("(?<=\\p{Lu})l(?=\\p{Lu})", "gu"), "I");
  }

  // node_modules/punycode/punycode.es6.js
  var maxInt = 2147483647;
  var base = 36;
  var tMin = 1;
  var tMax = 26;
  var skew = 38;
  var damp = 700;
  var initialBias = 72;
  var initialN = 128;
  var delimiter = "-";
  var regexPunycode = /^xn--/;
  var regexSeparators = /[\x2E\u3002\uFF0E\uFF61]/g;
  var errors = {
    "overflow": "Overflow: input needs wider integers to process",
    "not-basic": "Illegal input >= 0x80 (not a basic code point)",
    "invalid-input": "Invalid input"
  };
  var baseMinusTMin = base - tMin;
  var floor = Math.floor;
  var stringFromCharCode = String.fromCharCode;
  function error(type) {
    throw new RangeError(errors[type]);
  }
  function map(array, callback) {
    const result = [];
    let length = array.length;
    while (length--) {
      result[length] = callback(array[length]);
    }
    return result;
  }
  function mapDomain(domain, callback) {
    const parts = domain.split("@");
    let result = "";
    if (parts.length > 1) {
      result = parts[0] + "@";
      domain = parts[1];
    }
    domain = domain.replace(regexSeparators, ".");
    const labels = domain.split(".");
    const encoded = map(labels, callback).join(".");
    return result + encoded;
  }
  var basicToDigit = function(codePoint) {
    if (codePoint >= 48 && codePoint < 58) {
      return 26 + (codePoint - 48);
    }
    if (codePoint >= 65 && codePoint < 91) {
      return codePoint - 65;
    }
    if (codePoint >= 97 && codePoint < 123) {
      return codePoint - 97;
    }
    return base;
  };
  var adapt = function(delta, numPoints, firstTime) {
    let k = 0;
    delta = firstTime ? floor(delta / damp) : delta >> 1;
    delta += floor(delta / numPoints);
    for (; delta > baseMinusTMin * tMax >> 1; k += base) {
      delta = floor(delta / baseMinusTMin);
    }
    return floor(k + (baseMinusTMin + 1) * delta / (delta + skew));
  };
  var decode = function(input) {
    const output = [];
    const inputLength = input.length;
    let i = 0;
    let n = initialN;
    let bias = initialBias;
    let basic = input.lastIndexOf(delimiter);
    if (basic < 0) {
      basic = 0;
    }
    for (let j = 0; j < basic; ++j) {
      if (input.charCodeAt(j) >= 128) {
        error("not-basic");
      }
      output.push(input.charCodeAt(j));
    }
    for (let index = basic > 0 ? basic + 1 : 0; index < inputLength; ) {
      const oldi = i;
      for (let w = 1, k = base; ; k += base) {
        if (index >= inputLength) {
          error("invalid-input");
        }
        const digit = basicToDigit(input.charCodeAt(index++));
        if (digit >= base) {
          error("invalid-input");
        }
        if (digit > floor((maxInt - i) / w)) {
          error("overflow");
        }
        i += digit * w;
        const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
        if (digit < t) {
          break;
        }
        const baseMinusT = base - t;
        if (w > floor(maxInt / baseMinusT)) {
          error("overflow");
        }
        w *= baseMinusT;
      }
      const out = output.length + 1;
      bias = adapt(i - oldi, out, oldi == 0);
      if (floor(i / out) > maxInt - n) {
        error("overflow");
      }
      n += floor(i / out);
      i %= out;
      output.splice(i++, 0, n);
    }
    return String.fromCodePoint(...output);
  };
  var toUnicode = function(input) {
    return mapDomain(input, function(string) {
      return regexPunycode.test(string) ? decode(string.slice(4).toLowerCase()) : string;
    });
  };

  // src/detection/brands.js
  var SERVICE_WORDS = new Set(
    "secure security verify verification login signin logon account accounts support help helpdesk update service services billing payment pay refund alert alerts notice notification team online auth confirm delivery deliver track tracking parcel shipping mail id wallet recovery unlock center portal docs document documents file files share sign invoice customer care official app web my konto sicherheit zahlung kunden kundenservice paket sendung zustellung rechnung compte securite paiement colis livraison facture client cuenta seguridad pago envio paquete entrega factura cliente conta seguranca pagamento encomenda fatura conto sicurezza pacco consegna fattura ucet overeni platba zasilka balik doruceni podpora zakaznik faktura".split(" ")
  );
  var GENERIC_KEYS = new Set(
    "live mail email office meta outlook online store music cloud account secure booking chase post moneta poste rohlik schwab".split(
      " "
    )
  );
  var ORDINARY_NEIGHBOURS = new Set("revolt revolute postel".split(" "));
  function skeleton(label) {
    try {
      return foldConfusables(toUnicode(label));
    } catch {
      return foldConfusables(label);
    }
  }
  function typoKind(first, second) {
    if (Math.abs(first.length - second.length) > 1) return null;
    const index = Array.from(first).findIndex((character, offset) => character !== second[offset]);
    if (index === -1) return second.length === first.length + 1 ? "insertion" : null;
    const firstRest = first.slice(index);
    const secondRest = second.slice(index);
    if (first.length < second.length) return firstRest === secondRest.slice(1) ? "insertion" : null;
    if (first.length > second.length) return firstRest.slice(1) === secondRest ? "deletion" : null;
    if (firstRest.slice(1) === secondRest.slice(1)) return "substitution";
    if (firstRest[0] === secondRest[1] && firstRest[1] === secondRest[0] && firstRest.slice(2) === secondRest.slice(2)) {
      return "transposition";
    }
    return null;
  }
  var VISUAL_PAIRS = /* @__PURE__ */ new Set(["il", "ij", "ce", "uv", "mn", "gq"]);
  function visualSwap(first, second) {
    const index = Array.from(first).findIndex((character, offset) => character !== second[offset]);
    return VISUAL_PAIRS.has([first[index], second[index]].sort().join(""));
  }
  function longEnough(kind, label, target) {
    if (kind !== "substitution") return target.length >= 5;
    return target.length >= 6 || target.length === 5 && visualSwap(label, target);
  }
  var OPEN_COUNTRY_SUFFIXES = new Set(
    "co io me tv cc ws to ly ai gg sh vc fm am la gd tk ml ga cf gq pw su nu cx".split(" ")
  );
  function regionalSuffix(publicSuffix) {
    const last = String(publicSuffix ?? "").split(".").at(-1);
    return /^[a-z]{2}$/u.test(last) && !OPEN_COUNTRY_SUFFIXES.has(publicSuffix) && !OPEN_COUNTRY_SUFFIXES.has(last);
  }
  function brandKeys(brand) {
    const keys = /* @__PURE__ */ new Set();
    for (const alias of brand.aliases) {
      if (!/\s/u.test(alias)) keys.add(foldConfusables(alias));
    }
    for (const hostname of brand.domains) {
      const label = describeHostname(hostname).domainWithoutSuffix;
      if (label) keys.add(foldConfusables(label));
    }
    return keys;
  }
  var prepared = /* @__PURE__ */ new WeakMap();
  function prepareBrands(brands) {
    let entries = prepared.get(brands);
    if (!entries) {
      entries = brands.map((brand) => ({
        brand,
        keys: brandKeys(brand),
        targets: brand.domains.map((hostname) => {
          const target = describeHostname(hostname);
          return { label: skeleton(target.domainWithoutSuffix), suffix: target.publicSuffix };
        })
      }));
      prepared.set(brands, entries);
    }
    return entries;
  }
  function findLookalike(domain, entries, claimed) {
    const label = skeleton(domain.domainWithoutSuffix);
    const plain2 = label === String(domain.domainWithoutSuffix).toLowerCase();
    let regional = null;
    for (const { brand, targets } of entries) {
      for (const target of targets) {
        if (label === target.label) {
          if (!plain2) return { brand, kind: "lookalike" };
          if (target.label.length < 5) continue;
          if (GENERIC_KEYS.has(target.label)) {
            if (claimed === brand) return { brand, kind: "lookalike" };
            continue;
          }
          if (regionalSuffix(domain.publicSuffix)) regional ??= { brand, kind: "regional" };
          else return { brand, kind: "lookalike" };
          continue;
        }
        if (!/^[a-z0-9]+$/u.test(label)) continue;
        if ((GENERIC_KEYS.has(target.label) || GENERIC_KEYS.has(label) || ORDINARY_NEIGHBOURS.has(label)) && claimed !== brand)
          continue;
        const kind = typoKind(label, target.label);
        if (kind !== null && longEnough(kind, label, target.label)) return { brand, kind: "lookalike" };
      }
    }
    return regional;
  }
  function hostTokens(domain) {
    const suffix = domain.publicSuffix ?? "";
    const host = suffix && domain.host.endsWith("." + suffix) ? domain.host.slice(0, -(suffix.length + 1)) : domain.host;
    return host.split(".").flatMap((label) => skeleton(label).split(/[-._]|\d+/u)).filter(Boolean);
  }
  function findCombosquat(domain, entries, claimed) {
    const tokens = hostTokens(domain);
    const subdomain = "." + (domain.subdomain ?? "").toLowerCase() + ".";
    return entries.find(({ brand, keys }) => {
      const index = tokens.findIndex(
        (token) => keys.has(token) && (claimed === brand || token.length >= 5 && !GENERIC_KEYS.has(token))
      );
      if (index === -1) return false;
      return claimed === brand || tokens.some((token, other) => other !== index && SERVICE_WORDS.has(token)) || brand.domains.some((hostname) => subdomain.includes("." + hostname + "."));
    })?.brand ?? null;
  }
  function findImpersonation(domain, brands, { claimed = null } = {}) {
    if (!domain?.domainWithoutSuffix || domain.isIp) return null;
    if (brands.some(
      ({ domains, contentHosts = [] }) => domains.includes(domain.organization) || contentHosts.includes(domain.organization)
    ))
      return null;
    const entries = prepareBrands(brands);
    const lookalike = findLookalike(domain, entries, claimed);
    if (lookalike) return lookalike;
    const combosquat = findCombosquat(domain, entries, claimed);
    return combosquat ? { brand: combosquat, kind: "combosquat" } : null;
  }
  function nameClaimExempt(followingWords, senderLabel, alias = "") {
    const label = String(senderLabel ?? "").toLowerCase().replace(/[-\d]/gu, "");
    const words2 = followingWords.map((word) => word.toLowerCase()).filter((word) => word.length >= 3 && !SERVICE_WORDS.has(word));
    if (words2.length < 2) return false;
    const name = words2.join("");
    return label === name || label === alias.toLowerCase().replaceAll(" ", "") + name;
  }
  function brandOwns(brand, domain, freeMail) {
    return Boolean(brand && domain) && brand.domains.includes(domain.organization) && !freeMail?.has(domain.host);
  }
  var NAME_NEIGHBOURS = new Set("goggle goggles googly packet packets postal postil retransfer amazona".split(" "));
  var typoKeys = /* @__PURE__ */ new WeakMap();
  function nameTypoBrand(word, brands) {
    if (word.length < 6 || NAME_NEIGHBOURS.has(word) || ORDINARY_NEIGHBOURS.has(word)) return null;
    if (!typoKeys.has(brands)) {
      const keys = [];
      for (const brand of brands)
        for (const domain of brand.domains) {
          const key = domain.split(".")[0];
          if (key.length >= 6 && !GENERIC_KEYS.has(key)) keys.push([key, brand]);
        }
      typoKeys.set(brands, keys);
    }
    for (const [key, brand] of typoKeys.get(brands))
      if (key !== word && Math.abs(key.length - word.length) <= 1 && typoKind(word, key) !== null) return brand;
    return null;
  }

  // src/detection/relays.js
  var RELAY_SENDERS = [
    { name: "PayPal", domain: "paypal.com" },
    { name: "Docusign", domain: "docusign.net" },
    { name: "Google Drive", pattern: /^drive-shares-(?:dm-)?noreply@google\.com$/u },
    { name: "QuickBooks", addresses: ["quickbooks@notification.intuit.com", "qbo@intuit.com"] },
    // Only the invoice address: the rest of messaging.squareup.com carries Square's own receipts and account mail.
    { name: "Square", addresses: ["invoicing@messaging.squareup.com"] },
    { name: "SharePoint", addresses: ["no-reply@sharepointonline.com"] }
  ];
  function relayPlatform(address2) {
    const value = String(address2 ?? "").trim().toLowerCase();
    const at = value.lastIndexOf("@");
    if (at < 1) return null;
    const host = value.slice(at + 1);
    return RELAY_SENDERS.find(
      ({ domain, pattern, addresses }) => domain && (host === domain || host.endsWith("." + domain)) || pattern?.test(value) || addresses?.includes(value)
    ) ?? null;
  }

  // src/detection/sender.js
  var VIA_SUFFIX = /\(via [^()]{1,60}\)\s{0,20}$/iu;
  function claimedBrand(name, brands, label, refuseExemption) {
    const value = String(name ?? "");
    const chosen = value.replace(VIA_SUFFIX, "").trimEnd();
    const candidates = chosen === value ? [value] : [chosen, value];
    for (const candidate of candidates) {
      for (const form of /* @__PURE__ */ new Set([candidate, sameShapeLatin(candidate)])) {
        const brand = brandInWords(foldConfusables(form).match(/[\p{L}\p{N}]+/gu) ?? [], brands, label, refuseExemption);
        if (brand) return brand;
      }
      const disguised = mixedScriptKey(candidate, brands);
      if (disguised) return disguised;
      const words2 = (foldConfusables(sameShapeLatin(candidate)).match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, MAX_NAME_TOKENS);
      for (const word of new Set(words2)) {
        const typo = nameTypoBrand(word, brands);
        if (typo) return typo;
      }
    }
    return void 0;
  }
  var domainNames = /* @__PURE__ */ new WeakMap();
  function brandByDomainName(brands) {
    if (!domainNames.has(brands)) {
      const names = /* @__PURE__ */ new Map();
      for (const brand of brands)
        for (const domain of brand.domains) {
          const name = domain.split(".")[0];
          if (name.length >= 3 && name !== "com" && !names.has(name)) names.set(name, brand);
        }
      domainNames.set(brands, names);
    }
    return domainNames.get(brands);
  }
  function mixedScriptKey(name, brands) {
    const names = brandByDomainName(brands);
    for (const word of (cleanText(name).match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, MAX_NAME_TOKENS)) {
      if (!new RegExp("\\p{Script=Latin}", "u").test(word) || !/[\p{Script=Cyrillic}\p{Script=Greek}]/u.test(word)) continue;
      const brand = names.get(foldConfusables(sameShapeLatin(word)));
      if (brand) return brand;
    }
    return void 0;
  }
  function brandInWords(words2, brands, label, refuseExemption) {
    for (const brand of brands) {
      for (const alias of brand.aliases) {
        const parts = alias.split(" ");
        for (let start = 0; start + parts.length <= words2.length; start++) {
          if (parts.every((part, offset) => words2[start + offset] === part) && (!nameClaimExempt(words2.slice(start + parts.length), label, alias) || refuseExemption(brand))) {
            return brand;
          }
        }
      }
    }
    return void 0;
  }
  var NAME_SEPARATORS = /[\s<>()[\]{}"'“”‘’,;|]+/u;
  var VIA = /(?<![\p{L}\p{N}])via(?![\p{L}\p{N}])/iu;
  var MAX_NAME_TOKENS = 40;
  function nameAddressFinding(name, domain) {
    if (!domain || domain.isIp) return [];
    const tokens = cleanText(String(name ?? "")).toLowerCase().split(NAME_SEPARATORS).slice(0, MAX_NAME_TOKENS);
    for (const token of tokens) {
      if (!token.includes("@")) continue;
      const shown = token.replace(/^mailto:/u, "").replace(/[.:]+$/u, "");
      const claimed = senderDomain(shown);
      if (!claimed || claimed.isIp || claimed.organization === domain.organization) continue;
      const relayed = VIA.test(name);
      return [
        {
          code: "sender-name-address",
          points: relayed ? 8 : 25,
          details: [
            `The sender name shows the address ${shown}, but the message comes from ${domain.host}` + (relayed ? ", with “via” as mailing lists and help-desk tools write it." : ".")
          ]
        }
      ];
    }
    return [];
  }
  function sharerAddress(text) {
    return /[^\s()<>@,;:"]{1,64}@[\p{L}\p{N}.-]{1,253}/u.exec(String(text ?? "").slice(0, 300))?.[0] ?? null;
  }
  function checkSender(sender, catalog, { refuseExemption = () => false, text } = {}) {
    const findings = [];
    const domain = senderDomain(sender?.address);
    const brand = claimedBrand(sender?.name, catalog.brands, domain?.domainWithoutSuffix, refuseExemption);
    const relayed = brand && VIA_SUFFIX.test(String(sender?.name ?? "")) && relayPlatform(sender?.address);
    const sharer = relayed ? senderDomain(sharerAddress(text)) : null;
    const sharedByBrand = Boolean(sharer) && brandOwns(brand, sharer, catalog.freeMail);
    const impersonation = domain && findImpersonation(domain, catalog.brands, { claimed: brand ?? null });
    const regional = impersonation?.kind === "regional";
    if (domain && brand && !sharedByBrand && !brandOwns(brand, domain, catalog.freeMail) && !(regional && impersonation.brand === brand)) {
      findings.push({
        code: "sender-brand-mismatch",
        points: 24,
        details: [`The sender name claims ${brand.name}, but the sender address uses ${domain.host}.`],
        brand: brand.name
      });
    }
    if (domain && brand && catalog.freeMail.has(domain.organization) && !brandOwns(brand, domain, catalog.freeMail)) {
      findings.push({
        code: "sender-free-mail",
        points: 12,
        details: [`The sender claims ${brand.name} using a free email provider (${domain.host}).`],
        brand: brand.name
      });
    }
    if (regional) {
      findings.push({
        code: "sender-brand-regional",
        points: 8,
        details: [
          `The sender domain ${domain.host} uses the name ${impersonation.brand.name} on a country domain that isn’t on the list of known ${impersonation.brand.name} domains.`
        ],
        brand: impersonation.brand.name
      });
    } else if (impersonation) {
      const name = impersonation.brand.name;
      findings.push({
        code: "sender-lookalike",
        points: 28,
        details: [
          impersonation.kind === "combosquat" ? `The sender domain ${domain.host} uses the name ${name} but isn’t one of ${name}’s domains.` : `The sender domain ${domain.host} resembles a known ${name} domain.`
        ],
        brand: name
      });
    }
    const owners = domain ? catalog.brands.filter((candidate) => brandOwns(candidate, domain, catalog.freeMail)) : [];
    if (regional) owners.push(impersonation.brand);
    return { domain, brand, findings, owners };
  }

  // src/detection/trackers.js
  var DIRECT_MAIL_HOSTS = ["dm-cn.aliyuncs.com", "dm-sg.aliyuncs.com", "dm-us.aliyuncs.com", "dm-de.aliyuncs.com"];
  var DIRECT_MAIL_PATH = "/trace/v1/report";
  var TRACKERS = [
    { suffix: "awstrack.me", name: "Amazon SES" },
    { suffix: "sendgrid.net", name: "SendGrid" },
    { suffix: "mandrillapp.com", name: "Mailchimp Transactional" },
    { suffix: "list-manage.com", name: "Mailchimp" },
    { suffix: "pstmrk.it", name: "Postmark" },
    { suffix: "spgo.io", name: "SparkPost" },
    { suffix: "brevolinks.com", name: "Brevo" },
    { suffix: "customeriomail.com", name: "Customer.io" },
    { suffix: "bhclick.com", name: "Beehiiv" },
    { suffix: "link.mail.beehiiv.com", name: "Beehiiv" },
    { suffix: "brz.ai", name: "Braze" },
    { suffix: "rs6.net", name: "Constant Contact" },
    { suffix: "klclick.com", name: "Klaviyo" },
    { suffix: "klaviyomail.com", name: "Klaviyo" },
    { suffix: "exacttarget.com", name: "Salesforce Marketing Cloud" },
    { suffix: "links.iterable.com", name: "Iterable" },
    { suffix: "links.eu.iterable.com", name: "Iterable" },
    { suffix: "hubspotlinks.com", name: "HubSpot" },
    { suffix: "safelinks.protection.outlook.com", name: "Microsoft Defender Safe Links" },
    { suffix: "urldefense.proofpoint.com", name: "Proofpoint" },
    { suffix: "urldefense.com", name: "Proofpoint" },
    { suffix: "t.co", name: "X" },
    { suffix: "mlsend.com", name: "MailerLite" },
    { suffix: "mlsend2.com", name: "MailerLite" },
    { suffix: "mjt.lu", name: "Mailjet" },
    { suffix: "acemlna.com", name: "ActiveCampaign" },
    { suffix: "acemlnb.com", name: "ActiveCampaign" },
    { suffix: "acemlnc.com", name: "ActiveCampaign" },
    { suffix: "intercom-clicks.com", name: "Intercom" },
    { suffix: "mimecast.com", name: "Mimecast URL Protect" },
    { suffix: "linkprotect.cudasvc.com", name: "Barracuda Link Protection" },
    { suffix: "secure-web.cisco.com", name: "Cisco Secure Email" },
    // Google's own short-link host in its mail and help pages; Google's documentation names it nowhere (searched
    // 2026-11-26). Sources: IRONSCALES, "Is It Legit? 10 Real Domains Attackers Borrow" (2026-10-07: "short links
    // inside Google's own emails and support content", on Google's network AS15169); urlscan.io scan of 2026-04-05
    // (c.gle 302 to support.google.com). A brand the sender doesn't own, shown over one, still counts as a mismatch.
    // The same report says attackers borrow these links, so the entry counts only in mail from Google's own domain.
    { suffix: "c.gle", name: "Google", senders: ["google.com"] },
    // Alibaba Cloud Direct Mail click tracking. Alibaba's help page on data tracking says the original link "becomes a
    // parameter of the collection-service link", which then redirects to it (help.aliyun.com/zh/direct-mail/
    // how-do-i-enable-the-data-tracking-feature); it names no host. Each host was checked on 2026-12-10: it resolves to
    // Alibaba's mail service (alimail-access-agent…aliyun.com), its certificate belongs to Alibaba (China) Technology
    // (mail.aliyun.com), and it refuses a link whose signature is wrong, so only links Direct Mail made redirect.
    ...DIRECT_MAIL_HOSTS.map((suffix) => ({ suffix, name: "Alibaba Cloud Direct Mail" }))
  ];
  var MARKETO = /^mkto-[a-z]\d{4}\.com$/u;
  function hostOf2(url) {
    return url.hostname.toLowerCase().replace(/\.$/u, "");
  }
  function findTracker(url, { senderOrganization } = {}) {
    const host = hostOf2(url);
    const known = TRACKERS.find(
      ({ suffix, senders }) => (host === suffix || host.endsWith("." + suffix)) && (!senders || senders.includes(senderOrganization))
    );
    if (known) return { host, name: known.name };
    return MARKETO.test(describeHostname(host).organization) ? { host, name: "Marketo" } : null;
  }
  function webUrl(value) {
    if (typeof value !== "string" || !/^https?:\/\//iu.test(value)) return null;
    try {
      return new URL(value);
    } catch {
      return null;
    }
  }
  function decoded(value) {
    try {
      return webUrl(decodeURIComponent(value));
    } catch {
      return null;
    }
  }
  function ses(url) {
    const parts = url.pathname.split("/");
    const marker = /^(C?L)([01])$/u.exec(parts[1] ?? "");
    if (!marker) return null;
    return decoded(parts[marker[2] === "1" && marker[1] === "CL" ? 3 : 2] ?? "");
  }
  function proofpoint(url) {
    const rest = url.pathname + url.search + url.hash;
    const v3 = /^\/v3\/__(.+?)__;/u.exec(rest);
    if (v3) return v3[1].includes("*") ? null : webUrl(v3[1]);
    const value = url.searchParams.get("u");
    if (!value) return null;
    if (url.pathname.startsWith("/v1/")) return webUrl(value);
    return decoded(value.replaceAll("-", "%").replaceAll("_", "/"));
  }
  var REDIRECTORS = [
    { hosts: ["l.facebook.com", "lm.facebook.com", "www.facebook.com"], path: "/l.php", param: "u", name: "Facebook" },
    { hosts: ["vk.com"], path: "/away.php", param: "to", name: "VK" },
    { hosts: ["duckduckgo.com"], path: "/l/", param: "uddg", name: "DuckDuckGo" },
    { hosts: ["www.youtube.com", "youtube.com"], path: "/redirect", param: "q", name: "YouTube" },
    { hosts: ["www.linkedin.com", "linkedin.com"], path: "/redir/redirect", param: "url", name: "LinkedIn" },
    { hosts: ["slack-redir.net"], path: "/link", param: "url", name: "Slack" }
  ];
  function unwrapRedirect(url) {
    const host = hostOf2(url);
    const known = REDIRECTORS.find(({ hosts, path }) => hosts.includes(host) && url.pathname === path);
    if (!known || url.username || url.password || url.port) return null;
    const values = url.searchParams.getAll(known.param);
    const destination = values.length === 1 ? webUrl(values[0]) : null;
    return destination ? { url: destination, name: known.name, host } : null;
  }
  function carriedAddress(url) {
    for (const value of url.searchParams.values()) {
      const carried = webUrl(value) ?? (/^https?%3a/iu.test(value) ? decoded(value) : null);
      if (carried) return carried;
    }
    return null;
  }
  function directMail(url) {
    const values = url.searchParams.getAll("url");
    return url.pathname === DIRECT_MAIL_PATH && values.length === 1 ? webUrl(values[0]) : null;
  }
  function unwrapTracker(url) {
    const host = hostOf2(url);
    const under = (suffix) => host === suffix || host.endsWith("." + suffix);
    if (under("awstrack.me")) return ses(url);
    if (under("safelinks.protection.outlook.com")) return webUrl(url.searchParams.get("url"));
    if (under("urldefense.proofpoint.com") || under("urldefense.com")) return proofpoint(url);
    if (DIRECT_MAIL_HOSTS.some(under)) return directMail(url);
    if (under("linkprotect.cudasvc.com")) return webUrl(url.searchParams.get("a"));
    if (under("secure-web.cisco.com")) return decoded(url.pathname.split("/").slice(2).join("/"));
    return null;
  }

  // src/detection/scripts.js
  var LATIN = new RegExp("\\p{Script=Latin}", "u");
  var LOOKALIKE_SCRIPTS = [
    ["Cyrillic", new RegExp("\\p{Script=Cyrillic}", "u")],
    ["Greek", new RegExp("\\p{Script=Greek}", "u")]
  ];
  var LETTER = new RegExp("\\p{L}", "u");
  var NATIVE_SUFFIXES = new Set(
    "ru su ua by bg kz rs mk mn kg tj gr cy eu рф укр бел бг қаз срб мкд мон ελ ευ ею".split(" ")
  );
  function unicodeLabel(label) {
    if (!label.startsWith("xn--")) return label;
    try {
      return toUnicode(label);
    } catch {
      return label;
    }
  }
  function mixedScript(domain) {
    if (!domain || domain.isIp || !domain.domain) return null;
    const suffixLabels = String(domain.publicSuffix ?? "").split(".").filter(Boolean).length;
    const labels = domain.host.split(".");
    const own = labels.slice(0, labels.length - suffixLabels);
    const native = NATIVE_SUFFIXES.has(unicodeLabel(labels.at(-1)));
    for (const raw of own) {
      const label = unicodeLabel(raw);
      const letters = Array.from(label).filter((character) => LETTER.test(character));
      const scripts = LOOKALIKE_SCRIPTS.filter(([, pattern]) => letters.some((character) => pattern.test(character))).map(
        ([name]) => name
      );
      if (scripts.length === 0) continue;
      const latin = letters.some((character) => LATIN.test(character));
      if (latin) return { kind: "mixed", label, scripts: ["Latin", ...scripts] };
      if (!native && /^[a-z0-9-]+$/u.test(foldConfusables(label)))
        return { kind: "whole", label, scripts, reads: foldConfusables(label) };
    }
    return null;
  }
  var MIN_WORD_LETTERS = 4;
  var WORD = new RegExp(`\\p{L}{${MIN_WORD_LETTERS},}`, "gu");
  var MIN_LATIN_LETTERS = 2;
  var TWINS = new Set("аеорсхуіјѕһԁԛԝӏАВЕКМНОРСТХУЅІЈԚԜοανρκιυΑΒΕΖΗΙΚΜΝΟΡΤΥΧ");
  var LATIN_WITH_ENDING = new RegExp("^\\p{Script=Latin}+\\P{Script=Latin}+$", "u");
  function mixedWords(value) {
    const found = /* @__PURE__ */ new Set();
    for (const word of cleanText(value).match(WORD) ?? []) {
      const borrowed = Array.from(word).filter((character) => !LATIN.test(character));
      if (borrowed.length === 0 || word.length - borrowed.length < MIN_LATIN_LETTERS) continue;
      if (borrowed.every((character) => TWINS.has(character)) && !LATIN_WITH_ENDING.test(word)) found.add(word);
    }
    return [...found];
  }
  function borrowedScripts(words2) {
    return LOOKALIKE_SCRIPTS.filter(([, pattern]) => words2.some((word) => pattern.test(word))).map(([name]) => name).join(" and ");
  }
  function unicodeHost(host) {
    return String(host).split(".").map(unicodeLabel).join(".");
  }
  function mixedScriptDetail(found, host, subject) {
    const shown = unicodeHost(host);
    const named = shown === host ? host : `${shown} (${host})`;
    return found.kind === "mixed" ? `${subject} ${named} mixes ${found.scripts.join(" and ")} letters in “${found.label}”, so it can pass for a different name.` : `${subject} ${named} is written in ${found.scripts.join(" and ")} letters that read as the Latin “${found.reads}”.`;
  }

  // src/detection/platforms.js
  var USER_CONTENT_PATHS = [
    { host: "docs.google.com", path: "/forms/", name: "Google Forms" },
    { host: "forms.gle", path: "/", name: "Google Forms" },
    { host: "sites.google.com", path: "/", name: "Google Sites" },
    { host: "forms.office.com", path: "/", name: "Microsoft Forms" },
    { host: "form.jotform.com", path: "/", name: "Jotform" },
    // Typeform publishes forms at form.typeform.com/to/<id> and, on paid plans, at <account>.typeform.com/to/<id>. Only
    // the /to/ path counts, and only one label below typeform.com; www is Typeform's own site.
    { host: "typeform.com", path: "/to/", name: "Typeform", accountSubdomain: true }
  ];
  var SHARED_FILE_PATHS = [
    { host: "drive.google.com", paths: ["/file/", "/drive/folders/", "/open"] },
    { host: "docs.google.com", paths: ["/document/", "/spreadsheets/", "/presentation/"] },
    { host: "www.dropbox.com", paths: ["/s/", "/scl/", "/sh/"] },
    { host: "onedrive.live.com", paths: ["/"] },
    { host: "1drv.ms", paths: ["/"] }
  ];
  function isSharedFile(url) {
    const entry = SHARED_FILE_PATHS.find(({ host }) => host === url.hostname);
    return Boolean(entry) && url.pathname !== "/" && entry.paths.some((path) => url.pathname.startsWith(path));
  }
  var ACCOUNT_LABEL = /^[a-z0-9-]+$/u;
  function hostMatches(entry, host) {
    if (!entry.accountSubdomain) return entry.host === host;
    if (!host.endsWith("." + entry.host)) return false;
    const label = host.slice(0, -(entry.host.length + 1));
    return label !== "www" && ACCOUNT_LABEL.test(label);
  }
  var NOT_PAGES = /* @__PURE__ */ new Set(["awsapps.com"]);
  function userContentPage(url, destination = describeHostname(url.hostname)) {
    const host = destination.host;
    const listed = USER_CONTENT_PATHS.find(
      (entry) => hostMatches(entry, host) && url.pathname.startsWith(entry.path) && url.pathname.length > entry.path.length
    );
    if (listed) return { name: listed.name, host, listed: true };
    if (destination.isPrivate && destination.domainWithoutSuffix && !NOT_PAGES.has(destination.publicSuffix)) {
      return { name: destination.publicSuffix, host };
    }
    return null;
  }

  // src/detection/attachments.js
  var risky = /* @__PURE__ */ new Set([
    "exe",
    "scr",
    "js",
    "jse",
    "html",
    "htm",
    "bat",
    "cmd",
    "ps1",
    "vbs",
    "msi",
    "lnk",
    "svg",
    "shtml",
    "shtm",
    "xhtml",
    "xht",
    "mht",
    "mhtml",
    "url",
    "one",
    "onenote",
    "onepkg",
    "vhd",
    "vhdx",
    "iso",
    "img",
    "hta",
    "jar",
    "jnlp",
    "wsf",
    "wsh",
    "wsc",
    "sct",
    "vbe",
    "vb",
    "cpl",
    "chm",
    "reg",
    "scf",
    "inf",
    "pif",
    "com",
    "msp",
    "mst",
    "xll",
    "appx",
    "appxbundle",
    "msix",
    "msixbundle",
    "dll",
    "cab",
    // Remote-desktop and console files, macOS and Android installers, and archive formats seen almost only in malware mail.
    "rdp",
    "msc",
    "dmg",
    "pkg",
    "mpkg",
    "apk",
    "xapk",
    "iqy",
    "slk",
    "ace",
    "uue",
    "arj"
  ]);
  var macros = /* @__PURE__ */ new Set(["docm", "xlsm", "pptm", "dotm", "xltm", "potm", "ppam", "xlam", "ppsm"]);
  var legacyOffice = /* @__PURE__ */ new Set(["doc", "dot", "xls", "xlt", "xlsb", "ppt", "pot", "pps"]);
  var archives = /* @__PURE__ */ new Set(["zip", "7z", "rar", "gz", "tgz", "tar", "bz2", "tbz", "xz", "txz", "lzh", "lha", "zipx"]);
  var archiveClaim = /\b(?:password[- ]protected|encrypted) (?:archive|zip|rar|7z)\b|\b(?:archive|zip|rar|7z)\b[^.!?\n]{0,35}\b(?:password[- ]protected|encrypted|password\s*(?:is\b|:))|\bpassword (?:for|to open) (?:the )?(?:archive|zip|rar|7z)\s*(?:is\b|:)/iu;
  var deniedEncryption = /\b(?:not|never)\s+(?:password[- ]protected|encrypted)\b/iu;
  var B = "(?<![\\p{L}\\p{N}])";
  var E = "(?![\\p{L}\\p{N}])";
  var protectedI18n = new RegExp(
    B + "(?:passwortgeschützt|kennwortgeschützt|mit (?:einem )?(?:passwort|kennwort) geschützt|verschlüsselt|protégée?s? par (?:un )?mot de passe|chiffrée?|cryptée?|protegid[oa] (?:con|por|com) (?:contraseña|senha)|cifrad[oa]|encriptad[oa]|criptografad[oa]|protett[oa] da password|crittografat[oa]|cifrat[oa]|chráněn[ýáo]? heslem|zašifrovan[ýáéo]?)" + E,
    "iu"
  );
  var archiveNounI18n = new RegExp(
    B + "(?:archiv|archive|archivo|arquivo|archivio|zip|rar|7z|datei|fichier|soubor|anhang|adjunto|anexo|allegato|příloh\\p{L}*|pièce jointe)" + E,
    "iu"
  );
  var passwordLabelI18n = new RegExp(
    B + "(?:(?:passwort|kennwort) (?:lautet|ist)|mot de passe\\s?(?:est|:)|contraseña (?:es|:)|senha (?:é|:)|password (?:è|:)|heslo (?:je|zní|:))" + E,
    "iu"
  );
  var negationBefore = new RegExp(B + "(?:nicht|pas|no|não|nao|non|není|nejsou|not|never)" + E, "iu");
  function archiveClaimI18n(sentence) {
    const found = protectedI18n.exec(sentence);
    if (found && archiveNounI18n.test(sentence) && !negationBefore.test(sentence.slice(Math.max(0, found.index - 25), found.index)))
      return true;
    const label = passwordLabelI18n.exec(sentence);
    return Boolean(label) && (archiveNounI18n.test(sentence) || /^:?\s{0,3}\S{0,20}\d/u.test(sentence.slice(label.index + label[0].length).trimStart()));
  }
  function withoutTrailingDots(name) {
    let end = name.length;
    while (end > 0 && (name[end - 1] === "." || name[end - 1] === " ")) end--;
    return name.slice(0, end);
  }
  var PAGE_TYPES = /* @__PURE__ */ new Set(["html", "htm", "shtml", "shtm", "xhtml", "xht", "mht", "mhtml", "svg"]);
  var SCRIPT_TYPES = /* @__PURE__ */ new Set(["js", "jse", "vbs", "vbe", "vb", "ps1", "bat", "cmd", "wsf", "wsh", "wsc", "sct"]);
  var NOT_LINK_FILES = /* @__PURE__ */ new Set(["com"]);
  function linkFileKind(segment) {
    const type = /\.([a-z0-9]{1,12})$/iu.exec(withoutTrailingDots(String(segment ?? "")))?.[1].toLowerCase();
    if (!type || NOT_LINK_FILES.has(type)) return null;
    if (PAGE_TYPES.has(type)) return { type, kind: "page" };
    if (SCRIPT_TYPES.has(type)) return { type, kind: "script" };
    return risky.has(type) || macros.has(type) ? { type, kind: "program" } : null;
  }
  function checkAttachments(names, text) {
    const files = Array.from(new Set(names.map((name) => name.replace(new RegExp("\\p{Cf}", "gu"), "").trim()).filter(Boolean)));
    const extension = (name) => /\.([a-z0-9]+)$/iu.exec(withoutTrailingDots(name))?.[1].toLowerCase();
    const riskyFiles = files.filter((name) => risky.has(extension(name)));
    const macroFiles = files.filter((name) => macros.has(extension(name)));
    const legacyFiles = files.filter((name) => legacyOffice.has(extension(name)));
    const archiveFiles = files.filter((name) => archives.has(extension(name)));
    const findings = [];
    if (riskyFiles.length) {
      findings.push({
        code: "attachment-risky-type",
        points: 25,
        details: riskyFiles.map((name) => 'Attachment "' + name + '" has a risky file extension.')
      });
    }
    if (macroFiles.length) {
      findings.push({
        code: "attachment-macro",
        points: 25,
        details: macroFiles.map((name) => 'Attachment "' + name + '" uses a macro-enabled Office format.')
      });
    }
    if (legacyFiles.length) {
      findings.push({
        code: "attachment-legacy-office",
        points: 10,
        details: legacyFiles.map(
          (name) => 'Attachment "' + name + '" uses an older Office format that can carry macros.'
        )
      });
    }
    const protectedArchive = archiveFiles.length && (text ?? "").split(/\.(?=\s|$)|[!?\n]+/u).some(
      (sentence) => archiveClaim.test(sentence) && !deniedEncryption.test(sentence) || archiveClaimI18n(sentence)
    );
    if (protectedArchive) {
      findings.push({
        code: "attachment-archive-claim",
        points: 15,
        details: ["The message claims an attached archive is password-protected or encrypted."]
      });
    }
    return findings;
  }

  // src/detection/links.js
  var appearanceCodes = /* @__PURE__ */ new Set(["link-unusual-suffix", "link-random-domain", "link-forwards"]);
  var reservedSuffixes = /* @__PURE__ */ new Set(["example", "test", "invalid"]);
  var domainLabel = String.raw`[\p{L}\p{N}](?:[\p{L}\p{N}\p{M}-]{0,61}[\p{L}\p{N}\p{M}])?`;
  var displayedDomainPattern = new RegExp(
    String.raw`(?:^|[\s([{])((?:https?:\/\/)?(?:${domainLabel}\.)+[\p{L}][\p{L}\p{N}\p{M}-]{1,62})(?=$|[\s/?:#,;!.)\]}])`,
    "giu"
  );
  var TRACKING_LABELS = new Set(
    "click clicks link links email em e trk track tracking t go r url mail news newsletter l lnk redirect ct cl elink eclick mkt".split(
      " "
    )
  );
  function trackingHost(destination) {
    const first = String(destination.subdomain ?? "").split(".")[0].toLowerCase();
    return TRACKING_LABELS.has(first);
  }
  function linkPoints(findings) {
    const other = findings.filter(({ code }) => !appearanceCodes.has(code)).reduce((sum, { points }) => sum + points, 0);
    return Math.min(45, other + weakLinkPoints(findings));
  }
  function weakLinkPoints(findings) {
    return Math.min(
      10,
      findings.filter(({ code }) => appearanceCodes.has(code)).reduce((sum, { points }) => sum + points, 0)
    );
  }
  function looksRandom(label) {
    if (!label || label.length < 16 || !/^[a-z0-9]+$/u.test(label)) return false;
    const digits = label.match(/\d/gu)?.length ?? 0;
    return /[bcdfghjklmnpqrstvwxyz]{9}/u.test(label) || digits >= 4 && /[a-z]\d[a-z]\d/u.test(label);
  }
  function webUrl2(href) {
    if (!/^https?:\/\//iu.test(href)) return null;
    try {
      return new URL(href);
    } catch {
      return null;
    }
  }
  function googleWrapper(url) {
    return ["www.google.com", "google.com", "mail.google.com"].includes(url.hostname) && url.pathname === "/url" && url.protocol === "https:" && !url.port && !url.username && !url.password;
  }
  function unwrapDestination(url) {
    if (!googleWrapper(url)) return url;
    const values = /* @__PURE__ */ new Set([...url.searchParams.getAll("url"), ...url.searchParams.getAll("q")]);
    if (values.size !== 1) return null;
    const destination = webUrl2(values.values().next().value);
    return destination && !googleWrapper(destination) ? destination : null;
  }
  function lastSegment(url) {
    const segment = url.pathname.split("/").filter(Boolean).pop() ?? "";
    try {
      return decodeURIComponent(segment).toLowerCase();
    } catch {
      return segment.toLowerCase();
    }
  }
  function displayedDomains(text, urls) {
    const domains = /* @__PURE__ */ new Map();
    const files = new Set(urls.map(lastSegment));
    for (const [, value] of text.matchAll(displayedDomainPattern)) {
      const explicit = value.includes("://");
      if (!explicit && !/^www\./iu.test(value)) {
        const suffix = value.slice(value.lastIndexOf(".") + 1);
        if (suffix[0] !== suffix[0].toLowerCase()) continue;
      }
      if (files.has(value.toLowerCase())) continue;
      const url = webUrl2(explicit ? value : "https://" + value);
      if (!url) continue;
      const domain = describeHostname(url.hostname);
      if (!explicit && !domain.isIcann && !domain.isPrivate && !reservedSuffixes.has(domain.publicSuffix)) continue;
      domains.set(domain.organization, domain);
    }
    return [...domains.values()];
  }
  function sameOwner(first, second, catalog) {
    return first === second || (catalog?.brands ?? []).some(({ domains }) => domains.includes(first) && domains.includes(second));
  }
  function inspect({ text, href }, catalog, { senderOrganization } = {}) {
    const target = String(href ?? "").trim();
    if (target.startsWith("#") || /^(?:mailto|tel|sms):/iu.test(target)) return { kind: "skip" };
    const source = webUrl2(target);
    let url = source && unwrapDestination(source);
    if (!url) return { kind: "unknown" };
    const seen = [source, url];
    const outer = url;
    let redirect = null;
    for (let depth = 0; depth < 3; depth++) {
      const hop = unwrapRedirect(url);
      if (!hop) break;
      redirect ??= { name: hop.name, host: hop.host };
      url = unwrapDestination(hop.url);
      if (!url) return { kind: "unknown" };
      seen.push(hop.url, url);
    }
    const carried = redirect ? url : !findTracker(outer, { senderOrganization }) && carriedAddress(outer);
    const forwardTo = carried && describeHostname(carried.hostname);
    const forwardFrom = describeHostname(outer.hostname);
    const forwards = forwardTo && !sameOwner(forwardTo.organization, forwardFrom.organization, catalog) ? { from: forwardFrom, to: forwardTo, redirect } : null;
    let tracker = null;
    for (let depth = 0; depth < 3; depth++) {
      const found = findTracker(url, { senderOrganization });
      if (!found) break;
      const next = unwrapTracker(url);
      if (!next) {
        tracker = { ...found, decoded: false };
        break;
      }
      tracker ??= { ...found, decoded: true };
      url = unwrapDestination(next);
      if (!url) return { kind: "unknown" };
      seen.push(next, url);
    }
    if (tracker?.decoded) {
      const unresolved = findTracker(url, { senderOrganization });
      if (unresolved) tracker = { ...unresolved, decoded: false };
    }
    const destination = describeHostname(url.hostname);
    const shown = displayedDomains(cleanText(String(text ?? "")), seen);
    let mismatch = shown.length > 0 && tracker?.decoded !== false && !shown.some((domain) => sameOwner(domain.organization, destination.organization, catalog));
    let brandShown = null;
    if (tracker?.decoded === false) {
      brandShown = shown.find(
        (domain) => (catalog?.brands ?? []).some(
          ({ domains }) => domains.includes(domain.organization) && !domains.includes(senderOrganization)
        )
      ) ?? null;
      mismatch = Boolean(brandShown);
    }
    const shortener = catalog?.shorteners?.has(destination.organization) === true;
    return {
      kind: "checked",
      shown,
      destination,
      tracker,
      mismatch,
      brandShown,
      url,
      shortener,
      forwards,
      unverified: tracker?.decoded === false || shortener
    };
  }
  function linkFile(text, { destination, url, unverified }, { senderOrganization } = {}, catalog) {
    if (!url || !destination || destination.isIp || unverified || destination.organization === senderOrganization || catalogOwned(destination.organization, catalog))
      return null;
    const name = lastSegment(url);
    const file = linkFileKind(name);
    if (!file) return null;
    const labelled = presentsDocument(text) || file.kind !== "page" && downloadCue(text);
    if (labelled) return { code: "link-file-disguised", name, ...file };
    return file.kind === "program" ? { code: "link-file-download", name, ...file } : null;
  }
  function inspectLink(link, catalog, options) {
    const inspected = inspect(link, catalog, options);
    const { url, brandShown, ...result } = inspected;
    const text = cleanText(String(link.text ?? ""));
    return {
      shown: [],
      destination: null,
      tracker: null,
      mismatch: false,
      ...result,
      file: inspected.kind === "checked" ? linkFile(text, inspected, options, catalog) : null,
      ...options?.explainMismatch && result.mismatch && { mismatchDetail: linkMismatchDetail({ ...result, brandShown }) },
      signIn: Boolean(url && hasSignInCue(text, url)),
      download: downloadCue(text),
      asksToAct: Boolean(url && asksToAct(text, url)),
      isPublishedPage: Boolean(url && publishedPage(url, inspected.destination, catalog))
    };
  }
  var LIST_FOOTER = /\b(?:unsubscribe|preferences|(?:privacy|cookies?) (?:policy|statement|notice)|(?:user|use|services?|processing|licen[cs]e) agreement)\b/iu;
  var BARE_CUE = /(?<![\p{L}\p{N}])(?:continue|click here)(?![\p{L}\p{N}])/iu;
  function asksToAct(text, url) {
    if (LIST_FOOTER.test(text)) return false;
    return [text, foldConfusables(text)].some(
      (wording) => hasActionCue(wording, url) || downloadCue(wording) || presentsDocument(wording) || BARE_CUE.test(wording)
    );
  }
  function publishedPage(url, destination, catalog) {
    if (isSharedFile(url)) return { name: "shared file", host: destination.host };
    const page = userContentPage(url, destination);
    return page && (page.listed || !catalogOwned(destination.organization, catalog)) ? page : null;
  }
  var signInI18n = /(?<![\p{L}\p{N}])(?:(?:jetzt )?anmelden|einloggen|(?:passwort|kennwort) zurucksetzen|konto (?:bestatigen|verifizieren)|se connecter|connectez-vous|connexion|reinitialiser (?:votre |le )?mot de passe|verifier (?:votre )?compte|iniciar sesion|inicie sesion|acceder a (?:su |tu )?cuenta|restablecer (?:su |tu |la )?contrasena|verificar (?:su |tu |sua )?(?:cuenta|conta)|fazer login|iniciar sessao|entrar na (?:sua )?conta|redefinir (?:a |sua )?senha|accedi|effettua (?:l')?accesso|reimposta(?:re)? (?:la )?password|verifica (?:il )?(?:tuo )?account|prihlasit se|prihlaste se|prihlaseni|overit ucet|obnovit heslo)(?![\p{L}\p{N}])/iu;
  var downloadI18n = /(?<![\p{L}\p{N}])(?:herunterladen|(?:dokument|datei|anhang) offnen|telecharger|ouvrir (?:le document|la piece jointe|le fichier)|descargar|abrir (?:el |o )?(?:documento|archivo|arquivo|adjunto|anexo)|baixar|scarica(?:re)?|apri (?:il )?(?:documento|file|allegato)|stahnout|stahnete|otevrit (?:dokument|prilohu|soubor))(?![\p{L}\p{N}])/iu;
  var withoutAccents = (text) => text.normalize("NFKD").replace(new RegExp("\\p{M}", "gu"), "");
  var downloadCue = (text) => /\b(?:download|open (?:the |your )?(?:attachment|document|file))\b/iu.test(text) || downloadI18n.test(withoutAccents(text));
  var documentLabel = /(?<![\p{L}\p{N}])(?:invoices?|statements?|receipts?|contracts?|agreements?|payslips?|pay slips?|remittances?|voicemails?|voice messages?|fax(?:es)?|scan(?:ned)?|pdf|documents?|attachments?|files?|purchase orders?|quotes?|quotations?|proposals?|rechnung(?:en)?|dokument(?:e|y)?|beleg|vertrag|facture|factura|fatura|fattura|faktur[ay]|documento|contrat|contrato|contratto|doklad|smlouv[ay]|priloh[ay])(?![\p{L}\p{N}])/iu;
  var presentsDocument = (text) => documentLabel.test(withoutAccents(text));
  function hasSignInCue(text, url) {
    return /\b(?:sign[\s-]*in|log[\s-]*in|verify (?:your |my )?account|reset (?:your |my )?password|(?:keep|update|change|verify|confirm|validate) (?:your |my )?(?:password|account|mailbox))\b/iu.test(
      text
    ) || signInI18n.test(withoutAccents(text)) || /\b(?:login|log-in|signin|sign-in|sso)\b/iu.test(url.pathname + " " + url.hostname);
  }
  function signInDestinations(links, catalog) {
    return links.flatMap((link) => {
      const info = inspect(link, catalog);
      return info.kind === "checked" && hasSignInCue(cleanText(String(link.text ?? "")), info.url) ? [info.destination.organization] : [];
    });
  }
  function linkMismatchDetail({ tracker, brandShown, shown, destination }) {
    if (tracker && !tracker.decoded) {
      return `Link says “${brandShown.host}” but goes through ${tracker.name} click tracking (${tracker.host}), so the destination can’t be confirmed.`;
    }
    return `Link says “${shown.map(({ host }) => host).join("” and “")}” but goes to “${destination.host}”.`;
  }
  function catalogOwned(organization, catalog) {
    return Boolean(catalog.identityProviders?.has(organization)) || (catalog.brands ?? []).some(
      ({ domains, signInDomains = [] }) => domains.includes(organization) || signInDomains.includes(organization)
    );
  }
  function namesOnlySender(info, sender) {
    if (!sender.organization || !sender.authenticated || sender.forgeable) return false;
    if (!info.shown.every(({ organization }) => organization === sender.organization)) return false;
    const name = sender.organization.slice(0, sender.organization.indexOf(".")).toLowerCase();
    return name.length > 0 && !info.destination.host.includes(name);
  }
  function goesToTrustedSender(info, sender) {
    return Boolean(
      sender.trusted && sender.authenticated && sender.organization && info.destination.organization === sender.organization
    );
  }
  var HELP_CENTRES = [{ platform: "zendesk.com", path: "/hc/" }];
  function ownHelpCentre(url, destination, impersonation, sender, catalog) {
    const brand = impersonation?.brand;
    if (!brand || !sender.authenticated || !brand.domains.includes(sender.organization)) return false;
    if (catalog.freeMail?.has(sender.organization)) return false;
    return HELP_CENTRES.some(
      ({ platform, path }) => destination.organization === platform && brand.domains.some((domain) => destination.host === domain.split(".")[0] + "." + platform) && url.pathname.startsWith(path)
    );
  }
  function checkLinks(links, catalog, brand, { senderOrganization, senderBrands, ownOrganization, senderAuthenticated = false, senderTrusted = false } = {}) {
    const findings = /* @__PURE__ */ new Map();
    let unknown = 0;
    let checked = 0;
    const sender = {
      organization: senderOrganization,
      authenticated: senderAuthenticated,
      trusted: senderTrusted,
      forgeable: senderOrganization === ownOrganization || catalogOwned(senderOrganization, catalog)
    };
    let linkFlagged = false;
    function add(code, points, detail, brandName) {
      linkFlagged = true;
      if (!findings.has(code))
        findings.set(code, { code, points, details: /* @__PURE__ */ new Set(), ...brandName && { brand: brandName } });
      findings.get(code).details.add(detail);
    }
    for (const link of links) {
      const info = inspect(link, catalog, { senderOrganization });
      if (info.kind === "skip") continue;
      if (info.kind === "unknown") {
        unknown++;
        continue;
      }
      checked++;
      linkFlagged = false;
      const { destination, tracker, url, shortener, unverified } = info;
      if (unverified) unknown++;
      const cleaned = cleanText(String(link.text ?? ""));
      const ownShown = Boolean(senderOrganization) && info.shown.every(({ organization }) => organization === senderOrganization) && trackingHost(destination);
      const addMismatch = () => add(ownShown ? "link-own-domain-mismatch" : "link-domain-mismatch", ownShown ? 12 : 25, linkMismatchDetail(info));
      const ownName = info.mismatch && (namesOnlySender(info, sender) || goesToTrustedSender(info, sender));
      if (info.mismatch && !ownName) {
        addMismatch();
        if (!ownShown && namesOnlySender(info, { ...sender, authenticated: true }))
          findings.get("link-domain-mismatch").awaitsHeaders = true;
      }
      if (tracker && !tracker.decoded && !info.mismatch && !shortener) {
        add(
          "link-tracked",
          0,
          `A link passes through ${tracker.name} click tracking (${tracker.host}). Its final destination wasn’t checked.`
        );
      }
      if (shortener) {
        add("link-shortener", 10, `Link uses ${destination.host}, a URL shortener that hides the final destination.`);
      }
      if (destination.isIp) {
        add("link-ip-address", 15, `Link uses the IP address ${destination.host} instead of a domain name.`);
      }
      if (catalog.unusualSuffixes?.has(destination.publicSuffix)) {
        add(
          "link-unusual-suffix",
          6,
          `Link uses .${destination.publicSuffix}, a suffix on the local watchlist (${destination.host}).`
        );
      }
      if (looksRandom(destination.domainWithoutSuffix)) {
        add("link-random-domain", 6, `The link domain ${destination.organization} looks randomly generated.`);
      }
      const impersonation = destination.organization !== senderOrganization && findImpersonation(destination, catalog.brands ?? [], { claimed: brand ?? null });
      const regional = impersonation?.kind === "regional";
      if (regional && impersonation.brand === brand && !senderBrands?.includes(brand)) {
        add(
          "link-brand-regional",
          8,
          `A link goes to ${destination.host}, a ${impersonation.brand.name} name on a country domain that isn’t on the list of known ${impersonation.brand.name} domains.`,
          brand.name
        );
      } else if (impersonation && !regional && !ownHelpCentre(url, destination, impersonation, sender, catalog)) {
        add(
          "link-lookalike",
          28,
          `A link goes to ${destination.host}, which imitates ${impersonation.brand.name}.`,
          impersonation.brand.name
        );
        const finding = findings.get("link-lookalike");
        finding.targets ??= [];
        if (!finding.targets.some(({ host }) => host === destination.host))
          finding.targets.push({ host: destination.host, brand: impersonation.brand.name });
      }
      const mixed = !impersonation && destination.organization !== senderOrganization && mixedScript(destination);
      if (mixed) add("link-mixed-script", 28, mixedScriptDetail(mixed, destination.host, "The link domain"));
      const { forwards } = info;
      if (forwards && forwards.from.organization !== senderOrganization && forwards.to.organization !== senderOrganization) {
        add(
          "link-forwards",
          5,
          forwards.redirect ? `A link passes through ${forwards.redirect.name}’s redirect page (${forwards.redirect.host}) and forwards to ${forwards.to.host}.` : `A link on ${forwards.from.host} carries the address of ${forwards.to.host} and may forward there.`
        );
      }
      const file = info.kind === "checked" && linkFile(cleaned, info, { senderOrganization }, catalog);
      if (file?.code === "link-file-disguised") {
        add(
          file.code,
          28,
          `A link labelled as a document, “${cleaned.slice(0, 60)}”, leads to ${file.name} on ${destination.host}, a .${file.type} file.`
        );
      } else if (file) {
        add(
          file.code,
          25,
          `A link downloads ${file.name} from ${destination.host}, a type of file that can run a program.`
        );
      }
      const page = destination.organization !== senderOrganization && publishedPage(url, destination, catalog);
      if (page) {
        add("link-user-content", 0, `A link goes to ${page.host}, a page on ${page.name}, where anyone can publish.`);
        if (hasSignInCue(cleaned, url)) findings.get("link-user-content").signIn = true;
      }
      if (brand && hasSignInCue(cleaned, url) && !brand.domains.includes(destination.organization) && !(regional && impersonation.brand === brand) && !brand.signInDomains?.includes(destination.organization)) {
        add(
          "link-unrelated-login",
          24,
          `The email claims ${brand.name}, but a sign-in link goes to ${destination.host}.`,
          brand.name
        );
      }
      if (ownName && linkFlagged) addMismatch();
    }
    if (findings.has("link-file-disguised")) findings.delete("link-file-download");
    return {
      findings: Array.from(findings.values(), ({ details, ...finding }) => ({
        ...finding,
        details: Array.from(details)
      })),
      unknown,
      checked
    };
  }
  function lookalikeTarget(findings, destinationHost) {
    const finding = (findings ?? []).find(({ code, points }) => code === "link-lookalike" && points > 0);
    return finding?.targets?.find(({ host }) => host === destinationHost)?.brand ?? null;
  }
  function unrelatedDestinations(links, catalog, organizations) {
    const destinations = [];
    for (const link of links) {
      const info = inspect(link, catalog);
      if (info.kind !== "checked" || info.unverified) continue;
      const { organization } = info.destination;
      if (!organizations.includes(organization) && !catalogOwned(organization, catalog))
        destinations.push(info.destination);
    }
    return destinations;
  }
  var ACTION_CUE = /\b(?:update|verify|confirm|validate|review|pay|renew|restore|unlock|reactivate|secure|sign[\s-]*in|log[\s-]*in|login)\b/iu;
  var hasActionCue = (text, url) => ACTION_CUE.test(text) || hasSignInCue(text, url);
  function actionLinksAway(links, catalog, organizations, brand) {
    const sites = /* @__PURE__ */ new Set();
    let action = null;
    for (const link of links) {
      const info = inspect(link, catalog);
      if (info.kind !== "checked" || info.unverified) continue;
      const { organization } = info.destination;
      if (organizations.includes(organization) || brand.domains.includes(organization) || brand.signInDomains?.includes(organization) || catalog.identityProviders?.has(organization))
        continue;
      sites.add(organization);
      const text = cleanText(String(link.text ?? ""));
      if (!action && hasActionCue(text, info.url)) action = info.destination;
    }
    return { sites: sites.size, action };
  }
  function offDomainSignIns(links, catalog, senderOrganization) {
    return links.filter((link) => {
      const info = inspect(link, catalog);
      if (info.kind !== "checked" || info.unverified || !hasSignInCue(cleanText(String(link.text ?? "")), info.url))
        return false;
      const organization = info.destination.organization;
      return organization !== senderOrganization && !catalog.identityProviders?.has(organization) && !(catalog.brands ?? []).some(
        ({ domains, signInDomains = [] }) => domains.includes(organization) || signInDomains.includes(organization)
      );
    }).length;
  }

  // src/detection/combinations.js
  var BRAND_CLAIM = /* @__PURE__ */ new Set([
    "sender-brand-mismatch",
    "sender-lookalike",
    "sender-free-mail",
    "content-brand-claim",
    "sender-own-organization",
    "sender-own-address",
    "sender-mixed-script"
  ]);
  var PAYMENT_TYPES = /* @__PURE__ */ new Set(["payment", "gift-cards"]);
  var COMBINATION_CAP = 40;
  function combineFindings({
    findings,
    requests = [],
    offDomainSignIn = 0,
    bankChange: bankChange2 = false,
    imageOnly = false,
    hiddenText = false,
    relayed = false,
    foreignNotice = null,
    brandOpening = null,
    readerNamed = null
  }) {
    const has = (code) => findings.some((finding) => finding.code === code && finding.points > 0);
    const brandClaim = findings.some(({ code, points }) => BRAND_CLAIM.has(code) && points > 0);
    const linkProblem = offDomainSignIn > 0 || findings.some(({ code, points }) => code.startsWith("link-") && code !== "link-forwards" && points > 0);
    const credentials = requests.includes("credentials");
    const combos = [];
    if (credentials && offDomainSignIn > 0) {
      const urgent = has("content-urgency");
      combos.push({
        code: "combo-credential-signin",
        points: urgent ? 40 : 25,
        details: [
          "The message asks for a password or code and has a sign-in link to a site the sender doesn’t own" + (urgent ? ", under time pressure." : ".")
        ]
      });
    }
    if (brandClaim && credentials && linkProblem) {
      combos.push({
        code: "combo-brand-credential-link",
        points: 15,
        details: ["The message claims a known organization, asks for credentials and has a link problem."]
      });
    }
    const external = findings.some(({ code, external: other }) => code === "header-reply-to" && other);
    const firstContact = findings.some(({ code }) => code === "sender-first-contact");
    if ((bankChange2 || requests.some((type) => PAYMENT_TYPES.has(type))) && (external || linkProblem || firstContact)) {
      combos.push({
        code: "combo-payment-context",
        points: 10,
        details: [
          "The message asks for money or a bank-detail change and " + (external ? "replies go to a different organization." : linkProblem ? "has a link problem." : "comes from a sender domain that hasn’t written before.")
        ]
      });
    }
    const threadLookalike = findings.some(
      ({ code, resembles }) => code === "sender-lookalike" && resembles === "earlier-thread-participant"
    );
    if (threadLookalike && (bankChange2 || requests.some((type) => PAYMENT_TYPES.has(type)))) {
      combos.push({
        code: "combo-thread-lookalike-payment",
        points: 25,
        details: [
          "A sender whose domain imitates an earlier participant in this conversation asks for money or a bank-detail change."
        ]
      });
    }
    if (firstContact && brandClaim) {
      combos.push({
        code: "combo-new-sender-brand",
        points: 10,
        details: ["A sender domain that hasn’t written before claims a brand or your organisation."]
      });
    }
    if (has("content-callback") && brandClaim) {
      combos.push({
        code: "combo-callback-identity",
        points: 10,
        details: ["A callback request comes with a brand claim the sender address doesn’t support."]
      });
    }
    const userPage = findings.find(({ code }) => code === "link-user-content");
    if (userPage) {
      const partners = [credentials, brandClaim, userPage.signIn === true].filter(Boolean).length;
      if (partners > 0) {
        combos.push({
          code: "combo-user-content-lure",
          points: partners > 1 ? 25 : 12,
          details: [
            "A link goes to a page anyone can publish, and the message " + [
              credentials && "asks for a password or code",
              brandClaim && "claims an organization it doesn’t send from",
              userPage.signIn === true && "presents that page as a sign-in"
            ].filter(Boolean).join(", ").replace(/, ([^,]*)$/u, " and $1") + "."
          ]
        });
      }
    }
    const ownName = has("sender-own-organization") || has("sender-own-address");
    if (findings.some(({ code }) => code === "content-mailbox-notice") && foreignNotice && (ownName || foreignNotice.namesReader)) {
      combos.push({
        code: "combo-mailbox-notice",
        points: 25,
        details: [
          `A notice about your mailbox comes from ${foreignNotice.from}, outside your organisation, ` + (ownName ? "under your organisation’s name" : "and names your address") + `, and its link goes to ${foreignNotice.to}, a site that is neither the sender’s nor yours.`
        ]
      });
    }
    if (brandOpening && !findings.some(
      ({ code, brand, points }) => code === "link-unrelated-login" && brand === brandOpening.brand && points > 0
    )) {
      combos.push({
        code: "combo-brand-opening-link",
        points: 25,
        details: [
          `The message opens by naming ${brandOpening.brand}, but it comes from ${brandOpening.from}, and a link asking you to act goes to ${brandOpening.to}, a site that is neither the sender’s nor ${brandOpening.brand}’s.`
        ]
      });
    }
    if (readerNamed && !combos.some(({ code }) => code === "combo-mailbox-notice" || code === "combo-brand-opening-link")) {
      combos.push({
        code: "combo-reader-named-link",
        points: 25,
        details: [
          `The message addresses you by your email address, but it comes from ${readerNamed.from}, outside your organisation, and its link goes to ${readerNamed.to}, a site that is neither the sender’s nor yours.`
        ]
      });
    }
    if (relayed && findings.some(({ code }) => code === "sender-relay-platform")) {
      combos.push({
        code: "combo-relayed-request",
        points: 10,
        details: [
          "A genuine service delivered a request for sensitive details, a payment by gift card or new bank details, or a callback, written by one of its users."
        ]
      });
    }
    const scored = findings.some(({ points }) => points > 0);
    if (imageOnly && scored) {
      combos.push({
        code: "combo-image-only",
        points: 10,
        details: [
          "The message is mostly images, which hides its wording from checks, and something else in it is suspicious."
        ]
      });
    }
    if (hiddenText && (brandClaim || requests.length > 0)) {
      combos.push({
        code: "combo-hidden-text",
        points: 10,
        details: ["The message hides part of its text and also claims a brand or asks for something sensitive."]
      });
    }
    return combos;
  }

  // src/detection/deobfuscate.js
  var WORD2 = /[\p{L}\p{M}]+/gu;
  var LATIN2 = /[A-Za-z]/u;
  var FOREIGN_LOOKALIKE = /[\p{Script=Cyrillic}\p{Script=Greek}]/u;
  var SPACED = new RegExp("(?<![\\p{L}\\p{N}])\\p{L}(?: \\p{L}){3,}(?![\\p{L}\\p{N}])", "gu");
  var CONTINUED_LINE = new RegExp("\\n[ \\t]*(?=\\p{Ll})", "gu");
  function foldWord(word) {
    if (!FOREIGN_LOOKALIKE.test(word) || !LATIN2.test(word) && [...word].length > 1) return word;
    return Array.from(word, (character) => {
      const latin = character.charCodeAt(0) > 127 ? CONFUSABLES.get(character) : void 0;
      return latin && LATIN2.test(latin) ? latin : character;
    }).join("");
  }
  function revealWording(text) {
    return text.replace(WORD2, foldWord).replace(SPACED, (run) => run.replaceAll(" ", "")).replace(CONTINUED_LINE, " ");
  }

  // src/detection/content-i18n.js
  var B2 = "(?<![\\p{L}\\p{N}])";
  var E2 = "(?![\\p{L}\\p{N}])";
  var GAP = "(?:[\\p{L}\\p{N}'-]+\\s+){0,3}?";
  var LOOSE = { "ä": "(?:ä|a|ae)", "ö": "(?:ö|o|oe)", "ü": "(?:ü|u|ue)", "ß": "(?:ß|ss)", "ñ": "[ñn]", "ç": "[çc]" };
  var loose = (source) => source.replace(/[äöüßñç]/giu, (c) => LOOSE[c.toLowerCase()]).replace(/[àáâãåèéêëìíîïòóôõùúûčďěňřšťůýž]/giu, (c) => "[" + c.normalize("NFD")[0] + c + "]");
  var compile = (source) => new RegExp(loose(source), "iu");
  var words = (list) => B2 + "(?:" + list.join("|") + ")" + E2;
  var urgencyParts = {
    de: [
      "(?:konto|zugang|zugriff|account|karte)\\s+" + GAP + "(?:gesperrt|deaktiviert|eingeschränkt|eingefroren)",
      "innerhalb von (?:den nächsten |den kommenden )?\\d+\\s*(?:stunden|std|minuten)",
      "binnen \\d+\\s*(?:stunden|minuten)",
      "handeln sie (?:jetzt|sofort|schnell)",
      "jetzt handeln",
      "dringend(?:e|er|es|en)?",
      "umgehend",
      "unverzüglich",
      "letzte (?:mahnung|warnung|erinnerung|benachrichtigung|aufforderung)",
      "sofortige[rsn]? (?:handlung|maßnahme)"
    ],
    fr: [
      "(?:compte|accès|carte)\\s+" + GAP + "(?:suspendu|bloqué|verrouillé|désactivé|limité|restreint)e?s?",
      "(?:dans|sous) (?:les |un délai de )?(?:prochaines? )?\\d+\\s*(?:heures?|h|minutes?)(?! de (?:livraison|route))",
      "agissez (?:maintenant|immédiatement|vite)",
      "urgente?s?",
      "immédiatement",
      "sans délai",
      "action immédiate requise",
      "dernier (?:avertissement|rappel|avis)",
      "avis final"
    ],
    es: [
      "(?:cuenta|acceso|tarjeta)\\s+" + GAP + "(?:suspendid|bloquead|desactivad|limitad|restringid|congelad)[oa]s?",
      "dentro de(?: las próximas)? \\d+\\s*(?:horas|minutos)",
      "en las próximas \\d+\\s*(?:horas|minutos)",
      "en un plazo de \\d+\\s*horas",
      "actúe (?:ahora|de inmediato)",
      "actúa (?:ahora|de inmediato)",
      "actua ahora",
      "urgente(?:mente)?",
      "inmediatamente",
      "de inmediato",
      "sin demora",
      "acción inmediata requerida",
      "último (?:aviso|recordatorio|advertencia)",
      "aviso final"
    ],
    pt: [
      "(?:conta|acesso|cartão)\\s+" + GAP + "(?:suspens|bloquead|desativad|desactivad|limitad|restringid)[oa]s?",
      "dentro de \\d+\\s*(?:horas|minutos)",
      "em até \\d+\\s*(?:horas|minutos)",
      "nas próximas \\d+\\s*(?:horas|minutos)",
      "aja (?:agora|imediatamente|já)",
      "urgente(?:mente)?",
      "imediatamente",
      "de imediato",
      "ação imediata",
      "último aviso",
      "aviso final"
    ],
    it: [
      "(?:account|conto|accesso|carta)\\s+" + GAP + "(?:sospes|bloccat|limitat|disattivat|congelat)[oa]",
      "entro \\d+\\s*(?:ore|minuti)",
      "entro le prossime \\d+\\s*(?:ore|minuti)",
      "(?:agisci|agisca|agire) (?:ora|subito|immediatamente)",
      "urgente(?:mente)?",
      "immediatamente",
      "senza ritardo",
      "azione immediata",
      "ultimo (?:avviso|avvertimento|sollecito)"
    ],
    cs: [
      "(?:účet|účtu|přístup|karta|karty)\\s+" + GAP + "(?:zablokován|pozastaven|deaktivován|omezen|zmrazen)[aoy]?",
      "(?:do|během|za|v průběhu) \\d+\\s*(?:hodin[ay]?|minut[ay]?)",
      "okamžitě",
      "naléhav(?:é|ý|á|ě|ou)",
      "ihned",
      "poslední (?:upozornění|varování|výzv[au]|připomínk[au])",
      "jednejte (?:ihned|okamžitě|hned|nyní)"
    ]
  };
  var urgencyI18n = compile(words(Object.values(urgencyParts).flat()));
  var requestLanguages = [
    {
      // German; the "um/bitte/Sie müssen ... <infinitive>" variant below handles the verb-final order.
      lead: ["bitte", "wir bitten sie,?", "sie müssen", "müssen sie", "sie sollten"],
      object: ["sie", "ihr\\p{L}{0,2}", "uns", "mir", "die", "den", "das", "dem", "der"],
      opt: ["bitte", "sie"],
      verbs: [
        "bestätigen",
        "verifizieren",
        "überprüfen",
        "aktualisieren",
        "senden",
        "schicken",
        "übermitteln",
        "geben",
        "teilen",
        "überweisen",
        "bezahlen",
        "zahlen",
        "kaufen",
        "mitteilen",
        "angeben",
        "bereitstellen",
        "antworten",
        "erneuern",
        "melden"
      ]
    },
    {
      lead: [
        "veuillez(?: bien)?",
        "merci de",
        "s'il vous plaît",
        "svp",
        "vous (?:devez|devrez|êtes tenu de)",
        "nous vous demandons de",
        "cliquez (?:ici|ci-dessous|sur le lien|sur le bouton) pour",
        "afin de"
      ],
      object: ["votre", "vos", "le", "la", "les", "nous", "moi", "ton", "ta", "tes", "un", "une", "des"],
      opt: ["veuillez(?: bien)?", "s'il vous plaît"],
      verbs: [
        "confirm(?:er|ez)",
        "vérifi(?:er|ez)",
        "(?:mettre|mettez) à jour",
        "actualis(?:er|ez)",
        "envoy(?:er|ez)",
        "saisi(?:r|ssez)",
        "entr(?:er|ez)",
        "fourni(?:r|ssez)",
        "communiqu(?:er|ez)",
        "pay(?:er|ez)",
        "régl(?:er|ez)",
        "transfér(?:er|ez)",
        "ach(?:eter|etez)",
        "vir(?:er|ez)",
        "partag(?:er|ez)",
        "renvoy(?:er|ez)",
        "répond(?:re|ez)"
      ]
    },
    {
      lead: [
        "por favor,?",
        "(?:usted )?(?:debe|tiene que|necesita)",
        "(?:haga|haz) clic (?:aquí|abajo|en el enlace|en el botón) para",
        "necesitamos que",
        "le pedimos que",
        "con el fin de",
        "a fin de",
        "para"
      ],
      object: ["su", "sus", "tu", "tus", "el", "la", "los", "las", "nos", "me", "un", "una"],
      opt: ["por favor,?", "(?:usted )?(?:debe|tiene que)"],
      verbs: [
        "confirm(?:ar|e|a)",
        "verific(?:ar|a|que)",
        "actualiz(?:ar|a)",
        "actualice",
        "enviar|envía|envíe",
        "ingres(?:ar|a|e)",
        "introduc(?:ir|e|a)",
        "proporcion(?:ar|a|e)",
        "pag(?:ar|a|ue)",
        "transfi(?:erir|era|ere)",
        "compr(?:ar|a|e)",
        "comparti(?:r|a)",
        "respond(?:er|a|e)",
        "facilit(?:ar|a|e)"
      ]
    },
    {
      lead: [
        "por favor,?",
        "(?:você|vocês) (?:deve|precisa|devem|precisam)",
        "(?:clique|clica) (?:aqui|abaixo|no link|no botão) para",
        "precisamos que",
        "pedimos que",
        "a fim de",
        "para"
      ],
      object: ["seu", "sua", "seus", "suas", "o", "a", "os", "as", "nos", "me", "um", "uma"],
      opt: ["por favor,?", "(?:você )?(?:deve|precisa)"],
      verbs: [
        "confirm(?:ar|e|a)",
        "verific(?:ar|a|que)",
        "atualiz(?:ar|a|e)",
        "actualiz(?:ar|a)",
        "actualice",
        "envi(?:ar|a|e)",
        "inform(?:ar|a|e)",
        "insir(?:a|ir|as)",
        "digit(?:ar|e|a)",
        "pag(?:ar|a|ue)",
        "transfir(?:ir|a|as)",
        "compr(?:ar|a|e)",
        "fornec(?:er|a|e)",
        "compartilh(?:ar|e|a)",
        "respond(?:er|a|e)"
      ]
    },
    {
      lead: [
        "per favore,?",
        "si prega di",
        "la preghiamo di",
        "ti preghiamo di",
        "(?:deve|devi|dovete)",
        "(?:clicca|clicchi|clicchi) qui per",
        "abbiamo bisogno che",
        "al fine di"
      ],
      object: [
        "il",
        "la",
        "lo",
        "i",
        "le",
        "gli",
        "tuo",
        "tua",
        "tuoi",
        "tue",
        "suo",
        "sua",
        "vostro",
        "vostra",
        "ci",
        "mi",
        "un",
        "una"
      ],
      opt: ["per favore,?", "(?:deve|devi)"],
      verbs: [
        "conferm(?:are|a|i)",
        "verific(?:are|a|hi)",
        "aggiorn(?:are|a|i)",
        "invi(?:are|a|i)",
        "inserir(?:e)|inserisc(?:a|i)",
        "fornir(?:e)|fornisc(?:a|i)",
        "pag(?:are|a|hi)",
        "trasfer(?:ire|isci|isca)",
        "acquist(?:are|a|i)",
        "comunic(?:are|a|hi)",
        "condivid(?:ere|i|a)",
        "rispond(?:ere|i|a)"
      ]
    },
    {
      // Czech: imperatives (potvrďte) and infinitives after "musíte / je nutné" (potvrdit).
      lead: [
        "prosím,?",
        "prosíme,?",
        "klikněte (?:zde|níže|na odkaz|na tlačítko) a",
        "musíte",
        "je nutné",
        "je třeba",
        "abyste"
      ],
      opt: ["prosím,?", "prosíme,?", "musíte"],
      verbs: [
        "potvrď(?:te)?|potvrdit",
        "ověř(?:te)?|ověřit",
        "zadejte|zadat",
        "aktualizujte|aktualizovat",
        "pošlete|poslat",
        "zašlete|zaslat",
        "zaplaťte|zaplatit",
        "uhraďte|uhradit",
        "převeďte|převést",
        "kupte|koupit",
        "vyplňte|vyplnit",
        "sdělte|sdělit"
      ]
    }
  ];
  var germanFinal = compile(
    B2 + "(?:sie müssen|müssen sie|bitte|um)\\s+(?:[\\p{L}\\p{N}'-]+\\s+){0,6}?(?:zu\\s+)?(" + [
      "bestätigen",
      "verifizieren",
      "überprüfen",
      "aktualisieren",
      "senden",
      "schicken",
      "übermitteln",
      "eingeben",
      "angeben",
      "überweisen",
      "bezahlen",
      "zahlen",
      "kaufen",
      "mitteilen",
      "bereitstellen",
      "erneuern"
    ].join("|") + ")" + E2
  );
  var requestI18n = [
    ...requestLanguages.map(({ lead, opt, verbs, object }) => ({
      pattern: compile(
        "(?:^|" + B2 + "(?:" + lead.join("|") + ")\\s+)(?:(?:" + opt.join("|") + ")\\s+)?(" + verbs.join("|") + ")" + E2
      ),
      object: object && compile("^\\s+(?:(?:" + object.join("|") + ")" + E2 + "|l'|[\\d$€£])")
    })),
    { pattern: germanFinal, object: null }
  ];
  var negationI18n = compile(
    words([
      "nie",
      "niemals",
      "nicht",
      "kein\\p{L}*",
      "jamais",
      "ne",
      "n'",
      "pas",
      "nunca",
      "jamás",
      "no",
      "não",
      "nao",
      "non",
      "mai",
      "nem",
      "nikdy",
      "nikomu",
      "nebudeme",
      "ne(?:žádáme|žádejte|sdělujte|zadávejte|zasílejte|posílejte|poskytujte|odpovídejte|potvrzujte|klikejte)"
    ])
  );
  var connectorI18n = new RegExp(
    B2 + "(?:und|oder|um|damit|sonst|et|ou|pour|afin|sinon|y|o|para|e|per|affinché|altrimenti|aby|jinak|nebo|a)" + E2,
    "iu"
  );
  var clauseBreakI18n = new RegExp(
    "[,;]|" + B2 + "(?:aber|jedoch|mais|cependant|pero|sin embargo|mas|porém|ma|però|ale|však|avšak)" + E2,
    "iu"
  );
  var targetsI18n = {
    credentials: compile(
      words([
        "passw(?:ort|örter)",
        "kennwort",
        "zugangsdaten",
        "anmeldedaten",
        "login-daten",
        "zugangscode",
        "geheimzahl",
        "(?:einmal|sicherheits|bestätigungs|verifizierungs|verifikations|sms-)(?:code|kennwort)",
        "mot de passe",
        "mots de passe",
        "identifiants(?: de connexion)?",
        "code (?:de (?:vérification|sécurité|confirmation)|secret|pin|à usage unique)",
        "contraseñas?",
        "claves? (?:de acceso|secreta|de seguridad)",
        "credenciales",
        "código (?:de (?:verificación|seguridad|confirmación)|pin|único)",
        "senhas?",
        "palavra-passe",
        "credenciais",
        "código (?:de (?:verificação|segurança|confirmação)|pin)",
        "token",
        "credenziali",
        "codice (?:di (?:verifica|sicurezza|conferma)|otp|pin|monouso)",
        "hesl(?:o|a|u|em)",
        "přihlašovací (?:údaje|údajů|jméno)",
        "(?:ověřovací|bezpečnostní|jednorázový|potvrzovací) kód(?:y|u)?"
      ])
    ),
    payment: compile(
      words([
        "zahlung(?:en)?",
        "überweisung",
        "rechnung(?:en)?",
        "betrag",
        "geld",
        "gebühr(?:en)?",
        "offene[rn]? betrag",
        "mahngebühr(?:en)?",
        "paiements?",
        "virements?",
        "factures?",
        "argent",
        "fonds",
        "solde impayé",
        "montant",
        "pagos?",
        "transferencias?",
        "facturas?",
        "dinero",
        "fondos",
        "saldo pendiente",
        "importe",
        "pagamentos?",
        "transferência",
        "faturas?",
        "dinheiro",
        "fundos",
        "saldo em atraso",
        "boleto",
        "pix",
        "bonifico",
        "fattur[ae]",
        "denaro",
        "soldi",
        "fondi",
        "saldo scaduto",
        "importo",
        "platb(?:a|u|y|ou)",
        "faktur(?:a|u|y|ou)",
        "převod(?:u)?",
        "peníze",
        "částk[au]"
      ])
    ),
    "gift-cards": compile(
      words([
        "geschenkkarten?",
        "geschenkgutscheine?",
        "gutscheinkarten?",
        "gutscheincodes?",
        "cartes? cadeaux?",
        "cartes? prépayées?",
        "tarjetas? (?:de )?regalo",
        "cartões? (?:de )?presente",
        "vales?-presente",
        "cart[ae] regalo",
        "buoni regalo",
        "buono regalo",
        "gift cards?",
        "dárkov(?:é|ých|ou) (?:karty|karet|kartu)",
        "dárkov(?:é|ých|ý) (?:poukazy|poukazů|poukaz)",
        "dárkové kód(?:y|ů)?"
      ])
    ),
    "personal-data": compile(
      words([
        "persönliche[nr]? (?:daten|informationen|angaben)",
        "ihre daten",
        "bankdaten",
        "kontodaten",
        "kontoinformationen",
        "bankverbindung",
        "kontonummer",
        "iban",
        "kreditkarten(?:nummer|daten|informationen)",
        "kartennummer",
        "geburtsdatum",
        "sozialversicherungsnummer",
        "personalausweis",
        "données (?:personnelles|bancaires)",
        "informations (?:personnelles|bancaires)",
        "coordonnées bancaires",
        "numéro de carte",
        "carte (?:bancaire|de crédit)",
        "date de naissance",
        "numéro de sécurité sociale",
        "rib",
        "vos (?:données|informations)",
        "datos (?:personales|bancarios)",
        "información personal",
        "datos de la tarjeta",
        "número de tarjeta",
        "tarjeta de crédito",
        "fecha de nacimiento",
        "cuenta bancaria",
        "número de cuenta",
        "dni",
        "sus datos",
        "dados (?:pessoais|bancários)",
        "informações pessoais",
        "número do cartão",
        "cartão de crédito",
        "data de nascimento",
        "conta bancária",
        "cpf",
        "seus dados",
        "dati (?:personali|bancari)",
        "informazioni personali",
        "coordinate bancarie",
        "numero della carta",
        "carta di credito",
        "data di nascita",
        "codice fiscale",
        "conto corrente",
        "(?:i tuoi|i suoi|i vostri) dati",
        "osobní (?:údaje|údajů|informace)",
        "rodné číslo",
        "číslo účtu",
        "bankovní (?:údaje|údajů|spojení)",
        "číslo (?:platební )?karty",
        "datum narození",
        "vaše údaje"
      ])
    )
  };
  var bankChangeI18n = compile(
    words([
      "(?:neue[nr]?|geänderte[nr]?|andere[nr]?) (?:bankverbindung|bankdaten|kontoverbindung|kontodaten|iban)",
      "(?:änder(?:n|e)|aktualisier(?:en|e)) (?:sie )?(?:unsere |ihre |die |meine )?(?:bankverbindung|bankdaten|kontoverbindung)",
      "bankverbindung (?:hat sich )?geändert",
      "nouvel(?:les?)? (?:coordonnées bancaires|rib|iban|compte bancaire)|nouveau (?:rib|compte bancaire)",
      "(?:changer|modifier|changez|modifiez|mettre à jour|mettez à jour) (?:nos|vos|les|mes|notre|votre) (?:coordonnées bancaires|rib|compte bancaire)",
      "nuev[oa]s? (?:datos bancarios|cuenta bancaria|iban|cuenta)",
      "(?:cambiar|cambie|actualizar|actualice) (?:nuestros|sus|los|mis|la|su|nuestra) (?:datos bancarios|cuenta bancaria)",
      "nov[oa]s? (?:dados bancários|conta bancária|conta)",
      "(?:alterar|altere|atualizar|atualize|mudar|mude) (?:os|nossos|seus|meus|a|nossa|sua) (?:dados bancários|conta bancária)",
      "nuov[oi] (?:coordinate bancarie|iban|conto|dati bancari)|nuove coordinate bancarie",
      "(?:cambiare|cambia|cambi|modificare|modifica|aggiornare|aggiorna|aggiorni) (?:le|i|nostre|vostre|mie|sue) (?:nostre |vostre |mie |sue )?(?:coordinate bancarie|dati bancari)",
      "(?:nov(?:é|ý|á)|změněn(?:é|ý|á)) (?:číslo účtu|bankovní (?:údaje|spojení)|bankovní účet)",
      "změnili jsme (?:banku|bankovní spojení|číslo účtu|bankovní účet)"
    ])
  );
  var greetingI18n = compile(
    "^(?:(?:hallo|hola|olá|ciao|bonjour|dobrý den)\\s+)?(?:" + [
      "sehr geehrte[rs]? (?:kunde|kundin|nutzer|benutzer|damen und herren)",
      "liebe[rs]? (?:kunde|kundin|nutzer|mitglied)",
      "cher(?:e)? (?:client|cliente|utilisateur|utilisatrice|membre)",
      "chère (?:cliente|utilisatrice)",
      "cher\\(e\\) client\\(e\\)",
      "estimad[oa] (?:cliente|usuario|usuaria)",
      "querid[oa] (?:cliente|usuario)",
      "prezad[oa] (?:cliente|usuário|usuária)",
      "car[oa] (?:cliente|usuário)",
      "gentile (?:cliente|utente)",
      "egregio cliente",
      "spettabile cliente",
      "caro (?:cliente|utente)",
      "vážen(?:ý|á) (?:zákazníku|zákaznice|kliente|klientko|uživateli|uživatelko)",
      "milý zákazníku"
    ].join("|") + ")" + E2
  );

  // src/detection/content.js
  var urgency = /\b(?:act (?:now|within \d+\s*(?:hours?|minutes?|days?))|immediate action required|(?:account|access) (?:will be |has been |is )?suspended|final (?:notice|warning)|within (?:the next )?\d+\s*(?:hours?|minutes?) or|asap|as soon as possible|urgent(?:ly)?|immediately|right away|(?:by|before) (?:the )?end of (?:the )?day|(?:by|before) today)\b/iu;
  var request = /(?:^|\b(?:please|kindly|click (?:on )?(?:here|below|the (?:link|button)(?: below)?) (?:to|and)|open (?:the |this |your )?(?:document|file|attachment|link|form) (?:to|and)|you (?:must|need to|have to|are required to)|failure to|in order to|(?:sign|log) in (?:to|and)|(?:i|we) (?:need|want) you to|i['’]d like you to|could you|can you|we ask you to|to (?:keep|avoid|maintain|restore|prevent|secure|regain|protect|unlock|reactivate|retain)\b[^,.;:!?]{0,60},)\s+)(?:(?:please|kindly|you must|you need to|need you to|could you|can you|we (?:ask|need) you to|i (?:need|want) you to|i['’]d like you to)\s+)?(send|share|provide|confirm|enter|submit|re-?enter|reply with|text|email|buy|purchase|make|pay|transfer|wire|update|verify)\b/iu;
  var bareObject = /^\s+(?:(?:your|the|my|our|us|me|a|an|this|these|those|it|them|all|any|payment|invoice|gift|funds|money|password|credentials|account|bank|login|details|now|immediately)\b|[\d$€£])/iu;
  var barePin = /\bPIN\b/u;
  var sensitiveTargets = [
    [
      "credentials",
      "credentials or a verification code",
      /\b(?:passwords?|passcodes?|login credentials|one[- ]time (?:password|code)|verification code|security code|pin (?:code|number)|your pin)\b/iu
    ],
    [
      "payment",
      "a payment",
      /\b(?:payments?|money|funds|invoice|bank transfer|wire transfer|overdue balance|pay now)\b/iu
    ],
    ["gift-cards", "gift cards", /\bgift ?cards?\b/iu],
    [
      "personal-data",
      "personal information",
      /\b(?:social security number|national id|personal (?:information|data|details)|bank (?:details|account)|credit card (?:number|details)|date of birth)\b/iu
    ]
  ];
  var bankChange = /\b(?:(?:new|changed?|updated?|different) bank (?:details|account)|(?:chang|updat)(?:e|ing) (?:our |your |the |my )?bank (?:details|account)|changed banks?|bank (?:account )?details (?:have|has) (?:been )?(?:changed|updated)|(?:to|into) (?:the|our) new (?:bank )?account)\b/iu;
  var chargeAmount = /(?:[$€£]\s?\d{1,3}(?:[,.\s]?\d{3}){0,3}(?:[.,]\d{2})?|\b\d{1,3}(?:[,.\s]?\d{3}){0,3}(?:[.,]\d{2})?\s?(?:usd|eur|gbp|dollars|euros?|kč|czk)\b|\b(?:usd|eur|gbp|czk)\s?\d{1,3}(?:[,.\s]?\d{3}){0,3}(?:[.,]\d{2})?)/iu;
  var chargeClaim = /\b(?:renew(?:ed|al|s)?|auto-?renew(?:s|ed|al)?|charged?|debited|billed|deducted|subscription|membership|order|invoice|purchase|transaction)\b/iu;
  var disputeReason = /\b(?:cancel(?:l?ed|l?ing|lation)?|dispute|refund(?:ed)?|not authori[sz]ed?|unauthori[sz]ed|did ?n[o']t (?:authori[sz]e|make|order|request|recogni[sz]e)|not you|wasn'?t you|stop (?:the|this) (?:payment|charge|renewal))\b/iu;
  var callbackBoilerplate = /\bunauthori[sz]ed\s+(?:use|access|review|reproduction|distribution|disclosure|copying)\b[^.!?]{0,80}?\b(?:is|are)\s+(?:strictly\s+)?prohibited\b|\b(?:to|wish to|want to)\s+cancel\s+(?:(?:your|a|the)\s+)?subscription\s+to\s+(?:this|our|the)\s+(?:newsletter|list|mailing list|e-?mail list)\b/giu;
  var phoneInstruction = /\b(?:call|phone|dial|ring|contact)\b[^.!?\n\d+]{0,30}\+?\(?\d[\d\s().-]{6,18}\d/iu;
  var MAIL_NOUN = "(?:e-?mails?|messages|mails)";
  var mailboxNotices = [
    [
      "The message says your password is expiring or offers to keep the current one.",
      [
        "(?:keep|continue|retain|maintain)(?: (?:using|with|to use))? (?:(?:the|your|my) )?(?:(?:e-?mail|mailbox|account) ){0,2}(?:same|current|existing|old|present)(?: (?:e-?mail|account|mailbox|login|sign-?in|secure)){0,2} (?:passwo[rг]d|passcode|login|credentials|token)",
        "(?:passwo[rг]d|credentials)\\b[^!?\\n]{0,60}?\\b(?:has expired|expir(?:e|es|ed|ing|ation))"
      ]
    ],
    [
      "The message says mail for you is held, pending or not arriving.",
      [
        `(?:incoming |new |inbound )?(?:pending|held|undelivered|undeliverable|failed|stuck|suspended|blocked|rejected|queued) (?:\\(?\\d{1,4}\\)? )?(?:incoming |new |inbound |important )?${MAIL_NOUN}`,
        `(?:incoming |pending )?${MAIL_NOUN} (?:are |were |have been |has been |will be )?(?:placed |put |kept )?(?:on hold|held|stuck)`,
        `holding (?:your )?(?:incoming )?${MAIL_NOUN}`,
        `retrieve (?:your |the |all )?(?:\\(?\\d{1,4}\\)? )?(?:pending |stuck |held )?${MAIL_NOUN}`,
        "(?:fail(?:ed|ing)|unable) to (?:reach|be delivered to|deliver to|get to) your (?:inbox|mailbox)",
        "pending (?:for )?delivery",
        "(?:e-?mail|message|mail) delivery (?:has )?(?:failed|failure)",
        `${MAIL_NOUN} (?:will not|won't|cannot|can't|could not) be delivered`,
        "(?:prevented|blocked|stopped|suspended) (?:the )?delivery of",
        `${MAIL_NOUN} (?:held |placed |put |are )?(?:in |into )?quarantined?`
      ]
    ],
    [
      "The message says your mailbox storage is full.",
      [
        "(?:mailbox|inbox|mail ?box|e-?mail|storage)(?: storage| quota)? (?:is |has )?(?:almost |nearly |now |\\d{1,3}(?:\\.\\d)? ?% )?full",
        "(?:storage|mailbox|e-?mail|inbox) (?:quota|limit|capacity)(?: usage)? (?:has been |was |is )?(?:exceeded|reached)",
        "exceeded (?:its|your|the) (?:allocated |allowed )?(?:storage|mailbox|e-?mail|inbox|quota)(?: storage| quota)? (?:limit|quota|capacity)",
        "reached (?:your |its |the )?(?:e-?mail |mailbox |inbox )?(?:storage|quota|mailbox)(?: bandwidth)? (?:limit|quota|capacity)",
        "used up (?:all )?(?:your |the )?storage",
        "(?:increase|upgrade|expand) (?:your )?(?:e-?mail |mailbox |inbox )?(?:account )?(?:memory )?storage"
      ]
    ],
    [
      "The message says your mailbox must be confirmed again or will be closed.",
      [
        "re-?(?:validat|verif|confirm|activat|authenticat)[a-z]{0,6} (?:your |the )?(?:e-?mail|mailbox|account|webmail)",
        "(?:de-?activat|terminat|suspen|disabl|clos)[a-z]{0,6} (?:of )?(?:your |the )?(?:e-?mail|mailbox|webmail|mail ?box)(?: account| address)?\\b",
        "(?:e-?mail|mailbox|webmail)(?: account)? (?:will be|has been|is being) (?:de-?activated|closed|suspended|disabled|terminated|deleted|restricted|blocked)",
        "cancel (?:the )?de-?activation",
        "(?:mailbox|webmail|mail ?box) (?:update|upgrade|verification|validation|deactivation|termination|suspension|maintenance|migration|abuse)",
        "(?:update|upgrade|validate|re-?activate|restore) (?:your )?(?:mailbox|webmail|mail ?box)",
        "upgrade (?:your )?e-?mail",
        "(?:verify|validate|confirm) (?:your )?(?:mail|mailbox|webmail) account",
        "(?:los(?:e|ing)|continue using|keep using) (?:access to )?your (?:mailbox|webmail|mail ?box|e-?mail account)",
        "(?:login|sign-?in|mailbox|e-?mail|webmail) (?:interruption|termination|deactivation|closure|suspension|disconnection)"
      ]
    ]
  ].map(([detail, parts]) => [detail, new RegExp("\\b(?:" + parts.join("|") + ")\\b", "iu")]);
  var targetPatterns = new Map(sensitiveTargets.map(([type, , pattern]) => [type, [pattern, targetsI18n[type]]]));
  var requestTypes = new Set(sensitiveTargets.map(([type]) => type));
  function clauseStartOf(before) {
    return Math.max(
      before.lastIndexOf(","),
      before.lastIndexOf(";"),
      ...[" but ", " however ", " though "].map((word) => {
        const at = before.toLowerCase().lastIndexOf(word);
        return at < 0 ? -1 : at + word.length - 1;
      })
    );
  }
  function bareStart(sentence, match, objectPattern) {
    return match.index === 0 && match[0] === match[1] && !objectPattern.test(sentence.slice(match[0].length));
  }
  function isRequest(sentence) {
    const match = request.exec(sentence);
    if (match && !bareStart(sentence, match, bareObject)) {
      const before = sentence.slice(0, match.index + match[0].length - match[1].length);
      if (!/\b(?:never|do not|don't|dont)\b/iu.test(before.slice(clauseStartOf(before) + 1))) return true;
    }
    return requestI18n.some(({ pattern, object }) => {
      const found = pattern.exec(sentence);
      if (!found || object && bareStart(sentence, found, object)) return false;
      const verbStart = found.index + found[0].length - found[1].length;
      const before = sentence.slice(0, verbStart);
      let clauseStart = 0;
      for (const separator of before.matchAll(new RegExp(clauseBreakI18n.source, "giu")))
        clauseStart = separator.index + separator[0].length;
      const after = sentence.slice(verbStart);
      const connector = after.slice(found[1].length).search(connectorI18n);
      const ends = [after.search(clauseBreakI18n), connector < 0 ? -1 : connector + found[1].length].filter(
        (index) => index >= 0
      );
      const clauseEnd = ends.length ? Math.min(...ends) : -1;
      return !negationI18n.test(before.slice(clauseStart) + (clauseEnd < 0 ? after : after.slice(0, clauseEnd)));
    });
  }
  var LEAD_IN_NEGATION = /\b(?:never|not|don't|dont|no)\b/iu;
  var INSTRUCTION_LEAD_IN = /^\s*(?:to|if|when|once|after|before)\b/iu;
  function afterLeadIn(sentence) {
    const clauses = sentence.split(",", 12);
    if (clauses.length < 2 || INSTRUCTION_LEAD_IN.test(clauses[0])) return false;
    for (let index = 1; index < clauses.length; index++) {
      if (LEAD_IN_NEGATION.test(clauses[index - 1])) return false;
      if (isRequest(clauses[index].trim())) return true;
    }
    return false;
  }
  var TEAM_I18N = "(?:(?:das|der|die|den|l'|le|la|el|o|a|il|lo) ?)?(?:sicherheitsteam|support-?team|kundenservice|kundendienst|equipe(?: de securite| support| du support| de seguranca| de suporte)?|service client|equipo(?: de seguridad| de soporte)?|servicio al cliente|atendimento|team(?: di sicurezza| assistenza)?|servizio clienti|tym(?: podpory| zabezpeceni)?|zakaznicka podpora) (?:von|de|del|da|do|di|spolecnosti) ";
  var CLAIM_I18N = "(?<![\\p{L}\\p{N}])(?:(?:wir sind|hier ist|nous sommes|somos|siamo|jsme) (?:" + TEAM_I18N + ")?|(?:im namen von|im auftrag von|au nom de|de la part de|en nombre de|de parte de|em nome d[aoe]|da parte d[aoe]|per conto di|a nome di|jmenem) (?:spolecnosti )?)";
  function followingCapitalized(original, claim) {
    const match = claim.exec(original);
    if (!match) return null;
    const words2 = [];
    for (const word of original.slice(match.index + match[0].length).trim().split(/\s+/u).slice(0, 4)) {
      const bare = word.replace(/[^\p{L}\p{N}]+$/u, "");
      if (!new RegExp("^\\p{Lu}", "u").test(bare)) break;
      words2.push(bare);
      if (bare !== word) break;
    }
    return words2;
  }
  var escapeAlias = (alias) => alias.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&");
  var claimSource = (aliases) => "\\b(?:we are|we're|this is|(?:you are|you're) (?:hearing|receiving this) from|on behalf of) (?:the )?" + aliases + "\\b|\\b" + aliases + "'s (?:billing|security|support|account) team\\b|" + CLAIM_I18N + aliases + "(?![\\p{L}\\p{N}])";
  var anyClaim = /* @__PURE__ */ new WeakMap();
  function mayClaim(text, brands) {
    if (!anyClaim.has(brands)) {
      const aliases = [...new Set(brands.flatMap((brand) => brand.aliases))].sort((a, b) => b.length - a.length).map(escapeAlias);
      anyClaim.set(brands, aliases.length ? new RegExp(claimSource("(?:" + aliases.join("|") + ")"), "iu") : null);
    }
    return anyClaim.get(brands)?.test(text) === true;
  }
  function claimedInBody(text, brands, original, label, refuseExemption) {
    if (!mayClaim(text, brands)) return null;
    for (const brand of brands) {
      for (const alias of brand.aliases) {
        const claim = new RegExp(claimSource(escapeAlias(alias)), "iu");
        if (!claim.test(text)) continue;
        const following = followingCapitalized(original, new RegExp(claim.source, "iu"));
        if (following && nameClaimExempt(following, label, alias) && !refuseExemption(brand)) continue;
        return brand;
      }
    }
    return null;
  }
  function checkContent(text, domain, senderBrand, brands, { refuseExemption = () => false, freeMail } = {}) {
    if (typeof text !== "string") return { findings: [], bodyBrand: null, requests: [], bankChange: false };
    const normalized = revealWording(cleanText(text).replaceAll("’", "'")).trim();
    const findings = [];
    if (urgency.test(normalized) || urgencyI18n.test(normalized)) {
      findings.push({
        code: "content-urgency",
        points: 8,
        details: ["The message uses urgent or threatening language."]
      });
    }
    const sentences = normalized.split(/[.!?;\n]+/u).map((sentence) => sentence.trim().replace(/^[^\p{L}\p{N}]+/u, ""));
    const requests = sentences.filter((sentence) => isRequest(sentence) || afterLeadIn(sentence));
    const sensitive = sensitiveTargets.filter(
      ([type, , pattern]) => requests.some(
        (sentence) => pattern.test(sentence) || targetPatterns.get(type)[1].test(sentence) || type === "credentials" && barePin.test(sentence)
      )
    );
    let bankChangeAsked = false;
    if (sensitive.length) {
      bankChangeAsked = (sensitive.some(([type]) => type === "payment") ? sentences : requests).some(
        (sentence) => bankChange.test(sentence) || bankChangeI18n.test(sentence)
      );
      const strong = bankChangeAsked || sensitive.some(([type]) => type === "gift-cards");
      const paymentOnly = !strong && sensitive.every(([type]) => type === "payment");
      const details = sensitive.map(([, target]) => "The message asks for " + target + ".");
      if (bankChangeAsked) details.push("The message asks you to change bank details.");
      findings.push({
        code: "content-sensitive-request",
        points: strong ? 30 : paymentOnly ? 12 : 20,
        details,
        requests: sensitive.map(([type]) => type),
        bankChange: bankChangeAsked
      });
    }
    if (phoneInstruction.test(normalized) && chargeAmount.test(normalized) && chargeClaim.test(normalized) && disputeReason.test(normalized.replace(callbackBoilerplate, " "))) {
      findings.push({
        code: "content-callback",
        points: 25,
        details: [
          "The message claims a charge or renewal and asks you to phone a number in the message to cancel or dispute it."
        ]
      });
    }
    if (/^(?:dear|hello|hi)\s+(?:customer|user|member|account holder|valued customer)\b/iu.test(normalized) || greetingI18n.test(normalized)) {
      findings.push({ code: "content-greeting", points: 3, details: ["The message opens with a generic greeting."] });
    }
    const mailboxDetails = mailboxNotices.filter(([, pattern]) => pattern.test(normalized)).map(([detail]) => detail);
    if (mailboxDetails.length) {
      findings.push({ code: "content-mailbox-notice", points: 0, details: mailboxDetails });
    }
    const bodyBrand = claimedInBody(
      foldConfusables(text).replaceAll("’", "'"),
      brands,
      normalized,
      domain?.domainWithoutSuffix,
      refuseExemption
    );
    if (bodyBrand && domain && !brandOwns(bodyBrand, domain, freeMail)) {
      findings.push({
        code: "content-brand-claim",
        points: bodyBrand === senderBrand ? 0 : 12,
        details: [
          "The message text claims to represent " + bodyBrand.name + ", but the sender uses " + domain.host + "."
        ],
        brand: bodyBrand.name
      });
    }
    return { findings, bodyBrand, requests: sensitive.map(([type]) => type), bankChange: bankChangeAsked };
  }

  // src/detection/trust.js
  function normalizeTrustedEntry(value) {
    if (typeof value !== "string") return null;
    const entry = value.trim();
    if (entry.includes("@")) {
      const local = entry.slice(0, entry.lastIndexOf("@"));
      if (!/^[\p{L}\p{N}!#$%&'*+/=?^_\x60{|}~-]+(?:\.[\p{L}\p{N}!#$%&'*+/=?^_\x60{|}~-]+)*$/u.test(local)) return null;
      const domain = senderDomain(entry);
      return domain?.domain && !domain.isIp ? local + "@" + domain.host : null;
    }
    if (!/^[\p{L}\p{N}\p{M}.-]+$/u.test(entry)) return null;
    try {
      const domain = describeHostname(new URL("https://" + entry).hostname);
      return domain.domain && !domain.isIp ? domain.host : null;
    } catch {
      return null;
    }
  }
  var protectedFindings = /* @__PURE__ */ new Set([
    "link-domain-mismatch",
    "link-own-domain-mismatch",
    "link-unrelated-login",
    "link-lookalike",
    "link-mixed-script",
    "link-file-download",
    "link-file-disguised",
    "content-sensitive-request",
    "content-brand-claim",
    "content-callback",
    "content-mixed-script"
  ]);
  function trustedEntry({ sender, domain, allowlist }) {
    if (!domain || !Array.isArray(allowlist)) return null;
    const mailbox2 = normalizeTrustedEntry(sender?.address);
    const entries = Array.from(new Set(allowlist.map(normalizeTrustedEntry).filter(Boolean)));
    return entries.find((item) => item === mailbox2) ?? entries.find((item) => !item.includes("@") && (item === domain.host || domain.host.endsWith("." + item))) ?? null;
  }
  function evaluateTrust({
    sender,
    domain,
    allowlist,
    complete,
    localFindings,
    weakLinkPoints: weakLinkPoints2,
    protectedEvidence
  }) {
    const entry = trustedEntry({ sender, domain, allowlist });
    if (!entry) return null;
    const protectedRule = protectedEvidence || localFindings.some(({ code }) => protectedFindings.has(code));
    const greeting = localFindings.some(({ code }) => code === "content-greeting") ? 3 : 0;
    return { entry, discount: complete && !protectedRule ? Math.min(10, greeting + weakLinkPoints2) : 0 };
  }

  // src/detection/headers.js
  var MAX_HEADER_BYTES = 64 * 1024;
  var METHODS = ["spf", "dkim", "dmarc"];
  var RECEIVER = /^mx\.google\.com\.?(?:\s+1)?$/iu;
  var EDGE_RECEIVED = /^from\s+\S+\s+by\s+mx\.google\.com\.?\s+with\s+(?:utf8|e)?smtp[a-z]*\b.*;/iu;
  var VALID_RESULTS = /* @__PURE__ */ new Set([
    "pass",
    "fail",
    "softfail",
    "neutral",
    "none",
    "policy",
    "temperror",
    "permerror",
    "hardfail"
  ]);
  function extractHeaderBlock(source) {
    if (typeof source !== "string") throw new Error("Paste the message source from Gmail.");
    const prefix = source.slice(0, MAX_HEADER_BYTES + 4);
    const boundary = prefix.search(/\r\n\r\n|\n\n|\r\r/u);
    const block = (boundary < 0 ? prefix : prefix.slice(0, boundary)).replace(/^\uFEFF/u, "");
    if (new TextEncoder().encode(block).length > MAX_HEADER_BYTES || boundary < 0 && source.length > prefix.length) {
      throw new Error("The header block is too large. The limit is 64 KB.");
    }
    if (!block.trim()) throw new Error("Paste the message source from Gmail.");
    return block;
  }
  function parseFields(source) {
    const fields = [];
    for (const line of extractHeaderBlock(source).split(/\r\n?|\n/u)) {
      if (/^[ \t]/u.test(line) && fields.length) {
        fields.at(-1).value += " " + line.trim();
        continue;
      }
      if (!line) continue;
      const match = /^([!-9;-~]+):[ \t]*(.*)$/u.exec(line);
      if (!match) throw new Error("The pasted source has a malformed header line.");
      fields.push({ name: match[1].toLowerCase(), value: match[2] });
    }
    return fields;
  }
  function headerParts(value, split = false) {
    const parts = [""];
    let depth = 0;
    let quoted2 = false;
    let escaped = false;
    for (const character of value) {
      if (escaped) {
        if (!depth) parts[parts.length - 1] += character;
        escaped = false;
      } else if (character === "\\" && (depth || quoted2)) {
        if (!depth) parts[parts.length - 1] += character;
        escaped = true;
      } else if (!quoted2 && character === "(") {
        if (!depth) parts[parts.length - 1] += " ";
        depth++;
      } else if (!quoted2 && character === ")" && depth) {
        depth--;
      } else if (!depth) {
        if (character === '"') quoted2 = !quoted2;
        if (split && !quoted2 && character === ";") parts.push("");
        else parts[parts.length - 1] += character;
      }
    }
    return depth || quoted2 || escaped ? [] : parts.map((part) => part.trim());
  }
  function field(fields, name) {
    const matches = fields.filter((item) => item.name === name);
    return matches.length === 1 ? matches[0].value : null;
  }
  function angleAddress(text) {
    let quoted2 = false;
    let open = -1;
    for (let index = 0; index < text.length; index++) {
      const character = text[index];
      if (quoted2) {
        if (character === "\\") index++;
        else if (character === '"') quoted2 = false;
      } else if (character === '"') quoted2 = true;
      else if (character === "<") {
        open = index;
        break;
      } else if (character === "," || character === ">") return null;
    }
    if (open === -1) return null;
    const close = text.indexOf(">", open + 1);
    if (close === -1 || text.slice(close + 1).trim()) return null;
    const inside = text.slice(open + 1, close).trim();
    return inside && !/[<>]/u.test(inside) ? inside : null;
  }
  function mailbox(value) {
    const [text] = headerParts(String(value ?? "").slice(0, 998));
    if (!text) return null;
    const address2 = normalizeTrustedEntry(angleAddress(text) ?? text);
    return address2?.includes("@") ? address2 : null;
  }
  function rfcMessageId(value) {
    const [text] = headerParts(value ?? "");
    return /^<[^<>\s@]+@[^<>\s@]+>$/u.test(text ?? "") ? text : null;
  }
  function rfcDate(value) {
    const [text] = headerParts(value ?? "");
    if (!text || !/(?:[+-]\d{4}|\b(?:gmt|utc|ut))$/iu.test(text)) return NaN;
    return Date.parse(text);
  }
  function matchMessage(fields, identity, from, fromGmail) {
    if (!identity?.address || mailbox(identity.address) !== from) return "rejected";
    if (fields.filter(({ name }) => name === "message-id").length > 1) return "rejected";
    const importedId = rfcMessageId(field(fields, "message-id"));
    const displayedId = rfcMessageId(identity.messageId);
    if (importedId && displayedId) return importedId === displayedId ? "strong" : "rejected";
    if (fromGmail) return "strong";
    const importedDate = rfcDate(field(fields, "date"));
    if (Number.isFinite(importedDate) && Number.isFinite(identity.date)) {
      return Math.abs(identity.date - importedDate) <= 5 * 60 * 1e3 ? "strong" : "rejected";
    }
    return "weak";
  }
  function receiverParts(fields) {
    const received = [];
    const results = [];
    const firstOrigin = fields.findIndex(({ name }) => ["from", "date", "subject", "message-id", "to"].includes(name));
    fields.forEach(({ name, value }, index2) => {
      if (name === "received" && EDGE_RECEIVED.test(headerParts(value)[0]?.replace(/\s+/gu, " ") ?? ""))
        received.push(index2);
      if (name === "authentication-results") {
        const parts2 = headerParts(value, true);
        if (RECEIVER.test(parts2[0] ?? "")) results.push({ index: index2, parts: parts2.slice(1) });
      }
    });
    if (received.length !== 1 || results.length !== 1) return null;
    const [edge] = received;
    const [{ index, parts }] = results;
    if (edge >= firstOrigin || index >= firstOrigin) return null;
    const between = fields.slice(Math.min(edge, index) + 1, Math.max(edge, index));
    return between.length <= 1 && between.every(({ name }) => name === "received-spf") ? parts : null;
  }
  function dmarcDomainCovers(reported, sender) {
    if (!sender) return false;
    const { host, organization } = sender;
    if (reported === host) return true;
    return host.endsWith("." + reported) && (reported === organization || reported.endsWith("." + organization));
  }
  function reportedMethods(parts, from) {
    const records = new Map(METHODS.map((method) => [method, /* @__PURE__ */ new Set()]));
    for (const clause of parts ?? []) {
      const match = /^(spf|dkim|dmarc)(?:\/\d+)?\s*=\s*([a-z]+)\b(.*)$/iu.exec(clause);
      if (!match) continue;
      const method = match[1].toLowerCase();
      const result = match[2].toLowerCase();
      const reportedFrom = /\bheader\.from\s*=\s*"?([\w.-]+)/iu.exec(match[3])?.[1]?.toLowerCase();
      const fromMatches = method !== "dmarc" || !reportedFrom || dmarcDomainCovers(reportedFrom, senderDomain(from));
      records.get(method).add(fromMatches && VALID_RESULTS.has(result) ? result : "unavailable");
    }
    return METHODS.map((method) => {
      const reported = [...records.get(method)];
      const status = method === "dkim" && reported.includes("pass") ? "pass" : reported.length === 1 ? reported[0] : "unavailable";
      return { method, status, ...reported.length > 1 && { reported } };
    });
  }
  var HOST_NAME = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])?$/u;
  var PROPERTIES = {
    "header.d": /(?:^|\s)header\.d\s*=\s*("[^"]*"|[^\s"]+)/iu,
    "header.i": /(?:^|\s)header\.i\s*=\s*("[^"]*"|[^\s"]+)/iu,
    "smtp.mailfrom": /(?:^|\s)smtp\.mailfrom\s*=\s*("[^"]*"|[^\s"]+)/iu
  };
  function propertyDomain(clause, name) {
    const value = PROPERTIES[name].exec(clause)?.[1]?.replace(/^"|"$/gu, "");
    if (!value) return null;
    const domain = value.slice(value.lastIndexOf("@") + 1).toLowerCase().replace(/\.$/u, "");
    return HOST_NAME.test(domain) ? domain : null;
  }
  function passedDomains(parts) {
    const dkim = /* @__PURE__ */ new Set();
    const spf = /* @__PURE__ */ new Set();
    for (const clause of parts ?? []) {
      const match = /^(spf|dkim)(?:\/\d+)?\s*=\s*pass\b(.*)$/iu.exec(clause);
      if (!match) continue;
      if (match[1].toLowerCase() === "dkim") {
        const domain = propertyDomain(match[2], "header.d") ?? propertyDomain(match[2], "header.i");
        if (domain) dkim.add(domain);
      } else {
        const domain = propertyDomain(match[2], "smtp.mailfrom");
        if (domain) spf.add(domain);
      }
    }
    return { dkim: [...dkim], spf: spf.size === 1 ? [...spf][0] : null };
  }
  function gmailReported(headers) {
    return headers?.binding === "strong" && headers.context === "gmail";
  }
  var GMAIL_SOURCE = "From Gmail";
  var IMPORTED_SOURCE = "User-imported";
  function headerOrigin(headers) {
    return headers?.origin ?? (headers?.source === GMAIL_SOURCE ? "gmail" : "imported");
  }
  function inspectHeaders(source, identity, { fromGmail = false } = {}) {
    try {
      const fields = parseFields(source);
      const from = mailbox(field(fields, "from"));
      if (!from) return { status: "rejected", error: "The source needs one readable From address." };
      const match = matchMessage(fields, identity, from, fromGmail);
      if (match === "rejected") {
        return { status: match, error: "These headers do not match the selected Gmail message." };
      }
      const reply = mailbox(field(fields, "reply-to"));
      const replyTo = reply && reply !== from ? {
        address: reply,
        external: senderDomain(reply)?.organization !== senderDomain(from)?.organization
      } : null;
      const parts = receiverParts(fields);
      return {
        status: match,
        headers: {
          binding: match,
          ...fromGmail && { source: GMAIL_SOURCE, origin: "gmail" },
          context: parts ? "gmail" : "unavailable",
          methods: reportedMethods(parts, from),
          passedFor: passedDomains(parts),
          replyTo
        }
      };
    } catch (error2) {
      return { status: "rejected", error: error2.message };
    }
  }
  function otherDomainFinding(headers, senderAddress) {
    const { methods, passedFor } = headers;
    const from = senderDomain(senderAddress);
    if (!gmailReported(headers) || !from || from.isIp || !passedFor) return null;
    const passed = (method) => methods.some((item) => item.method === method && item.status === "pass");
    if (passed("dmarc")) return null;
    const organization = (host) => senderDomain("x@" + host)?.organization ?? host;
    const dkim = passed("dkim") ? (passedFor.dkim ?? []).map(organization) : [];
    const spf = passed("spf") && passedFor.spf ? [organization(passedFor.spf)] : [];
    if (!dkim.length && !spf.length) return null;
    if ([...dkim, ...spf].includes(from.organization)) return null;
    const checks = [spf.length && "SPF", dkim.length && "DKIM"].filter(Boolean).join(" and ");
    const domains = [.../* @__PURE__ */ new Set([...dkim, ...spf])].slice(0, 2);
    return {
      code: "header-other-domain",
      points: 0,
      details: [
        `${checks} passed for ${domains.join(" and ")}, not for ${from.organization}. A mailing service may have sent this email for the sender. These results do not confirm the From address.`
      ],
      domains,
      fromDomain: from.organization
    };
  }
  function checkImportedHeaders(headers, { senderName = "", senderAddress = "" } = {}) {
    if (!headers) return { replyFindings: [], authFindings: [], report: null };
    const { binding, context, methods, replyTo, source = IMPORTED_SOURCE } = headers;
    const origin = headerOrigin(headers);
    const shownInName = Boolean(replyTo) && String(senderName).toLowerCase().split(/[\s<>()"',;]+/u).includes(replyTo.address.toLowerCase());
    const replyFindings = replyTo?.external && !shownInName ? [
      {
        code: "header-reply-to",
        points: binding === "strong" ? 15 : 0,
        details: ["Replies go to " + replyTo.address + ", which differs from the From address."],
        external: Boolean(replyTo.external)
      }
    ] : [];
    const failurePoints = { spf: 8, dkim: 8, dmarc: 25 };
    const authFindings = gmailReported(headers) ? methods.filter(({ status }) => status === "fail").map(({ method }) => ({
      code: "header-" + method,
      points: failurePoints[method],
      details: ["Gmail reported that " + method.toUpperCase() + " failed."]
    })) : [];
    const otherDomain = otherDomainFinding(headers, senderAddress);
    if (otherDomain) authFindings.push(otherDomain);
    const replyRelation = !replyTo ? null : replyTo.external ? "different-organization" : "same-organization";
    return {
      replyFindings,
      authFindings,
      report: { source, origin, binding, context, methods, replyTo: replyRelation }
    };
  }

  // src/detection/thread.js
  var MIN_LABEL = 4;
  function withinOneEdit(first, second) {
    if (first === second) return true;
    if (Math.abs(first.length - second.length) > 1) return false;
    let i = 0;
    while (i < first.length && first[i] === second[i]) i++;
    return first.slice(i + 1) === second.slice(i + 1) || first.slice(i) === second.slice(i + 1) || first.slice(i + 1) === second.slice(i);
  }
  function checkThreadLookalike(domain, catalog, earlierAddresses = []) {
    if (!domain || domain.isIp) return [];
    const organizations = /* @__PURE__ */ new Set();
    for (const address2 of earlierAddresses) {
      const earlier = senderDomain(address2);
      if (earlier && !earlier.isIp) organizations.add(earlier.organization);
    }
    if (organizations.has(domain.organization)) return [];
    for (const organization of organizations) {
      const reference = describeHostname(organization);
      const label = reference.domainWithoutSuffix;
      if (!label || label.length < MIN_LABEL || catalog.freeMail?.has(organization) || (catalog.brands ?? []).some(({ domains }) => domains.includes(organization)))
        continue;
      if (label === domain.domainWithoutSuffix && !withinOneEdit(reference.publicSuffix ?? "", domain.publicSuffix ?? ""))
        continue;
      const brand = { name: organization, aliases: [label], domains: [organization] };
      if (findImpersonation(domain, [brand], { claimed: brand })?.kind !== "lookalike") continue;
      return [
        {
          code: "sender-lookalike",
          points: 28,
          details: [
            `The sender domain ${domain.host} resembles ${organization}, which an earlier message in this conversation came from.`
          ],
          resembles: "earlier-thread-participant"
        }
      ];
    }
    return [];
  }

  // src/detection/gmail-alert.js
  var DANGER_PHRASES = [
    // Gmail Help, "This message may not have been sent by..." (support.google.com/mail/answer/185812).
    "this message may not have been sent by",
    // Gmail Help, "This message could be a scam" warning (support.google.com/mail/answer/1074268).
    "this message could be a scam",
    // Google Workspace Status Dashboard, incident of 2026-01-24, which quotes the banner.
    "be careful with this message"
  ];
  var NOT_SCANNED = /\bhas(?:n't| not) scanned this message\b/u;
  var fold = (value) => String(value ?? "").toLowerCase().replace(/[‘’]/gu, "'").replace(/\s+/gu, " ").trim();
  function isDangerAlert(alert) {
    const heading = fold(alert?.heading);
    const sentence = fold(alert?.sentence);
    if (NOT_SCANNED.test(sentence) || NOT_SCANNED.test(heading)) return false;
    return DANGER_PHRASES.some((phrase) => heading.includes(phrase) || sentence.includes(phrase));
  }
  var quoted = (text) => "“" + text + "”";
  function checkGmailAlert(alert) {
    if (!alert || typeof alert !== "object") return [];
    const heading = String(alert.heading ?? "").trim();
    const sentence = String(alert.sentence ?? "").trim();
    const shown = heading || sentence;
    const findings = [
      {
        code: "gmail-alert",
        points: 0,
        details: [
          shown ? "Gmail shows its own notice on this message: " + quoted(shown) + "." : "Gmail shows its own notice on this message."
        ]
      }
    ];
    if (isDangerAlert({ heading, sentence })) {
      findings.push({
        code: "gmail-danger-alert",
        points: 25,
        details: ["Gmail itself warns about this message: " + quoted(sentence || heading) + "."]
      });
    }
    return findings;
  }

  // src/detection/click-risk.js
  var GATES = {
    mismatch: "link-domain-mismatch",
    lookalike: "link-lookalike",
    ip: "link-ip-address",
    signin: "link-unrelated-login",
    mixedScript: "link-mixed-script",
    download: "link-file-download",
    disguised: "link-file-disguised"
  };
  function ownedByAnyBrand(organization, brands) {
    return brands.some(
      ({ domains, signInDomains = [] }) => domains.includes(organization) || signInDomains.includes(organization)
    );
  }
  function isActionLink(info, brands) {
    if (!info.asksToAct && !info.file) return false;
    return info.isPublishedPage || !ownedByAnyBrand(info.destination.organization, brands);
  }
  function linkWarning(link, result, { catalog = defaultCatalog, senderAddress } = {}) {
    if (!isChecked(result)) return null;
    const present = new Set((result.findings ?? []).filter(({ points }) => points > 0).map(({ code }) => code));
    const hasStrongFinding = Object.values(GATES).some((code) => present.has(code));
    if (!hasStrongFinding && !result.newSender) return null;
    const senderOrganization = senderDomain(senderAddress)?.organization;
    const info = inspectLink(link, catalog, { senderOrganization });
    if (info.kind !== "checked" || !info.destination) return null;
    const destination = info.destination.host;
    const registrable = info.destination.isIp ? destination : info.destination.organization;
    const clean2 = String(link.text ?? "").replace(/\s+/gu, " ").trim();
    const text = clean2.length > 80 ? clean2.slice(0, 79).trimEnd() + "…" : clean2;
    const brands = catalog.brands ?? [];
    const via = info.forwards?.redirect;
    const note = (reason) => via ? `${reason} It starts on ${via.name}’s redirect page (${via.host}), which forwards there.` : reason;
    if (present.has(GATES.mismatch) && info.mismatch && info.tracker?.decoded !== false) {
      const shown = info.shown.map(({ host }) => host).join(", ");
      return {
        kind: "mismatch",
        text,
        shown,
        destination,
        registrable,
        reason: note(`The link text shows ${shown}, but the link goes to ${destination}.`)
      };
    }
    const imitated = lookalikeTarget(result.findings, destination);
    if (imitated) {
      return {
        kind: "lookalike",
        text,
        shown: null,
        destination,
        registrable,
        reason: note(`The link goes to ${destination}, which looks like ${imitated} but isn’t one of its domains.`)
      };
    }
    const mixed = present.has(GATES.mixedScript) && info.destination.organization !== senderOrganization && mixedScript(info.destination);
    if (mixed) {
      return {
        kind: "mixed-script",
        text,
        shown: null,
        destination,
        registrable,
        reason: note(
          `The link goes to ${unicodeHost(destination)}, whose name uses letters from another alphabet that look like Latin ones, so it can pass for a different name.`
        )
      };
    }
    if (info.file && present.has(info.file.code)) {
      return {
        kind: "download",
        text,
        shown: null,
        destination,
        registrable,
        reason: note(
          info.file.kind === "page" ? `This link opens ${info.file.name}, a web page presented as a document. A page like this can ask for your password.` : `This link downloads ${info.file.name}, a type of file that can run a program on your computer.`
        )
      };
    }
    if (present.has(GATES.ip) && info.destination.isIp) {
      return {
        kind: "ip",
        text,
        shown: null,
        destination,
        registrable,
        reason: note(`The link goes to the numeric address ${destination} instead of a named website.`)
      };
    }
    if (present.has(GATES.signin) && info.signIn && !ownedByAnyBrand(info.destination.organization, brands)) {
      return {
        kind: "signin",
        text,
        shown: null,
        destination,
        registrable,
        reason: note(
          `This sign-in link goes to ${destination}, which isn’t a site of the organization the email claims to be from.`
        )
      };
    }
    if (result.newSender && isActionLink(info, brands)) {
      return {
        kind: "new-sender",
        text,
        shown: null,
        destination,
        registrable,
        reason: note(
          `This is the first message from ${result.newSender}, and this link asks you to sign in, pay or open something at ${destination}.`
        )
      };
    }
    return null;
  }

  // src/detection/unvouched.js
  var MAX_WEB_LINKS = 8;
  var isWebLink = ({ href }) => /^\s*https?:/iu.test(String(href ?? ""));
  function isFreeMail(domain, catalog) {
    return catalog.freeMail?.has(domain?.organization) === true;
  }
  function isOwnSender({ address: address2, domain, ownAddress, catalog }) {
    if (!ownAddress) return false;
    if (address2 === ownAddress.trim().toLowerCase()) return true;
    return !isFreeMail(domain, catalog) && senderDomain(ownAddress)?.organization === domain.organization;
  }
  function sitesElsewhere({ webLinks, inspected, domain, catalog }) {
    const organizations = unrelatedDestinations(webLinks, catalog, [domain.organization]).map(
      ({ organization }) => organization
    );
    const published = inspected.filter(({ isPublishedPage, destination }) => isPublishedPage && !organizations.includes(destination.organization)).map(({ destination }) => destination.host);
    return [.../* @__PURE__ */ new Set([...organizations, ...published])];
  }
  function linkReason({ links, domain, catalog }) {
    const webLinks = Array.isArray(links) ? links.filter(isWebLink) : [];
    const inspected = webLinks.map((link) => inspectLink(link, catalog, { senderOrganization: domain.organization })).filter(({ kind, destination }) => kind === "checked" && destination);
    const [site, ...more] = webLinks.length > MAX_WEB_LINKS ? [] : sitesElsewhere({ webLinks, inspected, domain, catalog });
    if (site) return { reason: "link", site, moreSites: more.length };
    return inspected.some((info) => isActionLink(info, catalog.brands ?? [])) ? { reason: "action" } : null;
  }
  function reasonToAct({ snapshot, score, domain, catalog }) {
    const { links, attachments, images } = snapshot;
    const link = linkReason({ links, domain, catalog });
    if (link) return link;
    if (attachments?.length > 0) return { reason: "attachment" };
    if (images?.mostlyImages) return { reason: "images" };
    return score > 0 ? { reason: "weak" } : null;
  }
  function newSenderName({ sender, domain, firstContact, firstAddress, ownAddress, catalog }) {
    if (!domain) return null;
    const address2 = sender.address.trim().toLowerCase();
    const isFree = isFreeMail(domain, catalog);
    const isNew = isFree ? firstAddress : firstContact;
    if (!isNew || isOwnSender({ address: address2, domain, ownAddress, catalog })) return null;
    return isFree ? address2 : domain.organization;
  }
  function unvouchedSender({ snapshot, domain, score, newSender, catalog }) {
    const reason = reasonToAct({ snapshot, score, domain, catalog });
    return reason && { sender: newSender, ...reason };
  }

  // src/detection/analyze.js
  var MIN_OWN_LABEL = 4;
  function knownDomainBrands(catalog, allowlist, ownAddress) {
    const organizations = /* @__PURE__ */ new Set();
    for (const entry of allowlist ?? []) {
      const normalized = normalizeTrustedEntry(entry);
      if (normalized) organizations.add(describeHostname(normalized.slice(normalized.lastIndexOf("@") + 1)).organization);
    }
    const own = senderDomain(ownAddress);
    if (own && !own.isIp) organizations.add(own.organization);
    const brands = [];
    for (const organization of organizations) {
      const label = describeHostname(organization).domainWithoutSuffix;
      if (!label || label.length < MIN_OWN_LABEL || catalog.freeMail?.has(organization) || catalog.brands.some(({ domains }) => domains.includes(organization)))
        continue;
      brands.push({ name: organization, aliases: [label], domains: [organization] });
    }
    return brands;
  }
  function checkKnownDomains(domain, catalog, allowlist, ownAddress) {
    if (!domain) return [];
    const known = knownDomainBrands(catalog, allowlist, ownAddress);
    if (known.some(({ domains }) => domains.includes(domain.organization))) return [];
    for (const brand of known) {
      if (findImpersonation(domain, [brand], { claimed: brand })) {
        return [
          {
            code: "sender-lookalike",
            points: 28,
            details: [`The sender domain ${domain.host} resembles ${brand.name}, a domain you trust or use.`],
            resembles: "own-or-trusted-domain"
          }
        ];
      }
    }
    return [];
  }
  function pointsIn(findings, cap) {
    return Math.min(
      cap,
      findings.reduce((total, finding) => total + finding.points, 0)
    );
  }
  var SENDER_UNAVAILABLE = "Sender address unavailable.";
  var LINKS_UNAVAILABLE = "Message links unavailable.";
  var IMAGE_NOTE = "This message is mostly images; text inside images isn’t checked.";
  var HIDDEN_TEXT_NOTE = "Some of this message’s text is hidden by its styling.";
  function writesOwn(word, written) {
    const lower = word.toLowerCase();
    if (lower === written) return true;
    const folded = foldConfusables(word);
    return folded !== lower && folded === foldConfusables(written) || writesOwnBySingles(word, written);
  }
  var SINGLE_LOOKALIKES = /* @__PURE__ */ new Map([
    ["0", "o"],
    ["1", "l"]
  ]);
  var foldSingles = (text) => Array.from(text, (character) => SINGLE_LOOKALIKES.get(character) ?? character).join("").toLowerCase();
  var LEADING_CAPITAL_I = new RegExp("(?<=^\\p{Lu}I{0,2})I(?=I{0,2}\\p{Ll})", "gu");
  function writesOwnBySingles(word, written) {
    const read = sameShapeLatin(word.replace(LEADING_CAPITAL_I, "l"));
    return word.toLowerCase() !== written && foldSingles(read) === foldSingles(written);
  }
  function checkOwnIdentity(sender, domain, ownAddress, catalog) {
    const own = senderDomain(ownAddress);
    if (!domain || !own || domain.organization === own.organization) return [];
    const name = cleanText(String(sender?.name ?? ""));
    const ownText = String(ownAddress).toLowerCase();
    const shownAddress = name.toLowerCase().includes(ownText) || (name.match(/[^\s<>()[\]"',;]+(?:'[^\s<>()[\]"',;]+)*@[^\s<>()[\]"',;]+/gu) ?? []).some((part) => {
      const folded = foldConfusables(part);
      return folded !== part.toLowerCase() && folded.includes(foldConfusables(ownText));
    });
    if (shownAddress) {
      return [
        {
          code: "sender-own-address",
          points: 25,
          details: ["The sender name shows your own address, but the message comes from " + domain.host + "."]
        }
      ];
    }
    if (own.isIp || catalog.freeMail?.has(own.organization)) return [];
    const label = String(own.domainWithoutSuffix ?? "").toLowerCase();
    if (label.replace(/[-.]/gu, "").length < MIN_OWN_LABEL) return [];
    const parts = label.split(/[-.]/u).filter(Boolean);
    const words2 = name.match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
    const joined = parts.join("");
    const found = words2.some(
      (word, start) => writesOwn(word, joined) || parts.length > 1 && parts.every((part, offset) => words2[start + offset] !== void 0 && writesOwn(words2[start + offset], part))
    );
    return found ? [
      {
        code: "sender-own-organization",
        points: 15,
        details: [
          "The sender name uses your organisation’s name (" + own.organization + "), but the message comes from " + domain.host + "."
        ]
      }
    ] : [];
  }
  var MAX_NOTICE_SITES = 3;
  function foreignMailboxNotice({ text, links }, domain, owners, ownAddress, catalog) {
    const own = senderDomain(ownAddress);
    if (!domain || !own || domain.organization === own.organization || owners.length > 0) return null;
    if (catalog.identityProviders?.has(domain.organization)) return null;
    const unrelated = unrelatedDestinations(links ?? [], catalog, [domain.organization, own.organization]);
    if (!unrelated.length || new Set(unrelated.map(({ organization }) => organization)).size > MAX_NOTICE_SITES)
      return null;
    const namesReader = foldConfusables(String(text ?? "")).includes(foldConfusables(String(ownAddress)));
    return { from: domain.host, to: unrelated[0].host, namesReader };
  }
  var OPENING_CHARS = 300;
  var MAX_OPENING_SITES = 3;
  var openingPatterns = /* @__PURE__ */ new WeakMap();
  function openingBrands(opening, brands) {
    if (!openingPatterns.has(brands)) {
      const byAlias2 = /* @__PURE__ */ new Map();
      for (const brand of brands) for (const alias of brand.aliases) if (!byAlias2.has(alias)) byAlias2.set(alias, brand);
      const aliases = [...byAlias2.keys()].sort((a, b) => b.length - a.length);
      const escaped = aliases.map((alias) => alias.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, "\\$&"));
      openingPatterns.set(brands, {
        byAlias: byAlias2,
        pattern: new RegExp("(?<![\\p{L}\\p{N}])(?:" + escaped.join("|") + ")(?![\\p{L}\\p{N}])", "gu")
      });
    }
    const { byAlias, pattern } = openingPatterns.get(brands);
    const found = [];
    for (const match of opening.matchAll(pattern)) {
      const brand = byAlias.get(match[0]);
      if (!found.includes(brand)) found.push(brand);
    }
    return found;
  }
  function brandOpeningLink({ text, links }, domain, owners, ownAddress, catalog) {
    if (!domain || typeof text !== "string") return null;
    const own = senderDomain(ownAddress);
    if (own && own.organization === domain.organization) return null;
    const opening = foldConfusables(text.slice(0, OPENING_CHARS));
    for (const brand of openingBrands(opening, catalog.brands)) {
      if (owners.includes(brand) || brandOwns(brand, domain, catalog.freeMail)) continue;
      const { sites, action } = actionLinksAway(links ?? [], catalog, [domain.organization], brand);
      if (action && sites <= MAX_OPENING_SITES) return { brand: brand.name, from: domain.host, to: action.host };
    }
    return null;
  }
  var MIN_DISGUISED_WORDS = 2;
  var DISGUISED_WORDS_SHOWN = 3;
  var MAX_NAMED_LINKS = 8;
  var MAX_NAMED_SITES = 3;
  var QUOTE_OR_SUBSCRIPTION = /wrote:|original message|forwarded by|(?:^|\n)\s*>|subscri|sent to/iu;
  var IN_ANGLE_BRACKETS = /<\s*$/u;
  var NAMED_CONTEXT_CHARS = 80;
  var MIN_SHARED_NAME = 5;
  var nameOf = (domain) => (domain.domainWithoutSuffix ?? "").replace(/[^a-z0-9]/gu, "");
  function sharesName(first, second) {
    const [shorter, longer] = [nameOf(first), nameOf(second)].sort((a, b) => a.length - b.length);
    return shorter.length >= MIN_SHARED_NAME && longer.includes(shorter);
  }
  function readerNamedLink({ text, links }, domain, owners, ownAddress, catalog) {
    const own = senderDomain(ownAddress);
    if (!domain || !own || typeof text !== "string" || owners.length > 0) return null;
    if (domain.organization === own.organization || (links ?? []).length > MAX_NAMED_LINKS) return null;
    const folded = foldConfusables(text);
    const at = folded.indexOf(foldConfusables(String(ownAddress)));
    if (at < 0 || at >= OPENING_CHARS || QUOTE_OR_SUBSCRIPTION.test(folded.slice(0, at + NAMED_CONTEXT_CHARS)))
      return null;
    if (IN_ANGLE_BRACKETS.test(folded.slice(0, at))) return null;
    const unrelated = unrelatedDestinations(links ?? [], catalog, [domain.organization, own.organization]).filter(
      (destination) => !sharesName(destination, domain)
    );
    if (!unrelated.length || new Set(unrelated.map(({ organization }) => organization)).size > MAX_NAMED_SITES)
      return null;
    return { from: domain.host, to: unrelated[0].host };
  }
  function dmarcPassed(headers) {
    return gmailReported(headers) && (headers.methods ?? []).some(({ method, status }) => method === "dmarc" && status === "pass");
  }
  function analyzeMessage({ sender, links, text, attachments, images, hiddenText, gmailAlert }, {
    catalog = defaultCatalog,
    sensitivity,
    allowlist,
    headers,
    ownAddress,
    firstContact = false,
    firstAddress = false,
    threadAddresses
  } = {}) {
    let signIns;
    const refuseExemption = (claimed) => (signIns ??= signInDestinations(links ?? [], catalog)).some(
      (organization) => !claimed.domains.includes(organization)
    );
    const { brand, domain, findings: senderFindings, owners } = checkSender(sender, catalog, { refuseExemption, text });
    if (!senderFindings.some(({ code }) => code === "sender-lookalike")) {
      senderFindings.push(...checkKnownDomains(domain, catalog, allowlist, ownAddress));
    }
    if (!senderFindings.some(({ code }) => code === "sender-lookalike")) {
      senderFindings.push(...checkThreadLookalike(domain, catalog, threadAddresses));
    }
    const mixed = !senderFindings.some(({ code }) => code === "sender-lookalike") && mixedScript(domain);
    if (mixed) {
      senderFindings.push({
        code: "sender-mixed-script",
        points: 28,
        details: [mixedScriptDetail(mixed, domain.host, "The sender domain")]
      });
    }
    const disguisedName = mixedWords(sender?.name);
    if (disguisedName.length > 0) {
      senderFindings.push({
        code: "sender-name-mixed-script",
        points: 28,
        details: [
          `The sender name writes “${disguisedName[0]}” with ${borrowedScripts(disguisedName)} letters among the Latin ones, so it reads as a word it is not.`
        ]
      });
    }
    senderFindings.push(...checkOwnIdentity(sender, domain, ownAddress, catalog));
    if (!senderFindings.some(({ code }) => code === "sender-own-address"))
      senderFindings.push(...nameAddressFinding(sender?.name, domain));
    if (firstContact && domain) {
      senderFindings.push({
        code: "sender-first-contact",
        points: 0,
        details: ["This is the first message from " + domain.organization + " this device has seen."]
      });
    }
    const addressFindings = firstAddress && isFreeMail(domain, catalog) ? [
      {
        code: "sender-first-contact-address",
        points: 0,
        details: [`This is the first message from ${sender.address.trim().toLowerCase()} this device has seen.`]
      }
    ] : [];
    const {
      findings: contentFindings,
      bodyBrand,
      requests,
      bankChange: bankChange2
    } = checkContent(text, domain, brand, catalog.brands, { refuseExemption, freeMail: catalog.freeMail });
    const disguisedWords = mixedWords([text, ...(links ?? []).map((link) => link.text)].join("\n"));
    if (disguisedWords.length >= MIN_DISGUISED_WORDS) {
      contentFindings.push({
        code: "content-mixed-script",
        points: 25,
        details: [
          `The text writes words with ${borrowedScripts(disguisedWords)} letters among the Latin ones (${disguisedWords.slice(0, DISGUISED_WORDS_SHOWN).map((word) => `“${word}”`).join(", ")}), so they look right but do not match a search or a filter.`
        ]
      });
    }
    const relay = relayPlatform(sender?.address);
    const relayed = Boolean(relay) && (bankChange2 || requests.some((type) => type !== "payment") || contentFindings.some(({ code, points }) => code === "content-callback" && points > 0));
    if (relayed) {
      senderFindings.push({
        code: "sender-relay-platform",
        points: 0,
        details: [
          `The sender is genuine: ${relay.name} delivers messages that its users write. The request in it was written by someone else, so it is judged on its own.`
        ]
      });
    }
    const {
      findings: linkFindings,
      unknown,
      checked
    } = checkLinks(links ?? [], catalog, brand ?? bodyBrand, {
      senderOrganization: domain?.organization,
      senderBrands: owners,
      ownOrganization: ownAddress ? senderDomain(ownAddress)?.organization : void 0,
      senderAuthenticated: dmarcPassed(headers),
      senderTrusted: Boolean(trustedEntry({ sender, domain, allowlist }))
    });
    const attachmentFindings = checkAttachments(attachments ?? [], text);
    const {
      replyFindings,
      authFindings,
      report: authentication
    } = checkImportedHeaders(headers, { senderName: sender?.name, senderAddress: sender?.address });
    const alertFindings = checkGmailAlert(gmailAlert);
    const coverage = [];
    if (!domain) coverage.push(SENDER_UNAVAILABLE);
    if (!links) coverage.push(LINKS_UNAVAILABLE);
    if (unknown) {
      coverage.push(
        unknown === 1 ? "1 link destination could not be checked." : `${unknown} link destinations could not be checked.`
      );
    }
    const linkCoverage = unknown ? { unverifiedLinkCount: unknown } : {};
    const imageOnly = images?.mostlyImages === true;
    if (imageOnly) {
      coverage.push(IMAGE_NOTE);
      contentFindings.push({
        code: "content-image-only",
        points: 0,
        details: ["Most of the message is large images with little readable text."]
      });
    }
    if (hiddenText === true) {
      coverage.push(HIDDEN_TEXT_NOTE);
      contentFindings.push({
        code: "content-hidden-text",
        points: 0,
        details: [
          "Part of the text is styled to be invisible: tiny, transparent, clipped or the same colour as its background."
        ]
      });
    }
    const ownMismatch = linkFindings.find(({ code }) => code === "link-own-domain-mismatch");
    if (ownMismatch && [
      ...senderFindings,
      ...alertFindings,
      ...linkFindings,
      ...contentFindings,
      ...attachmentFindings,
      ...replyFindings,
      ...authFindings
    ].some((finding) => finding !== ownMismatch && finding.points > 0))
      ownMismatch.points = 25;
    const baseFindings = [
      ...senderFindings,
      ...addressFindings,
      ...alertFindings,
      ...linkFindings,
      ...contentFindings,
      ...attachmentFindings,
      ...replyFindings,
      ...authFindings
    ];
    const comboFindings = combineFindings({
      findings: baseFindings,
      requests,
      bankChange: bankChange2,
      imageOnly,
      hiddenText: hiddenText === true,
      relayed,
      offDomainSignIn: offDomainSignIns(links ?? [], catalog, domain?.organization),
      foreignNotice: contentFindings.some(({ code }) => code === "content-mailbox-notice") ? foreignMailboxNotice({ text, links }, domain, owners, ownAddress, catalog) : null,
      brandOpening: brandOpeningLink({ text, links }, domain, owners, ownAddress, catalog),
      readerNamed: readerNamedLink({ text, links }, domain, owners, ownAddress, catalog)
    });
    const findings = [...baseFindings, ...comboFindings];
    if (!domain && checked === 0) {
      return {
        status: STATUS.unavailable,
        score: null,
        label: LABELS.unable,
        coverage,
        ...linkCoverage,
        findings
      };
    }
    const trust = evaluateTrust({
      sender,
      domain,
      allowlist,
      localFindings: findings,
      complete: links !== null && Array.isArray(links) && unknown === 0 && typeof text === "string" && Array.isArray(attachments),
      weakLinkPoints: weakLinkPoints(linkFindings),
      protectedEvidence: senderFindings.length > 0 || attachmentFindings.length > 0 || replyFindings.length > 0 || authFindings.some(({ points }) => points > 0) || alertFindings.some(({ points }) => points > 0)
    });
    const scoreParts = {
      identity: pointsIn([...senderFindings, ...alertFindings, ...replyFindings], 55),
      links: linkPoints(linkFindings),
      wording: pointsIn(contentFindings, 30),
      files: pointsIn(attachmentFindings, 35),
      authentication: Math.max(0, ...authFindings.map(({ points }) => points)),
      combination: pointsIn(comboFindings, COMBINATION_CAP)
    };
    const score = Math.min(
      100,
      Object.values(scoreParts).reduce((total, points) => total + points, 0) - (trust?.discount ?? 0)
    );
    const label = riskLabel(score, sensitivity);
    const shownFindings = isWarning(label) ? findings.filter((finding) => !addressFindings.includes(finding)) : findings;
    const snapshot = { sender, links, attachments, images };
    const newSender = trust ? null : newSenderName({ sender, domain, firstContact, firstAddress, ownAddress, catalog });
    const unvouched = label === LABELS.safe && newSender ? unvouchedSender({ snapshot, domain, score, newSender, catalog }) : null;
    return {
      status: STATUS.checked,
      score,
      label,
      ...newSender && { newSender },
      ...unvouched && { unvouched },
      coverage,
      ...linkCoverage,
      findings: shownFindings,
      ...findings.length > 0 && { scoreParts },
      ...trust && { trust },
      ...authentication && { authentication }
    };
  }

  // src/providers/gmail.js
  var MAIN = '[role="main"], main';
  var MESSAGE = ".h7, .adn";
  var BODY = ".a3s, .ii.gt, .adP";
  var IDENTIFIER = "[data-message-id], [data-legacy-message-id]";
  var SENDER = "td.gF span[email], h3.iw span[email], .gD[email], .gD[data-hovercard-id]";
  var ALERT = ".bzp";
  var ALERT_HEADING = 'h2, [role="heading"]';
  var ALERT_SENTENCE = "p";
  var ATTACHMENTS = ".hq .aV3, .aQH .aV3, .hq [data-filename], .aQH [data-filename], .hq a[download], .aQH a[download]";
  function visible(element2) {
    return Boolean(
      element2?.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !element2.closest('[hidden], [aria-hidden="true"]')
    );
  }
  function getConversation(document2) {
    return Array.from(document2.querySelectorAll(MAIN)).find(visible) ?? null;
  }
  function openMessages(conversation2) {
    if (!conversation2) return [];
    const messages = [];
    for (const root of conversation2.querySelectorAll(MESSAGE)) {
      if (root.parentElement.closest(MESSAGE) || root.closest(BODY) || !visible(root)) continue;
      if (root.closest(".kv, .kQ, .kx")) continue;
      const wrapper = root.querySelector(".ii.gt, .adP");
      const body = wrapper?.querySelector(".a3s") ?? wrapper ?? root.querySelector(".a3s");
      const header = root.querySelector(".gE, h3.iw");
      if (body ? !visible(body) : !root.matches(".h7, .adn.ads") || !visible(header)) continue;
      const marker = root.matches(IDENTIFIER) ? root : Array.from(root.querySelectorAll(IDENTIFIER)).find((node) => node === wrapper || !body?.contains(node));
      const id = marker?.getAttribute("data-message-id") || marker?.getAttribute("data-legacy-message-id");
      messages.push({ root, body, header, id, legacyId: marker?.getAttribute("data-legacy-message-id") });
    }
    return messages;
  }
  function readSender({ root }) {
    const senderNode = Array.from(root.querySelectorAll(SENDER)).find((node) => !node.closest(BODY) && visible(node));
    return senderNode ? {
      name: (senderNode.getAttribute("name") || senderNode.textContent).trim().slice(0, 200),
      address: (senderNode.getAttribute("email") || senderNode.getAttribute("data-hovercard-id") || "").trim()
    } : null;
  }
  var LARGE_IMAGE_AREA = 1e4;
  var HIDDEN_TEXT_MIN = 30;
  var STYLED_SCAN_LIMIT = 400;
  function summarizeImages(sizes, visibleChars) {
    const count = sizes.filter(
      ({ width, height }) => width * height >= LARGE_IMAGE_AREA && Math.min(width, height) >= 40
    ).length;
    return { count, mostlyImages: count > 0 && (visibleChars < 200 || visibleChars < count * 50) };
  }
  function summarizeHiddenText(samples) {
    return samples.reduce((total, { chars }) => total + chars, 0) >= HIDDEN_TEXT_MIN;
  }
  var alphaOf = (color) => /^rgba\([^)]*,\s*([\d.]+)\)$/u.exec(color)?.[1];
  function backgroundOf(element2) {
    for (let node = element2, depth = 0; node && depth < 12; node = node.parentElement, depth++) {
      const color = getComputedStyle(node).backgroundColor;
      if (color && alphaOf(color) !== "0" && color !== "transparent") return color;
    }
    return "rgb(255, 255, 255)";
  }
  function hiddenReason(element2) {
    const style = getComputedStyle(element2);
    if (parseFloat(style.fontSize) < 2) return "font-size";
    if (parseFloat(style.opacity) < 0.1) return "opacity";
    if (alphaOf(style.color) === "0" || style.color === "transparent") return "color";
    if ((style.maxHeight === "0px" || style.height === "0px") && style.overflow === "hidden") return "clipped";
    if ((element2.style?.color || element2.getAttribute("color")) && style.color === backgroundOf(element2)) return "color";
    return null;
  }
  function hiddenSamples(body) {
    const samples = [];
    const counted = [];
    for (const element2 of Array.from(body.querySelectorAll("[style], font[color]")).slice(0, STYLED_SCAN_LIMIT)) {
      if (counted.some((outer) => outer.contains(element2)) || !element2.checkVisibility()) continue;
      const reason = hiddenReason(element2);
      if (!reason) continue;
      const chars = (element2.textContent ?? "").replace(/\s+/gu, "").length;
      if (!chars) continue;
      counted.push(element2);
      samples.push({ chars, reason });
    }
    return samples;
  }
  var alertText = (node, limit) => (node?.textContent ?? "").replace(/\s+/gu, " ").trim().slice(0, limit);
  function readGmailAlert({ root }) {
    const box = Array.from(root.querySelectorAll(ALERT)).find(
      (node) => !node.closest(BODY) && !node.closest(".gpc-banner") && visible(node)
    );
    if (!box) return null;
    return {
      heading: alertText(box.querySelector(ALERT_HEADING), 200),
      sentence: alertText(box.querySelector(ALERT_SENTENCE), 300)
    };
  }
  function readMessage({ root, body }) {
    const sender = readSender({ root });
    const links = body ? Array.from(body.querySelectorAll("a[href]")).filter((anchor) => visible(anchor) && !anchor.closest('[contenteditable="true"]')).map((anchor) => ({
      text: (anchor.innerText || anchor.getAttribute("aria-label") || "").trim().slice(0, 512),
      href: anchor.getAttribute("href")
    })) : null;
    const attachments = Array.from(root.querySelectorAll(ATTACHMENTS)).filter((node) => visible(node) && !node.closest(BODY)).map(
      (node) => (node.getAttribute("data-filename") || node.getAttribute("download") || node.getAttribute("title") || node.textContent).trim().slice(-255)
    ).filter(Boolean);
    const text = body?.innerText ?? null;
    const media = body ? {
      images: summarizeImages(
        Array.from(body.querySelectorAll("img")).filter(visible).map((image) => {
          const { width, height } = image.getBoundingClientRect();
          return { width, height };
        }),
        (text ?? "").replace(/\s+/gu, "").length
      ),
      hiddenText: summarizeHiddenText(hiddenSamples(body))
    } : {};
    return {
      sender,
      links,
      text,
      attachments: body ? [...new Set(attachments)] : null,
      ...media,
      gmailAlert: readGmailAlert({ root })
    };
  }
  function readSubject(conversation2) {
    const subject = Array.from(conversation2?.querySelectorAll("h2.hP, h1") ?? []).find(
      (node) => !node.closest(BODY) && visible(node)
    );
    return subject?.innerText.trim() ?? "";
  }
  function parseOwnAddress(title) {
    const matches = String(title ?? "").match(/[^\s@<>()"',;]+@[^\s@<>()"',;]+\.[^\s@<>()"',;]+/gu);
    return matches ? matches.at(-1).toLowerCase() : null;
  }
  function readHeaderIdentity({ root }, address2) {
    const idNode = root.matches("[data-rfc-message-id]") ? root : root.querySelector("[data-rfc-message-id]");
    const rawId = idNode && !idNode.closest(BODY) ? idNode.getAttribute("data-rfc-message-id").trim() : "";
    const messageId = rawId && !rawId.startsWith("<") ? "<" + rawId + ">" : rawId;
    const dateNode = Array.from(root.querySelectorAll("time[datetime], .g3[title]")).find(
      (node) => visible(node) && !node.closest(BODY)
    );
    const iso = dateNode?.getAttribute("datetime") ?? "";
    const title = dateNode?.getAttribute("title")?.replace(/\s+at\s+/iu, " ") ?? "";
    let date = NaN;
    if (/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/u.test(iso)) date = Date.parse(iso);
    else if (/\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},\s*\d{4}\b.*\d{1,2}:\d\d\s*[ap]m\b/iu.test(
      title
    )) {
      date = Date.parse(title);
    }
    return { address: address2, messageId, date };
  }
  var SELECTORS = {
    MAIN,
    MESSAGE,
    BODY,
    IDENTIFIER,
    SENDER,
    ATTACHMENTS,
    ALERT,
    HEADER: ".gE, h3.iw",
    COLLAPSED: ".kv, .kQ, .kx",
    SUBJECT: "h2.hP, h1"
  };

  // src/providers/gmail-theme.js
  var COMPONENT = String.raw`(\d+(?:\.\d+)?)`;
  var ALPHA = String.raw`(\d*\.?\d+)(%)?`;
  var COMMA = new RegExp(
    `^rgba?\\(\\s*${COMPONENT}\\s*,\\s*${COMPONENT}\\s*,\\s*${COMPONENT}\\s*(?:,\\s*${ALPHA}\\s*)?\\)$`,
    "u"
  );
  var SPACE = new RegExp(
    `^rgba?\\(\\s*${COMPONENT}\\s+${COMPONENT}\\s+${COMPONENT}\\s*(?:/\\s*${ALPHA}\\s*)?\\)$`,
    "u"
  );
  function parseColor(value) {
    const text = String(value ?? "").trim().toLowerCase();
    if (text === "transparent") return { r: 0, g: 0, b: 0, a: 0 };
    const match = COMMA.exec(text) ?? SPACE.exec(text);
    if (!match) return null;
    const alpha = match[4] === void 0 ? 1 : Number(match[4]) / (match[5] ? 100 : 1);
    return { r: Number(match[1]), g: Number(match[2]), b: Number(match[3]), a: Math.min(1, alpha) };
  }
  function relativeLuminance({ r, g, b }) {
    const [red, green, blue] = [r, g, b].map((value) => {
      const channel = value / 255;
      return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }
  function themeFromBackgrounds(values) {
    for (const value of values) {
      const color = parseColor(value);
      if (color && color.a >= 0.5) return relativeLuminance(color) < 0.2 ? "dark" : "light";
    }
    return null;
  }
  function canvasTheme(colorScheme, prefersDark) {
    const value = String(colorScheme ?? "").toLowerCase();
    return value.includes("dark") && (!value.includes("light") || prefersDark()) ? "dark" : "light";
  }
  function detectTheme(element2, getStyle = getComputedStyle, prefersDark = () => matchMedia("(prefers-color-scheme: dark)").matches) {
    const values = [];
    let root = element2;
    for (let node = element2; node; node = node.parentElement) {
      root = node;
      values.push(getStyle(node).backgroundColor);
    }
    return themeFromBackgrounds(values) ?? canvasTheme(getStyle(root).colorScheme, prefersDark);
  }

  // src/providers/gmail-original.js
  var MAX_RESPONSE_PREFIX = 512 * 1024;
  var END_OF_HEADERS = /\r\n\r\n|\n\n|\r\r/u;
  var GMAIL_ORIGIN = "https://mail.google.com";
  var MAIL_PATH = /^\/mail\/(?:u\/\d+\/?)?$/u;
  var entities = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
  function decodeText(encoded) {
    return encoded.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/giu, (match, value) => {
      const entity = value.toLowerCase();
      if (!entity.startsWith("#")) return entities[entity];
      const code = entity.startsWith("#x") ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      return code <= 1114111 ? String.fromCodePoint(code) : match;
    });
  }
  function headerBlock(candidate) {
    const source = candidate.trimStart();
    const end = source.search(END_OF_HEADERS);
    if (end === -1) return null;
    const block = source.slice(0, end);
    return /^[-\w]+:/u.test(block) && /^from:/imu.test(block) ? block : null;
  }
  var decodeHtml = (encoded) => decodeText(encoded.replace(/<br\s*\/?>/giu, "\n"));
  var OPEN_NAME = /<(pre|textarea)\b/giuy;
  var CLOSE_TAG = { pre: /<\/pre\s*>/iuy, textarea: /<\/textarea\s*>/iuy };
  function newScan() {
    return { from: 0, open: null };
  }
  function scanHtml(text, scan) {
    for (; ; ) {
      if (!scan.open) {
        let found = null;
        for (let at = text.indexOf("<", scan.from); at !== -1 && !found; at = text.indexOf("<", at + 1)) {
          OPEN_NAME.lastIndex = at;
          const name = OPEN_NAME.exec(text);
          if (!name) continue;
          const gt = text.indexOf(">", at);
          if (gt === -1) {
            scan.from = at;
            return null;
          }
          found = { tag: name[1].toLowerCase(), start: gt + 1 };
        }
        if (!found) {
          const tail = text.lastIndexOf("<");
          scan.from = tail >= text.length - 10 && !text.includes(">", tail) ? Math.max(scan.from, tail) : text.length;
          return null;
        }
        scan.open = { ...found, searchFrom: found.start };
        scan.from = found.start;
      }
      const { tag, start } = scan.open;
      let end = null;
      for (let at = text.indexOf("</", scan.open.searchFrom); at !== -1 && !end; at = text.indexOf("</", at + 1)) {
        CLOSE_TAG[tag].lastIndex = at;
        const match = CLOSE_TAG[tag].exec(text);
        if (match) end = { index: at, next: at + match[0].length };
        else if (text.indexOf(">", at) === -1) {
          scan.open.searchFrom = at;
          break;
        }
      }
      if (!end) {
        if (scan.open.searchFrom === start) scan.open.searchFrom = Math.max(start, text.length - 1);
        return headerBlock(decodeHtml(text.slice(start)));
      }
      const block = headerBlock(decodeHtml(text.slice(start, end.index)));
      if (block) return block;
      scan.open = null;
      scan.from = end.next;
    }
  }
  function accountContext() {
    for (const script of document.querySelectorAll("head > script:not([src]), body > script:not([src])")) {
      const prefix = script.text.slice(0, 16 * 1024);
      const start = /(?:^|[;\n])\s*(?:(?:var|let|const)\s+|window\.)?GLOBALS\s*=\s*\[/u.exec(prefix);
      if (!start) continue;
      const fields = prefix.slice(start.index + start[0].length);
      const tokens = /"(?:[^"\\]|\\[\s\S])*"|'(?:[^'\\]|\\[\s\S])*'|[()[\]{},]|[^"'()[\]{},]+/guy;
      let depth = 0;
      let index = 0;
      let fieldStart = 0;
      for (let entry; entry = tokens.exec(fields); ) {
        const [token] = entry;
        if (depth === 0 && (token === "," || token === "]")) {
          if (index === 9) {
            const key = /^(['"])([a-f\d]{10,32})\1$/iu.exec(fields.slice(fieldStart, entry.index).trim());
            if (key) return key[2];
            break;
          }
          if (token === "]") break;
          index++;
          fieldStart = tokens.lastIndex;
        } else if (token === "[" || token === "(" || token === "{") depth++;
        else if (token === "]" || token === ")" || token === "}") depth--;
      }
    }
    return null;
  }
  function* originalUrls(message, { origin, pathname }) {
    if (origin !== GMAIL_ORIGIN || !MAIL_PATH.test(pathname)) return;
    const id = message.id?.replace(/^#/u, "") ?? "";
    const legacyId = message.legacyId || id;
    const identifiers = [];
    if (/^msg-(?:f:\d{1,24}|a:[rs]:?-?\d{1,24})$/u.test(id)) identifiers.push(["permmsgid", id]);
    if (/^[a-f\d]{12,16}$/iu.test(legacyId)) identifiers.push(["th", legacyId]);
    if (!identifiers.length) return;
    const context = accountContext();
    for (const [parameter, value] of identifiers) {
      const url = new URL(pathname, GMAIL_ORIGIN);
      url.searchParams.set(parameter, value);
      if (context) url.searchParams.set("ik", context);
      if (!context || parameter === "th") url.searchParams.set("ui", "2");
      url.searchParams.set("view", "om");
      yield url.href;
      url.searchParams.delete("ik");
      url.searchParams.delete("ui");
      for (const [key, entry] of [
        ["view", "att"],
        ["attid", "0"],
        ["disp", "comp"],
        ["safe", "1"]
      ]) {
        url.searchParams.set(key, entry);
      }
      yield url.href + "&zw";
    }
  }
  function sameOriginal(request2, destination) {
    const target = new URL(destination);
    const expected = new URL(request2);
    const account = (url) => url.pathname.replace(/\/$/u, "");
    return target.origin === GMAIL_ORIGIN && account(target) === account(expected) && ["permmsgid", "th", "view", "attid", "disp", "safe"].every(
      (key) => target.searchParams.get(key) === expected.searchParams.get(key) && target.searchParams.getAll(key).length <= 1
    );
  }
  async function readOriginal(url, signal) {
    const response = await fetch(url, {
      signal,
      mode: "same-origin",
      credentials: "same-origin",
      redirect: "follow",
      cache: "no-store",
      referrerPolicy: "no-referrer"
    });
    if (response.redirected && !sameOriginal(url, response.url)) return { status: "unreadable" };
    if (response.status === 401 || response.status === 403) return { status: "refused" };
    if (response.status === 429 || response.status >= 500) return { status: "unreachable" };
    if (!response.ok || !response.body) return { status: "unreadable" };
    const type = response.headers.get("content-type") ?? "";
    const html = /^text\/html(?:;|$)/iu.test(type);
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let prefix = "";
    let size = 0;
    const scan = newScan();
    const extract = (text) => html ? scanHtml(text, scan) : headerBlock(text);
    try {
      while (size < MAX_RESPONSE_PREFIX) {
        const { done, value } = await reader.read();
        if (done) {
          const source = extract(prefix + decoder.decode());
          return source ? { status: "loaded", source } : { status: "unreadable" };
        }
        const part = value.subarray(0, MAX_RESPONSE_PREFIX - size);
        size += part.byteLength;
        prefix += decoder.decode(part, { stream: true });
        const block = extract(prefix);
        if (block) return { status: "loaded", source: block };
      }
      return { status: "unreadable" };
    } finally {
      void reader.cancel().catch(() => {
      });
    }
  }
  var TELLING = ["refused", "unreadable", "unreachable", "missing-message"];
  var moreTelling = (first, second) => TELLING.indexOf(second) < TELLING.indexOf(first) ? second : first;
  async function loadGmailHeaders(message, location2, signal) {
    let status = "missing-message";
    for (const url of originalUrls(message, location2)) {
      const result = await readOriginal(url, signal).catch(() => ({ status: "unreachable" }));
      signal.throwIfAborted();
      if (result.status === "loaded") return result;
      status = moreTelling(status, result.status);
    }
    return { status };
  }

  // src/ui/guidance.js
  var GROUP_ORDER = [
    { id: "sender", title: "Sender", prefix: "sender-" },
    { id: "links", title: "Links", prefix: "link-" },
    { id: "wording", title: "Wording", prefix: "content-" },
    { id: "files", title: "Files", prefix: "attachment-" },
    { id: "authentication", title: "Authentication", prefix: "header-" },
    { id: "combination", title: "Combined signals", prefix: "combo-" }
  ];
  var WHY = {
    "sender-brand-mismatch": "Anyone can type any name into the From line. The address shows who really sent it.",
    "sender-free-mail": "A free mailbox is presenting itself as that organization.",
    "sender-lookalike": "A domain one or two characters away from a real one is made to pass a quick glance.",
    "sender-own-address": "The display name shows your own address, a trick to make the message look internal.",
    "sender-own-organization": "The display name uses your organisation’s name, but the address is outside it.",
    "sender-first-contact": "This device hasn’t seen mail from this domain before. On its own that is normal.",
    "sender-first-contact-address": "This device hasn’t seen mail from this address before. Anyone can open an account on a free mail service.",
    "sender-brand-regional": "The sender uses a known organization’s name on a country domain this check doesn’t list. Many are the organization’s own sites.",
    "sender-name-address": "Many mail apps show only the name, so an address typed into the name can pass for the real sender. The address after it is who sent the message.",
    "sender-relay-platform": "The sender is genuine, the content was written by someone else. Services like this deliver invoices, shares and signature requests that anyone can write, so only the wording can show a scam.",
    "sender-mixed-script": "Some Cyrillic and Greek letters look exactly like Latin ones. Real names keep to one alphabet, so a mix is made to pass for another name.",
    "sender-name-mixed-script": "Genuine senders write their name in one alphabet. Letters from another alphabet that look the same are used to get a known name past filters.",
    "content-mixed-script": "Genuine mail writes each word in one alphabet. Swapping in look-alike letters from another alphabet hides words such as “password” from filters while they still read normally.",
    "link-mixed-script": "Some Cyrillic and Greek letters look exactly like Latin ones. Real names keep to one alphabet, so a mix is made to pass for another site.",
    "link-file-download": "The file type can run a program, the same risk as an attached program file. Organizations rarely send software by email link.",
    "link-file-disguised": "A document link that leads to a program or a web-page file is a common way to deliver malware or a fake sign-in page.",
    "link-forwards": "The link starts on one site and carries the address of another, so it can forward you somewhere its first part doesn’t suggest. Sign-in and share links often do this harmlessly.",
    "link-user-content": "Anyone can publish a page here for free. Many are genuine projects, forms and surveys, so this adds nothing on its own.",
    "link-domain-mismatch": "The page that opens is not the one the text promises, so a login there may reach someone else.",
    "link-own-domain-mismatch": "The link shows the sender’s own domain but goes elsewhere. Often an unlisted click tracker, sometimes a disguise.",
    "link-lookalike": "An address made to pass a quick glance is a common way to collect passwords.",
    "link-brand-regional": "The message claims an organization and links to that name on a country domain this check doesn’t list.",
    "link-shortener": "The link goes through a shortener, so the final destination is hidden.",
    "link-tracked": "The link goes through an email click tracker, so its final destination is hidden.",
    "link-ip-address": "Organizations link to named sites. A bare number hides who runs the page.",
    "link-unusual-suffix": "The link uses a suffix this check treats as unusual.",
    "link-random-domain": "The link domain looks machine-generated.",
    "link-unrelated-login": "A password typed there goes to whoever runs that site, not to the organization named.",
    "content-urgency": "Pressure to act fast is meant to stop you checking first.",
    "content-sensitive-request": "Organizations you deal with rarely ask for passwords, codes or payment details by email.",
    "content-greeting": "Services you have an account with usually use your name. On its own this is weak.",
    "content-image-only": "Text inside images can’t be read by these checks, so a picture-only email can hide its real message. Scan QR codes only if you trust the sender.",
    "content-hidden-text": "Text styled to be invisible is a trick to fool filters. Some newsletters hide a short preview line the same way.",
    "content-callback": "Callback scams claim a charge and ask you to phone them, where someone talks you into paying or installing software.",
    "content-brand-claim": "Mail from an organization normally comes from that organization’s own domain.",
    "content-mailbox-notice": "Your own mail system does send notices like this, so on its own this adds nothing. It counts only with signs that the notice came from somewhere else.",
    "attachment-risky-type": "The filename uses a type that can run or hide a program.",
    "attachment-macro": "Macros can run code on your computer once you enable them.",
    "attachment-legacy-office": "Older binary Office formats can run macros. They are still common, so this weighs less than a macro-enabled file.",
    "attachment-archive-claim": "A password-protected archive can’t be scanned for malware on the way in.",
    "combo-credential-signin": "Asking for a password next to a sign-in link to someone else’s site is the classic credential-theft pattern.",
    "combo-brand-credential-link": "A brand claim, a credential request and a link problem together are a typical impersonation lure.",
    "combo-payment-context": "Payment requests are common, but together with a different reply address or a link problem they match invoice fraud.",
    "combo-image-only": "Picture-only emails hide their wording from checks; with another warning sign that is a common lure shape.",
    "combo-hidden-text": "Hidden text next to a brand claim or a sensitive request is a common way to slip past filters.",
    "combo-thread-lookalike-payment": "Scammers reply inside a real invoice thread from a domain one letter away and ask for a payment or new bank details.",
    "combo-new-sender-brand": "A first-time sender that claims a brand or your organisation is a common impersonation pattern.",
    "combo-relayed-request": "Scammers send invoices, shares and signature requests through real services so the mail passes every sender check; the request inside is theirs.",
    "combo-user-content-lure": "Anyone can publish here, which is why sign-in pages that collect passwords are often hosted on these platforms.",
    "combo-callback-identity": "A callback request from a sender that falsely claims a brand is a common support scam.",
    "gmail-alert": "Gmail’s notice is separate from this check, which reads the message on its own. A message in Spam is not always phishing.",
    "gmail-danger-alert": "Gmail’s own filters warn about this message. They see things this check can’t, such as reports from other people, though they sometimes warn about genuine mail too.",
    "combo-mailbox-notice": "Your mail system’s notices come from your own organisation or your mail provider and send you to their own sign-in. A notice from elsewhere that links to an unrelated site is a common way to collect mailbox passwords.",
    "combo-brand-opening-link": "Mail from a company comes from that company’s own domain and sends you to its own site. A message that only names the company in its opening, from somewhere else, and asks you to act on an unrelated site is a common way to collect payment details and passwords.",
    "combo-reader-named-link": "A sender that knows you uses your name. Mass phishing has only your address, so it puts the address where a name would be, and its link leads to a site that has nothing to do with the sender.",
    "header-reply-to": "A different reply address can be legitimate. Check where replies will go before sharing sensitive information.",
    "header-other-domain": "Gmail marks such mail with “via” beside the sender. Newsletters and shops often send through a mailing service, but an impersonator can pass these checks for their own domain too. Judge the message by its sender address and links, not by the passing results.",
    "header-spf": "SPF checks whether the sending server may send mail for the sender’s domain. A failure can mean a forged sender, though forwarded mail and mailing lists can also fail.",
    "header-dkim": "DKIM checks the sending domain’s signature. A failure can mean the email was forged or changed on the way, though forwarded mail and mailing lists can also fail.",
    "header-dmarc": "DMARC checks that the From address matches a domain that passed SPF or DKIM. A failure can mean a forged sender, though forwarded mail and mailing lists can also fail."
  };
  var SHORT = {
    "sender-brand-mismatch": "name claims an organization",
    "sender-free-mail": "free mailbox",
    "sender-lookalike": "look-alike sender",
    "sender-own-address": "your address as the name",
    "sender-own-organization": "your organisation’s name",
    "sender-first-contact": "first message from this domain",
    "sender-first-contact-address": "first message from this address",
    "sender-brand-regional": "unlisted country domain",
    "sender-name-address": "another address in the name",
    "sender-relay-platform": "genuine service, third-party text",
    "sender-mixed-script": "mixed-alphabet sender",
    "link-mixed-script": "mixed-alphabet link",
    "sender-name-mixed-script": "mixed-alphabet sender name",
    "content-mixed-script": "mixed-alphabet words",
    "link-user-content": "page anyone can publish",
    "link-forwards": "link forwards elsewhere",
    "link-file-download": "program file link",
    "link-file-disguised": "document link to a risky file",
    "link-domain-mismatch": "link text differs from destination",
    "link-own-domain-mismatch": "link leaves the sender’s domain",
    "link-lookalike": "look-alike link",
    "link-brand-regional": "unlisted country link",
    "link-shortener": "shortened link",
    "link-tracked": "tracked link",
    "link-ip-address": "numeric link address",
    "link-unusual-suffix": "unusual link suffix",
    "link-random-domain": "random-looking link domain",
    "link-unrelated-login": "sign-in link elsewhere",
    "content-urgency": "urgent wording",
    "content-sensitive-request": "sensitive request",
    "content-greeting": "generic greeting",
    "content-image-only": "mostly images",
    "content-hidden-text": "hidden text",
    "content-callback": "callback request",
    "content-brand-claim": "organization claim",
    "content-mailbox-notice": "mailbox notice wording",
    "attachment-risky-type": "risky file type",
    "attachment-macro": "macro document",
    "attachment-legacy-office": "older Office file",
    "attachment-archive-claim": "protected archive",
    "header-reply-to": "different reply address",
    "header-other-domain": "passed for another domain",
    "gmail-alert": "Gmail notice",
    "gmail-danger-alert": "Gmail’s own warning",
    "header-spf": "SPF failed",
    "header-dkim": "DKIM failed",
    "header-dmarc": "DMARC failed"
  };
  function shortName(code) {
    return SHORT[code] ?? (code.startsWith("combo-") ? "combined signals" : "other rule");
  }
  var REASSURANCE = "Reading this message is not the risk. Its links, attachments and replies are.";
  var WEAK_POINTS = 10;
  var FOLD_AFTER = 4;
  var SPECIFIC_ACTIONS = [
    {
      id: "callback",
      text: "Don’t call the number in this message. Use the number on your card, statement or the company’s official site.",
      covers: ["verify"],
      when: (codes) => codes.has("content-callback")
    },
    {
      id: "pay-verify",
      text: "Before paying or changing bank details, confirm through a phone number or contact you already had, not one in this message.",
      covers: ["verify"],
      when: (codes, requests) => requests.has("payment") || requests.has("gift-cards") || requests.has("bank-change")
    },
    {
      id: "sign-in",
      text: "To sign in, type the site’s address yourself or use a bookmark. Don’t use the link in this message.",
      covers: [],
      when: (codes, requests) => requests.has("credentials") || [
        "link-unrelated-login",
        "link-lookalike",
        "link-mixed-script",
        "combo-credential-signin",
        "combo-brand-credential-link",
        "combo-mailbox-notice",
        "combo-brand-opening-link",
        "combo-reader-named-link"
      ].some((code) => codes.has(code))
    },
    {
      id: "attachment",
      text: "Don’t open the attachment, and don’t enable editing, content or macros if it asks.",
      covers: ["avoid"],
      when: (codes) => ["attachment-risky-type", "attachment-macro", "attachment-legacy-office", "attachment-archive-claim"].some(
        (code) => codes.has(code)
      )
    }
  ];
  function adviceFor(findings, { report }) {
    const scored = findings.filter(({ points }) => points > 0);
    const codes = new Set(scored.map(({ code }) => code));
    const requests = new Set(
      scored.flatMap(({ requests: types = [], bankChange: bankChange2 }) => [...types, ...bankChange2 ? ["bank-change"] : []])
    );
    const specific = SPECIFIC_ACTIONS.filter(({ when }) => when(codes, requests));
    const covered = new Set(specific.flatMap(({ covers }) => covers));
    const lines = [...specific, ...RESULT_ACTIONS.filter(({ id }) => id !== "report" && !covered.has(id))].slice(0, 3).map(({ id, text }) => ({ id, text }));
    return report ? [...lines, RESULT_ACTIONS.find(({ id }) => id === "report")] : lines.slice(0, 2);
  }
  var RESULT_ACTIONS = [
    { id: "avoid", text: "Do not open links or attachments in this message." },
    { id: "verify", text: "Confirm the sender through a phone number or site you already use." },
    { id: "report", text: "In Gmail, open the message menu and choose Report phishing." }
  ];
  function whyFor(code) {
    return WHY[code] ?? "This rule matched the visible message.";
  }
  var GROUP_OF = { "header-reply-to": "sender", "gmail-alert": "sender", "gmail-danger-alert": "sender" };
  function groupOf(code) {
    return GROUP_OF[code] ?? GROUP_ORDER.find(({ prefix }) => code.startsWith(prefix))?.id;
  }
  function groupFindings(findings) {
    return GROUP_ORDER.map((group) => ({
      id: group.id,
      title: group.title,
      items: findings.filter((finding) => groupOf(finding.code) === group.id).map((finding) => ({
        code: finding.code,
        points: finding.points,
        details: finding.details,
        why: whyFor(finding.code)
      }))
    })).filter((group) => group.items.length > 0);
  }
  var SUMMARY_NOTES = [SENDER_UNAVAILABLE, LINKS_UNAVAILABLE, IMAGE_NOTE, HIDDEN_TEXT_NOTE];
  function topFindings(findings) {
    return findings.filter(({ points }) => points > 0).map((finding, index) => ({ finding, index })).sort((a, b) => b.finding.points - a.finding.points || a.index - b.index).slice(0, 2).map(({ finding }) => finding);
  }
  var PARTIAL_LABEL = "Not fully checked";
  function isPartial(result, { healthBroken = false } = {}) {
    return isChecked(result) && result.label === LABELS.safe && (healthBroken || (result.coverage ?? []).includes(SENDER_UNAVAILABLE));
  }
  function presentedLabel(result, options = {}) {
    return isPartial(result, options) ? LABELS.unable : shownLabel(result) ?? "Not checked";
  }
  var NOT_CHECKED = "Not checked: attachment contents, the pages behind links, and text inside images.";
  var UNVOUCHED_ADVICE = "If it asks you to sign in, pay or share something, confirm it through a site or phone number you already use.";
  var UNVOUCHED_REASONS = {
    action: "a link that asks you to sign in or open something",
    attachment: "an attachment",
    images: "its text inside images",
    weak: "a weak warning sign"
  };
  function unvouchedReason({ reason, site, moreSites }) {
    if (UNVOUCHED_REASONS[reason]) return UNVOUCHED_REASONS[reason];
    return moreSites > 0 ? `links to ${site} and ${moreSites} more` : `a link to ${site}`;
  }
  function presentUnvouched(unvouched) {
    return {
      note: `First message from ${unvouched.sender}, with ${unvouchedReason(unvouched)}.`,
      advice: UNVOUCHED_ADVICE
    };
  }
  var AUTH_STATUS_LABELS = {
    pass: "Pass",
    fail: "Fail",
    softfail: "Soft fail",
    neutral: "Neutral",
    none: "None",
    policy: "Policy",
    temperror: "Temporary error",
    permerror: "Permanent error",
    hardfail: "Hard fail",
    unavailable: "Unavailable"
  };
  var AUTH_PASSED = "Authentication passed, but that alone does not make an email safe.";
  function authResultSentence(authentication) {
    const methods = authentication?.methods ?? [];
    if (!methods.length) return "";
    const failed = methods.filter(({ status }) => status !== "pass");
    if (!failed.length) return AUTH_PASSED;
    return "Authentication did not pass: " + failed.map(({ method, status }) => method.toUpperCase() + " " + AUTH_STATUS_LABELS[status]).join(", ") + ".";
  }
  function presentResult(result, { sensitivity = "standard", sender = null, chips = [], healthBroken = false, flaggedLinks = 0 } = {}) {
    if (isPartial(result, { healthBroken })) {
      return {
        ...presentResult({ ...result, label: LABELS.unable }, { sensitivity, sender, chips }),
        risk: "not-checked",
        label: PARTIAL_LABEL,
        displayLabel: PARTIAL_LABEL,
        score: "",
        collapsed: true,
        expandable: true,
        partial: true
      };
    }
    const checked = isChecked(result);
    const label = result?.label ?? "Not checked";
    const risky2 = isWarning(label);
    const isUnvouched = checked && shownLabel(result) === UNVOUCHED_LABEL;
    const level = sensitivities[sensitivity] ?? sensitivities.standard;
    const findings = result?.findings ?? [];
    const unverified = result?.unverifiedLinkCount ?? 0;
    const authentication = result?.authentication ?? null;
    const authResult = authResultSentence(authentication);
    const otherDomain = findings.find(({ code }) => code === "header-other-domain");
    const authPrompt = !checked ? "" : !authentication ? "Authentication was not checked." : authentication.binding === "weak" ? "Imported headers are informational." : authentication.methods.every(({ status }) => status === "unavailable") ? authentication.context === "unavailable" ? "Authentication unavailable: no single Gmail report was found for this message." : "Authentication results unavailable." : otherDomain?.domains?.length && otherDomain.fromDomain ? `Authentication passed for ${otherDomain.domains.join(" and ")}, not for ${otherDomain.fromDomain}.` : authentication.methods.some(({ status }) => status === "unavailable") ? "Some authentication results unavailable." : authResult;
    const fold2 = risky2 && findings.length > FOLD_AFTER ? findings.filter(({ points }) => points < WEAK_POINTS) : [];
    const shown = findings.filter((finding) => !fold2.includes(finding));
    return {
      risk: isUnvouched ? "unvouched" : label.toLowerCase().replaceAll(" ", "-"),
      isWarning: risky2,
      label,
      displayLabel: isUnvouched ? UNVOUCHED_LABEL : displayRiskLabel(label),
      unvouched: isUnvouched ? presentUnvouched(result.unvouched) : null,
      coverageNote: SUMMARY_NOTES.map((note) => result?.coverage?.find((text) => text === note)).find(Boolean) ?? "",
      // A low result above links that ask before opening says so beside the label.
      flaggedNote: checked && label === LABELS.safe && flaggedLinks > 0 ? flaggedLinks === 1 ? "1 link asks before opening" : `${flaggedLinks} links ask before opening` : "",
      linkCoverage: unverified === 0 ? "" : unverified === 1 ? "Link destination unverified" : `${unverified} link destinations unverified`,
      // A score of 0 beside a result without a warning reads as "safe", so only a score with something behind it shows.
      score: checked && (risky2 || result.score > 0) ? result.score + " / 100" : "",
      scoreParts: result?.scoreParts ?? null,
      collapsed: checked && label === LABELS.safe,
      expandable: checked && (risky2 || label === LABELS.safe),
      scaleCaption: "Higher means more risk",
      cuts: { suspicious: level.suspicious, likely: level.likely },
      coverage: result?.coverage ?? [],
      emptyRules: checked && findings.length === 0 && (result.coverage?.length ?? 0) === 0,
      limits: checked && !risky2 ? NOT_CHECKED : "",
      groups: groupFindings(shown),
      weak: fold2.length ? {
        count: fold2.length,
        points: fold2.reduce((total, { points }) => total + points, 0),
        names: [...new Set(fold2.map(({ code }) => shortName(code)))]
      } : null,
      reassurance: risky2 ? REASSURANCE : "",
      why: risky2 ? topFindings(findings).map(({ code, details }) => ({ code, text: details[0] ?? "" })) : [],
      trust: result?.trust ?? null,
      authentication,
      authPrompt,
      // The sentence restates the SPF, DKIM and DMARC row, so a view that shows the row leaves it out.
      authPromptRepeatsRow: Boolean(authPrompt) && authPrompt === authResult,
      actions: risky2 ? adviceFor(findings, { report: true }) : !checked && findings.some(({ points }) => points > 0) ? adviceFor(findings, { report: false }) : [],
      sender: sender?.address ? { name: sender.name ?? "", address: sender.address } : null,
      chips
    };
  }
  var COUNT_NAMES = {
    [UNVOUCHED_LABEL]: (count) => count === 1 ? "new sender" : "new senders"
  };
  function threadCounts(labels) {
    if (!Array.isArray(labels) || labels.length < 2) return [];
    const counts = /* @__PURE__ */ new Map();
    for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
    const order = [LABELS.likely, LABELS.suspicious, LABELS.unable, UNVOUCHED_LABEL, "Not checked"];
    return order.filter((label) => counts.has(label)).map((label) => {
      const count = counts.get(label);
      const name = COUNT_NAMES[label]?.(count) ?? label.toLowerCase();
      return { label, count, text: count + " " + name };
    });
  }
  function badgeFor(labels) {
    const present = new Set(labels ?? []);
    if (present.has(LABELS.likely)) return { level: "likely" };
    if (present.has(LABELS.suspicious)) return { level: "suspicious" };
    return { level: "" };
  }

  // src/ui/icons.js
  var SVG = "http://www.w3.org/2000/svg";
  var ICONS = {
    "low-risk": ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z", "m9 12 2 2 4-4"],
    suspicious: [
      "M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z",
      "M12 9v4",
      "M12 17h.01"
    ],
    "likely-phishing": ["M7.9 2h8.2L22 7.9v8.2L16.1 22H7.9L2 16.1V7.9z", "m15 9-6 6", "m9 9 6 6"],
    uncertain: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3", "M12 17h.01"],
    sparkle: ["M12 4q2 6 8 8-6 2-8 8-2-6-8-8 6-2 8-8z"],
    agree: ["M20 6 9 17l-5-5"],
    differ: ["M12 8v5", "M12 16h.01", "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z"],
    chevron: ["m6 9 6 6 6-6"],
    reload: ["M21 12a9 9 0 1 1-9-9c2.5 0 4.9 1 6.7 2.7L21 8", "M21 3v5h-5"],
    "circle-check": ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "m9 12 2 2 4-4"]
  };
  function icon(document2, name, className = "gpc-icon") {
    const svg = document2.createElementNS(SVG, "svg");
    for (const [key, value] of Object.entries({
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      "stroke-width": "2",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "aria-hidden": "true",
      class: className
    }))
      svg.setAttribute(key, value);
    for (const d of ICONS[name]) {
      const path = document2.createElementNS(SVG, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    return svg;
  }

  // src/ui/host.js
  function splitHost(host, registrable) {
    const name = String(host ?? "");
    const domain = String(registrable ?? "");
    if (!domain || name === domain || !name.endsWith("." + domain)) return { prefix: "", domain: name };
    return { prefix: name.slice(0, -domain.length), domain };
  }
  var UNBROKEN_LIMIT = 40;
  var span = (document2, tag, className, text) => {
    const node = document2.createElement(tag);
    node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  function renderHost(document2, host, registrable, className = "gpc-host") {
    const { prefix, domain } = splitHost(host, registrable);
    const node = span(document2, "bdi", className);
    node.setAttribute("translate", "no");
    node.dir = "ltr";
    if (prefix) node.append(span(document2, "span", "gpc-host-prefix", prefix));
    const main = span(document2, "span", "gpc-host-domain", domain);
    if (domain.length > UNBROKEN_LIMIT) main.dataset.long = "true";
    node.append(main);
    return node;
  }

  // src/ui/report.js
  var scoreLabels = {
    identity: "Sender and reply address",
    links: "Links",
    wording: "Wording",
    files: "Files",
    authentication: "Authentication",
    combination: "Combined signals"
  };
  function element(document2, tag, { className, text } = {}) {
    const node = document2.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }
  function renderReport(container, result, options = {}) {
    const document2 = container.ownerDocument;
    const { privateDetails = true } = options;
    const view = presentResult(result, options);
    container.replaceChildren();
    container.dataset.risk = view.risk;
    const summary = options.summaryContainer ?? element(document2, "div", { className: "gpc-summary" });
    summary.replaceChildren();
    summary.dataset.risk = view.risk;
    const label = element(document2, "strong", { className: "gpc-label", text: view.displayLabel });
    if (view.risk === "suspicious" || view.risk === "likely-phishing") {
      label.classList.add("gpc-label-warning");
      label.prepend(icon(document2, view.risk, "gpc-icon gpc-label-icon"));
    }
    summary.append(label);
    if ((options.compact || options.foldDetails) && view.score && view.isWarning) {
      summary.append(
        element(document2, "span", { className: "gpc-summary-note gpc-score gpc-summary-score", text: view.score })
      );
    }
    if (view.unvouched && options.compact)
      summary.append(
        element(document2, "span", { className: "gpc-summary-note gpc-unvouched-note", text: view.unvouched.note })
      );
    if (view.flaggedNote)
      summary.append(
        element(document2, "span", { className: "gpc-link-coverage gpc-flagged-note", text: view.flaggedNote })
      );
    if (view.linkCoverage)
      summary.append(element(document2, "span", { className: "gpc-link-coverage", text: view.linkCoverage }));
    if (view.coverageNote)
      summary.append(element(document2, "span", { className: "gpc-summary-note", text: view.coverageNote }));
    const concise = options.compact === true && view.label === LABELS.safe && view.emptyRules && !view.trust && view.chips.length === 0 && !view.flaggedNote;
    const rowFolded = options.compact === true && !concise || options.foldDetails === true && view.why.length > 0;
    let authNote = null;
    if (view.authPrompt && (!view.authPromptRepeatsRow || rowFolded)) {
      const note = element(document2, "span", { className: "gpc-summary-note", text: view.authPrompt });
      if (view.authPromptRepeatsRow) {
        note.dataset.authResult = "true";
        authNote = note;
      }
      summary.append(note);
    }
    if (!options.summaryContainer) container.append(summary);
    const extra = element(document2, "div", { className: "gpc-extra" });
    container.dataset.concise = String(concise);
    if (concise) {
      summary.append(element(document2, "span", { className: "gpc-summary-note", text: "No matching rules." }));
      if (view.authentication && !view.authentication.methods.every(({ status }) => status === "unavailable"))
        renderAuthentication(summary, view.authentication, { inline: true });
      summary.append(element(document2, "span", { className: "gpc-summary-note gpc-limits", text: view.limits }));
      return { mode: "concise", concise, authNote };
    }
    if (!result) return { mode: "summary", concise, authNote };
    const folded = options.foldDetails === true && view.why.length > 0;
    const privateText = (code, details) => !privateDetails && code === "header-reply-to" ? ["The Reply-To address differs from the From address."] : details;
    if (view.unvouched) {
      const { note, advice } = view.unvouched;
      extra.append(element(document2, "p", { className: "gpc-unvouched-advice", text: `${note} ${advice}` }));
    }
    if (view.why.length) {
      const why = element(document2, "p", { className: "gpc-why-line" });
      why.append(
        element(document2, "strong", { text: "Why" }),
        " ",
        view.why.map(({ code, text }) => privateText(code, [text])[0]).join(" ")
      );
      extra.append(why);
    }
    const actions = view.actions.length ? element(document2, "ol", { className: "gpc-actions" }) : null;
    if (actions) {
      for (const action of view.actions) {
        if (!options.practice || action.id !== "report") actions.append(element(document2, "li", { text: action.text }));
      }
      const guidance = element(document2, "div", { className: "gpc-guidance" });
      guidance.append(element(document2, "strong", { text: "What to do" }), actions);
      if (view.reassurance)
        guidance.append(element(document2, "p", { className: "gpc-reassure", text: view.reassurance }));
      extra.append(guidance);
    }
    if (view.emptyRules) extra.append(element(document2, "p", { className: "gpc-note", text: "No matching rules." }));
    if (view.limits) extra.append(element(document2, "p", { className: "gpc-note gpc-limits", text: view.limits }));
    if (!options.compact && view.sender) {
      const from = element(document2, "p", { className: "gpc-from" });
      from.append(element(document2, "span", { text: "From " }));
      if (view.sender.name) from.append(element(document2, "span", { text: view.sender.name + " " }));
      const address2 = element(document2, "span", { className: "gpc-address", text: view.sender.address });
      address2.setAttribute("translate", "no");
      from.append(address2);
      extra.append(from);
    }
    const pointsText = (points) => `${points > 0 ? "+" : ""}${points}`;
    let authenticationShown = false;
    for (const group of view.groups) {
      const block = element(document2, "div", { className: "gpc-group-block" });
      block.append(
        element(document2, options.compact ? "strong" : "h" + (options.headingLevel ?? 3), {
          className: "gpc-group",
          text: group.title
        })
      );
      const list = element(document2, "ul", { className: "gpc-findings" });
      for (const item of group.items) {
        const row = element(document2, "li", { className: "gpc-finding" });
        privateText(item.code, item.details).forEach((text, index) => {
          const chip = item.code === "link-domain-mismatch" && view.chips.find(({ detail, viaRedirect }) => detail === text && !viaRedirect);
          let content;
          if (chip) {
            content = element(document2, "span", { className: "gpc-link-comparison" });
            content.append(
              "Link text ",
              element(document2, "bdi", { text: chip.visible }),
              " · Destination ",
              renderHost(document2, chip.host, chip.registrable, "gpc-host gpc-address")
            );
          } else content = element(document2, "span", { className: "gpc-detail", text });
          const line = element(document2, "span", { className: "gpc-finding-line" });
          line.append(content);
          if (index === 0)
            line.append(" ", element(document2, "span", { className: "gpc-points", text: pointsText(item.points) }));
          row.append(line);
        });
        row.append(element(document2, "span", { className: "gpc-why", text: item.why }));
        list.append(row);
      }
      block.append(list);
      if (group.id === "authentication" && view.authentication) {
        renderAuthentication(block, view.authentication, { inline: options.compact === true, titled: false });
        authenticationShown = true;
      }
      extra.append(block);
    }
    if (view.weak) {
      const weak = element(document2, "p", { className: "gpc-weak" });
      weak.append(
        `${view.weak.count} weaker ${view.weak.count === 1 ? "sign" : "signs"}: ${view.weak.names.join(", ")} `,
        element(document2, "span", { className: "gpc-points", text: pointsText(view.weak.points) })
      );
      extra.append(weak);
    }
    for (const text of view.coverage) {
      if (text !== view.coverageNote) extra.append(element(document2, "p", { className: "gpc-note", text }));
    }
    if (view.trust) {
      const text = "Trusted sender match" + (privateDetails ? ": " + view.trust.entry : "") + (view.trust.discount ? " (−" + view.trust.discount + " points)." : ".");
      extra.append(element(document2, "p", { className: "gpc-trust", text }));
    }
    if (view.authentication && !authenticationShown)
      renderAuthentication(extra, view.authentication, { inline: options.compact === true });
    const thresholds = `Suspicious from ${view.cuts.suspicious} · Likely phishing from ${view.cuts.likely}`;
    const arithmetic = element(document2, "div", { className: "gpc-arithmetic" });
    if (!options.compact && view.score) {
      const scale = element(document2, "div", { className: "gpc-scale" });
      scale.style.setProperty("--gpc-score", result.score);
      scale.style.setProperty("--gpc-cut-suspicious", view.cuts.suspicious);
      scale.style.setProperty("--gpc-cut-likely", view.cuts.likely);
      scale.setAttribute("role", "img");
      scale.setAttribute(
        "aria-label",
        "Risk score " + result.score + " out of 100. " + view.scaleCaption + ". Suspicious starts at " + view.cuts.suspicious + ". Likely phishing starts at " + view.cuts.likely + "."
      );
      const track = element(document2, "div", { className: "gpc-scale-track" });
      track.append(element(document2, "span", { className: "gpc-scale-fill" }));
      track.append(element(document2, "span", { className: "gpc-scale-mark gpc-scale-suspicious" }));
      track.append(element(document2, "span", { className: "gpc-scale-mark gpc-scale-likely" }));
      scale.append(
        element(document2, "p", { className: "gpc-score", text: view.score }),
        track,
        element(document2, "p", { className: "gpc-note", text: thresholds })
      );
      arithmetic.append(scale);
    } else if (view.score) {
      const numeric = element(document2, "p", { className: "gpc-note gpc-score-summary" });
      if (!view.isWarning) numeric.append(element(document2, "span", { className: "gpc-score", text: view.score }), " · ");
      numeric.append(element(document2, "span", { className: "gpc-thresholds", text: thresholds }), ".");
      arithmetic.append(numeric);
    }
    const applied = Object.entries(view.scoreParts ?? {}).filter(([, points]) => points > 0);
    if (applied.length) {
      const scoreNotes = applied.map(([part, points]) => `${scoreLabels[part]} ${points}`);
      if (view.trust?.discount) scoreNotes.push(`Trust −${view.trust.discount}`);
      if (applied.reduce((total, [, points]) => total + points, 0) - (view.trust?.discount ?? 0) > 100)
        scoreNotes.push("Total capped at 100");
      const caps = view.groups.length || view.weak ? " Category caps apply, so parts can be lower than the weights above." : "";
      const parts = "Applied points · " + scoreNotes.join(" · ") + "." + caps;
      const line = arithmetic.querySelector(".gpc-score-summary");
      if (line) line.append(" " + parts);
      else arithmetic.append(element(document2, "p", { className: "gpc-note", text: parts }));
      if (result.findings.filter(({ code }) => /^header-(?:dmarc|dkim|spf)$/u.test(code)).length > 1) {
        arithmetic.append(
          element(document2, "p", {
            className: "gpc-note",
            text: "Only the strongest authentication failure contributes to the score."
          })
        );
      }
    }
    if (arithmetic.childElementCount) extra.append(arithmetic);
    if (folded) {
      const fold2 = element(document2, "details", { className: "gpc-findings-details" });
      const summary2 = element(document2, "summary");
      summary2.append(element(document2, "span", { text: "Details" }), icon(document2, "chevron", "gpc-icon gpc-chevron"));
      fold2.append(summary2, ...[...extra.children].filter((child) => !child.matches(".gpc-guidance, .gpc-why-line")));
      extra.append(fold2);
      if (authNote) fold2.addEventListener("toggle", () => authNote.hidden = fold2.open);
    }
    container.append(extra);
    return { mode: folded ? "folded" : "full", concise, authNote };
  }
  var methodHelp = {
    spf: "SPF checks whether the server that sent this email is allowed to send mail for the sender’s domain.",
    dkim: "DKIM checks whether the email carries a valid signature from the sending domain and was not changed on the way.",
    dmarc: "DMARC checks whether the domain in the From address matches the one that passed SPF or DKIM. It is the check that catches a forged From address."
  };
  var failedHelp = "the check did not succeed. The sender may be forged; forwarded mail and mailing lists can also fail.";
  var statusHelp = {
    pass: "the check succeeded. A scammer’s own domain can pass too, so this alone does not make an email safe.",
    fail: failedHelp,
    hardfail: failedHelp,
    softfail: "the domain’s owner says this server is probably not allowed to send for it.",
    neutral: "the domain’s owner makes no statement about this server.",
    none: "the sender’s domain has not set this check up.",
    policy: "the receiving service applied its own policy to this result.",
    temperror: "the check could not be completed when the email arrived.",
    permerror: "the domain’s record for this check is missing or broken.",
    unavailable: "this result could not be read from the email’s headers."
  };
  var tipSerial = 0;
  var hoverDismissal = /* @__PURE__ */ new WeakSet();
  function dismissHoveredTips(document2) {
    if (hoverDismissal.has(document2)) return;
    hoverDismissal.add(document2);
    document2.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape") return;
        for (const item of document2.querySelectorAll(".gpc-auth-methods > div:hover:not([data-tip-dismissed])")) {
          if (!item.contains(document2.activeElement)) item.dataset.tipDismissed = "true";
        }
      },
      true
    );
  }
  function methodTip(document2, control, item, method) {
    dismissHoveredTips(document2);
    const tip = element(document2, "span", { className: "gpc-auth-tip" });
    tip.id = "gpc-auth-tip-" + ++tipSerial;
    tip.setAttribute("role", "tooltip");
    tip.append(
      element(document2, "span", { text: methodHelp[method.method] ?? "" }),
      element(document2, "span", {
        text: AUTH_STATUS_LABELS[method.status] + ": " + (statusHelp[method.status] ?? statusHelp.unavailable)
      })
    );
    control.setAttribute("aria-describedby", tip.id);
    control.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || item.dataset.tipDismissed === "true") return;
      event.stopPropagation();
      event.preventDefault();
      item.dataset.tipDismissed = "true";
    });
    const reset = () => {
      delete item.dataset.tipDismissed;
    };
    control.addEventListener("blur", reset);
    item.addEventListener("mouseleave", reset);
    item.addEventListener("mouseenter", reset);
    return tip;
  }
  function renderAuthentication(container, authentication, { inline = false, titled = true } = {}) {
    const document2 = container.ownerDocument;
    const section = element(document2, "section", { className: inline ? "gpc-auth gpc-auth-inline" : "gpc-auth" });
    if (titled) section.append(element(document2, "strong", { text: "Authentication" }));
    else section.setAttribute("aria-label", "Authentication results");
    section.append(
      element(document2, "span", {
        className: "gpc-auth-source",
        text: authentication?.source ?? "Headers not checked"
      })
    );
    if (authentication) {
      const methods = element(document2, "dl", { className: "gpc-auth-methods" });
      for (const method of authentication.methods) {
        const item = element(document2, "div");
        const term = element(document2, "dt");
        const control = element(document2, "button", { className: "gpc-auth-term", text: method.method.toUpperCase() });
        control.type = "button";
        term.append(control);
        item.append(term);
        const value = element(document2, "dd", { text: AUTH_STATUS_LABELS[method.status] });
        value.dataset.status = method.status;
        if (method.reported?.length) {
          const summary = "Reported: " + method.reported.map((status) => AUTH_STATUS_LABELS[status]).join(", ");
          value.append(element(document2, "small", { className: "gpc-auth-reported", text: summary }));
        }
        item.append(value, methodTip(document2, control, item, method));
        methods.append(item);
      }
      section.append(methods);
      const note = authentication.binding === "weak" ? "Only the sender matched. These reports are informational." : authentication.context === "unavailable" ? "No single Gmail report was found in these headers." : "";
      if (note) section.append(element(document2, "p", { className: "gpc-note", text: note }));
    }
    container.append(section);
  }

  // src/ui/link-evidence.js
  function linkChips(links, { senderAddress } = {}) {
    const senderOrganization = senderDomain(senderAddress)?.organization;
    const chips = [];
    const seen = /* @__PURE__ */ new Set();
    for (const link of links ?? []) {
      if (chips.length === 4) break;
      const info = inspectLink(link, defaultCatalog, { senderOrganization, explainMismatch: true });
      if (!info.mismatch) continue;
      const detail = info.mismatchDetail;
      if (seen.has(detail)) continue;
      seen.add(detail);
      const clean2 = String(link.text ?? "").replace(/\s+/gu, " ").trim();
      const visible2 = clean2.length > 80 ? clean2.slice(0, 79).trimEnd() + "…" : clean2;
      chips.push({
        detail,
        visible: visible2,
        host: info.destination.host,
        registrable: info.destination.isIp ? info.destination.host : info.destination.organization,
        mismatch: true,
        ...info.unverified && { viaRedirect: true }
      });
    }
    return chips;
  }

  // src/ai/messages.js
  var AI_REVIEW = "ai-review";
  var AI_CANCEL = "ai-cancel";
  var AI_AVAILABILITY = "ai-availability";

  // src/ai/signals.js
  var findingCodes = /* @__PURE__ */ new Set([
    "sender-brand-mismatch",
    "sender-free-mail",
    "sender-lookalike",
    "sender-own-address",
    "sender-own-organization",
    "sender-first-contact",
    "sender-brand-regional",
    "sender-name-address",
    "sender-mixed-script",
    // The code only: the disguised words and the borrowed alphabet are never sent.
    "sender-name-mixed-script",
    "link-mixed-script",
    "content-mixed-script",
    "link-user-content",
    "link-forwards",
    "link-file-download",
    "link-file-disguised",
    "combo-user-content-lure",
    "sender-relay-platform",
    "combo-relayed-request",
    "link-brand-regional",
    "link-domain-mismatch",
    "link-own-domain-mismatch",
    "link-lookalike",
    "link-ip-address",
    "link-random-domain",
    "link-shortener",
    "link-tracked",
    "link-unrelated-login",
    "link-unusual-suffix",
    "content-brand-claim",
    "content-greeting",
    "content-callback",
    "content-image-only",
    "content-hidden-text",
    "content-sensitive-request",
    "content-urgency",
    "attachment-archive-claim",
    "attachment-macro",
    "attachment-legacy-office",
    "attachment-risky-type",
    "header-reply-to",
    "header-spf",
    "header-dkim",
    "header-dmarc",
    // The fact only: the domains the checks passed for are never sent.
    "header-other-domain",
    "combo-credential-signin",
    "combo-brand-credential-link",
    "combo-payment-context",
    "combo-callback-identity",
    "combo-image-only",
    "combo-hidden-text",
    "combo-new-sender-brand",
    "combo-thread-lookalike-payment",
    // Gmail's own notice box: the codes only. Its quoted words are page text and are never sent.
    "gmail-alert",
    "gmail-danger-alert",
    "content-mailbox-notice",
    "combo-mailbox-notice",
    "combo-brand-opening-link",
    // The code only: that the message names the reader is sent, never the address it names or the sites involved.
    "combo-reader-named-link"
  ]);

  // src/ai/payload.js
  var STATUSES = /* @__PURE__ */ new Set([
    "pass",
    "fail",
    "softfail",
    "neutral",
    "none",
    "policy",
    "temperror",
    "permerror",
    "hardfail",
    "unavailable",
    "not-checked"
  ]);
  var METHODS2 = ["spf", "dkim", "dmarc"];
  var BRANDS = new Set(defaultCatalog.brands.map(({ name }) => name));
  var HOSTNAME = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9-]{2,63}$/u;
  var EXTENSION = /^[a-z0-9]{1,10}$/u;
  var LIST_CAP = 10;
  var LINK_COUNT_CAP = 1e3;
  var LINK_PROFILE = ["senderDomain", "otherDomains", "unverified", "signIn", "offDomainSignIn", "download"];
  var RESEMBLES = ["own-or-trusted-domain", "earlier-thread-participant"];
  var SUBJECT_LIMIT = 1e3;
  var EMAIL_BODY_LIMIT = 2e4;
  var NAME_LIMIT = 200;
  var ADDRESS_LIMIT = 320;
  var isHostname = (value) => typeof value === "string" && value.length <= 253 && HOSTNAME.test(value);
  function messageContext(snapshot) {
    const catalog = defaultCatalog;
    const links = snapshot.links ?? [];
    let signIns;
    const refuseExemption = (claimed) => (signIns ??= signInDestinations(links, catalog)).some((organization) => !claimed.domains.includes(organization));
    const { brand, domain } = checkSender(snapshot.sender, catalog, { refuseExemption });
    const { bodyBrand, requests } = checkContent(snapshot.text, domain, brand, catalog.brands, {
      refuseExemption,
      freeMail: catalog.freeMail
    });
    return { claimsBrand: (brand ?? bodyBrand)?.name ?? null, requests };
  }
  function extensionOf(name) {
    const trimmed = String(name).replace(new RegExp("\\p{Cf}", "gu"), "").trim().replace(/[. ]+$/u, "");
    const match = /\.([a-z0-9]+)$/iu.exec(trimmed)?.[1].toLowerCase();
    return match && EXTENSION.test(match) ? match : null;
  }
  function linkWeight(flags) {
    if (["mismatch", "lookalike", "ip-address"].some((flag) => flags.includes(flag))) return 4;
    if (flags.includes("sign-in")) return flags.includes("sender-domain") ? 2 : 3;
    return ["tracked", "shortened", "download"].some((flag) => flags.includes(flag)) ? 1 : 0;
  }
  function linkEvidence(links, senderOrganization) {
    const entries = [];
    for (const link of links.slice(0, LINK_COUNT_CAP)) {
      const inspected = inspectLink(link, defaultCatalog);
      if (inspected.kind === "skip") continue;
      const destination = inspected.destination && !inspected.unverified ? inspected.destination : null;
      const impersonation = destination && !destination.isIp && destination.organization !== senderOrganization && findImpersonation(destination, defaultCatalog.brands);
      const flags = [
        inspected.signIn && "sign-in",
        inspected.download && "download",
        inspected.mismatch && "mismatch",
        inspected.tracker && !inspected.shortener && "tracked",
        inspected.shortener && "shortened",
        impersonation && impersonation.kind !== "regional" && "lookalike",
        destination?.isIp && "ip-address",
        destination && senderOrganization && destination.organization === senderOrganization && "sender-domain"
      ].filter(Boolean);
      const shown = inspected.shown?.[0]?.organization?.toLowerCase() ?? null;
      entries.push({
        inspected,
        evidence: {
          shown: shown && isHostname(shown) ? shown : null,
          destination: destination && !destination.isIp && isHostname(destination.organization) ? destination.organization : null,
          flags
        }
      });
    }
    return entries.map((entry, index) => ({ ...entry, index })).sort((a, b) => linkWeight(b.evidence.flags) - linkWeight(a.evidence.flags) || a.index - b.index);
  }
  function findingDetail({ brand, resembles }) {
    if (typeof brand === "string" && BRANDS.has(brand)) return { brand };
    if (RESEMBLES.includes(resembles)) return { resembles };
    return {};
  }
  function buildPayload({ result, snapshot }) {
    const methods = new Map((result.authentication?.methods ?? []).map(({ method, status }) => [method, status]));
    const authentication = Object.fromEntries(
      METHODS2.map((method) => {
        const status = result.authentication ? methods.get(method) ?? "unavailable" : "not-checked";
        return [method, STATUSES.has(status) ? status : "unavailable"];
      })
    );
    const domain = senderDomain(snapshot?.sender?.address);
    const linkProfile = Object.fromEntries(LINK_PROFILE.map((key) => [key, 0]));
    const ordered = linkEvidence(snapshot?.links ?? [], domain?.organization);
    for (const { inspected, evidence: evidence2 } of ordered) {
      if (inspected.signIn) linkProfile.signIn++;
      if (inspected.download) linkProfile.download++;
      if (!inspected.destination || inspected.unverified) {
        linkProfile.unverified++;
        continue;
      }
      if (domain?.organization) {
        if (evidence2.flags.includes("sender-domain")) linkProfile.senderDomain++;
        else {
          linkProfile.otherDomains++;
          if (inspected.signIn) linkProfile.offDomainSignIn++;
        }
      }
    }
    const evidence = [];
    const seen = /* @__PURE__ */ new Set();
    for (const { evidence: item } of ordered) {
      const key = JSON.stringify(item);
      if (seen.has(key)) continue;
      seen.add(key);
      evidence.push(item);
      if (evidence.length === LIST_CAP) break;
    }
    const domains = [...new Set(ordered.map(({ evidence: item }) => item.destination).filter(Boolean))].slice(
      0,
      LIST_CAP
    );
    const types = (snapshot?.attachments ?? []).map(extensionOf).filter(Boolean);
    const message = messageContext(snapshot ?? {});
    const report = result.authentication;
    const reply = result.findings.find(({ code }) => code === "header-reply-to");
    const authenticationSource = !report ? "not-checked" : !gmailReported(report) ? "unverified" : headerOrigin(report);
    const replyTo = !report ? "not-checked" : report.binding !== "strong" ? "unverified" : report.replyTo ?? (reply ? "different-organization" : "no-difference-reported");
    return {
      findings: result.findings.filter(({ code }) => findingCodes.has(code)).map((finding) => ({
        code: finding.code,
        count: finding.details.length > 1 ? "several" : "one",
        ...findingDetail(finding)
      })),
      partial: result.coverage.length > 0,
      authentication,
      sender: {
        domain: domain && !domain.isIp && isHostname(domain.organization.toLowerCase()) ? domain.organization.toLowerCase() : null,
        claimsBrand: message.claimsBrand
      },
      links: { count: ordered.length, domains, evidence },
      attachments: { types: [...new Set(types)].slice(0, LIST_CAP) },
      context: {
        authenticationSource,
        replyTo,
        requests: message.requests,
        links: linkProfile,
        signals: {
          imagesOnly: snapshot?.images?.mostlyImages === true,
          hiddenText: snapshot?.hiddenText === true,
          firstContact: result.findings.some(({ code }) => code === "sender-first-contact")
        }
      }
    };
  }
  var B3 = "(?<![\\p{L}\\p{N}])";
  var E3 = "(?![\\p{L}\\p{N}])";
  var STRONG_LABELS = [
    "password",
    "passcode",
    "pin",
    "one-time (?:pass)?code",
    "one-time password",
    "otp",
    "(?:verification|security|login|sign-in|access|authentication|confirmation|2fa) code",
    "passwort",
    "kennwort",
    "einmal(?:code|passwort)",
    "(?:best(?:ä|a|ae)tigungs|sicherheits|verifizierungs|anmelde)code",
    "tan",
    "mot de passe",
    "code (?:de (?:v[ée]rification|s[ée]curit[ée]|confirmation|connexion)|pin|[àa] usage unique)",
    "contrase(?:ñ|n)a",
    "clave",
    "c(?:ó|o)digo (?:de (?:verificaci(?:ó|o)n|seguridad|confirmaci(?:ó|o)n|acceso)|pin)",
    "senha",
    "palavra-passe",
    "c(?:ó|o)digo (?:de (?:verifica(?:çã|ca)o|seguran(?:ç|c)a|confirma(?:çã|ca)o|acesso))",
    "codice (?:di (?:verifica|sicurezza|conferma|accesso)|pin|otp)",
    "hesl(?:o|a|em)",
    "(?:ov(?:ě|e)řovac(?:í|i)|ov(?:ě|e)rovaci|bezpe(?:č|c)nostn(?:í|i)|jednor(?:á|a)zov(?:ý|y)|potvrzovac(?:í|i)|p(?:ř|r)ihla(?:š|s)ovac(?:í|i)) k(?:ó|o)d"
  ];
  var WEAK_LABELS = ["code", "k(?:ó|o)d", "c(?:ó|o)digo", "codice"];
  var VERB = "(?:is|ist|lautet|est|es|(?:é|e)|(?:è|e)|je|zn(?:í|i))";
  var strongLabel = new RegExp(B3 + "(?:" + STRONG_LABELS.join("|") + ")" + E3, "iu");
  var labelledValue = new RegExp(
    B3 + "(?:(?:" + STRONG_LABELS.join("|") + ")(\\s{0,3}[:=]\\s{0,3}|\\s{1,3}" + VERB + "\\s{1,3}|\\s{1,3})|(?:" + WEAK_LABELS.join("|") + ")(\\s{0,3}[:=]\\s{0,3}|\\s{1,3}" + VERB + `\\s{1,3}))([^\\s<>"']{3,64})`,
    "giu"
  );
  var standaloneCode = /(?<![\p{L}\p{N}#$€£+\-/.,:])(?<!\d[ .-])\d{4,8}(?![\p{L}\p{N}])(?![ .-]?\d)(?![.,]\d)(?!\s?(?:%|€|\$|usd|eur|gbp|kč|czk))/giu;
  var REDACTED = "[redacted]";
  function redactSecrets(text) {
    const labelled = String(text).replace(labelledValue, (match, strongSeparator, weakSeparator, value) => {
      const separator = strongSeparator ?? weakSeparator;
      const trailing = /[.,;:)]$/u.test(value) ? value.slice(-1) : "";
      const secret = trailing ? value.slice(0, -1) : value;
      if (!/[:=]/u.test(separator) && !/\d/u.test(secret)) return match;
      return match.slice(0, match.length - value.length) + REDACTED + trailing;
    });
    return labelled.replace(
      /[^.!?\n]+[.!?\n]*/gu,
      (sentence) => strongLabel.test(sentence) ? sentence.replace(standaloneCode, (digits) => /^(?:19|20)\d\d$/u.test(digits) ? digits : REDACTED) : sentence
    );
  }
  function headAndTail(body) {
    if (body.length <= EMAIL_BODY_LIMIT) return body;
    const marker = (count) => `
[… ${count.toLocaleString("en-US")} characters omitted …]
`;
    const tailLength = Math.floor(EMAIL_BODY_LIMIT / 4);
    const headLength = EMAIL_BODY_LIMIT - tailLength - marker(body.length).length;
    return body.slice(0, headLength) + marker(body.length - headLength - tailLength) + body.slice(-tailLength);
  }
  function buildEmailContext(snapshot, subject) {
    const body = redactSecrets(snapshot?.text ?? "");
    const cleanSubject = redactSecrets(subject);
    const { name = "", address: address2 = "" } = snapshot?.sender ?? {};
    return {
      subject: cleanSubject.slice(0, SUBJECT_LIMIT),
      sender: { name: name.slice(0, NAME_LIMIT), address: address2.slice(0, ADDRESS_LIMIT) },
      body: headAndTail(body),
      truncated: cleanSubject.length > SUBJECT_LIMIT || body.length > EMAIL_BODY_LIMIT || name.length > NAME_LIMIT || address2.length > ADDRESS_LIMIT
    };
  }

  // src/ui/ai-disclosure.js
  function createEmailPreview(document2) {
    const make = (tag, className, text) => element(document2, tag, { className, text });
    const details = make("details", "gpc-email-preview");
    const summary = make("summary");
    const summaryLabel = make("span", "", "Preview email content");
    summary.append(summaryLabel, icon(document2, "chevron", "gpc-icon gpc-chevron"));
    const subject = make("bdi");
    const sender = make("span");
    const senderName = make("bdi");
    const senderAddress = make("bdi");
    senderAddress.dir = "ltr";
    senderAddress.setAttribute("translate", "no");
    const body = make("div", "gpc-email-body");
    body.tabIndex = 0;
    body.setAttribute("role", "group");
    body.setAttribute("aria-label", "Email body text to send");
    body.dir = "auto";
    const identity = make("div", "gpc-email-identity");
    for (const [label, value] of [
      ["Subject", subject],
      ["Sender", sender]
    ]) {
      const line = make("p");
      line.append(make("strong", "", label + " "), value);
      identity.append(line);
    }
    details.append(summary, identity, body);
    return {
      details,
      paint(email) {
        details.hidden = !email;
        if (!email) details.open = false;
        if (body.textContent !== (email?.body ?? "")) body.textContent = email?.body ?? "";
        subject.textContent = email?.subject || "None available";
        senderName.textContent = email?.sender.name ?? "";
        senderAddress.textContent = email?.sender.address ?? "";
        const parts = [email?.sender.name && senderName, email?.sender.address && senderAddress].filter(Boolean);
        sender.replaceChildren(...parts.flatMap((part, index) => index ? [" · ", part] : [part]));
        if (email && !parts.length) sender.textContent = "None available";
        summaryLabel.textContent = email ? `Preview email content (${email.body.length.toLocaleString()} characters of body text)` : "Preview email content";
      }
    };
  }
  var REDACTION_NOTE = "Labelled passwords and codes only; other secrets can remain.";
  var SETTINGS_TIP = "To make the summary-only review the default, turn off “Include the email in AI reviews by default” in Settings.";
  function routeLine(route2, account = "") {
    return account ? `${route2}. Billed to your ${account} account.` : `${route2}.`;
  }
  function consentRows({ includeEmail, email = null, route: route2 = "", account = "" }) {
    const body = email ? ` (${email.body.length.toLocaleString()} characters${email.truncated ? ", shortened to its start and end" : ""})` : "";
    const rows = [
      [
        "Sends",
        includeEmail ? `The check summary, plus the subject, sender address and body text${body}, which can include quoted replies.` : "The check summary, with the sender and link domains. No email text."
      ]
    ];
    if (route2) rows.push(["To", routeLine(route2, account)]);
    if (includeEmail) rows.push(["Redacted", REDACTION_NOTE]);
    return rows;
  }
  function renderConsent(list, rows, { model = "" } = {}) {
    const { ownerDocument: document2 } = list;
    list.replaceChildren();
    for (const [label, value] of rows) {
      const definition = element(document2, "dd");
      const at = model && label === "To" ? value.lastIndexOf(model) : -1;
      if (at >= 0)
        definition.append(
          value.slice(0, at),
          element(document2, "strong", { className: "gpc-ai-model", text: model }),
          value.slice(at + model.length)
        );
      else definition.textContent = value;
      if (label === "To") definition.dataset.row = "route";
      list.append(element(document2, "dt", { text: label }), definition);
    }
  }
  var RESEMBLES_TEXT = {
    "own-or-trusted-domain": "your own or a trusted domain",
    "earlier-thread-participant": "an earlier sender in this conversation"
  };
  var describeLink = ({ shown, destination, flags }) => (shown ? `“${shown}” → ` : "") + (destination ?? "hidden destination") + (flags.length ? ` (${flags.join(", ")})` : "");
  function renderAiDisclosure(list, payload) {
    const { ownerDocument: document2 } = list;
    list.replaceChildren();
    if (!payload) return;
    const auth = Object.entries(payload.authentication).map(([method, status]) => `${method.toUpperCase()} ${status === "not-checked" ? "Not checked" : status}`).join(" · ");
    const rows = [
      [
        "Rule findings",
        payload.findings.length ? `${payload.findings.length} matched rules with occurrence counts` : "None"
      ],
      [
        "Finding details",
        payload.findings.filter((item) => item.brand || item.resembles).map((item) => `${item.code}: ${item.brand ?? RESEMBLES_TEXT[item.resembles]}`).join("; ") || "None"
      ],
      ["Check coverage", payload.partial ? "Partial" : "No coverage gaps reported"],
      ["Authentication", auth],
      ["Sender domain", payload.sender.domain ?? "Unavailable"],
      ["Claimed brand", payload.sender.claimsBrand ?? "None identified"],
      ["Link count", String(payload.links.count)],
      ["Link domains", payload.links.domains.join(", ") || "None identified"],
      ["Link evidence", payload.links.evidence.map(describeLink).join("; ") || "None"],
      ["Attachment types", payload.attachments.types.join(", ") || "None identified"]
    ];
    if (payload.context) {
      const context = payload.context;
      const readable = (value) => value === "not-checked" ? "Not checked" : value.replaceAll("-", " ");
      rows.push(
        ["Header source", readable(context.authenticationSource)],
        ["Reply-To relationship", readable(context.replyTo)],
        ["Request cues", context.requests.map(readable).join(", ") || "None identified"],
        [
          "Link context",
          `${context.links.senderDomain} on sender domain, ${context.links.otherDomains} on other domains, ${context.links.unverified} unverified`
        ],
        [
          "Link actions",
          `${context.links.signIn} sign-in (${context.links.offDomainSignIn} off domain), ${context.links.download} download`
        ],
        [
          "Message signals",
          [
            context.signals.imagesOnly && "mostly images",
            context.signals.hiddenText && "hidden text",
            context.signals.firstContact && "first message from this domain"
          ].filter(Boolean).join(", ") || "None"
        ]
      );
    }
    if (payload.email) {
      rows.push([
        "Email content",
        "Visible subject, sender name and address, and body text" + (payload.email.truncated ? ", shortened to its start and end" : "") + ". Labelled passwords and codes appear as [redacted]."
      ]);
    }
    for (const [label, value] of rows) {
      list.append(element(document2, "dt", { text: label }), element(document2, "dd", { text: value }));
    }
  }

  // src/session/review.js
  var REVIEW_COPY = {
    busy: "An AI check is already in progress for this message.",
    disconnected: "The AI connection changed. Check Settings and open a fresh preview.",
    unreadable: "The encrypted token could not be read. Reconnect the provider in Settings.",
    unavailable: "Encrypted storage is not available right now. Try again in a moment.",
    canceled: "The AI check was canceled.",
    stopped: "The review stopped before the model answered. Try again."
  };
  var VERDICTS = {
    "low-risk": "Low risk",
    suspicious: "Suspicious",
    "likely-phishing": "Likely phishing",
    uncertain: "Uncertain"
  };
  var EVIDENCE = {
    "sender-identity": "Sender identity",
    "link-destination": "Link destination",
    "request-wording": "Request wording",
    attachment: "Attachment",
    authentication: "Authentication",
    "reviewer-instruction": "Instruction to the reviewer"
  };
  function reviewFailureText({ response, isContextLost, isAddressRoute: isAddressRoute2, fallback, blocked: blocked2 }) {
    if (response?.error) return response.error;
    if (isContextLost) return blocked2;
    return isAddressRoute2 && response == null ? REVIEW_COPY.stopped : fallback;
  }

  // src/ui/ai-verdict.js
  var LOCAL = { [LABELS.safe]: "low-risk", [LABELS.suspicious]: "suspicious", [LABELS.likely]: "likely-phishing" };
  var AI_LOW_RISK_CAVEAT = "An opinion on the data it was sent, not a guarantee.";
  var reviewTime = new Intl.DateTimeFormat(void 0, { dateStyle: "medium", timeStyle: "short" });
  function verdictView({ verdict, reason, evidence, localLabel }) {
    const local = LOCAL[localLabel] ?? (localLabel === UNVOUCHED_LABEL ? "unvouched" : void 0);
    const isIncomparable = !local || local === "unvouched" && verdict === "low-risk";
    const agreement = verdict === "uncertain" || isIncomparable ? null : local === verdict ? { agrees: true, text: "Matches the local check" } : { agrees: false, text: `Local check: ${displayRiskLabel(localLabel)}` };
    const tags = (Array.isArray(evidence) ? evidence : []).filter((id) => Object.hasOwn(EVIDENCE, id)).map((id) => ({ id, label: EVIDENCE[id] }));
    return { label: VERDICTS[verdict], reason, agreement, evidence: tags };
  }
  function renderAiVerdict(container, { verdict, reason, evidence, localLabel, note, review, previous = false, animate = false }) {
    const { ownerDocument: document2 } = container;
    const view = verdictView({ verdict, reason, evidence, localLabel });
    const card = element(document2, "div", { className: "gpc-ai-verdict" });
    card.dataset.verdict = verdict;
    card.dataset.animate = String(animate);
    if (view.agreement?.agrees === false) {
      card.dataset.conflict = "true";
      card.append(element(document2, "strong", { className: "gpc-ai-conflict", text: "The checks disagree" }));
      card.append(
        element(document2, "p", {
          className: "gpc-ai-verdict-note",
          text: note ? `${note} ${RESULT_ACTIONS[0].text}` : RESULT_ACTIONS[0].text
        })
      );
    }
    const head = element(document2, "div", { className: "gpc-ai-verdict-head" });
    const shape = view.agreement?.agrees === false ? "differ" : verdict === "low-risk" ? "circle-check" : verdict;
    head.append(
      icon(document2, shape, "gpc-icon gpc-ai-verdict-icon"),
      element(document2, "strong", { className: "gpc-ai-verdict-label", text: view.label })
    );
    if (view.agreement) {
      const chip = element(document2, "span", { className: "gpc-ai-agreement" });
      chip.dataset.agrees = String(view.agreement.agrees);
      chip.append(icon(document2, view.agreement.agrees ? "agree" : "differ"), view.agreement.text);
      head.append(chip);
    }
    card.append(head, element(document2, "p", { className: "gpc-ai-reason", text: view.reason }));
    if (view.evidence.length) {
      const list = element(document2, "div", { className: "gpc-ai-evidence" });
      list.setAttribute("role", "list");
      list.setAttribute("aria-label", "Evidence the AI named");
      const lead = element(document2, "span", { className: "gpc-ai-evidence-lead", text: "Based on" });
      lead.setAttribute("aria-hidden", "true");
      list.append(lead);
      for (const { id, label } of view.evidence) {
        const item = element(document2, "span", { text: label });
        item.setAttribute("role", "listitem");
        item.dataset.evidence = id;
        list.append(item);
      }
      card.append(list);
    }
    if (verdict === "low-risk")
      card.append(element(document2, "p", { className: "gpc-ai-caveat", text: AI_LOW_RISK_CAVEAT }));
    if (review?.startedAt)
      card.append(
        element(document2, "p", {
          className: "gpc-note gpc-review-scope",
          text: `${previous ? "Previous review" : "Reviewed"} · ${review.includeEmail ? "Check summary and email" : "Check summary only"} · ${reviewTime.format(review.startedAt)}`
        })
      );
    container.append(card);
  }

  // src/session/one-click.js
  var ONE_CLICK_COPY = {
    label: "Send to the AI in one click",
    send: "Send for AI review",
    pending: "AI review in progress",
    canceled: "AI review canceled. The provider may already have received the email.",
    off: "One-click sending is off. Choose Review with AI to see a preview first.",
    needsProvider: "Connect an AI provider above to turn this on.",
    alwaysEmail: "One-click reviews always include the email.",
    stale: "The message changed. Choose Send for AI review to send the updated data.",
    whatWasSent: "What was sent",
    dataSent: "Data sent (JSON)"
  };
  var sendNow = (providerName) => ({
    label: ONE_CLICK_COPY.send,
    ariaLabel: `${ONE_CLICK_COPY.send}: sends this email to ${providerName} now`,
    title: `Sends this email to ${providerName} now, without a preview`,
    disabled: false
  });
  var plain = (label, disabled = false) => ({ label, ariaLabel: null, title: null, disabled });
  function aiToggleView({ open = false, kind = "", notice = "", oneClick = false, providerName = "" }) {
    if (oneClick && kind === "loading") return plain(ONE_CLICK_COPY.pending, true);
    if (open) return plain("Hide AI review");
    if (kind === "loading") return plain(ONE_CLICK_COPY.pending);
    if (kind === "success") return plain("AI review ready");
    if (kind === "error" || kind === "canceled" || notice) return plain("See AI review status");
    return oneClick ? sendNow(providerName) : plain("Review with AI");
  }
  function retryLabel({ kind = "", oneClick = false }) {
    if (kind === "success") return "Start another AI review";
    return oneClick ? ONE_CLICK_COPY.send : "Review data again";
  }
  function sentProviderName(record) {
    return record.providerName ?? record.account;
  }
  function sentNote(providerName) {
    return {
      text: `Sent to ${providerName} without a preview because “${ONE_CLICK_COPY.label}” is on.`,
      link: "Open AI settings"
    };
  }

  // src/ui/inline-ai.js
  function createInlineAi(document2, id, actions) {
    const make = (tag, className, text) => element(document2, tag, { className, text });
    function button(text, action, className = "") {
      const control = make("button", `gpc-button ${className}`, text);
      control.type = "button";
      control.addEventListener("click", (event) => {
        if (!event.isTrusted) return;
        event.stopPropagation();
        action();
      });
      return control;
    }
    const panel = make("section", "gpc-ai-inline");
    panel.id = `gpc-ai-${id}`;
    panel.setAttribute("aria-label", "AI second opinion");
    const heading = make("header", "gpc-ai-heading");
    const title = make("h3", "gpc-ai-title");
    title.append(icon(document2, "sparkle"), "AI second opinion");
    title.tabIndex = -1;
    heading.append(title);
    const feedback = make("p", "gpc-feedback");
    feedback.setAttribute("role", "status");
    const opinion = make("div", "gpc-ai-opinion");
    opinion.setAttribute("aria-live", "polite");
    const retry = button("Review data again", actions.prepare);
    const summaryOnly = button("Preview summary only", actions.summary);
    const settingsLink = button("Open AI settings", actions.settings);
    const recovery = make("div", "gpc-ai-recovery");
    recovery.append(retry, summaryOnly, settingsLink);
    let stop, sent, sentLine, sentText, sentSettings, sentInspect, sentDetails, sentSummary, sentConsent, sentEmail, sentJson, sentData, sentJsonSummary;
    function buildSent() {
      stop = button("Cancel", actions.cancelReview, "gpc-ai-cancel");
      sent = make("div", "gpc-ai-sent");
      sentLine = make("p", "gpc-ai-hint");
      sentText = make("span");
      sentSettings = make("button", "gpc-text-button");
      sentSettings.type = "button";
      sentSettings.addEventListener("click", (event) => {
        if (!event.isTrusted) return;
        event.stopPropagation();
        actions.settings();
      });
      sentInspect = make("div", "gpc-ai-inspect");
      sentDetails = make("details", "gpc-ai-sent-details");
      sentSummary = make("summary");
      sentSummary.append(make("h4", "", ONE_CLICK_COPY.whatWasSent), icon(document2, "chevron", "gpc-icon gpc-chevron"));
      sentConsent = make("dl", "gpc-ai-consent");
      sentEmail = createEmailPreview(document2);
      sentJson = make("details");
      sentData = make("pre", "gpc-ai-json");
      sentData.tabIndex = 0;
      sentData.setAttribute("role", "group");
      sentData.setAttribute("translate", "no");
      sentData.setAttribute("aria-label", "Exact message data sent");
      sentJsonSummary = make("summary", "", ONE_CLICK_COPY.dataSent);
      sentJsonSummary.append(icon(document2, "chevron", "gpc-icon gpc-chevron"));
      sentJson.append(sentJsonSummary, sentData);
      sentDetails.append(sentSummary, sentConsent, sentEmail.details, sentJson);
      sentInspect.append(sentDetails);
      sent.append(sentLine, sentInspect);
      recovery.prepend(stop);
      panel.insertBefore(sent, recovery);
    }
    const preview = make("div", "gpc-ai-preview");
    const fields = make("dl", "gpc-ai-fields");
    const receives = make("details", "gpc-ai-receives");
    const receivesSummary = make("summary");
    receivesSummary.append(make("h4", "", "What the AI receives"));
    receives.append(receivesSummary, fields);
    const sharing = make("div", "gpc-ai-sharing");
    const option = make("label", "gpc-ai-email-choice");
    const email = make("input");
    const consent = make("dl", "gpc-ai-consent");
    const hint = make("p", "gpc-ai-hint");
    const routeNotes2 = make("p", "gpc-ai-hint");
    const emailPreview = createEmailPreview(document2);
    consent.id = `${panel.id}-consent`;
    email.type = "checkbox";
    email.setAttribute("aria-describedby", consent.id);
    option.append(email, "Include full visible email context");
    sharing.append(option, consent, routeNotes2, hint);
    const footer = make("div", "gpc-ai-footer");
    const inspect2 = make("div", "gpc-ai-inspect");
    const json = make("details");
    const data = make("pre", "gpc-ai-json");
    data.tabIndex = 0;
    data.setAttribute("role", "group");
    data.setAttribute("translate", "no");
    data.setAttribute("aria-label", "Exact message data to send");
    json.append(make("summary", "", "Data to send (JSON)"), data);
    for (const summary of [receivesSummary, json.querySelector("summary")]) {
      summary.append(icon(document2, "chevron", "gpc-icon gpc-chevron"));
    }
    inspect2.append(emailPreview.details, receives, json);
    const controls = make("div", "gpc-ai-controls");
    const send2 = button("Send summary for AI review", actions.send, "gpc-scan-button");
    controls.append(button("Cancel", actions.close, "gpc-ai-cancel"), send2);
    const sendStatus = make("p", "gpc-ai-send-status gpc-ai-hint");
    sendStatus.setAttribute("role", "status");
    footer.append(inspect2, sendStatus, controls);
    preview.append(sharing, footer);
    panel.append(heading, feedback, opinion, recovery, preview);
    email.addEventListener("change", (event) => {
      if (!event.isTrusted) return;
      event.stopPropagation();
      actions.setEmail(email.checked);
    });
    let opinionKey;
    let displayedRequest;
    let sentRequest;
    let shown = null;
    function paintSent(view) {
      const record = view.sent;
      if (record && !sent) buildSent();
      if (!sent) return;
      sent.hidden = !record;
      stop.hidden = !view.showStop;
      if (!record) return;
      sentSettings.hidden = !view.showSentSettings;
      const note = sentNote(sentProviderName(record));
      sentText.textContent = note.text;
      sentSettings.textContent = note.link;
      if (!sentLine.firstChild) sentLine.append(sentText, " ", sentSettings);
      sentInspect.hidden = !view.showSentInspect;
      if (sentRequest !== record.requestId) {
        sentRequest = record.requestId;
        sentDetails.open = sentJson.open = false;
        renderConsent(
          sentConsent,
          consentRows({ includeEmail: true, email: record.payload.email, route: record.route, account: record.account }),
          { model: record.model }
        );
        sentEmail.paint(record.payload.email);
        sentData.textContent = JSON.stringify(record.payload, null, 2);
      }
    }
    return {
      panel,
      focus: () => title.focus(),
      focusPreview: () => email.focus(),
      focusRecovery: () => (shown?.showRetry ? retry : title).focus(),
      previewContainsFocus: () => preview.contains(document2.activeElement),
      // Copies a view from inlineAiView (src/session/ai-panel.js) to the DOM; every decision is made there.
      paint(view) {
        shown = view;
        panel.hidden = view.hidden;
        renderConsent(consent, view.consentRows, { model: view.consentModel });
        routeNotes2.textContent = view.routeNotes.join(" ");
        routeNotes2.hidden = view.routeNotes.length === 0;
        panel.dataset.phase = view.phase;
        feedback.dataset.kind = view.feedbackKind;
        feedback.textContent = view.feedbackText;
        opinion.setAttribute("aria-busy", String(view.busy));
        opinion.setAttribute("aria-live", view.opinionLive);
        opinion.hidden = !view.showOpinion;
        if (view.hidden) opinion.querySelector(".gpc-ai-verdict")?.setAttribute("data-animate", "false");
        if (!view.hidden && view.opinionKey !== opinionKey) {
          opinionKey = view.opinionKey;
          opinion.replaceChildren();
          if (view.opinion) {
            const { requestId } = view.opinion.review;
            renderAiVerdict(opinion, { ...view.opinion, animate: displayedRequest !== requestId });
            displayedRequest = requestId;
          }
        }
        retry.hidden = !view.showRetry;
        retry.textContent = view.retryLabel;
        paintSent(view);
        summaryOnly.hidden = !view.showSummaryOnly;
        settingsLink.hidden = !view.showSettings;
        recovery.hidden = !view.showRecovery;
        preview.hidden = !view.showPreview;
        email.checked = view.emailChecked;
        send2.textContent = view.sendLabel;
        send2.disabled = view.sendDisabled;
        sendStatus.textContent = view.sendStatus;
        sendStatus.hidden = !view.sendStatus;
        if (data.textContent !== view.json) data.textContent = view.json;
        hint.textContent = view.hint;
        hint.hidden = !view.hint;
        emailPreview.paint(view.email);
        renderAiDisclosure(fields, view.payload);
        if (view.closeDisclosures) json.open = receives.open = false;
      }
    };
  }

  // src/session/check.js
  var HEADER_CHECKING = "Checking headers…";
  var HEADER_CHECKED = "Headers retrieved.";
  var AI_FAILED = "AI review didn’t finish. Your local check is still available.";
  var AI_HEADERS_PENDING = "Wait for the header check to finish before sending.";
  var AI_INTERRUPTED = "The message details changed after the review started. Check the updated data and your provider’s usage before sending again.";
  var HEADER_ERRORS = {
    "missing-message": "This Gmail view didn’t expose a message ID. Reopen the message or choose Import Gmail headers.",
    refused: "Gmail denied access to the original. Use More → Show original in Gmail, then choose Import Gmail headers.",
    timeout: "Gmail took too long. Try again or import the headers manually.",
    unverified: "The headers couldn’t be verified for this message. Try again or choose Import Gmail headers.",
    "missing-sender": "The sender address is unavailable. Reopen this Gmail message and try again.",
    "import-tab": "Couldn’t open the import tab. Try Import Gmail headers in the extension popup.",
    unread: "Gmail didn’t provide readable headers. Try again or choose Import Gmail headers."
  };
  function headerErrorText(kind) {
    return HEADER_ERRORS[kind] ?? HEADER_ERRORS.unread;
  }
  function analyzeSafely(analyze, snapshot, options) {
    try {
      return analyze(snapshot, options);
    } catch {
      return { status: STATUS.unavailable, score: null, label: LABELS.unable, coverage: [], findings: [], failed: true };
    }
  }
  function evidenceOf(snapshot) {
    return JSON.stringify(snapshot);
  }
  function autoHeadersEnabled(preferences) {
    return preferences.mode === "automatic" && preferences.autoHeaders === true;
  }
  var AI_KINDS = ["loading", "success", "error", "canceled"];
  var HEADER_PHASES = /* @__PURE__ */ new Set(["loading", "success", "error"]);
  function headerPhase(check) {
    const kind = check?.headerStatus?.kind;
    return HEADER_PHASES.has(kind) ? kind : "idle";
  }
  function createCheck() {
    return {
      revision: null,
      snapshot: null,
      evidence: null,
      result: null,
      headers: null,
      // Header fetch, per message:
      //   From              Event                                         To
      //   idle              header-begin (click, popup, auto latch)       loading
      //   loading           header-result with a success status           success
      //   loading           header-result with an error status            error
      //   loading           header-result with no status (superseded, or  idle
      //                     a failed automatic check, which stays quiet)
      //   loading           import-headers                                idle, fetch aborted
      //   loading           clear, release-auto (automatic request)       idle, fetch aborted
      //   loading           header-end (a thrown error)                   idle
      //   success or error  clear or import-headers                       idle
      //   not loading       header-error (the import tab did not open)    error
      //   loading           header-error                                  loading, unchanged
      // Invariant: headerRequest is set exactly when headerPhase is "loading".
      headerStatus: null,
      headerRequest: null,
      autoHeaderSender: void 0,
      ai: null
    };
  }
  function readCheck(state) {
    return {
      revision: state.revision ?? null,
      snapshot: state.snapshot ?? null,
      evidence: state.evidence ?? null,
      result: state.result ?? null,
      headers: state.headers ?? null,
      headerStatus: state.headerStatus ?? null,
      headerRequest: state.headerRequest ? { id: state.headerRequest.id, automatic: state.headerRequest.automatic === true } : null,
      autoHeaderSender: state.autoHeaderSender,
      ai: state.ai ?? null
    };
  }
  function reduceCheck(check, event) {
    switch (event.type) {
      case "score":
        return {
          ...check,
          ai: event.keepAi ? check.ai : null,
          revision: event.revision,
          snapshot: event.snapshot,
          evidence: evidenceOf(event.snapshot),
          result: event.result
        };
      case "clear":
        if (!check.revision && !check.snapshot && !check.result && !check.headers && !check.headerRequest && !check.headerStatus && !check.ai) {
          return check;
        }
        return { ...createCheck(), autoHeaderSender: check.autoHeaderSender };
      case "set-headers":
        return { ...check, headers: event.headers };
      // A status without a fetch (an error found before one starts); a running fetch ends only with its result.
      case "header-status":
        if (check.headerStatus === event.status || check.headerRequest || event.status?.kind === "loading") return check;
        return { ...check, headerStatus: event.status };
      // An error status from outside the fetch (the import tab did not open). Not applied while a fetch runs: replacing
      // the loading status would break the invariant above, and the fetch's own end decides what to show. A success
      // means the import is no longer needed; a failure shows its own error, which offers the import again.
      case "header-error":
        if (event.status?.kind !== "error" || check.headerRequest) return check;
        return check.headerStatus === event.status ? check : { ...check, headerStatus: event.status };
      case "header-begin":
        if (check.headerRequest) return check;
        return {
          ...check,
          headerRequest: { id: event.id, automatic: event.automatic === true },
          headerStatus: { kind: "loading", text: HEADER_CHECKING, ...event.automatic === true && { automatic: true } }
        };
      // The final status, the headers on success, and the end of the request, in one step.
      case "header-result":
        if (check.headerRequest?.id !== event.id) return check;
        return {
          ...check,
          ...event.headers && { headers: event.headers },
          headerStatus: event.status ?? null,
          headerRequest: null
        };
      // Safety net for a fetch that ended without a result: no loading status stays behind.
      case "header-end":
        if (check.headerRequest?.id !== event.id) return check;
        return {
          ...check,
          headerRequest: null,
          headerStatus: check.headerStatus?.kind === "loading" ? null : check.headerStatus
        };
      case "import-headers":
        return { ...check, headers: event.headers, headerRequest: null, headerStatus: null };
      case "latch-auto":
        return { ...check, autoHeaderSender: event.address };
      case "release-auto": {
        const automatic = check.headerRequest?.automatic === true;
        if (check.autoHeaderSender === void 0 && !automatic) return check;
        return {
          ...check,
          autoHeaderSender: void 0,
          headerRequest: automatic ? null : check.headerRequest,
          headerStatus: automatic ? null : check.headerStatus
        };
      }
      case "ai-begin":
        if (check.ai?.kind === "loading") return check;
        return {
          ...check,
          ai: {
            kind: "loading",
            connectionId: event.connectionId,
            requestId: event.requestId,
            includeEmail: event.includeEmail === true,
            startedAt: event.startedAt
          }
        };
      case "ai-finish": {
        if (check.ai?.kind !== "loading" || check.ai.requestId !== event.requestId || check.ai.connectionId !== event.connectionId)
          return check;
        const { includeEmail, startedAt } = check.ai;
        const metadata = {
          connectionId: event.connectionId,
          requestId: event.requestId,
          includeEmail,
          startedAt
        };
        return {
          ...check,
          ai: event.opinion ? { kind: "success", opinion: event.opinion, ...metadata } : { kind: "error", text: event.text, recovery: event.recovery, ...metadata }
        };
      }
      // The user stopped a pending review: no verdict will be shown for it, and a late answer is dropped.
      case "ai-cancel":
        if (check.ai?.kind !== "loading" || check.ai.requestId !== event.requestId || check.ai.connectionId !== event.connectionId)
          return check;
        return { ...check, ai: { ...check.ai, kind: "canceled", text: event.text } };
      default:
        return check;
    }
  }
  function checkEffects(before, after, event) {
    const requestChanged = Boolean(before.headerRequest) && before.headerRequest.id !== after.headerRequest?.id;
    const ended = event.type === "header-end" || event.type === "header-result";
    return {
      cancelAi: before.ai?.kind === "loading" && after.ai?.requestId !== before.ai.requestId,
      abortHeaderId: requestChanged && !ended ? before.headerRequest.id : null,
      dropHeaderId: ended && requestChanged ? before.headerRequest.id : null,
      headerChanged: before.headerStatus !== after.headerStatus || before.snapshot?.sender?.address !== after.snapshot?.sender?.address,
      reportChanged: before.result !== after.result
    };
  }
  function releaseEffects(check) {
    return {
      abortHeaderId: check.headerRequest?.id ?? null,
      cancelAi: check.ai?.kind === "loading"
    };
  }
  function headerFetchResult(check, requestId, previousHeaders) {
    if (check.headerRequest?.id !== requestId) return "dropped";
    if (check.headers !== previousHeaders) return "superseded";
    return "current";
  }
  function messageRemains(attached, current, hostConnected) {
    return Boolean(current) && current.id === attached.id && current.legacyId === attached.legacyId && current.body === attached.body && hostConnected;
  }
  function rescorePlan(check, { mode, body, messageId, evidence, senderAddress }) {
    if (!(check.result || mode === "automatic" && body) || check.evidence === evidence) return "keep";
    const sameSender = Boolean(senderAddress) && senderAddress === check.snapshot?.sender?.address;
    const clear = Boolean(check.result) && (mode !== "automatic" || !messageId || !sameSender);
    const score = mode === "automatic" && body;
    if (clear && score) return "replace";
    if (clear) return "clear";
    if (score) return "score";
    return "keep";
  }
  function shouldLatchAutoHeader(check, { enabled, address: address2, messageId }) {
    return enabled && Boolean(address2) && Boolean(messageId) && check.autoHeaderSender !== address2 && !check.headers && !check.headerRequest;
  }
  function stageImport(proposal) {
    return {
      evidence: proposal.evidence,
      token: proposal.token,
      headers: proposal.headers,
      previous: proposal.previous
    };
  }
  function decideImport(pending, attempt) {
    if (!pending || pending.evidence !== attempt.evidence || pending.token !== attempt.token || pending.previous !== attempt.previous) {
      return { name: "stale" };
    }
    if (pending.headers.binding === "weak" && attempt.confirmWeak !== true) return { name: "hold" };
    return { name: "apply", headers: pending.headers };
  }

  // src/session/present.js
  var POPUP_COPY = {
    looking: "Looking for an open Gmail message…",
    idle: "Open a Gmail message to see its check here.",
    lost: "This popup lost the Gmail page. Close it and open it again.",
    waiting: "Waiting for the Gmail message to load.",
    manual: "Open the message body, then use Check this message.",
    aiChoose: "AI is off. Set it up in Settings.",
    aiWaiting: "Waiting for the AI review…",
    aiKeepsWarnings: "The local check found warnings. This opinion doesn’t remove them.",
    aiStale: "The message changed. Open a fresh preview.",
    aiReopen: "Reopen the popup to review this message."
  };
  var IMPORT_COPY = {
    reviewing: "Reviewing headers…",
    applying: "Importing headers…",
    done: "Headers imported. Return to Gmail to see the updated check.",
    canceled: "Import canceled. Open a new import from Gmail to start again.",
    lost: "The selected message changed. Open a new import from its check.",
    nextStep: "Return to the message in Gmail and choose Import Gmail headers again.",
    confirm: "Tick the box above to import.",
    sourceGone: "The selected Gmail message is no longer open. Close this tab and open the message in Gmail."
  };
  var SEVERITY = { [LABELS.likely]: 2, [LABELS.suspicious]: 1 };
  var SHORT_LABELS = {
    [LABELS.safe]: "No strong signs",
    [UNVOUCHED_LABEL]: "New sender",
    [LABELS.unable]: "Unable to check"
  };
  var STAGE_TEXT = {
    looking: POPUP_COPY.looking,
    idle: POPUP_COPY.idle,
    lost: POPUP_COPY.lost,
    empty: POPUP_COPY.idle
  };
  var GMAIL_ANSWER_LIMIT_MS = 8e3;

  // src/session/ai-panel.js
  function aiPanelPhase({ available, open, draft, kind }) {
    if (!available) return "unavailable";
    if (!open) return "closed";
    if (draft) return "preview";
    if (AI_KINDS.includes(kind)) return kind;
    return "ready";
  }
  function reviewKindOf(review) {
    return AI_KINDS.includes(review?.kind) ? review.kind : "";
  }
  function routeNotes({ warnings }) {
    return [...new Set(warnings)];
  }
  function inlineAiView({
    available = true,
    open = false,
    connection = null,
    draft = null,
    review = null,
    notice = "",
    localRisk,
    headerPending = false,
    oneClick = false,
    sentReview: sentReview2 = null
  }) {
    const reviewKind = reviewKindOf(review);
    const phase = aiPanelPhase({ available, open, draft, kind: reviewKind });
    const loading = reviewKind === "loading";
    const success = reviewKind === "success";
    const preview = Boolean(draft);
    const sent = open && !preview ? sentReview2 : null;
    const showRetry = !preview && !loading && open && Boolean(connection);
    const showStop = Boolean(sent) && loading;
    const showSummaryOnly = !preview && review?.recovery === "summary";
    const showSettings = !preview && review?.recovery === "settings";
    const emailChecked = draft?.includeEmail === true;
    const facts = connection ? routeFacts(connection, { isInGmail: true }) : null;
    return {
      phase,
      reviewKind,
      hidden: !open,
      consentRows: draft && facts ? consentRows({
        includeEmail: emailChecked,
        email: draft.payload?.email,
        route: facts.route,
        account: facts.account
      }) : [],
      consentModel: facts?.modelLabel ?? "",
      routeNotes: facts ? routeNotes(facts) : [],
      // A running review keeps its waiting state; a notice set meanwhile follows the waiting text.
      feedbackKind: loading ? "loading" : notice ? "error" : reviewKind,
      feedbackText: loading ? [POPUP_COPY.aiWaiting, notice].filter(Boolean).join(" ") : notice || (review?.text ?? ""),
      busy: loading,
      // While a new preview is open the previous verdict is repainted, not news: keep it quiet.
      opinionLive: preview ? "off" : "polite",
      showOpinion: success,
      opinionKey: JSON.stringify([reviewKind, review?.requestId, localRisk, preview]),
      opinion: success ? {
        verdict: review.opinion.verdict,
        reason: review.opinion.reason,
        evidence: review.opinion.evidence,
        localLabel: localRisk,
        review,
        previous: preview,
        note: review.opinion.verdict === "low-risk" && isWarning(localRisk) ? POPUP_COPY.aiKeepsWarnings : ""
      } : null,
      showRetry,
      retryLabel: preview ? "Review data again" : retryLabel({ kind: reviewKind, oneClick }),
      sent,
      showStop,
      // An error that already offers Open AI settings does not get a second link to it.
      showSentSettings: review?.recovery !== "settings",
      // The disclosure of what was sent appears once the answer, an error or a cancel is in.
      showSentInspect: !loading,
      showSummaryOnly,
      showSettings,
      showRecovery: showStop || showRetry || showSummaryOnly || showSettings,
      showPreview: preview,
      emailChecked,
      sendLabel: emailChecked ? "Send email context for AI review" : "Send summary for AI review",
      sendDisabled: Boolean(headerPending),
      sendStatus: preview && headerPending ? AI_HEADERS_PENDING : "",
      json: preview ? JSON.stringify(draft.payload, null, 2) : "",
      hint: emailChecked ? SETTINGS_TIP : "",
      email: draft?.payload?.email,
      payload: draft?.payload,
      closeDisclosures: !preview
    };
  }
  function staleReply(request2, { ai = null, notice = "" } = {}) {
    const busy2 = ai?.kind === "loading" && ai.connectionId === request2.connectionId;
    return {
      type: "ai-stale",
      id: request2.id,
      requestId: request2.requestId,
      ...busy2 ? { reason: "busy" } : notice && { notice }
    };
  }
  function noticeAfter(notice, before, after, event) {
    if (!notice) return notice;
    if (event.type === "ai-finish" || event.type === "ai-cancel") return "";
    if (notice === AI_HEADERS_PENDING && headerPhase(before) === "loading" && headerPhase(after) !== "loading") return "";
    return notice;
  }

  // src/session/badge.js
  var SET_BADGE = "set-badge";
  function createBadgePublisher(send2) {
    let confirmed = null;
    const publish = (level) => {
      if (level === confirmed) return;
      let sent;
      try {
        sent = Promise.resolve(send2({ type: SET_BADGE, level }));
      } catch (error2) {
        sent = Promise.reject(error2);
      }
      sent.then(
        (reply) => {
          confirmed = reply === true ? level : null;
        },
        () => {
          confirmed = null;
        }
      );
    };
    publish.forget = () => {
      confirmed = null;
    };
    return publish;
  }

  // src/session/tabs.js
  var GMAIL_PRESENCE = "gmail-presence";
  var GMAIL_PING = "gmail-ping";
  function presenceStep(connected, { type, persisted }) {
    if (!persisted) return "none";
    if (type === "pagehide") return connected ? "disconnect" : "none";
    if (type === "pageshow") return connected ? "none" : "connect";
    return "none";
  }

  // src/ui/link-guard.js
  var LINK = "a[href]";
  var FLAG = "data-gpc-flag";
  var TONE = "data-gpc-flag-theme";
  function createLinkGuard(document2, { lookup, own = () => {
  }, theme = () => null }) {
    const view = document2.defaultView;
    let open = null;
    const tip = element(document2, "div", { className: "gpc-link-tip" });
    tip.id = "gpc-link-tip";
    tip.setAttribute("role", "tooltip");
    tip.hidden = true;
    own(tip);
    let tipAnchor = null;
    function anchorOf(target) {
      return target instanceof view.Element ? target.closest(LINK) : null;
    }
    function applyTheme(node) {
      const name = theme();
      if (name) node.dataset.gpcTheme = name;
      else delete node.dataset.gpcTheme;
    }
    function place(node, anchor) {
      const rect = anchor.getBoundingClientRect();
      const width = node.offsetWidth;
      const height = node.offsetHeight;
      const below = rect.bottom + 6;
      const preferred = below + height > view.innerHeight - 8 && rect.top - 6 - height >= 8 ? rect.top - 6 - height : below;
      node.style.top = Math.max(8, Math.min(preferred, view.innerHeight - height - 8)) + "px";
      node.style.left = Math.max(8, Math.min(rect.left, view.innerWidth - width - 8)) + "px";
    }
    function hideTip() {
      if (!tipAnchor) return;
      if (tipAnchor.getAttribute("aria-describedby") === tip.id) tipAnchor.removeAttribute("aria-describedby");
      tipAnchor = null;
      tip.hidden = true;
    }
    let dismissed = null;
    function showTip(anchor, via = "hover") {
      if (dismissed === anchor || open) return;
      if (tipAnchor !== anchor || via === "hover") tip.dataset.via = via;
      const warning = anchor.hasAttribute(FLAG) ? lookup(anchor) : null;
      if (!warning) return hideTip();
      if (tipAnchor !== anchor) hideTip();
      tipAnchor = anchor;
      tip.replaceChildren("Goes to ", renderHost(document2, warning.destination, warning.registrable));
      applyTheme(tip);
      if (!tip.isConnected) document2.body.append(tip);
      tip.hidden = false;
      if (!anchor.hasAttribute("aria-describedby")) anchor.setAttribute("aria-describedby", tip.id);
      place(tip, anchor);
    }
    function close({ restoreFocus = true } = {}) {
      if (!open) return;
      const { node, anchor } = open;
      open = null;
      node.remove();
      if (restoreFocus && anchor.isConnected) anchor.focus({ preventScroll: true });
    }
    function row(label, value) {
      const item = element(document2, "div", { className: "gpc-link-warning-row" });
      const definition = element(document2, "dd");
      definition.append(value);
      item.append(element(document2, "dt", { text: label }), definition);
      return item;
    }
    function showDialog(anchor, warning) {
      close({ restoreFocus: false });
      hideTip();
      const href = anchor.href;
      const node = element(document2, "div", { className: "gpc-link-warning" });
      const id = "gpc-link-warning-" + Math.random().toString(36).slice(2);
      node.setAttribute("role", "alertdialog");
      node.setAttribute("aria-modal", "true");
      node.tabIndex = -1;
      node.setAttribute("aria-labelledby", id + "-title");
      const title = element(document2, "p", {
        className: "gpc-link-warning-title",
        text: "Check this link before opening it"
      });
      title.id = id + "-title";
      const reason = warning.kind === "mismatch" ? null : element(document2, "p", { className: "gpc-link-warning-reason", text: warning.reason });
      const facts = element(document2, "dl", { className: "gpc-link-warning-facts" });
      facts.id = id + "-facts";
      if (reason) reason.id = id + "-reason";
      const linkText = element(document2, "bdi", { text: warning.text || "(no visible text)" });
      const address2 = element(document2, "button", { className: "gpc-button gpc-link-address" });
      address2.type = "button";
      address2.setAttribute("aria-label", `Open ${warning.destination} in a new tab`);
      address2.append(renderHost(document2, warning.destination, warning.registrable));
      facts.append(row("Link text", linkText), row("Goes to", address2));
      const hint = element(document2, "p", {
        className: "gpc-link-warning-hint",
        text: "To continue, select the address."
      });
      hint.id = id + "-hint";
      const actions = element(document2, "div", { className: "gpc-link-warning-actions" });
      actions.append(element(document2, "span", { className: "gpc-link-warning-source", text: "Phishing Check" }));
      const cancel = element(document2, "button", { className: "gpc-button gpc-link-cancel", text: "Cancel" });
      cancel.type = "button";
      actions.append(cancel);
      node.setAttribute("aria-describedby", [reason, facts, hint].flatMap((part) => part?.id ?? []).join(" "));
      node.append(...[title, reason, facts, hint, actions].filter(Boolean));
      applyTheme(node);
      own(node);
      open = { node, anchor };
      cancel.addEventListener("click", (event) => {
        if (!event.isTrusted) return;
        close();
      });
      address2.addEventListener("click", (event) => {
        if (!event.isTrusted) return;
        close({ restoreFocus: false });
        view.open(href, "_blank", "noopener,noreferrer");
      });
      node.addEventListener("keydown", (event) => {
        event.stopPropagation();
        if (!event.isTrusted) return;
        if (event.key === "Escape") {
          event.preventDefault();
          close();
        } else if (event.key === "Tab") {
          event.preventDefault();
          (document2.activeElement === cancel ? address2 : cancel).focus();
        }
      });
      document2.body.append(node);
      place(node, anchor);
      cancel.focus({ preventScroll: true });
    }
    function intercept(event) {
      if (event.type === "click" ? event.button !== 0 : event.button !== 1) return;
      const anchor = anchorOf(event.target);
      if (!anchor || open?.node.contains(anchor)) return;
      const warning = lookup(anchor);
      if (!warning) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      showDialog(anchor, warning);
    }
    view.addEventListener("click", intercept, true);
    view.addEventListener("auxclick", intercept, true);
    view.addEventListener(
      "pointerdown",
      (event) => {
        if (open && !open.node.contains(event.target)) close({ restoreFocus: false });
      },
      true
    );
    view.addEventListener(
      "scroll",
      () => {
        if (open) place(open.node, open.anchor);
        if (tipAnchor && !tipAnchor.isConnected) hideTip();
        if (tipAnchor) place(tip, tipAnchor);
      },
      true
    );
    view.addEventListener(
      "mouseover",
      (event) => {
        const anchor = anchorOf(event.target);
        if (anchor?.hasAttribute(FLAG)) showTip(anchor);
      },
      true
    );
    const leaves = (event) => !tipAnchor?.contains(event.relatedTarget) && !tip.contains(event.relatedTarget);
    view.addEventListener(
      "mouseout",
      (event) => {
        const anchor = anchorOf(event.target);
        if (dismissed && anchor === dismissed && !dismissed.contains(event.relatedTarget) && document2.activeElement !== dismissed)
          dismissed = null;
        if (!tipAnchor || !leaves(event) || document2.activeElement === tipAnchor) return;
        if (anchor === tipAnchor || tip.contains(event.target)) hideTip();
      },
      true
    );
    view.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Escape" || !tipAnchor || open || tip.hidden) return;
        event.stopPropagation();
        event.preventDefault();
        dismissed = tipAnchor;
        hideTip();
      },
      true
    );
    view.addEventListener(
      "focusin",
      (event) => {
        const anchor = anchorOf(event.target);
        if (anchor?.hasAttribute(FLAG)) showTip(anchor, "focus");
        else if (!tip.contains(event.target)) hideTip();
      },
      true
    );
    view.addEventListener(
      "focusout",
      (event) => {
        const anchor = anchorOf(event.target);
        if (anchor === dismissed) dismissed = null;
        if (anchor === tipAnchor) hideTip();
      },
      true
    );
    return {
      // Marks the flagged links in a message body and unmarks the rest.
      refresh(body) {
        const decisions = [...body?.querySelectorAll(LINK) ?? []].map((anchor) => [anchor, lookup(anchor)]);
        const tone = theme() === "dark" ? "dark" : "light";
        for (const [anchor, warning] of decisions) {
          if (warning) {
            if (anchor.getAttribute(FLAG) !== warning.kind) anchor.setAttribute(FLAG, warning.kind);
            if (anchor.getAttribute(TONE) !== tone) anchor.setAttribute(TONE, tone);
          } else if (anchor.hasAttribute(FLAG)) {
            anchor.removeAttribute(FLAG);
            anchor.removeAttribute(TONE);
            if (anchor === tipAnchor) hideTip();
          }
        }
        if (tipAnchor && !tipAnchor.isConnected) hideTip();
        if (open && (!open.anchor.isConnected || !lookup(open.anchor))) close({ restoreFocus: false });
        return decisions.filter(([, warning]) => warning).length;
      },
      clear(body) {
        for (const anchor of body?.querySelectorAll("[" + FLAG + "]") ?? []) {
          anchor.removeAttribute(FLAG);
          anchor.removeAttribute(TONE);
        }
        if (tipAnchor && body?.contains(tipAnchor)) hideTip();
        if (open && body?.contains(open.anchor)) close({ restoreFocus: false });
      }
    };
  }

  // src/session/health.js
  var LOAD_GRACE_MS = 1e4;
  var SETTLE_MS = 5e3;
  var FAILED_THREADS = 2;
  var FAILED_HEADER_THREADS = 3;
  var HEADER_BREAKS = /* @__PURE__ */ new Set(["unreadable", "missing-message", "unverified"]);
  var NOT_THREADS = /* @__PURE__ */ new Set(["drafts", "chat", "rooms", "spaces", "settings"]);
  function isThreadView(hash) {
    const value = String(hash ?? "");
    if (!value.startsWith("#") || value.includes("?") || value.includes("compose=")) return false;
    const parts = value.slice(1).split("/");
    return parts.length >= 2 && !NOT_THREADS.has(parts[0]) && /^[A-Za-z0-9]{16,}$/u.test(parts.at(-1));
  }
  function noticeKind(health2, { threadView, contextLost }) {
    if (contextLost) return "reload";
    if (!threadView) return null;
    if (health2.broken) return "unreadable";
    return health2.headersBroken && !health2.headersDismissed ? "headers" : null;
  }
  function recordHeaderCheck(health2, { route: route2, outcome }) {
    if (outcome === "loaded") {
      if (!health2.headerFailures?.length) return health2;
      return { ...health2, headerFailures: [], headersBroken: false, headersDismissed: false };
    }
    const failures = health2.headerFailures ?? [];
    if (!HEADER_BREAKS.has(outcome) || !isThreadView(route2) || failures.includes(route2)) return health2;
    const headerFailures = [...failures, route2].slice(-FAILED_HEADER_THREADS);
    return {
      ...health2,
      headerFailures,
      lastHeaderFailure: outcome,
      headersBroken: headerFailures.length >= FAILED_HEADER_THREADS
    };
  }
  function dismissHeaderNotice(health2) {
    return { ...health2, headersDismissed: true };
  }
  function createHealth(startedAt) {
    return { startedAt, failures: [], pending: null, broken: false };
  }
  var MAX_FAILING_CHECKS = 100;
  var MAX_SEEN_FAILURES = 1e3;
  function recordCheckOutcome(health2, key, failed) {
    const failing = health2.failingChecks ?? [];
    if (failing.includes(key) === failed) return health2;
    const next = failed ? [...failing, key].slice(-MAX_FAILING_CHECKS) : failing.filter((item) => item !== key);
    const seen = health2.failedKeysSeen ?? [];
    const firstFailure = failed && !seen.includes(key);
    return {
      ...health2,
      failingChecks: next,
      failedChecks: next.length,
      ...firstFailure && {
        failedKeysSeen: [...seen, key].slice(-MAX_SEEN_FAILURES),
        failedChecksSinceLoad: (health2.failedChecksSinceLoad ?? 0) + 1
      }
    };
  }
  function forgetChecks(health2, keys) {
    const failing = health2.failingChecks ?? [];
    const next = failing.filter((item) => !keys.includes(item));
    return next.length === failing.length ? health2 : { ...health2, failingChecks: next, failedChecks: next.length };
  }
  function observeHealth(health2, { now, route: route2, readable }) {
    if (!isThreadView(route2)) return { health: health2.pending ? { ...health2, pending: null } : health2 };
    if (readable) {
      return {
        health: health2.failures.length || health2.pending || health2.broken ? { ...health2, failures: [], pending: null, broken: false } : health2
      };
    }
    const pending = health2.pending?.route === route2 ? health2.pending : { route: route2, since: now };
    const due = Math.max(pending.since + SETTLE_MS, health2.startedAt + LOAD_GRACE_MS);
    if (now < due) return { health: pending === health2.pending ? health2 : { ...health2, pending }, recheckIn: due - now };
    const failures = health2.failures.includes(route2) ? health2.failures : [...health2.failures, route2].slice(-FAILED_THREADS);
    return { health: { ...health2, pending, failures, broken: health2.broken || failures.length >= FAILED_THREADS } };
  }

  // src/providers/gmail-list.js
  var LIST_ROW = '[role="main"] tr.zA';
  var SENDER2 = "[email]";
  var OWN = ".gpc-list-marker";
  var MAX_SENDERS = 12;
  var LIST_SELECTORS = { LIST_ROW, LIST_SENDER: LIST_ROW + " " + SENDER2 };
  function readRowSenders(row) {
    const senders = [];
    const seen = /* @__PURE__ */ new Set();
    for (const node of row.querySelectorAll(SENDER2)) {
      if (node.closest(OWN)) continue;
      const address2 = (node.getAttribute("email") ?? "").trim().slice(0, 320);
      const key = address2.toLowerCase();
      if (!address2 || seen.has(key)) continue;
      seen.add(key);
      senders.push({ name: (node.getAttribute("name") || node.textContent || "").trim().slice(0, 200), address: address2 });
      if (senders.length >= MAX_SENDERS) break;
    }
    return senders;
  }
  function sendersKey(senders) {
    return senders.map(({ name, address: address2 }) => name + "\0" + address2).join("");
  }
  function senderCell(row) {
    for (const node of row.querySelectorAll(SENDER2)) {
      if (node.closest(OWN)) continue;
      const cell = node.closest("td");
      if (cell && row.contains(cell)) return cell;
    }
    return null;
  }
  var SCREEN_READER_COPY = ".afn";
  function senderLine(cell) {
    const visible2 = [...cell.querySelectorAll(SENDER2)].filter(
      (node) => !node.closest(OWN) && !node.closest(SCREEN_READER_COPY)
    );
    let line = visible2.at(-1);
    while (line && line.parentElement !== cell) line = line.parentElement;
    return line && line !== visible2.at(-1) ? line : null;
  }

  // src/providers/gmail-diagnostics.js
  function gmailDiagnostics(document2, { version, chrome: chrome2, threadView, unreadableThreads, headerChecks, failedChecks = 0, failedChecksSinceLoad = 0 }) {
    const selectors = {};
    for (const [name, list] of Object.entries({ ...SELECTORS, ...LIST_SELECTORS })) {
      for (const selector of list.split(",").map((part) => part.trim())) {
        selectors[name + " " + selector] = document2.querySelectorAll(selector).length;
      }
    }
    return JSON.stringify(
      {
        extension: "Phishing Check for Gmail",
        version,
        ...chrome2 && { chrome: chrome2 },
        threadView,
        unreadableThreads,
        ...headerChecks?.failed > 0 && { headerChecks },
        ...failedChecks > 0 && { failedChecks },
        ...failedChecksSinceLoad > 0 && { failedChecksSinceLoad },
        selectors
      },
      null,
      2
    );
  }

  // src/ui/issue-report.js
  var NEW_ISSUE = "https://github.com/HamzaAlwan/phishing-check-for-gmail/issues/new";
  var MAX_ISSUE_URL = 8e3;
  var TITLES = {
    unreadable: "Gmail’s page can’t be read",
    headers: "Automatic header checks keep failing in Gmail"
  };
  var QUESTION = "What did you see, and since when? Please add no email content: this issue is public.\n\n\n";
  var address = (kind, details) => NEW_ISSUE + "?" + new URLSearchParams({ title: TITLES[kind] ?? TITLES.unreadable, body: QUESTION + details });
  function issueUrl({ kind, diagnostics }) {
    const compact = JSON.stringify(JSON.parse(diagnostics));
    const full = address(kind, "Diagnostics:\n\n```json\n" + compact + "\n```\n");
    if (full.length <= MAX_ISSUE_URL) return full;
    return address(kind, "Diagnostics: choose Copy diagnostics in the notice and paste them here.\n");
  }

  // src/ui/health-notice.js
  var HEALTH_COPY = {
    title: "Checks are not running",
    text: "This version of Phishing Check can’t read Gmail’s current page, so opened messages are not being checked. No warning here does not mean a message is safe.",
    copied: "Copied. It lists page element counts and the extension version, with no message content.",
    shown: "The diagnostics are shown below. Select them to copy."
  };
  var HEADERS_COPY = {
    title: "Sender authentication can’t be checked",
    text: "Gmail gave no readable headers in the last 3 conversations, so a forged sender address can go unnoticed. The other checks still run."
  };
  var RELOAD_COPY = {
    title: "Reload this tab",
    text: "Phishing Check was updated, so this tab is running the old copy. Reload to keep header checks and AI review working.",
    button: "Reload tab"
  };
  var ICON = { unreadable: "differ", headers: "differ", reload: "reload" };
  var NOTICE_COPY = { unreadable: HEALTH_COPY, headers: HEADERS_COPY, reload: RELOAD_COPY };
  function openIssue(view, { kind, diagnostics }) {
    view.open(issueUrl({ kind, diagnostics }), "_blank", "noopener,noreferrer");
  }
  function copyDiagnostics(text, { status, output, current = () => true }) {
    output.textContent = text;
    output.hidden = false;
    const done = (message) => {
      if (current()) status.textContent = message;
    };
    if (!navigator.clipboard?.writeText) return done(HEALTH_COPY.shown);
    navigator.clipboard.writeText(text).then(
      () => done(HEALTH_COPY.copied),
      () => done(HEALTH_COPY.shown)
    );
  }
  function createHealthNotice(document2, { diagnostics, dismiss = () => {
  }, own = () => {
  } }) {
    const node = element(document2, "section", { className: "gpc-health" });
    node.setAttribute("aria-label", "Phishing check status");
    node.tabIndex = -1;
    const body = element(document2, "div", { className: "gpc-health-body" });
    const title = element(document2, "p", { className: "gpc-health-title", text: HEALTH_COPY.title });
    title.setAttribute("role", "alert");
    const text = element(document2, "p", { className: "gpc-health-text", text: HEALTH_COPY.text });
    body.append(title, text);
    const actions = element(document2, "div", { className: "gpc-health-actions" });
    const report = element(document2, "button", { className: "gpc-button", text: "Report on GitHub" });
    report.type = "button";
    const button = element(document2, "button", { className: "gpc-button", text: "Copy diagnostics" });
    button.type = "button";
    const reload = element(document2, "button", { className: "gpc-button gpc-health-reload", text: RELOAD_COPY.button });
    reload.type = "button";
    reload.hidden = true;
    const dismissal = element(document2, "button", { className: "gpc-button", text: "Dismiss" });
    dismissal.type = "button";
    dismissal.hidden = true;
    actions.append(report, button, dismissal, reload);
    const status = element(document2, "p", { className: "gpc-health-status" });
    status.setAttribute("role", "status");
    const output = element(document2, "pre", { className: "gpc-health-output" });
    output.hidden = true;
    output.tabIndex = 0;
    output.setAttribute("role", "group");
    output.setAttribute("aria-label", "Diagnostics");
    output.setAttribute("translate", "no");
    let mark = icon(document2, ICON.unreadable, "gpc-icon gpc-health-icon");
    node.append(mark, body, actions, status, output);
    own(node);
    let hidings = 0;
    button.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      event.stopPropagation();
      const started = hidings;
      copyDiagnostics(diagnostics(), { status, output, current: () => hidings === started && node.isConnected });
    });
    report.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      event.stopPropagation();
      openIssue(document2.defaultView, { kind: node.dataset.kind, diagnostics: diagnostics() });
    });
    dismissal.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      event.stopPropagation();
      dismiss();
    });
    reload.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      event.stopPropagation();
      document2.defaultView.location.reload();
    });
    function hide() {
      if (node.isConnected) {
        node.remove();
        hidings++;
      }
      status.textContent = "";
      output.hidden = true;
    }
    return {
      node,
      // Moves focus to the shown state's action (Reload tab), or to the card when it has none to offer first.
      focus() {
        if (!reload.hidden) reload.focus({ preventScroll: true });
        else node.focus({ preventScroll: true });
      },
      // Shows the notice of `kind` ("unreadable", "headers" or "reload", see noticeKind in src/session/health.js) after `anchor`
      // (or first in `container`), or removes it when `kind` is null.
      paint({ kind, container, after, theme }) {
        if (!kind || !container) return hide();
        const copy = NOTICE_COPY[kind];
        if (node.dataset.kind !== kind) {
          if (node.isConnected) hide();
          node.dataset.kind = kind;
          title.textContent = copy.title;
          text.textContent = copy.text;
          report.hidden = button.hidden = kind === "reload";
          dismissal.hidden = kind !== "headers";
          reload.hidden = kind !== "reload";
          const next = icon(document2, ICON[kind], "gpc-icon gpc-health-icon");
          mark.replaceWith(next);
          mark = next;
        }
        if (theme && node.dataset.gpcTheme !== theme) node.dataset.gpcTheme = theme;
        else if (!theme && node.dataset.gpcTheme) delete node.dataset.gpcTheme;
        if (after?.isConnected && after.parentNode === container) {
          if (after.nextSibling !== node) after.after(node);
        } else if (container.firstChild !== node) container.prepend(node);
      }
    };
  }

  // src/session/header-triggers.js
  var NEAR_THRESHOLD = 8;
  function autoHeaderMode(preferences) {
    if (preferences.mode !== "automatic" || preferences.autoHeaders !== true) return "off";
    return preferences.autoHeadersTargeted === true ? "targeted" : "always";
  }
  function headerTrigger(result, { address: address2, ownAddress, sensitivity, catalog = defaultCatalog } = {}) {
    if (!isChecked(result)) return null;
    const domain = senderDomain(address2);
    if (!domain || domain.isIp) return null;
    const organization = domain.organization;
    const freeMail = catalog.freeMail?.has(organization) === true;
    if (!freeMail && catalog.brands.some(({ domains }) => domains.includes(organization))) return "brand";
    const own = senderDomain(ownAddress);
    if (!freeMail && own && !own.isIp && own.organization === organization) return "own";
    if (result.trust) return "trusted";
    if (result.findings?.some(({ code }) => code === "content-sensitive-request")) return "request";
    if (result.findings?.some(({ awaitsHeaders }) => awaitsHeaders === true)) return "sender-named";
    const { suspicious, likely } = sensitivities[normalizeSensitivity(sensitivity)];
    if ([suspicious, likely].some((level) => result.score < level && result.score >= level - NEAR_THRESHOLD))
      return "near";
    return null;
  }
  function autoHeaderWanted(preferences, result, context) {
    const mode = autoHeaderMode(preferences);
    if (mode === "always") return true;
    if (mode === "off") return false;
    return headerTrigger(result, { ...context, sensitivity: preferences.sensitivity }) !== null;
  }
  var AUTO_HEADER_LIMIT = 3;
  function createLimiter(limit) {
    let running = 0;
    const waiting = [];
    function next() {
      while (running < limit && waiting.length) {
        const entry = waiting.shift();
        entry.signal.removeEventListener("abort", entry.drop);
        running++;
        Promise.resolve().then(entry.task).then(entry.resolve, entry.reject).finally(() => {
          running--;
          next();
        });
      }
    }
    return (task, signal) => new Promise((resolve, reject) => {
      signal.throwIfAborted();
      const entry = { task, signal, resolve, reject };
      entry.drop = () => {
        waiting.splice(waiting.indexOf(entry), 1);
        reject(signal.reason);
      };
      signal.addEventListener("abort", entry.drop, { once: true });
      waiting.push(entry);
      next();
    });
  }

  // src/session/details.js
  function detailsCollapsed(choice, view) {
    if (choice === "open") return false;
    if (choice === "closed") return Boolean(view.expandable || view.collapsed);
    return Boolean(view.collapsed);
  }

  // src/session/silence.js
  function isBannerSilent(view, { mode, hasAsked, hasWarned }) {
    return view.risk === "safe" && mode === "automatic" && !hasAsked && !hasWarned;
  }

  // src/privacy/history.js
  var HISTORY_KEY = "senderHistory";
  var WARMUP_MS = 14 * 864e5;
  var RECORD_CONTACT = "record-contact";
  async function contactKey(salt, value) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(salt + ":" + value));
    return Array.from(new Uint8Array(digest).slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }
  function validHistory(value) {
    return Boolean(value) && value.version === 1 && typeof value.salt === "string" && Number.isFinite(value.startedAt) && Boolean(value.entries) && typeof value.entries === "object" && !Array.isArray(value.entries);
  }
  function isFirst(entries, key, messageKey) {
    const entry = entries?.[key];
    return !entry || entry.first === messageKey;
  }
  function isFirstContact(history, key, messageKey, now) {
    if (!validHistory(history) || now - history.startedAt < WARMUP_MS) return false;
    return isFirst(history.entries, key, messageKey);
  }
  function isFirstAddress(history, key, messageKey, now) {
    if (!validHistory(history) || !Number.isFinite(history.addressesSince)) return false;
    if (now - history.addressesSince < WARMUP_MS) return false;
    return isFirst(history.addresses, key, messageKey);
  }

  // src/detection/list-verdict.js
  var MARKING_FINDINGS = /* @__PURE__ */ new Set(["sender-lookalike", "sender-brand-mismatch"]);
  var MARK_AT = sensitivities.standard.suspicious;
  var MAX_NAME = 200;
  var MAX_SHOWN_NAME = 60;
  function clean(value, limit) {
    return typeof value === "string" ? value.replace(new RegExp("\\p{Cf}", "gu"), "").trim().slice(0, limit) : "";
  }
  function senderVerdict(sender, { catalog = defaultCatalog, allowlist = [], ownAddress } = {}) {
    const address2 = clean(sender?.address, 320);
    if (!address2) return null;
    if (ownAddress && address2.toLowerCase() === String(ownAddress).toLowerCase()) return null;
    const name = clean(sender?.name, MAX_NAME);
    const { domain, findings } = checkSender({ name, address: address2 }, catalog);
    if (!domain || findings.reduce((total, { points }) => total + points, 0) < MARK_AT) return null;
    const strongest = findings.filter(({ code }) => MARKING_FINDINGS.has(code)).sort((one, two) => two.points - one.points)[0];
    if (!strongest) return null;
    if (evaluateTrust({
      sender: { name, address: address2 },
      domain,
      allowlist,
      complete: false,
      localFindings: [],
      weakLinkPoints: 0
    }))
      return null;
    const brand = strongest.brand;
    if (strongest.code === "sender-lookalike") {
      return {
        code: strongest.code,
        points: strongest.points,
        name,
        reason: `the address is on ${domain.host}, which looks like ${brand} but isn’t one of ${brand}’s domains`,
        label: `Suspicious sender: the address looks like ${brand} but isn’t one of its domains`
      };
    }
    const free = findings.some(({ code }) => code === "sender-free-mail");
    return {
      code: strongest.code,
      points: strongest.points,
      name,
      reason: free ? `the name says ${brand}, but the address is a free ${domain.organization} address` : `the name says ${brand}, but the address is on ${domain.host}, which isn’t one of ${brand}’s domains`,
      label: free ? `Suspicious sender: the name says ${brand}, but the address is a free email address` : `Suspicious sender: the name says ${brand}, but the address is on another domain`
    };
  }
  function markerVerdict(sender, options) {
    try {
      return senderVerdict(sender, options);
    } catch {
      return null;
    }
  }
  function listVerdict(senders, options = {}, verdictOf = (sender) => senderVerdict(sender, options)) {
    if (!Array.isArray(senders)) return null;
    let best = null;
    for (const sender of senders) {
      const verdict = verdictOf(sender);
      if (verdict && (!best || verdict.points > best.points)) best = verdict;
    }
    if (!best) return null;
    const several = new Set(senders.map((sender) => clean(sender?.address, 320).toLowerCase()).filter(Boolean)).size > 1;
    const shown = best.name.length > MAX_SHOWN_NAME ? best.name.slice(0, MAX_SHOWN_NAME - 1) + "…" : best.name;
    const lead = several && shown ? `Sender check only, for one sender in this conversation (${shown}): ` : "Sender check only: ";
    return {
      code: best.code,
      label: best.label,
      tooltip: lead + best.reason + ". Open the message to see the full check."
    };
  }

  // src/ui/list-tip.js
  var TIP_DELAY_MS = 100;
  var HANDOVER_MS = 300;
  var GAP2 = 6;
  var EDGE = 8;
  function createListTip(document2, { own = () => {
  } } = {}) {
    const view = document2.defaultView;
    const markers = /* @__PURE__ */ new Set();
    const tip = element(document2, "div", { className: "gpc-link-tip gpc-list-tip" });
    tip.setAttribute("aria-hidden", "true");
    tip.hidden = true;
    own(tip);
    let shownFor = null;
    let waitingFor = null;
    let dismissed = null;
    let timer;
    let closedAt = -Infinity;
    let listening = false;
    let pointer = null;
    function markerAt(x, y) {
      for (const marker of markers) {
        if (!marker.isConnected) {
          markers.delete(marker);
          continue;
        }
        const box = marker.getBoundingClientRect();
        if (x >= box.left && x < box.right && y >= box.top && y < box.bottom) return marker;
      }
      if (!markers.size) listen(false);
      return null;
    }
    function place(marker) {
      const box = marker.getBoundingClientRect();
      const width = tip.offsetWidth;
      const height = tip.offsetHeight;
      const below = box.bottom + GAP2;
      const top = below + height > view.innerHeight - EDGE ? box.top - GAP2 - height : below;
      tip.style.top = top + "px";
      tip.style.left = Math.max(EDGE, Math.min(box.left, view.innerWidth - width - EDGE)) + "px";
    }
    function show2(marker) {
      clearTimeout(timer);
      waitingFor = null;
      shownFor = marker;
      tip.textContent = marker.getAttribute("aria-description") ?? "";
      if (marker.dataset.gpcTheme) tip.dataset.gpcTheme = marker.dataset.gpcTheme;
      else delete tip.dataset.gpcTheme;
      if (!tip.isConnected) document2.body.append(tip);
      tip.hidden = false;
      place(marker);
    }
    function hide() {
      clearTimeout(timer);
      waitingFor = null;
      if (!shownFor) return;
      shownFor = null;
      closedAt = view.performance.now();
      tip.hidden = true;
    }
    function follow(x, y) {
      const over = markerAt(x, y);
      if (dismissed && over !== dismissed) dismissed = null;
      if (!over || over === dismissed) return hide();
      if (over === shownFor || over === waitingFor) return;
      if (shownFor || view.performance.now() - closedAt < HANDOVER_MS) return show2(over);
      clearTimeout(timer);
      waitingFor = over;
      timer = view.setTimeout(() => {
        waitingFor = null;
        if (pointer && markerAt(pointer.x, pointer.y) === over) show2(over);
      }, TIP_DELAY_MS);
    }
    function onMove(event) {
      pointer = { x: event.clientX, y: event.clientY };
      if (event.buttons) return hide();
      follow(event.clientX, event.clientY);
    }
    function onLeaveWindow(event) {
      if (event.relatedTarget) return;
      pointer = null;
      hide();
    }
    function onKey(event) {
      if (event.key !== "Escape" || !shownFor) return;
      event.stopPropagation();
      event.preventDefault();
      dismissed = shownFor;
      hide();
    }
    const LISTENERS = [
      ["mousemove", onMove],
      ["mouseover", onMove],
      ["mouseout", onLeaveWindow],
      ["keydown", onKey],
      ["scroll", hide],
      ["pointerdown", hide]
    ];
    function listen(on) {
      if (on === listening) return;
      listening = on;
      for (const [type, listener] of LISTENERS) {
        if (on) view.addEventListener(type, listener, { capture: true, passive: type !== "keydown" });
        else view.removeEventListener(type, listener, { capture: true });
      }
    }
    return {
      add(marker) {
        markers.add(marker);
        listen(true);
      },
      remove(marker) {
        markers.delete(marker);
        if (marker === shownFor || marker === waitingFor) hide();
        if (dismissed === marker) dismissed = null;
        if (!markers.size) listen(false);
      },
      // The marker's sentence changed: the open tip follows.
      refresh(marker) {
        if (marker === shownFor) show2(marker);
      },
      clear() {
        hide();
        markers.clear();
        dismissed = null;
        listen(false);
      }
    };
  }

  // src/ui/list-markers.js
  var MARKER = "gpc-list-marker";
  var NEAR = "400px 0px";
  var CACHE_LIMIT = 5e3;
  var SLICE_MS = 8;
  function createListMarkers(document2, { own = () => {
  } } = {}) {
    const view = document2.defaultView;
    const idle = view.requestIdleCallback?.bind(view) ?? ((callback) => view.setTimeout(() => callback({ timeRemaining: () => SLICE_MS }), 16));
    const cancelIdle = view.cancelIdleCallback?.bind(view) ?? view.clearTimeout.bind(view);
    const tips = createListTip(document2, { own });
    const verdicts = /* @__PURE__ */ new Map();
    const markedKeys = /* @__PURE__ */ new Set();
    const pending = /* @__PURE__ */ new Set();
    let rows = /* @__PURE__ */ new WeakMap();
    let enabled = false;
    let allowlistKey = "[]";
    let options = { allowlist: [], ownAddress: void 0 };
    let theme = null;
    let task;
    let mutations;
    let intersections;
    const verdictOf = (sender) => {
      const key = sender.name + "\0" + sender.address;
      if (verdicts.has(key)) return verdicts.get(key);
      if (verdicts.size >= CACHE_LIMIT) {
        verdicts.clear();
        markedKeys.clear();
      }
      const verdict = markerVerdict(sender, options);
      verdicts.set(key, verdict);
      return verdict;
    };
    function unmark(state) {
      if (state.marker) tips.remove(state.marker);
      state.marker?.remove();
      state.marker = null;
      state.key = null;
    }
    function setTheme(marker) {
      if (theme) {
        if (marker.dataset.gpcTheme !== theme) marker.dataset.gpcTheme = theme;
      } else if (marker.dataset.gpcTheme) delete marker.dataset.gpcTheme;
    }
    function paint(marker, verdict) {
      if (marker.getAttribute("aria-label") !== verdict.label) marker.setAttribute("aria-label", verdict.label);
      if (marker.getAttribute("aria-description") !== verdict.tooltip) {
        marker.setAttribute("aria-description", verdict.tooltip);
        tips.refresh(marker);
      }
      if (marker.dataset.code !== verdict.code) marker.dataset.code = verdict.code;
      setTheme(marker);
    }
    function place(marker, cell, line) {
      if (line) {
        if (marker.dataset.place !== "line") marker.dataset.place = "line";
        if (line.firstChild !== marker) line.prepend(marker);
      } else {
        if (marker.dataset.place) delete marker.dataset.place;
        if (marker.parentElement !== cell) cell.append(marker);
      }
    }
    const placed = (marker, cell, line) => line ? line.firstChild === marker && marker.dataset.place === "line" : marker.parentElement === cell && !marker.dataset.place;
    function check(row) {
      if (!row.isConnected) return;
      const state = rows.get(row) ?? { key: null, marker: null };
      rows.set(row, state);
      const senders = readRowSenders(row);
      const key = sendersKey(senders);
      const cell = senders.length ? senderCell(row) : null;
      const line = cell && senderLine(cell);
      if (state.key === key && (!state.marker || placed(state.marker, cell, line))) return;
      const verdict = cell ? listVerdict(senders, options, verdictOf) : null;
      if (!verdict) {
        unmark(state);
        state.key = key;
        return;
      }
      state.key = key;
      markedKeys.add(key);
      if (state.marker?.isConnected && cell.contains(state.marker)) {
        paint(state.marker, verdict);
        place(state.marker, cell, line);
        return;
      }
      if (state.marker) tips.remove(state.marker);
      state.marker?.remove();
      const marker = document2.createElement("span");
      marker.className = MARKER;
      marker.setAttribute("role", "img");
      marker.append(icon(document2, "suspicious", "gpc-icon gpc-list-icon"));
      paint(marker, verdict);
      own(marker);
      state.marker = marker;
      place(marker, cell, line);
      tips.add(marker);
    }
    function recheckAll() {
      verdicts.clear();
      markedKeys.clear();
      for (const row of document2.querySelectorAll(LIST_ROW)) {
        const state = rows.get(row);
        if (state) state.key = null;
        intersections.unobserve(row);
        intersections.observe(row);
      }
    }
    function refreshContext(sample) {
      const ownAddress = parseOwnAddress(document2.title) ?? void 0;
      if (ownAddress !== options.ownAddress) {
        options = { ...options, ownAddress };
        recheckAll();
      }
      const next = sample?.isConnected ? detectTheme(sample) : theme;
      if (next !== theme) {
        theme = next;
        for (const marker of document2.querySelectorAll("." + MARKER)) setTheme(marker);
      }
    }
    function run(deadline) {
      task = void 0;
      if (!enabled) return;
      refreshContext(pending.values().next().value);
      const start2 = view.performance.now();
      for (const row of pending) {
        pending.delete(row);
        check(row);
        if (deadline.timeRemaining() < 1 || view.performance.now() - start2 > SLICE_MS) break;
      }
      if (pending.size) schedule2();
    }
    function schedule2() {
      if (task === void 0 && enabled) task = idle(run, { timeout: 200 });
    }
    function watch(row) {
      if (!rows.has(row)) rows.set(row, { key: null, marker: null });
      intersections.observe(row);
    }
    function rowsIn(node) {
      if (node.nodeType !== 1 || node.classList.contains(MARKER)) return [];
      if (node.matches(LIST_ROW)) return [node];
      return node.firstElementChild ? node.querySelectorAll(LIST_ROW) : [];
    }
    function onMutations(records) {
      const touched = /* @__PURE__ */ new Set();
      for (const record of records) {
        if (record.type === "attributes" && record.attributeName === "role") {
          if (record.target.getAttribute("role") === "main")
            for (const row2 of record.target.querySelectorAll(LIST_ROW)) watch(row2);
          continue;
        }
        if (record.type === "childList") {
          const nodes = [...record.addedNodes, ...record.removedNodes];
          if (nodes.length && nodes.every((node) => node.nodeType === 1 && node.classList.contains(MARKER))) continue;
          for (const node of record.addedNodes) {
            for (const row2 of rowsIn(node)) {
              watch(row2);
              if (markedKeys.size && markedKeys.has(sendersKey(readRowSenders(row2)))) check(row2);
            }
          }
          for (const node of record.removedNodes) {
            for (const row2 of rowsIn(node)) {
              intersections.unobserve(row2);
              pending.delete(row2);
            }
          }
        }
        const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
        const row = target?.closest?.("tr");
        if (row && rows.has(row)) touched.add(row);
      }
      for (const row of touched) {
        const state = rows.get(row);
        const sameSenders = state.key === sendersKey(readRowSenders(row));
        if (state.marker && !state.marker.isConnected && sameSenders) {
          check(row);
          continue;
        }
        if (state.marker && (state.marker.parentElement === null || !sameSenders)) unmark(state);
        if (state.key !== null || state.marker) pending.add(row);
        else if (row.isConnected) {
          intersections.unobserve(row);
          intersections.observe(row);
        }
      }
      if (pending.size) schedule2();
    }
    function onIntersections(entries) {
      for (const entry of entries) {
        if (entry.isIntersecting) pending.add(entry.target);
        else if (rows.get(entry.target)?.key === null) pending.delete(entry.target);
      }
      if (pending.size) schedule2();
    }
    function start() {
      enabled = true;
      intersections = new view.IntersectionObserver(onIntersections, { rootMargin: NEAR });
      mutations = new view.MutationObserver(onMutations);
      mutations.observe(document2.body, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ["email", "name", "role"]
      });
      for (const row of document2.querySelectorAll(LIST_ROW)) watch(row);
    }
    function stop() {
      enabled = false;
      mutations?.disconnect();
      intersections?.disconnect();
      mutations = intersections = void 0;
      if (task !== void 0) cancelIdle(task);
      task = void 0;
      pending.clear();
      rows = /* @__PURE__ */ new WeakMap();
      tips.clear();
      for (const marker of document2.querySelectorAll("." + MARKER)) marker.remove();
    }
    return {
      update(settings2) {
        const allowlist = Array.isArray(settings2?.allowlist) ? settings2.allowlist : [];
        const key = JSON.stringify(allowlist);
        if (key !== allowlistKey) {
          allowlistKey = key;
          options = { ...options, allowlist };
          verdicts.clear();
          markedKeys.clear();
          if (enabled) recheckAll();
        }
        const wanted = settings2?.listMarkers !== false;
        if (wanted && !enabled) start();
        else if (!wanted && enabled) stop();
      }
    };
  }

  // src/session/note-copy.js
  var NOTE_COPY = {
    saved: "Saved on this device. Only the verdict, rule codes and scores were stored.",
    removed: "Note removed.",
    undoFailed: "Could not remove that note. Remove it in Settings → Feedback notes."
  };

  // src/session/note-row.js
  var NOTE_FAILED = "Could not save that note. Try again from the toolbar popup.";
  var MOVES = {
    idle: ["saving"],
    saving: ["saved", "save-failed"],
    saved: ["undoing"],
    "save-failed": ["saving"],
    undoing: ["removed", "undo-failed"],
    removed: ["saving"],
    "undo-failed": ["undoing"]
  };
  var HOLDS_NOTE = /* @__PURE__ */ new Set(["saved", "undoing", "undo-failed"]);
  var TEXT = {
    idle: "",
    saved: NOTE_COPY.saved,
    "save-failed": NOTE_FAILED,
    removed: NOTE_COPY.removed,
    "undo-failed": NOTE_COPY.undoFailed
  };
  function notePhase(note) {
    return note?.phase ?? "idle";
  }
  function moveNote(note, to, fields = {}) {
    const from = notePhase(note);
    if (!MOVES[from]?.includes(to)) return null;
    const next = { phase: to, from };
    if (HOLDS_NOTE.has(to)) Object.assign(next, { at: note?.at, verdict: note?.verdict });
    return Object.assign(next, fields);
  }
  function noteRowView(note, verdict) {
    const phase = notePhase(note);
    const held = HOLDS_NOTE.has(phase);
    return {
      phase,
      actionLabel: verdict === "false-alarm" ? "Not phishing? Mark as false alarm" : "Missed something? Report a miss",
      actionHidden: held,
      actionBusy: phase === "saving",
      undoHidden: !held,
      undoBusy: phase === "undoing",
      text: TEXT[phase] ?? TEXT[note?.from] ?? ""
    };
  }

  // src/session/notes.js
  var displayedDay = new Intl.DateTimeFormat(void 0, { dateStyle: "medium" });
  var NOTE_MISS = "note-miss";
  var NOTE_UNDO = "note-undo";
  var BANDS = [LABELS.safe, LABELS.suspicious, LABELS.likely, LABELS.unable];

  // src/ui/note-row.js
  function busy(control, value) {
    if (value) control.setAttribute("aria-disabled", "true");
    else control.removeAttribute("aria-disabled");
  }
  var BLOCKED = "Reload this tab first.";
  function blockedTitle(control, blocked2) {
    if (blocked2) control.title = BLOCKED;
    else control.removeAttribute("title");
  }
  function show(row, view, blocked2 = false) {
    const [action, status, undo] = row.children;
    action.textContent = view.actionLabel;
    action.hidden = view.actionHidden;
    busy(action, view.actionBusy || blocked2);
    blockedTitle(action, blocked2);
    if (status.textContent !== view.text) status.textContent = view.text;
    undo.hidden = view.undoHidden;
    busy(undo, view.undoBusy || blocked2);
    blockedTitle(undo, blocked2);
  }
  var offered = (result) => result.label === LABELS.safe ? "missed" : "false-alarm";
  function createNoteRows(document2, presentation, extension) {
    function begin(state, to, request2, settle, focus) {
      const pending = moveNote(state.note, to);
      if (!pending) return;
      const label = state.result?.label;
      state.note = pending;
      show(state.noteRow, noteRowView(pending, offered(state.result)));
      extension.send(request2(pending)).then(
        (reply) => settle(pending, reply),
        () => settle(pending, void 0)
      ).then((next) => {
        if (state.note !== pending || state.result?.label !== label) return;
        state.note = next;
        paintNoteRow2(state);
        focus(next);
      });
    }
    function paintNoteRow2(state) {
      state.noteRow?.remove();
      const result = state.result;
      if (!isChecked(result) || state.rendered.concise) return;
      const view = presentResult(result, presentation());
      const risky2 = isWarning(result.label);
      if (view.partial || !risky2 && result.label !== LABELS.safe) return;
      const extra = state.report.querySelector(".gpc-extra");
      if (!extra) return;
      const verdict = risky2 ? "false-alarm" : "missed";
      const row = state.noteRow ??= (() => {
        const node = element(document2, "div", { className: "gpc-note-row" });
        const action = element(document2, "button", { className: "gpc-text-button gpc-note-action" });
        action.type = "button";
        const status = element(document2, "span", { className: "gpc-note-status" });
        status.setAttribute("role", "status");
        const undo = element(document2, "button", { className: "gpc-text-button gpc-note-undo", text: "Undo" });
        undo.type = "button";
        node.append(action, status, undo);
        action.addEventListener("click", (event) => {
          if (!event.isTrusted) return;
          event.stopPropagation();
          if (extension.blocked()) return extension.onBlocked();
          const current = state.result;
          const kind = offered(current);
          begin(
            state,
            "saving",
            () => ({
              type: NOTE_MISS,
              codes: current.findings.map(({ code }) => code),
              band: current.label,
              verdict: kind,
              score: current.score,
              scoreParts: current.scoreParts
            }),
            (pending, reply) => reply?.saved ? moveNote(pending, "saved", { at: reply.at, verdict: kind }) : moveNote(pending, "save-failed"),
            (next) => {
              if (next.phase === "saved") undo.focus();
            }
          );
        });
        undo.addEventListener("click", (event) => {
          if (!event.isTrusted) return;
          event.stopPropagation();
          if (extension.blocked()) return extension.onBlocked();
          begin(
            state,
            "undoing",
            ({ at, verdict: kind }) => ({ type: NOTE_UNDO, at, verdict: kind }),
            (pending, removed) => moveNote(pending, removed ? "removed" : "undo-failed"),
            (next) => {
              if (next.phase === "removed") action.focus();
            }
          );
        });
        return node;
      })();
      show(row, noteRowView(state.note, verdict), extension.blocked());
      extra.append(row);
    }
    return paintNoteRow2;
  }

  // src/content.js
  document.fonts?.load("500 13px Outfit").catch(() => {
  });
  document.fonts?.load("600 13px Outfit").catch(() => {
  });
  var states = /* @__PURE__ */ new Map();
  var fetches = /* @__PURE__ */ new Map();
  var autoFetches = createLimiter(AUTO_HEADER_LIMIT);
  var owned = /* @__PURE__ */ new WeakSet();
  var listeners = /* @__PURE__ */ new Set();
  var conversation = null;
  var scheduled;
  var pendingScopes = /* @__PURE__ */ new Set();
  var pendingFullScan = false;
  var route;
  var activeStates = [];
  var latest;
  var lastPublished;
  var settings = unreadSettings;
  var settingsLoaded = false;
  var rollup;
  var aiConnection = null;
  var aiAvailabilityRevision = 0;
  function isAttached(state) {
    return states.get(state.message.root) === state;
  }
  function linkWarningFor(anchor) {
    if (!settings.warnLinks || anchor.closest('[contenteditable="true"]')) return null;
    const state = [...states.values()].find(({ message }) => message.body?.contains(anchor));
    if (!state?.snapshot) return null;
    const link = {
      text: (anchor.innerText || anchor.getAttribute("aria-label") || "").trim().slice(0, 512),
      href: anchor.getAttribute("href")
    };
    return linkWarning(link, state.result, { senderAddress: state.snapshot.sender?.address });
  }
  var earlierSenders = /* @__PURE__ */ new Map();
  var threadKey = "";
  function collectThreadSenders(messages) {
    const seen = [];
    earlierSenders = /* @__PURE__ */ new Map();
    for (const message of messages) {
      earlierSenders.set(message.root, [...seen]);
      const address2 = readSender(message)?.address;
      if (address2) seen.push(address2);
    }
    const key = JSON.stringify(seen);
    const changed = key !== threadKey;
    threadKey = key;
    return changed;
  }
  var toWorker = (message) => extensionContext.request((api) => api.runtime.sendMessage(message));
  var BLOCKED2 = "Reload this tab first.";
  var blocked = () => !extensionContext.alive();
  var health = createHealth(Date.now());
  var healthTimer;
  var diagnosticsText = () => gmailDiagnostics(document, {
    version: extensionContext.call((api) => api.runtime.getManifest().version, ""),
    chrome: /Chrome\/(\d+)/u.exec(navigator.userAgent)?.[1],
    threadView: isThreadView(location.hash),
    unreadableThreads: health.failures.length,
    headerChecks: { failed: health.headerFailures?.length ?? 0, last: health.lastHeaderFailure },
    failedChecks: health.failedChecks,
    failedChecksSinceLoad: health.failedChecksSinceLoad
  });
  var healthNotice = createHealthNotice(document, {
    diagnostics: diagnosticsText,
    dismiss: () => {
      health = dismissHeaderNotice(health);
      paintHealthNotice();
    },
    own: (node) => owned.add(node)
  });
  function noteHeaderCheck(route2, outcome) {
    const wasBroken = health.headersBroken;
    health = recordHeaderCheck(health, { route: route2, outcome });
    if (wasBroken !== health.headersBroken) paintHealthNotice();
  }
  function checkHealth(messages) {
    const observed = observeHealth(health, {
      now: Date.now(),
      route: location.hash,
      readable: messages.some((message) => message.body && readSender(message)?.address)
    });
    const wasBroken = health.broken;
    health = observed.health;
    if (wasBroken !== health.broken) {
      for (const state of activeStates) if (state.result) renderState(state);
      paintRollup();
    }
    clearTimeout(healthTimer);
    if (observed.recheckIn !== void 0) healthTimer = setTimeout(() => reconcile(), observed.recheckIn + 50);
    paintHealthNotice();
  }
  function paintHealthNotice() {
    healthNotice.paint({
      kind: noticeKind(health, { threadView: isThreadView(location.hash), contextLost: extensionContext.lost }),
      container: conversation ?? document.body,
      after: rollup,
      theme: detectTheme(conversation ?? document.body)
    });
  }
  function pointAtNotice() {
    paintHealthNotice();
    if (!healthNotice.node.isConnected) return;
    healthNotice.node.scrollIntoView({ block: "nearest" });
    healthNotice.focus();
  }
  function enterLost() {
    clearInterval(livenessTimer);
    livenessTimer = void 0;
    paintHealthNotice();
    for (const state of states.values()) {
      paintHeader(state);
      paintInlineAi(state);
      if (state.noteRow?.isConnected) paintNoteRow(state);
    }
  }
  extensionContext.onLost(() => queueMicrotask(enterLost));
  var LIVENESS_MS = 3e4;
  var livenessTimer;
  function followLiveness() {
    clearInterval(livenessTimer);
    livenessTimer = void 0;
    if (document.visibilityState !== "visible" || !extensionContext.alive()) return;
    livenessTimer = setInterval(() => extensionContext.alive(), LIVENESS_MS);
  }
  document.addEventListener("visibilitychange", followLiveness);
  var linkGuard = createLinkGuard(document, {
    lookup: linkWarningFor,
    own: (node) => owned.add(node),
    theme: () => detectTheme(conversation ?? document.body)
  });
  async function refreshAiAvailability() {
    const revision = ++aiAvailabilityRevision;
    const next = await toWorker({ type: AI_AVAILABILITY }).catch(() => null);
    if (revision !== aiAvailabilityRevision || extensionContext.lost) return;
    const changed = aiConnection?.connectionId !== next?.connectionId;
    aiConnection = next?.connectionId ? next : null;
    for (const state of states.values()) {
      if (changed) resetAiPanel(state, "connection");
      paintInlineAi(state);
    }
  }
  function resultView() {
    return {
      latest,
      ...(health.broken || health.headersBroken) && {
        health: {
          broken: health.broken,
          kind: health.broken ? "unreadable" : "headers",
          diagnostics: diagnosticsText()
        }
      },
      mode: settings.mode,
      sensitivity: settings.sensitivity,
      messages: activeStates.map((state) => {
        const { id, result, snapshot, headerStatus, message, revision, ai, aiInterrupted, displayLinks } = state;
        const sender = snapshot?.sender ?? readSender(message);
        return {
          id,
          result,
          senderName: (sender?.name ?? "").replace(new RegExp("\\p{Cf}", "gu"), ""),
          senderAddress: (sender?.address ?? "").replace(new RegExp("\\p{Cf}", "gu"), ""),
          linkChips: displayLinks,
          canImport: isChecked(result) && Boolean(snapshot?.sender?.address),
          canCheck: Boolean(message.body),
          headerStatus,
          revision,
          ai,
          aiInterrupted,
          aiSent: sentReview(state),
          aiPayload: isChecked(result) && snapshot ? state.popupPayload ??= buildPayload({ result, snapshot }) : null
        };
      })
    };
  }
  function commit(state, event) {
    const before = readCheck(state);
    const after = reduceCheck(before, event);
    if (after === before) return null;
    const effects = checkEffects(before, after, event);
    const labelBefore = state.result?.label;
    Object.assign(state, after);
    if (state.result?.label !== labelBefore) {
      state.details = "auto";
      state.note = null;
    }
    if (effects.abortHeaderId) {
      fetches.get(effects.abortHeaderId)?.abort();
      fetches.delete(effects.abortHeaderId);
    }
    if (effects.dropHeaderId) fetches.delete(effects.dropHeaderId);
    if (effects.cancelAi) {
      state.aiInterrupted = { requestId: before.ai.requestId, includeEmail: before.ai.includeEmail };
      void toWorker({ type: AI_CANCEL, messageId: state.id, requestId: before.ai.requestId }).catch(() => {
      });
    }
    if (!after.ai) state.aiPayloadText = null;
    if (effects.reportChanged) {
      state.popupPayload = null;
      state.displayLinks = state.result?.findings.some(({ code }) => code === "link-domain-mismatch") ? linkChips(state.snapshot.links, { senderAddress: state.snapshot.sender?.address }) : [];
      state.flaggedLinks = linkGuard.refresh(state.message.body);
      renderState(state);
    }
    if (effects.headerChanged) paintHeader(state);
    if (before.revision && before.revision !== after.revision) {
      const lostDraft = state.aiDraft;
      const hadFocus = state.inlineAi?.previewContainsFocus();
      if (lostDraft && after.revision && JSON.stringify(reviewPayload(state, lostDraft.includeEmail)) === JSON.stringify(lostDraft.payload)) {
        state.aiDraft = { ...lostDraft, revision: after.revision };
      } else if (lostDraft || effects.cancelAi) {
        resetAiPanel(
          state,
          "commit",
          effects.cancelAi ? AI_INTERRUPTED : event.headerUpdate ? "Header results changed. Review the updated data before sending." : "The message details changed. Review the updated data before sending."
        );
        if (effects.cancelAi) state.aiIncludeEmail = before.ai.includeEmail;
        paintInlineAi(state);
        if (hadFocus) state.inlineAi.focusRecovery();
      }
    }
    if (event.type === "ai-begin") {
      state.aiDraft = null;
      state.aiNotice = "";
      state.aiInterrupted = null;
    }
    state.aiNotice = noticeAfter(state.aiNotice, before, after, event);
    if (before.ai !== after.ai || before.revision !== after.revision || effects.headerChanged) paintInlineAi(state);
    return effects;
  }
  function paintHeader(state) {
    const status = state.headerStatus;
    const phase = headerPhase(state);
    const kind = phase === "idle" ? "" : phase;
    const lost = extensionContext.lost;
    const busy2 = kind === "loading" || kind === "success";
    for (const [button, disabled] of [
      [state.headerButton, busy2 || lost],
      [state.importButton, lost]
    ]) {
      if (disabled) button.setAttribute("aria-disabled", "true");
      else button.removeAttribute("aria-disabled");
      if (lost) button.title = BLOCKED2;
      else button.removeAttribute("title");
    }
    state.headerButton.textContent = kind === "success" ? "Headers retrieved" : "Check headers";
    state.headerButton.dataset.checked = String(kind === "success");
    state.importButton.hidden = kind !== "error" || !state.snapshot?.sender?.address;
    const quiet = status?.automatic === true;
    state.headerMark.hidden = kind !== "loading" || quiet;
    state.headerMark.dataset.kind = kind === "loading" ? "loading" : "";
    state.headerMark.setAttribute("aria-label", kind === "loading" ? status?.text ?? "" : HEADER_CHECKED);
    state.headerNotice.dataset.kind = quiet ? "" : kind;
    state.headerNotice.textContent = quiet ? "" : status?.text ?? "";
    if (kind === "error" && state.headerNotice === document.activeElement) state.headerButton.focus();
  }
  var NOT_FIRST = { firstContact: false, firstAddress: false };
  var firstContacts = /* @__PURE__ */ new Map();
  var historyLookups = Promise.resolve();
  function firstContactFor(state, snapshot) {
    const domain = senderDomain(snapshot?.sender?.address);
    const id = state.message?.id;
    if (!domain?.organization || !id) return NOT_FIRST;
    const { organization } = domain;
    const address2 = isFreeMail(domain, defaultCatalog) ? snapshot.sender.address.trim().toLowerCase() : null;
    const cacheKey = (address2 ?? organization) + "\n" + id;
    if (!firstContacts.has(cacheKey)) {
      firstContacts.set(cacheKey, NOT_FIRST);
      historyLookups = historyLookups.then(() => resolveFirstContact({ cacheKey, organization, address: address2, id }));
    }
    return firstContacts.get(cacheKey);
  }
  async function resolveFirstContact({ cacheKey, organization, address: address2, id }) {
    try {
      const now = Date.now();
      const stored = (await extensionContext.request((api) => api.storage.local.get(HISTORY_KEY)))[HISTORY_KEY];
      const known = validHistory(stored) ? stored : null;
      const salt = known?.salt ?? crypto.randomUUID();
      const key = await contactKey(salt, organization);
      const messageKey = await contactKey(salt, "msg:" + id);
      const addressKey = address2 ? await contactKey(salt, "addr:" + address2) : void 0;
      const firstContact = isFirstContact(known, key, messageKey, now);
      const firstAddress = Boolean(addressKey) && isFirstAddress(known, addressKey, messageKey, now);
      const entry = { salt, key, messageKey, ...addressKey && { addressKey } };
      if (await toWorker({ type: RECORD_CONTACT, entry }) !== true) return;
      firstContacts.set(cacheKey, { firstContact, firstAddress });
      if (!firstContact && !firstAddress) return;
      for (const state of activeStates)
        if (state.message.id === id && state.result && state.snapshot) scoreState(state, state.snapshot);
      paintRollup();
    } catch {
    }
  }
  extensionContext.call(
    (api) => api.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && Object.hasOwn(changes, HISTORY_KEY) && !changes[HISTORY_KEY].newValue)
        firstContacts.clear();
    })
  );
  function scoreState(state, snapshot, { headerUpdate = false } = {}) {
    const result = analyzeSafely(analyzeMessage, snapshot, {
      ...settings,
      headers: state.headers,
      ownAddress: parseOwnAddress(document.title) ?? void 0,
      threadAddresses: earlierSenders.get(state.message.root) ?? [],
      ...firstContactFor(state, snapshot)
    });
    health = recordCheckOutcome(health, state.message.id || state.id, result.failed === true);
    const keepAi = Boolean(
      state.ai && state.aiPayloadText && JSON.stringify(reviewPayload({ snapshot, result }, state.ai.includeEmail)) === state.aiPayloadText
    );
    if (state.evidence === evidenceOf(snapshot) && JSON.stringify(result) === JSON.stringify(state.result) && (!state.ai || keepAi))
      return;
    commit(state, {
      type: "score",
      revision: crypto.randomUUID(),
      snapshot,
      result,
      keepAi,
      headerUpdate
    });
  }
  function clearResult(state) {
    commit(state, { type: "clear" });
    if (latest === state.id) latest = void 0;
    publishIfChanged();
  }
  function setHeaderStatus(state, status) {
    commit(state, { type: "header-status", status });
    publishIfChanged();
  }
  function release(state) {
    const effects = releaseEffects(readCheck(state));
    if (effects.abortHeaderId) {
      fetches.get(effects.abortHeaderId)?.abort();
      fetches.delete(effects.abortHeaderId);
    }
    if (effects.cancelAi)
      void toWorker({ type: AI_CANCEL, messageId: state.id, requestId: state.ai.requestId }).catch(() => {
      });
    linkGuard.clear(state.message.body);
    health = forgetChecks(health, [state.id, state.message.id]);
    state.host.remove();
  }
  function secondOpinion(state, request2, payload) {
    if (blocked()) {
      pointAtNotice();
      return false;
    }
    const { connectionId, requestId, includeEmail } = request2;
    if (!commit(state, { type: "ai-begin", connectionId, requestId, includeEmail, startedAt: Date.now() })) return false;
    void awaitOpinion(state, request2, payload);
    return true;
  }
  async function awaitOpinion(state, { connectionId, requestId, includeEmail, oneClick = false }, payload) {
    state.aiPayloadText = JSON.stringify(payload);
    publishIfChanged();
    let response;
    try {
      response = await toWorker({
        type: AI_REVIEW,
        connectionId,
        requestId,
        messageId: state.id,
        payload,
        includeEmail: includeEmail === true,
        ...oneClick && { oneClick: true }
      });
    } catch {
      response = null;
    }
    reconcile();
    if (!isAttached(state)) return;
    commit(state, {
      type: "ai-finish",
      connectionId,
      requestId,
      opinion: response?.opinion,
      text: reviewFailureText({
        response,
        isContextLost: extensionContext.lost,
        isAddressRoute: isAddressRoute(aiConnection?.provider),
        fallback: AI_FAILED,
        blocked: BLOCKED2
      }),
      recovery: response?.recovery
    });
    publishIfChanged();
  }
  function reviewPayload(state, includeEmail) {
    if (!state.snapshot || !isChecked(state.result)) return null;
    const payload = buildPayload({ result: state.result, snapshot: state.snapshot });
    if (payload && includeEmail) payload.email = buildEmailContext(state.snapshot, readSubject(conversation));
    return payload;
  }
  function currentReview(state) {
    return aiConnection && state.ai?.connectionId === aiConnection.connectionId ? state.ai : null;
  }
  function sentReview(state) {
    return state.aiSent && state.ai?.requestId === state.aiSent.requestId ? state.aiSent : null;
  }
  function sendOneClick(state, requestId = crypto.randomUUID()) {
    reconcile();
    const connection = aiConnection;
    if (!connection?.oneClick || !isAttached(state) || !state.message.body || state.ai?.kind === "loading") return false;
    if (!state.result) {
      scoreState(state, readMessage(state.message));
      publishIfChanged();
    }
    state.aiDraft = null;
    if (headerPhase(state) === "loading") {
      state.aiNotice = AI_HEADERS_PENDING;
      paintInlineAi(state);
      return false;
    }
    const payload = reviewPayload(state, true);
    if (!payload) {
      state.aiNotice = "The message could not be checked. Reopen it and try again.";
      paintInlineAi(state);
      return false;
    }
    const facts = routeFacts(connection, { isInGmail: true });
    state.aiSent = {
      requestId,
      payload,
      route: facts.route,
      account: facts.account,
      providerName: facts.providerName,
      model: facts.modelLabel
    };
    void secondOpinion(
      state,
      { connectionId: connection.connectionId, requestId, includeEmail: true, oneClick: true },
      payload
    );
    return true;
  }
  function cancelOneClick(state, requestId = state.ai?.requestId) {
    const pending = state.ai;
    if (pending?.kind !== "loading" || pending.requestId !== requestId || !sentReview(state)) return false;
    commit(state, { type: "ai-cancel", connectionId: pending.connectionId, requestId, text: ONE_CLICK_COPY.canceled });
    void toWorker({ type: AI_CANCEL, messageId: state.id, requestId }).catch(() => {
    });
    publishIfChanged();
    return true;
  }
  function paintInlineAi(state) {
    const available = Boolean(aiConnection && state.message.body);
    const open = available && state.aiOpen;
    const review = currentReview(state);
    const oneClick = aiConnection?.oneClick === true;
    const view = inlineAiView({
      available,
      open,
      connection: aiConnection,
      draft: open ? state.aiDraft : null,
      review: open ? review : null,
      notice: open ? state.aiNotice : "",
      localRisk: shownLabel(state.result),
      headerPending: headerPhase(state) === "loading",
      oneClick,
      sentReview: open && review ? sentReview(state) : null
    });
    state.aiButton.hidden = !available;
    state.aiButton.setAttribute("aria-expanded", String(open));
    const toggle = aiToggleView({
      open: view.phase !== "closed" && view.phase !== "unavailable",
      kind: reviewKindOf(review),
      notice: state.aiNotice,
      oneClick,
      providerName: aiConnection ? getProvider(aiConnection.provider).name : ""
    });
    state.aiToggle = toggle;
    state.aiButtonLabel.textContent = toggle.label;
    const lost = extensionContext.lost;
    for (const [name, value] of [
      ["aria-label", toggle.ariaLabel],
      ["title", lost ? BLOCKED2 : toggle.title],
      ["aria-disabled", toggle.disabled || lost ? "true" : null]
    ]) {
      if (value) state.aiButton.setAttribute(name, value);
      else state.aiButton.removeAttribute(name);
    }
    state.inlineAi?.paint(view);
  }
  function resetAiPanel(state, reason, notice = "") {
    state.aiDraft = null;
    state.aiNotice = notice;
    if (reason === "connection") {
      state.aiOpen = false;
      state.aiIncludeEmail = void 0;
    } else if (reason === "close") {
      state.aiOpen = false;
      if (!state.aiInterrupted) state.aiIncludeEmail = void 0;
    }
  }
  function prepareInlineAi(state, includeEmail = state.aiIncludeEmail ?? aiConnection?.includeEmailByDefault !== false) {
    reconcile();
    if (!aiConnection || !isAttached(state) || !state.message.body || state.ai?.kind === "loading") return false;
    if (!state.result) {
      scoreState(state, readMessage(state.message));
      publishIfChanged();
    }
    const payload = reviewPayload(state, includeEmail);
    if (!payload) {
      state.aiNotice = "The message could not be checked. Reopen it and try again.";
      paintInlineAi(state);
      return false;
    }
    state.aiIncludeEmail = includeEmail;
    state.aiDraft = { connectionId: aiConnection.connectionId, revision: state.revision, includeEmail, payload };
    state.aiNotice = "";
    paintInlineAi(state);
    return true;
  }
  function sendInlineAi(state) {
    reconcile();
    const draft = state.aiDraft;
    if (!state.aiOpen || !draft || headerPhase(state) === "loading" || !isAttached(state)) return;
    const payload = reviewPayload(state, draft.includeEmail);
    if (!payload || state.revision !== draft.revision || aiConnection?.connectionId !== draft.connectionId || JSON.stringify(payload) !== JSON.stringify(draft.payload)) {
      state.aiDraft = null;
      state.aiNotice = "The message details changed. Review the updated data before sending.";
      paintInlineAi(state);
      state.inlineAi.focusRecovery();
      return;
    }
    void secondOpinion(state, { ...draft, requestId: crypto.randomUUID() }, payload);
    state.inlineAi.focus();
  }
  async function checkHeaders(state, automatic = false) {
    if (!automatic) reconcile();
    if (blocked()) {
      if (!automatic) pointAtNotice();
      return;
    }
    if (!isAttached(state) || !state.message.body || headerPhase(state) === "loading") return;
    if (!state.snapshot) scoreState(state, readMessage(state.message));
    if (!automatic) latest = state.id;
    const identity = readHeaderIdentity(state.message, state.snapshot.sender?.address);
    if (!identity.address) {
      if (!automatic) setHeaderStatus(state, { kind: "error", text: headerErrorText("missing-sender") });
      return;
    }
    const id = crypto.randomUUID();
    const route2 = location.hash;
    const controller = new AbortController();
    if (!commit(state, { type: "header-begin", id, automatic })) return;
    fetches.set(id, controller);
    let timeout;
    const load = () => {
      timeout = setTimeout(() => controller.abort("timeout"), GMAIL_ANSWER_LIMIT_MS);
      return loadGmailHeaders(state.message, location, controller.signal);
    };
    const previous = state.headers;
    const finish = (status, headers) => {
      commit(state, { type: "header-result", id, status, headers });
      publishIfChanged();
    };
    const fail = (kind) => finish(automatic ? null : { kind: "error", text: headerErrorText(kind) });
    try {
      publishIfChanged();
      const original = await (automatic ? autoFetches(load, controller.signal) : load());
      reconcile();
      const fetchState = headerFetchResult(readCheck(state), id, previous);
      if (fetchState === "dropped" || !isAttached(state)) return;
      if (fetchState === "superseded") {
        finish(null);
        return;
      }
      if (original.status !== "loaded") {
        noteHeaderCheck(route2, original.status);
        fail(original.status);
        return;
      }
      const result = inspectHeaders(original.source, identity, { fromGmail: true });
      if (result.status === "rejected" || JSON.stringify(identity) !== JSON.stringify(readHeaderIdentity(state.message, state.snapshot.sender?.address))) {
        noteHeaderCheck(route2, "unverified");
        fail("unverified");
        return;
      }
      noteHeaderCheck(route2, "loaded");
      commit(state, {
        type: "header-result",
        id,
        status: { kind: "success", text: HEADER_CHECKED, ...automatic && { automatic: true } },
        headers: result.headers
      });
      scoreState(state, state.snapshot, { headerUpdate: true });
      publishIfChanged();
    } catch {
      if (state.headerRequest?.id === id && isAttached(state)) {
        fail(controller.signal.reason === "timeout" ? "timeout" : "unread");
      }
    } finally {
      clearTimeout(timeout);
      if (commit(state, { type: "header-end", id })?.headerChanged) publishIfChanged();
    }
  }
  function setMode(state) {
    state.host.dataset.mode = settings.mode;
    state.button.hidden = settings.mode === "automatic";
    state.button.textContent = state.result ? "Recheck" : "Check this message";
    state.button.classList.toggle("gpc-scan-button", !state.result);
  }
  var publishBadge = createBadgePublisher(toWorker);
  window.addEventListener("pageshow", (event) => {
    if (!event.persisted) return;
    publishBadge.forget();
    publishIfChanged();
  });
  function publishIfChanged() {
    publishBadge(badgeFor(activeStates.map((state) => state.result?.label).filter(Boolean)).level);
    if (listeners.size === 0) return;
    const view = resultView();
    const serialized = JSON.stringify(view);
    if (serialized === lastPublished) return;
    lastPublished = serialized;
    for (const listener of listeners) {
      try {
        listener.postMessage(view);
      } catch {
        listeners.delete(listener);
      }
    }
  }
  var reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  var motionAllowed = () => !reducedMotion.matches;
  function announceNext(state) {
    state.summary.setAttribute("role", "status");
    state.announce = true;
  }
  function checkNow(state, { score = true, focus = false } = {}) {
    state.hasAsked = true;
    announceNext(state);
    if (score) scoreState(state, readMessage(state.message));
    state.announce = false;
    latest = state.id;
    state.details = "open";
    applyChrome(state);
    if (focus) focusSummary(state);
    publishIfChanged();
  }
  function renderState(state) {
    if (!state.announce) state.summary.removeAttribute("role");
    state.announce = false;
    delete state.host.dataset.motion;
    const labelBefore = state.summary.querySelector(".gpc-label")?.textContent;
    state.rendered = renderReport(state.report, state.result, {
      privateDetails: false,
      compact: true,
      summaryContainer: state.summary,
      sensitivity: settings.sensitivity,
      chips: state.displayLinks,
      sender: state.snapshot?.sender,
      healthBroken: health.broken,
      flaggedLinks: state.flaggedLinks ?? 0
    });
    const label = state.summary.querySelector(".gpc-label");
    if (label && labelBefore !== void 0 && label.textContent !== labelBefore) label.classList.add("gpc-changed");
    paintNoteRow(state);
    setMode(state);
    applyChrome(state);
  }
  var paintNoteRow = createNoteRows(
    document,
    () => ({
      sensitivity: settings.sensitivity,
      healthBroken: health.broken
    }),
    { send: toWorker, blocked, onBlocked: pointAtNotice }
  );
  var bannerView = (state) => presentResult(state.result, { sensitivity: settings.sensitivity, healthBroken: health.broken });
  var detailsClosed = (state) => detailsCollapsed(state.details, bannerView(state));
  function applyChrome(state) {
    const view = bannerView(state);
    if (isWarning(view.label)) state.hasWarned = true;
    const { hasAsked, hasWarned } = state;
    state.host.hidden = isBannerSilent(view, { mode: settings.mode, hasAsked, hasWarned });
    const collapsed = detailsCollapsed(state.details, view);
    state.host.dataset.collapsed = collapsed ? "true" : "false";
    state.host.dataset.risk = view.risk;
    state.detailsButton.hidden = !view.expandable || state.rendered.concise;
    state.detailsButton.setAttribute("aria-expanded", collapsed ? "false" : "true");
    if (collapsed && state.region.contains(document.activeElement)) state.detailsButton.focus({ preventScroll: true });
    state.region.inert = collapsed;
    if (state.rendered.authNote) state.rendered.authNote.hidden = !collapsed;
  }
  function focusSummary(state) {
    state.host.scrollIntoView({ block: "nearest" });
    state.summary.tabIndex = -1;
    state.summary.focus({ preventScroll: true });
  }
  var ROLLUP_SHAPES = { [LABELS.likely]: "likely-phishing", [LABELS.suspicious]: "suspicious" };
  function paintRollup() {
    const labels = activeStates.map((state) => presentedLabel(state.result, { healthBroken: health.broken }));
    const counts = threadCounts(labels);
    if (!conversation || !counts.length) {
      rollup?.remove();
      return;
    }
    if (!rollup?.isConnected) {
      rollup = element(document, "p", { className: "gpc-rollup" });
      rollup.setAttribute("role", "status");
      rollup.addEventListener("click", (event) => {
        const button = event.target.closest?.(".gpc-rollup-count");
        if (!event.isTrusted || !button) return;
        event.stopPropagation();
        const index = activeStates.findIndex(
          (state) => presentedLabel(state.result, { healthBroken: health.broken }) === button.dataset.label
        );
        if (index >= 0) focusSummary(activeStates[index]);
      });
      owned.add(rollup);
    }
    const theme = detectTheme(conversation);
    if (theme) rollup.dataset.gpcTheme = theme;
    else delete rollup.dataset.gpcTheme;
    const key = JSON.stringify([labels.length, counts]);
    if (rollup.dataset.key !== key) {
      rollup.dataset.key = key;
      const parts = [
        element(document, "span", { className: "gpc-rollup-title", text: `Phishing check · ${labels.length} messages:` })
      ];
      counts.forEach(({ label, text }, index) => {
        const button = element(document, "button", { className: "gpc-rollup-count" });
        button.type = "button";
        button.dataset.label = label;
        if (index === 0 && ROLLUP_SHAPES[label]) {
          button.dataset.risk = ROLLUP_SHAPES[label];
          button.append(icon(document, ROLLUP_SHAPES[label], "gpc-icon gpc-rollup-icon"));
        }
        button.append(text);
        parts.push(" ", button);
      });
      rollup.replaceChildren(...parts);
    }
    if (conversation.firstChild !== rollup) conversation.prepend(rollup);
  }
  function createState(message) {
    const host = element(document, "section", { className: "gpc-banner" });
    host.setAttribute("role", "group");
    const senderName = (readSender(message)?.name ?? "").replace(new RegExp("\\p{Cf}", "gu"), "").trim();
    host.setAttribute("aria-label", senderName ? "Phishing check, " + senderName : "Phishing check");
    const button = element(document, "button", { className: "gpc-button gpc-scan-button", text: "Check this message" });
    button.type = "button";
    const report = element(document, "div", { className: "gpc-report" });
    const heading = element(document, "div", { className: "gpc-banner-heading" });
    const summary = element(document, "div", { className: "gpc-report gpc-summary" });
    const actions = element(document, "div", { className: "gpc-banner-actions" });
    const headerButton = element(document, "button", {
      className: "gpc-button gpc-header-button",
      text: "Check headers"
    });
    headerButton.type = "button";
    const headerMark = element(document, "span", { className: "gpc-header-mark" });
    headerMark.hidden = true;
    headerMark.setAttribute("role", "img");
    headerMark.setAttribute("aria-label", HEADER_CHECKED);
    const headerNotice = element(document, "p", { className: "gpc-feedback" });
    headerNotice.setAttribute("role", "status");
    headerNotice.tabIndex = -1;
    const importButton = element(document, "button", { className: "gpc-button", text: "Import Gmail headers" });
    importButton.type = "button";
    importButton.hidden = true;
    const detailsButton = element(document, "button", { className: "gpc-button gpc-details-toggle" });
    detailsButton.append(
      element(document, "span", { text: "Details" }),
      icon(document, "chevron", "gpc-icon gpc-chevron")
    );
    detailsButton.type = "button";
    detailsButton.hidden = true;
    const aiButton = element(document, "button", { className: "gpc-button gpc-ai-toggle" });
    const aiButtonLabel = element(document, "span", { text: "Review with AI" });
    aiButton.append(icon(document, "sparkle"), aiButtonLabel);
    aiButton.type = "button";
    aiButton.hidden = !aiConnection || !message.body;
    aiButton.setAttribute("aria-expanded", "false");
    actions.append(button, headerButton, headerMark, importButton, aiButton, detailsButton, headerNotice);
    heading.append(summary, actions);
    const region = element(document, "div", { className: "gpc-details" });
    region.append(report);
    host.append(heading, region);
    owned.add(host);
    const rendered = renderReport(report, null, { summaryContainer: summary });
    const state = {
      // How renderReport last drew this banner ({ mode, concise, authNote }); applyChrome and the note row read it here.
      rendered,
      id: crypto.randomUUID(),
      message,
      host,
      button,
      report,
      region,
      summary,
      headerButton,
      headerMark,
      headerNotice,
      importButton,
      detailsButton,
      aiButton,
      aiButtonLabel,
      // The inline AI panel. Its phase is derived on each paint by aiPanelPhase (src/session/ai-panel.js), never stored:
      //   unavailable  no aiConnection, or no message body
      //   closed       aiOpen false
      //   preview      aiOpen, aiDraft set
      //   loading, success, error, canceled   state.ai.kind, for a review on the current aiConnection
      //   ready        aiOpen, none of the above; aiNotice may say why
      // aiNotice is cleared when a review begins, finishes or is cancelled, and the header-pending notice when the
      // header check ends. resetAiPanel resets these fields on a new connection, a dropped draft, and close.
      aiToggle: null,
      aiNotice: "",
      aiOpen: false,
      aiDraft: null,
      inlineAi: null,
      aiIncludeEmail: void 0,
      aiPayloadText: null,
      aiInterrupted: null,
      aiSent: null,
      note: null,
      noteRow: null,
      // "auto", "open" or "closed": see detailsCollapsed (src/session/details.js).
      details: "auto",
      // The reader asked for this message's check, so its banner shows whatever the result (src/session/silence.js).
      hasAsked: false,
      // This banner has shown a warning, so it stays when the warning is cleared.
      hasWarned: false,
      ...createCheck()
    };
    region.id = "gpc-details-" + state.id;
    for (const type of ["transitionend", "transitioncancel"]) {
      region.addEventListener(type, (event) => {
        if (event.target === region && event.propertyName === "grid-template-rows") delete host.dataset.motion;
      });
    }
    detailsButton.setAttribute("aria-controls", region.id);
    applyChrome(state);
    detailsButton.addEventListener("click", (event) => {
      if (!event.isTrusted) return;
      event.stopPropagation();
      const wasCollapsed = detailsClosed(state);
      if (motionAllowed()) state.host.dataset.motion = "toggle";
      state.details = wasCollapsed ? "open" : "closed";
      state.summary.removeAttribute("role");
      applyChrome(state);
    });
    headerNotice.id = "gpc-header-feedback-" + state.id;
    headerButton.setAttribute("aria-describedby", headerNotice.id);
    headerButton.hidden = !message.body;
    setMode(state);
    const closeAi = () => {
      resetAiPanel(state, "close");
      paintInlineAi(state);
      aiButton.focus();
    };
    aiButton.addEventListener("click", (event) => {
      if (!event.isTrusted || !aiConnection) return;
      event.stopPropagation();
      if (blocked()) return pointAtNotice();
      if (state.aiToggle?.disabled) return;
      reconcile();
      if (!isAttached(state) || !state.message.body) return;
      if (state.aiOpen) return closeAi();
      if (!state.inlineAi) {
        const live = (run) => (...args) => blocked() ? pointAtNotice() : run(...args);
        state.inlineAi = createInlineAi(document, state.id, {
          prepare: live(() => {
            if (aiConnection?.oneClick) {
              if (sendOneClick(state)) state.inlineAi.focus();
            } else if (prepareInlineAi(state)) state.inlineAi.focusPreview();
          }),
          // Focus goes to the panel's title, never to the send control that replaces Cancel.
          cancelReview: () => {
            if (cancelOneClick(state)) state.inlineAi.focus();
          },
          summary: live(() => {
            if (prepareInlineAi(state, false)) state.inlineAi.focusPreview();
          }),
          setEmail: live((include) => prepareInlineAi(state, include)),
          settings: live(async () => {
            if (await openAiSettings().catch(() => false)) return;
            state.aiNotice = extensionContext.lost ? BLOCKED2 : "Could not open AI settings. Open Settings from the extension toolbar.";
            paintInlineAi(state);
          }),
          send: live(() => sendInlineAi(state)),
          close: closeAi
        });
        const aiRegion = element(document, "div", { className: "gpc-ai-region" });
        const aiClip = element(document, "div", { className: "gpc-ai-clip" });
        aiClip.append(state.inlineAi.panel);
        aiRegion.append(aiClip);
        host.append(aiRegion);
        aiButton.setAttribute("aria-controls", state.inlineAi.panel.id);
      }
      if (!detailsClosed(state) && !detailsButton.hidden) {
        if (motionAllowed()) state.host.dataset.motion = "toggle";
        state.details = "closed";
        state.summary.removeAttribute("role");
        applyChrome(state);
      }
      state.aiOpen = true;
      if (currentReview(state) || aiConnection.oneClick && state.aiNotice) paintInlineAi(state);
      else if (aiConnection.oneClick) sendOneClick(state);
      else prepareInlineAi(state);
      state.inlineAi.focus();
    });
    headerButton.addEventListener("click", (event) => {
      if (event.isTrusted && blocked()) {
        event.stopPropagation();
        return pointAtNotice();
      }
      const phase = headerPhase(state);
      if (!event.isTrusted || phase === "loading" || phase === "success") return;
      event.stopPropagation();
      void checkHeaders(state);
    });
    importButton.addEventListener("click", async (event) => {
      if (!event.isTrusted) return;
      event.stopPropagation();
      if (blocked()) return pointAtNotice();
      try {
        if (await openHeaderImportFromGmail(state.id)) return;
      } catch {
      }
      if (commit(state, { type: "header-error", status: { kind: "error", text: headerErrorText("import-tab") } }))
        publishIfChanged();
    });
    button.addEventListener("click", (event) => {
      if (!event.isTrusted || settings.mode !== "manual") return;
      event.stopPropagation();
      reconcile();
      if (!isAttached(state)) return;
      checkNow(state);
    });
    return state;
  }
  function reconcile(scopes = null) {
    if (!settingsLoaded) return;
    extensionContext.alive();
    const nextRoute = location.pathname + location.search + location.hash;
    if (nextRoute !== route) {
      for (const state of states.values()) release(state);
      states.clear();
      latest = void 0;
      route = nextRoute;
      scopes = null;
    }
    conversation = getConversation(document);
    const messages = openMessages(conversation);
    const threadChanged = collectThreadSenders(messages);
    const scored = /* @__PURE__ */ new Set();
    const current = new Map(messages.map((message) => [message.root, message]));
    for (const [root, state] of states) {
      const message = current.get(root);
      if (!messageRemains(state.message, message, state.host.isConnected)) {
        release(state);
        states.delete(root);
        continue;
      }
      state.message = message;
      if (scopes && !scopes.some((scope) => root.contains(scope) || scope.contains(root))) continue;
      const snapshot = readMessage(message);
      const plan = rescorePlan(readCheck(state), {
        mode: settings.mode,
        body: Boolean(message.body),
        messageId: message.id,
        evidence: evidenceOf(snapshot),
        senderAddress: snapshot.sender?.address
      });
      if (plan === "clear" || plan === "replace") clearResult(state);
      if (plan === "score" || plan === "replace") {
        scoreState(state, snapshot);
        scored.add(state);
      }
    }
    const opened = messages.filter((message) => !states.has(message.root)).map((message) => [message, settings.mode === "automatic" && message.body ? readMessage(message) : null]);
    for (const [message, snapshot] of opened) {
      const state = createState(message);
      states.set(message.root, state);
      paintInlineAi(state);
      if (extensionContext.lost) paintHeader(state);
      if (message.body) message.body.before(state.host);
      else message.header.after(state.host);
      if (snapshot) {
        scoreState(state, snapshot);
        scored.add(state);
      }
    }
    activeStates = messages.map(({ root }) => states.get(root));
    if (threadChanged) {
      for (const state of activeStates)
        if (state.result && state.snapshot && !scored.has(state)) scoreState(state, state.snapshot);
    }
    if (latest && !activeStates.some(({ id }) => id === latest)) latest = void 0;
    const theme = detectTheme(conversation ?? document.body);
    for (const state of activeStates) {
      const themeChanged = (state.host.dataset.gpcTheme ?? "") !== (theme ?? "");
      if (theme) state.host.dataset.gpcTheme = theme;
      else delete state.host.dataset.gpcTheme;
      if (themeChanged && state.result) linkGuard.refresh(state.message.body);
    }
    paintRollup();
    checkHealth(messages);
    if (autoHeadersEnabled(settings) && !extensionContext.lost) {
      const ownAddress = parseOwnAddress(document.title) ?? void 0;
      for (const state of activeStates) {
        const address2 = state.snapshot?.sender?.address;
        const enabled = autoHeaderWanted(settings, state.result, { address: address2, ownAddress });
        if (!shouldLatchAutoHeader(readCheck(state), { enabled, address: address2, messageId: state.message.id })) continue;
        commit(state, { type: "latch-auto", address: address2 });
        void checkHeaders(state, true);
      }
    }
    publishIfChanged();
  }
  function schedule(scope) {
    if (scope instanceof Element) pendingScopes.add(scope);
    else pendingFullScan = true;
    if (scheduled !== void 0) return;
    scheduled = setTimeout(() => {
      scheduled = void 0;
      const scopes = pendingFullScan ? null : [...pendingScopes];
      pendingScopes = /* @__PURE__ */ new Set();
      pendingFullScan = false;
      reconcile(scopes);
    }, 40);
  }
  function isOwnMutation(mutation) {
    const target = mutation.target.nodeType === Node.ELEMENT_NODE ? mutation.target : mutation.target.parentElement;
    if (owned.has(target?.closest(".gpc-banner, .gpc-rollup, .gpc-health, .gpc-list-tip"))) return true;
    const nodes = [...mutation.addedNodes, ...mutation.removedNodes];
    return nodes.length > 0 && nodes.every((node) => owned.has(node));
  }
  var OPENED = ".adn, .h7, .a3s, .ii.gt, .adP";
  function opensMessage(mutation) {
    return [...mutation.addedNodes].some(
      (node) => node.nodeType === Node.ELEMENT_NODE && !owned.has(node) && !node.closest?.('[contenteditable="true"]') && (node.matches(OPENED) || node.querySelector(OPENED))
    );
  }
  var observer = new MutationObserver((mutations) => {
    if (settingsLoaded && mutations.some(opensMessage)) reconcile();
    for (const mutation of mutations) {
      if (isOwnMutation(mutation)) continue;
      const target = mutation.target.nodeType === Node.ELEMENT_NODE ? mutation.target : mutation.target.parentElement;
      if (!conversation?.isConnected || mutation.target.contains(conversation) && mutation.type !== "characterData") {
        schedule();
      } else if (conversation.contains(mutation.target)) {
        schedule(target?.closest("h2.hP, h1") ? void 0 : target);
      }
    }
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: [
      "class",
      "hidden",
      "aria-hidden",
      "aria-label",
      "style",
      "href",
      "email",
      "name",
      "data-hovercard-id",
      "data-message-id",
      "data-legacy-message-id",
      "data-filename",
      "download",
      "title"
    ]
  });
  window.addEventListener("hashchange", schedule);
  document.addEventListener(
    "load",
    (event) => {
      if (event.target instanceof HTMLImageElement && conversation?.contains(event.target)) schedule(event.target);
    },
    true
  );
  window.addEventListener("popstate", schedule);
  window.navigation?.addEventListener("currententrychange", schedule);
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", schedule);
  onResultsConnection((port) => {
    reconcile();
    port.postMessage(resultView());
    listeners.add(port);
    port.onDisconnect.addListener(() => listeners.delete(port));
    port.onMessage.addListener((request2) => {
      if (!["check-headers", "scan", "ai-send", "ai-email", "ai-send-now", "ai-stop"].includes(request2?.type)) return;
      if (request2.type !== "check-headers") reconcile();
      const state = activeStates.find(({ id }) => id === request2.id);
      if (request2.type === "scan") {
        if (state?.message.body && settings.mode === "manual" && !state.result) {
          checkNow(state);
        }
        return;
      }
      if (request2.type === "check-headers") {
        if (state) void checkHeaders(state);
        return;
      }
      if (request2.type === "ai-stop") {
        if (state && typeof request2.requestId === "string") cancelOneClick(state, request2.requestId);
        return;
      }
      if (!state || !isChecked(state.result) || state.revision !== request2.revision) {
        port.postMessage({ type: "ai-stale", id: request2.id, requestId: request2.requestId });
        return;
      }
      if (request2.type === "ai-send-now") {
        const sent = typeof request2.requestId === "string" && aiConnection?.oneClick === true && aiConnection.connectionId === request2.connectionId && sendOneClick(state, request2.requestId);
        if (!sent) port.postMessage(staleReply(request2, { ai: state.ai, notice: state.aiNotice }));
        return;
      }
      if (request2.type === "ai-email" && typeof request2.requestId === "string") {
        port.postMessage({
          type: "ai-email",
          id: state.id,
          revision: state.revision,
          requestId: request2.requestId,
          email: buildEmailContext(state.snapshot, readSubject(conversation))
        });
      } else if (request2.type === "ai-send" && typeof request2.connectionId === "string" && typeof request2.requestId === "string") {
        if (headerPhase(state) === "loading") {
          port.postMessage({
            type: "ai-stale",
            id: request2.id,
            requestId: request2.requestId,
            notice: AI_HEADERS_PENDING
          });
          return;
        }
        const payload = reviewPayload(state, request2.includeEmail === true);
        if (!payload || Object.hasOwn(request2, "excerpt") || JSON.stringify(payload) !== request2.expected) {
          port.postMessage({ type: "ai-stale", id: request2.id, requestId: request2.requestId });
        } else if (!secondOpinion(state, request2, payload)) {
          port.postMessage(staleReply(request2, { ai: state.ai }));
        }
      }
    });
  });
  onHeaderConnection((port, id) => {
    let pending = null;
    const selected = () => {
      reconcile();
      return activeStates.find((state2) => state2.id === id && isChecked(state2.result) && state2.snapshot?.sender?.address);
    };
    const state = selected();
    if (!state) {
      port.postMessage({ type: "error", message: IMPORT_COPY.lost, terminal: true });
      return;
    }
    const selectedIdentity = readHeaderIdentity(state.message, state.snapshot.sender.address);
    port.postMessage({
      type: "ready",
      senderName: state.snapshot.sender.name.replace(new RegExp("\\p{Cf}", "gu"), ""),
      senderAddress: state.snapshot.sender.address.replace(new RegExp("\\p{Cf}", "gu"), ""),
      senderDate: Number.isFinite(selectedIdentity.date) ? new Date(selectedIdentity.date).toISOString() : ""
    });
    port.onMessage.addListener((request2) => {
      if (request2?.type !== "inspect" && request2?.type !== "commit") return;
      const current = selected();
      if (!current) {
        pending = null;
        port.postMessage({ type: "error", message: IMPORT_COPY.lost, terminal: true });
        return;
      }
      const identity = readHeaderIdentity(current.message, current.snapshot.sender.address);
      const token = JSON.stringify(identity);
      if (request2.type === "inspect") {
        pending = null;
        const preview = inspectHeaders(request2.source, identity);
        if (preview.status === "rejected") {
          port.postMessage({ type: "error", message: preview.error });
          return;
        }
        pending = stageImport({ evidence: current.evidence, token, headers: preview.headers, previous: current.headers });
        port.postMessage({ type: "preview", headers: preview.headers });
        return;
      }
      const decision = decideImport(pending, {
        evidence: current.evidence,
        token,
        previous: current.headers,
        confirmWeak: request2.confirmWeak
      });
      if (decision.name === "hold") {
        port.postMessage({ type: "error", message: IMPORT_COPY.confirm, terminal: false });
        return;
      }
      pending = null;
      if (decision.name === "stale") {
        port.postMessage({ type: "error", message: IMPORT_COPY.lost, terminal: true });
        return;
      }
      commit(current, { type: "import-headers", headers: decision.headers });
      scoreState(current, current.snapshot, { headerUpdate: true });
      latest = current.id;
      publishIfChanged();
      port.postMessage({ type: "done" });
    });
  });
  extensionContext.call(
    (api) => api.runtime.onMessage.addListener((request2, sender, respond) => {
      if (sender.id !== api.runtime.id) return;
      if (request2?.type === SHOW_HEADER_IMPORT_MESSAGE && sender.url?.split("#", 1)[0] === api.runtime.getURL("headers.html")) {
        reconcile();
        const state2 = activeStates.find(({ id }) => id === request2.messageId);
        if (state2) {
          state2.hasAsked = true;
          applyChrome(state2);
        }
        state2?.host.scrollIntoView({ block: "nearest" });
        respond(Boolean(state2));
        return;
      }
      if (request2?.type === AI_AVAILABILITY) {
        void refreshAiAvailability();
        return;
      }
      if (request2?.type === GMAIL_PING) {
        respond(true);
        return;
      }
      if (request2?.type !== CHECK_MESSAGE) return;
      reconcile();
      const expanded = activeStates.filter((item) => item.message.body);
      const middle = window.innerHeight / 2;
      const state = expanded.find(({ message }) => message.root.contains(document.activeElement)) ?? expanded.find(({ message }) => {
        const bounds = message.root.getBoundingClientRect();
        return bounds.top <= middle && bounds.bottom > middle;
      }) ?? expanded.at(-1);
      if (!state) return;
      checkNow(state, { score: !state.result || settings.mode === "manual", focus: true });
    })
  );
  var presence = null;
  function connectPresence() {
    try {
      presence = extensionContext.call((api) => {
        const port = api.runtime.connect({ name: GMAIL_PRESENCE });
        port.onDisconnect.addListener(() => {
          extensionContext.call((current) => void current.runtime.lastError);
          if (presence === port) presence = null;
        });
        return port;
      }, null);
    } catch {
      presence = null;
    }
  }
  function followPresence(event) {
    const step = presenceStep(presence !== null, event);
    if (step === "disconnect") {
      try {
        presence.disconnect();
      } catch {
      }
      presence = null;
    } else if (step === "connect") connectPresence();
  }
  window.addEventListener("pagehide", followPresence);
  window.addEventListener("pageshow", followPresence);
  connectPresence();
  followLiveness();
  void refreshAiAvailability();
  var listMarkers = createListMarkers(document, { own: (node) => owned.add(node) });
  watchSettings((next) => {
    listMarkers.update(next);
    const disableAutoHeaders = autoHeadersEnabled(settings) && !autoHeadersEnabled(next);
    const thresholdsChanged = next.sensitivity !== settings.sensitivity;
    const rescore = thresholdsChanged || JSON.stringify(next.allowlist) !== JSON.stringify(settings.allowlist);
    settings = next;
    settingsLoaded = true;
    for (const state of states.values()) {
      setMode(state);
      applyChrome(state);
      if (disableAutoHeaders) {
        const effects = commit(state, { type: "release-auto" });
        if (effects?.headerChanged) publishIfChanged();
      }
      if (rescore && state.snapshot) scoreState(state, state.snapshot);
      const flagged = linkGuard.refresh(state.message.body);
      if ((thresholdsChanged || flagged !== state.flaggedLinks) && state.result) {
        state.flaggedLinks = flagged;
        renderState(state);
      }
    }
    reconcile();
  });
  reconcile();
})();
