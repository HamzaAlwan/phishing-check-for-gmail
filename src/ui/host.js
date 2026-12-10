// Splits a host into what comes before its registrable domain and the registrable domain itself, so the real site
// is what the eye lands on: `paypal.com.account-verify.example` shows `account-verify.example` in primary ink.
export function splitHost(host, registrable) {
  const name = String(host ?? "");
  const domain = String(registrable ?? "");
  if (!domain || name === domain || !name.endsWith("." + domain)) return { prefix: "", domain: name };
  return { prefix: name.slice(0, -domain.length), domain };
}

// Above this length the registrable domain may wrap, so it can never push a panel wider than the window.
const UNBROKEN_LIMIT = 40;

const span = (document, tag, className, text) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  return node;
};

export function renderHost(document, host, registrable, className = "gpc-host") {
  const { prefix, domain } = splitHost(host, registrable);
  const node = span(document, "bdi", className);
  node.setAttribute("translate", "no");
  node.dir = "ltr";
  if (prefix) node.append(span(document, "span", "gpc-host-prefix", prefix));
  const main = span(document, "span", "gpc-host-domain", domain);
  if (domain.length > UNBROKEN_LIMIT) main.dataset.long = "true";
  node.append(main);
  return node;
}
