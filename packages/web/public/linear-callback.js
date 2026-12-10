/* global window */
// Linear's sign-in came back here: the address, code and all, goes to the map on this site.
new BroadcastChannel("anur-linear").postMessage(window.location.href);
setTimeout(() => {
  window.close();
}, 300);
