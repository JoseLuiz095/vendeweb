if (document.querySelector('#root .seo-pre-render')) {
  var preSplash = document.getElementById('foodweb-splash-screen');
  if (preSplash) preSplash.classList.add('is-ready');
}
if (/^\/(admin|admin-master)(\/|$)/.test(location.pathname)) {
  var adminSplash = document.getElementById('foodweb-splash-screen');
  if (adminSplash) adminSplash.classList.add('opening-admin');
}
window.setTimeout(function () {
  var splash = document.getElementById('foodweb-splash-screen');
  var help = splash ? splash.querySelector('.opening-help') : null;
  if (help) help.hidden = false;
}, 12000);
