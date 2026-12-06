const CACHE_NAME = "ella-shell-v4";
const APP_SHELL = ["./", "./index.html", "./style.css", "./app.js", "./manifest.json", "./ella-icon.svg"];
const DB_NAME = "ella-private-share";
const DB_STORE = "shared-images";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith("ella-shell-") && name !== CACHE_NAME).map((name) => caches.delete(name))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const requestUrl = new URL(event.request.url);
  const sharePath = new URL("./share", self.registration.scope).pathname;

  if (event.request.method === "POST" && requestUrl.pathname === sharePath) {
    event.respondWith(handleShare(event.request));
    return;
  }

  if (event.request.method !== "GET" || requestUrl.origin !== self.location.origin) return;
  const networkRequest = fetch(event.request).then((response) => {
      if (response.ok && requestUrl.origin === self.location.origin) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
      }
      return response;
    });
  event.respondWith(caches.match(event.request).then((cached) => {
    if (cached) return cached;
    if (event.request.mode === "navigate") {
      return networkRequest.catch(() => caches.match(new URL("./index.html", self.registration.scope)));
    }
    return networkRequest;
  }));
});

async function handleShare(request) {
  try {
    const formData = await request.formData();
    const title = String(formData.get("title") || "");
    const text = String(formData.get("text") || "");
    const url = String(formData.get("url") || "");
    const image = formData.get("image");
    let hasImage = false;

    if (image instanceof File && image.type.startsWith("image/") && image.size > 0) {
      await storeImage(image);
      hasImage = true;
    }

    const destination = new URL("./", self.registration.scope);
    destination.searchParams.set("shared", "1");
    if (title) destination.searchParams.set("title", title);
    if (text) destination.searchParams.set("text", text);
    if (url) destination.searchParams.set("url", url);
    if (hasImage) destination.searchParams.set("image", "1");
    return Response.redirect(destination.toString(), 303);
  } catch (error) {
    return new Response("Não foi possível receber o conteúdo compartilhado. Volte à ELLA e tente novamente.", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8" }
    });
  }
}

function storeImage(image) {
  return new Promise((resolve, reject) => {
    const openRequest = indexedDB.open(DB_NAME, 1);
    openRequest.onupgradeneeded = () => {
      if (!openRequest.result.objectStoreNames.contains(DB_STORE)) {
        openRequest.result.createObjectStore(DB_STORE, { keyPath: "id", autoIncrement: true });
      }
    };
    openRequest.onerror = () => reject(openRequest.error);
    openRequest.onsuccess = () => {
      const database = openRequest.result;
      const transaction = database.transaction(DB_STORE, "readwrite");
      transaction.objectStore(DB_STORE).add({ image, createdAt: Date.now() });
      transaction.oncomplete = () => { database.close(); resolve(); };
      transaction.onerror = () => { database.close(); reject(transaction.error); };
      transaction.onabort = () => { database.close(); reject(transaction.error); };
    };
  });
}
