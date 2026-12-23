// Согласие на обезличенную аналитику для сайта «Солнечный мир».
// Один выбор на весь origin ssazurov.github.io: ключи совпадают с shared_preferences
// веб-версии приложения (prefix flutter. + JSON), поэтому согласие,
// данное здесь, автоматически включает аналитику в /app/.
(function () {
  var ID = 113510062;
  var ASKED = 'flutter.analytics_asked';
  var CONSENT = 'flutter.analytics_consent';
  var INSTALL = 'flutter.analytics_install_id';
  var loaded = false;
  var banner = null;

  function storage() {
    try { return window.localStorage; } catch (_) { return null; }
  }

  function readBool(key) {
    var s = storage();
    if (!s) return null;
    var raw = s.getItem(key);
    if (raw === null) return null;
    try {
      var value = JSON.parse(raw);
      return value === true ? true : value === false ? false : null;
    } catch (_) {
      return null;
    }
  }

  function write(key, value) {
    var s = storage();
    if (!s) return;
    try { s.setItem(key, JSON.stringify(value)); } catch (_) {}
  }

  function skip() {
    var host = location.hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
    if (location.port === '8081') return true;
    return location.search.indexOf('noanalytics') !== -1;
  }

  function newId() {
    var bytes = new Uint8Array(16), i;
    if (window.crypto && window.crypto.getRandomValues) {
      window.crypto.getRandomValues(bytes);
      var out = '';
      for (i = 0; i < bytes.length; i++) out += ('0' + bytes[i].toString(16)).slice(-2);
      return out;
    }
    out = '';
    for (i = 0; i < 32; i++) out += Math.floor(Math.random() * 16).toString(16);
    return out;
  }

  function installId() {
    var s = storage();
    if (!s) return '';
    var raw = s.getItem(INSTALL);
    if (raw) {
      try {
        var value = JSON.parse(raw);
        if (typeof value === 'string' && value.length >= 8) return value;
      } catch (_) {}
    }
    var id = newId();
    try { s.setItem(INSTALL, JSON.stringify(id)); } catch (_) {}
    return id;
  }

  function loadTag() {
    if (loaded) return;
    loaded = true;
    (function(m,e,t,r,i,k,a){m[i]=m[i]||function(){(m[i].a=m[i].a||[]).push(arguments)};m[i].l=1*new Date();for (var j = 0; j < document.scripts.length; j++) {if (document.scripts[j].src === r) { return; }}k=e.createElement(t),a=e.getElementsByTagName(t)[0],k.async=1,k.src=r,a.parentNode.insertBefore(k,a)})(window, document, 'script', 'https://mc.yandex.ru/metrika/tag.js?id=' + ID, 'ym');
    window.ym(ID, 'init', {
      ssr: true,
      webvisor: false,
      clickmap: false,
      ecommerce: 'dataLayer',
      referrer: document.referrer,
      url: location.href,
      accurateTrackBounce: true,
      trackLinks: true,
      defer: true
    });
    var id = installId();
    if (id) {
      try { window.ym(ID, 'setUserID', id); } catch (_) {}
    }
  }

  function removeBanner() {
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
    banner = null;
  }

  function choose(consent) {
    write(ASKED, true);
    write(CONSENT, consent);
    removeBanner();
    if (consent) loadTag();
  }

  function showBanner() {
    if (banner) return;
    banner = document.createElement('div');
    banner.id = 'ds-analytics-consent';
    banner.setAttribute('role', 'dialog');
    banner.setAttribute('aria-label', 'Согласие на аналитику');
    banner.style.cssText = 'position:fixed;left:16px;right:16px;bottom:16px;z-index:9999;max-width:720px;margin:0 auto;background:#fff;color:#2b2b2b;border:1px solid #e6d3c3;border-radius:16px;box-shadow:0 10px 30px rgba(0,0,0,.18);padding:16px;font:16px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;';
    banner.innerHTML =
      '<div style="margin-bottom:10px;">Мы используем обезличенную аналитику, чтобы понимать, какие материалы полезны. Имена, фото, голос и дневник не отправляются. Подробнее — в <a href="privacy.html" style="color:#b3541e;">политике конфиденциальности</a>.</div>' +
      '<div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;">' +
      '<button id="ds-analytics-no" type="button" style="min-height:44px;padding:10px 16px;border:1px solid #d9c7b6;border-radius:12px;background:#fff;color:#2b2b2b;font:inherit;cursor:pointer;">Только необходимое</button>' +
      '<button id="ds-analytics-yes" type="button" style="min-height:44px;padding:10px 16px;border:0;border-radius:12px;background:#d9703a;color:#fff;font:inherit;cursor:pointer;">Разрешить аналитику</button>' +
      '</div>';
    document.body.appendChild(banner);
    document.getElementById('ds-analytics-no').addEventListener('click', function () { choose(false); });
    document.getElementById('ds-analytics-yes').addEventListener('click', function () { choose(true); });
  }

  function start() {
    if (skip()) {
      // Осознанный отказ для этого браузера: не спрашиваем и в приложении.
      write(ASKED, true);
      write(CONSENT, false);
      return;
    }
    var consent = readBool(CONSENT);
    if (consent === true) { loadTag(); return; }
    if (consent === false) return;
    if (readBool(ASKED) === true) return;
    showBanner();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
