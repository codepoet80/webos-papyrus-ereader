// Papyrus eReader - Service Worker
// Cache-on-fetch strategy: pre-cache the app shell on install, then cache
// every same-origin asset dynamically so the full app is available offline
// after the first complete load.

const CACHE_NAME = 'papyrus-v220';

// Critical shell assets — cached at install time so the app can boot offline
const SHELL_ASSETS = [
    './index.html',
    './manifest.json',
    './enyo/enyo.js',
    './webos-compat.js',
    './depends.js',
    './icon.png',
    './icon-256.png',
    './icons/192.png',
    './icons/512.png',
    // Sample books — pre-cached so first-launch install works offline
    './sample-books/AliceInWonderland-Carroll.epub',
    './sample-books/HoundOfBaskervilles-Doyle.epub'
];

self.addEventListener('install', function(event) {
    event.waitUntil(
        caches.open(CACHE_NAME).then(function(cache) {
            return cache.addAll(SHELL_ASSETS);
        }).then(function() {
            return self.skipWaiting();
        })
    );
});

self.addEventListener('activate', function(event) {
    event.waitUntil(
        caches.keys().then(function(keys) {
            return Promise.all(
                keys.filter(function(k) { return k !== CACHE_NAME; })
                    .map(function(k) { return caches.delete(k); })
            );
        }).then(function() {
            return self.clients.claim();
        })
    );
});

// Network-first for the page and code (see below); cache-first with dynamic
// caching for everything else, so books and images load from cache after the
// first visit. Offline, everything is served from cache.
self.addEventListener('fetch', function(event) {
    var request = event.request;

    if (request.method !== 'GET') return;

    var url = new URL(request.url);
    if (url.origin !== location.origin) return;

    // Never serve serviceworker.js from cache — iOS Safari routes the SW update
    // check through the active SW's fetch handler (violating the spec), so caching
    // this file causes the old SW to permanently serve itself, blocking all updates.
    if (url.pathname.endsWith('/serviceworker.js')) return;

    // The page and the code go to the network first, falling back to the cache
    // only when offline. Cache-first here meant a deploy that didn't bump
    // CACHE_NAME never reached installed clients -- and serving just the page
    // fresh isn't enough, because it would boot against cached src/*.js from the
    // previous build. Books, images and fonts stay cache-first below: they're big
    // and don't change between builds.
    if (request.mode === 'navigate' || /\.(html|js|json|css)$/i.test(url.pathname)) {
        event.respondWith(
            fetch(request).then(function(response) {
                if (response.status === 200) {
                    var clone = response.clone();
                    caches.open(CACHE_NAME).then(function(cache) {
                        // Store navigations as index.html too: that's the entry
                        // the offline fallback looks up.
                        cache.put(request.mode === 'navigate' ? './index.html' : request, clone);
                    });
                }
                return response;
            }).catch(function() {
                return caches.match(request).then(function(cached) {
                    if (cached) return cached;
                    if (request.mode === 'navigate') return caches.match('./index.html');
                });
            })
        );
        return;
    }

    event.respondWith(
        caches.match(request).then(function(cached) {
            if (cached) return cached;

            return fetch(request).then(function(response) {
                if (response.status === 200) {
                    var clone = response.clone();
                    caches.open(CACHE_NAME).then(function(cache) {
                        cache.put(request, clone);
                    });
                }
                return response;
            }).catch(function() {
                // Offline fallback for navigation requests
                if (request.destination === 'document') {
                    return caches.match('./index.html');
                }
            });
        })
    );
});
