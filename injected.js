console.info("[MB_INJECT] start");
window.__mb_injected = true;

const ENPOINTS = [
  "/api/fulfillment/order/list",
  "/api/fulfillment/order/na/list",
  "/api/fulfillment/na/order/list",
  "/api/v3/trade/orders/get",
  "/api/v1/pay/statement/order/list",
  "/api/fulfillment/order/get",
  "/api/fulfillment/order/na/get",
  "/api/fulfillment/na/order/get",
  "/api/v1/fulfillment/shipping_doc/generate",
];

const LOG_TAG = "[MB_SYNC_TRACE]";
const XHR_LOG = "[MB_XHR_TRACE]";

// --- Fetch hook with override guard ---
let origFetch = window.fetch;
const hookFetch = new Proxy(origFetch, {
  apply: async (target, thisArg, args) => {
    let url;
    let method = "GET";
    let reqBody = null;

    if (typeof args[0] === "string") {
      url = args[0];
      if (args[1]?.method) method = args[1].method;
      if (args[1]?.body) reqBody = args[1].body;
    } else if (args[0] instanceof Request) {
      url = args[0].url;
      method = args[0].method || "GET";
      reqBody = args[0].bodyUsed ? "[bodyUsed]" : args[0].body;
    }

    const response = await target.apply(thisArg, args);

    if (url && ENPOINTS.some((i) => url.includes(i))) {
      const cloned = response.clone();
      cloned
        .json()
        .then((data) => {
          const bodyPreview =
            typeof data === "object"
              ? JSON.stringify(data).slice(0, 800)
              : String(data).slice(0, 800);

          console.info(
            `${LOG_TAG} endpoint=${url} method=${method} status=${response.status} ${response.statusText}`,
            {
              requestBody: reqBody,
              contentType: response.headers.get("content-type"),
              bodyPreview,
            },
          );

          window.postMessage({ endpoint: url, data }, "*");
        })
        .catch((err) => {
          console.error(`${LOG_TAG} parse-error endpoint=${url}`, err);
        });
    }

    return response;
  },
});

// Keep our hook even if page overrides fetch
Object.defineProperty(window, "fetch", {
  configurable: true,
  get() {
    return hookFetch;
  },
  set(v) {
    console.warn("[MB_INJECT] fetch overridden by page, re-hooking", v);
    origFetch = v;
  },
});

console.info("[MB_INJECT] fetch patched");

// --- XHR hook (in case page uses XHR instead of fetch) ---
const origOpen = XMLHttpRequest.prototype.open;
const origSend = XMLHttpRequest.prototype.send;

XMLHttpRequest.prototype.open = function (method, url, ...rest) {
  this._mb = { method, url };
  return origOpen.call(this, method, url, ...rest);
};

XMLHttpRequest.prototype.send = function (body) {
  this.addEventListener("load", function () {
    const url = this._mb?.url || "";
    if (url && ENPOINTS.some((i) => url.includes(i))) {
      console.info(
        `${XHR_LOG} endpoint=${url} method=${this._mb?.method} status=${this.status}`,
        {
          bodyPreview: (this.responseText || "").slice(0, 800),
        },
      );
      try {
        const data = JSON.parse(this.responseText);
        window.postMessage({ endpoint: url, data }, "*");
      } catch (e) {
        // ignore parse errors
      }
    }
  });
  return origSend.call(this, body);
};
