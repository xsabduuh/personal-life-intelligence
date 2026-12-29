/* Single source of truth for the app version. Change only this value;
   core, index badge, service-worker cache and README derive from it. */
(function (root) {
  'use strict';
  root.PLIS_VERSION = 'v55';
  if (typeof module !== 'undefined' && module.exports) module.exports = root.PLIS_VERSION;
})(typeof self !== 'undefined' ? self : globalThis);
