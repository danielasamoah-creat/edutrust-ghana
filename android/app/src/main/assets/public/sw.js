/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-e1512638'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "logo-splash.png",
    "revision": "e6a617668714e0541cdec1dee9097085"
  }, {
    "url": "index.html",
    "revision": "40faf7990c6d53131ee8199ee1412bb0"
  }, {
    "url": "favicon.ico",
    "revision": "f0ca3a27336462c3f6dd584539368d0b"
  }, {
    "url": "favicon-32x32.png",
    "revision": "7100aec65786c4702f17d21cabbfcaab"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "7922fc763c955e2c2fa941eeb8d43d93"
  }, {
    "url": "src/assets/images/tvet_technical_workshop_1794936047645.jpg",
    "revision": "43e7c4549ab1862cc4e9d32b8e988139"
  }, {
    "url": "src/assets/images/stem_robotics_lab_1794936049041.jpg",
    "revision": "4cdcc9e50556c0f9ed6dc54003e34631"
  }, {
    "url": "src/assets/images/hero_ghana_shs_campus_1794936046686.jpg",
    "revision": "6e9731814fc3bf2072ab63a109e68f0e"
  }, {
    "url": "src/assets/images/banner_ghana_students_school_1796768791075.jpg",
    "revision": "7095cd2729a4765566cf5d902ca8e1bd"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-G_wk0dx5.js",
    "revision": null
  }, {
    "url": "assets/vendor-react-BVR2H3Ge.js",
    "revision": null
  }, {
    "url": "assets/vendor-icons-RuZg4Jq3.js",
    "revision": null
  }, {
    "url": "assets/vendor-capacitor-CCrEOj0R.js",
    "revision": null
  }, {
    "url": "assets/url-OAK3YZtW.js",
    "revision": null
  }, {
    "url": "assets/types-BZ9pz2vA.js",
    "revision": null
  }, {
    "url": "assets/rolldown-runtime-BLXQ4ufn.js",
    "revision": null
  }, {
    "url": "assets/purify.es-B_dfWLHp.js",
    "revision": null
  }, {
    "url": "assets/jspdf.es.min-BdQYvfRE.js",
    "revision": null
  }, {
    "url": "assets/index.es-BGY9Bxc0.js",
    "revision": null
  }, {
    "url": "assets/index-Cx0VRP-i.css",
    "revision": null
  }, {
    "url": "assets/index-BZAvdx6E.js",
    "revision": null
  }, {
    "url": "assets/html2canvas-DNVohpta.js",
    "revision": null
  }, {
    "url": "assets/ToolsModule-999B2AIx.js",
    "revision": null
  }, {
    "url": "assets/StudentGuidanceModule-k8v8dKJV.js",
    "revision": null
  }, {
    "url": "assets/SchoolsModule-BjjR0ZsQ.js",
    "revision": null
  }, {
    "url": "assets/ResultsCheckerModule-RwQ1hZTo.js",
    "revision": null
  }, {
    "url": "assets/ProspectusModule-BLxwLfbC.js",
    "revision": null
  }, {
    "url": "assets/OpportunitiesModule-BkeHJb3m.js",
    "revision": null
  }, {
    "url": "assets/MySpaceModule-BWxMDEc_.js",
    "revision": null
  }, {
    "url": "assets/LearningModule-qa7gakZA.js",
    "revision": null
  }, {
    "url": "assets/LearningCentreModule-Cs2QO0_e.js",
    "revision": null
  }, {
    "url": "assets/HelpPoliciesModule-DEy-QjxG.js",
    "revision": null
  }, {
    "url": "assets/CounsellorWorkspace-CMf44TlM.js",
    "revision": null
  }, {
    "url": "assets/CounsellingModule-B-Y_ZN1p.js",
    "revision": null
  }, {
    "url": "assets/AuthModal-DnOPzwKH.js",
    "revision": null
  }, {
    "url": "assets/AdminWorkspace-BBeZ8Qfr.js",
    "revision": null
  }, {
    "url": "pwa-192x192.png",
    "revision": "2779447e4e228d6c5a85ee837af4ccbe"
  }, {
    "url": "pwa-512x512.png",
    "revision": "87bbdbff08205e16486e4c20f946f78e"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "7533e3a2b5b3aab3375319fd974500c6"
  }, {
    "url": "assets/aistudio/WhatsApp_Image_2026-12-02_at_1.20.00_PM_48ae48d9.jpeg",
    "revision": "079c247b1c28766131cf2f9d872b8ea5"
  }, {
    "url": "manifest.webmanifest",
    "revision": "da6cc9a70a3b1d2caa2a0b105c467a02"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html"), {
    denylist: [/^\/api\//, /^\/uploads\//, /^\/learning-materials\//]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/\/api\/(admin|counsellor|auth|webhooks)\/.*/i, new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(/\/api\/public\/(checklist|support|ad-enquiry|institution-submissions|bookings|career-assessment)/i, new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(/\/api\/public\/(schools|programmes|stem|tvet|careers|prospectuses|learning-resources|opportunities)/i, new workbox.NetworkFirst({
    "cacheName": "edutrust-public-catalog-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 50,
      maxAgeSeconds: 86400
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
