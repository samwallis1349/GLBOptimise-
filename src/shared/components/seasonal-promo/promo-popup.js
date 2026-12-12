/* Seasonal Promo Popup — Zero-Dependency Drop-In Script
 * Usage:
 *   SeasonalPromoPopup.init({
 *     theme: 'pine',         // 'pine' | 'snow'
 *     timerMode: 'both', // 'both' | 'shared' | 'offer' | 'draw'
 *     autoOpen: true,
 *     onDrawSubmit: function (email, ticketCode) {
 *       // Optional: POST email to your backend, Formspree, or Mailchimp
 *     }
 *   });
 */
(function (global) {
  'use strict';

  var DEFAULTS = {
    theme: 'pine',
    timerMode: 'both',
    promoCode: 'BF10',
    stripeUrl: 'https://buy.stripe.com/aFafZhcTTazS2bH5kVaVa08?prefilled_promo_code=BF10',
    bfSeconds: 1 * 86400 + 6 * 3600 + 28 * 60 + 44,
    xmasSeconds: 29 * 86400 + 11 * 3600 + 54 * 60 + 9,
    sharedSeconds: 2 * 86400 + 5 * 3600 + 42 * 60 + 18,
    autoOpen: true,
    delayMs: 0,
    onDrawSubmit: null,
    onClose: null,
    launchHeader: true,
    toolCount: 33,
    launchImage: '/assets/what-is-assetbench.webp?v=20261211',
    launchEyebrow: 'Game Dev Tools',
    launchTitle: 'Browser tools for game-ready 3D & 2D assets',
    launchDesc: '',
  };

  var ICONS = {
    zap: '<svg width="16" height="16" viewBox="0 0 24 24" fill="#F59E0B" stroke="#F59E0B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>',
    snowflake: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="2" y1="12" x2="22" y2="12"/><line x1="12" y1="2" x2="12" y2="22"/><path d="m20 16-4-4 4-4"/><path d="m4 8 4 4-4 4"/><path d="m16 4-4 4-4-4"/><path d="m8 20 4-4 4 4"/></svg>',
    x: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>',
    arrowRight: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg>',
    copy: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>',
    check: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
    gift: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5"/></svg>',
    clock: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
    tree: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m17 14 3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7H17Z"/><path d="M12 22v-3"/></svg>',
  };

  var SNOWFLAKES = [
    { left: '10%', size: 12, dur: '9.5s', delay: '0s', drift: '10px' },
    { left: '28%', size: 9, dur: '11.2s', delay: '1.8s', drift: '-12px' },
    { left: '48%', size: 14, dur: '8.6s', delay: '0.9s', drift: '8px' },
    { left: '68%', size: 10, dur: '10.4s', delay: '2.6s', drift: '-9px' },
    { left: '84%', size: 13, dur: '9.0s', delay: '4.1s', drift: '11px' },
    { left: '19%', size: 8, dur: '12.0s', delay: '3.4s', drift: '-6px' },
  ];

  var FAIRY_BULBS = [
    { cx: 36, cy: 13, color: '#FDE68A' },
    { cx: 92, cy: 16, color: '#F87171' },
    { cx: 152, cy: 11, color: '#FDE68A' },
    { cx: 214, cy: 16, color: '#6EE7B7' },
    { cx: 276, cy: 12, color: '#FDE68A' },
    { cx: 338, cy: 16, color: '#F87171' },
    { cx: 398, cy: 11, color: '#FDE68A' },
    { cx: 458, cy: 16, color: '#6EE7B7' },
  ];

  var rootEl = null;
  var timers = [];
  var activeConfig = null;

  function pad(n) {
    return String(Math.max(0, n)).padStart(2, '0');
  }

  function splitSeconds(total) {
    var safe = Math.max(0, total);
    return {
      d: pad(Math.floor(safe / 86400)),
      h: pad(Math.floor((safe % 86400) / 3600)),
      m: pad(Math.floor((safe % 3600) / 60)),
      s: pad(safe % 60),
    };
  }

  function generateTicketCode(email) {
    var hash = 0;
    for (var i = 0; i < email.length; i++) {
      hash = (hash * 31 + email.charCodeAt(i)) % 9000;
    }
    return 'XMAS-' + String(1000 + Math.abs(hash)).slice(0, 4);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildPanelTimerMarkup(id, label, toneClass, iconColor) {
    return (
      '<div class="spp-timer ' + toneClass + '" data-spp-timer="' + id + '">' +
        '<div class="spp-timer-top">' +
          '<div class="spp-timer-label-row">' +
            '<span style="color:' + iconColor + ';display:inline-flex">' + ICONS.clock + '</span>' +
            '<span>' + label + '</span>' +
          '</div>' +
          '<span class="spp-timer-hint" data-role="hint">00d 00:00:00</span>' +
        '</div>' +
        '<div class="spp-timer-digits">' +
          '<div class="spp-pair" data-unit="d"><div class="spp-cell"><span class="spp-digit-wrap" data-slot="d0">0</span><span class="spp-digit-wrap" data-slot="d1">0</span></div><span class="spp-unit">Days</span></div>' +
          '<span class="spp-colon" data-unit="d-sep">:</span>' +
          '<div class="spp-pair"><div class="spp-cell"><span class="spp-digit-wrap" data-slot="h0">0</span><span class="spp-digit-wrap" data-slot="h1">0</span></div><span class="spp-unit">Hours</span></div>' +
          '<span class="spp-colon">:</span>' +
          '<div class="spp-pair"><div class="spp-cell"><span class="spp-digit-wrap" data-slot="m0">0</span><span class="spp-digit-wrap" data-slot="m1">0</span></div><span class="spp-unit">Mins</span></div>' +
          '<span class="spp-colon">:</span>' +
          '<div class="spp-pair"><div class="spp-cell"><span class="spp-digit-wrap" data-slot="s0">0</span><span class="spp-digit-wrap" data-slot="s1">0</span></div><span class="spp-unit">Secs</span></div>' +
        '</div>' +
        '<div class="spp-progress-track"><div class="spp-progress-bar" data-role="bar"></div></div>' +
      '</div>'
    );
  }

  function buildSharedTimerMarkup() {
    return (
      '<div class="spp-shared-timer" data-spp-timer="shared">' +
        '<div class="spp-shared-row">' +
          '<div class="spp-shared-label">' +
            '<span style="color:#F59E0B;display:inline-flex">' + ICONS.clock + '</span>' +
            '<span>Black Friday 10% off &amp; Christmas 50-key draw close in</span>' +
          '</div>' +
          '<div class="spp-shared-digits">' +
            '<div class="spp-banner-pair" data-unit="d"><span class="spp-banner-cell"><span data-slot="d0">0</span><span data-slot="d1">0</span></span><span class="spp-banner-unit">d</span></div>' +
            '<span data-unit="d-sep" style="color:#737373;font-family:monospace">:</span>' +
            '<div class="spp-banner-pair"><span class="spp-banner-cell"><span data-slot="h0">0</span><span data-slot="h1">0</span></span><span class="spp-banner-unit">hr</span></div>' +
            '<span style="color:#737373;font-family:monospace">:</span>' +
            '<div class="spp-banner-pair"><span class="spp-banner-cell"><span data-slot="m0">0</span><span data-slot="m1">0</span></span><span class="spp-banner-unit">min</span></div>' +
            '<span style="color:#737373;font-family:monospace">:</span>' +
            '<div class="spp-banner-pair"><span class="spp-banner-cell"><span data-slot="s0">0</span><span data-slot="s1">0</span></span><span class="spp-banner-unit">sec</span></div>' +
          '</div>' +
        '</div>' +
        '<div class="spp-shared-track"><div class="spp-shared-bar" data-role="bar"></div></div>' +
      '</div>'
    );
  }

  function startTimer(container, initialSeconds) {
    if (!container) return;
    var remaining = initialSeconds;
    var prev = {};

    function setSlot(slot, value) {
      var el = container.querySelector('[data-slot="' + slot + '"]');
      if (!el) return;
      if (prev[slot] !== value) {
        prev[slot] = value;
        el.innerHTML = '<span class="spp-digit-tick">' + value + '</span>';
      }
    }

    function render() {
      var t = splitSeconds(remaining);
      var showDays = Number(t.d) > 0;
      var dUnit = container.querySelector('[data-unit="d"]');
      var dSep = container.querySelector('[data-unit="d-sep"]');
      if (dUnit) dUnit.style.display = showDays ? '' : 'none';
      if (dSep) dSep.style.display = showDays ? '' : 'none';

      setSlot('d0', t.d[0]);
      setSlot('d1', t.d[1]);
      setSlot('h0', t.h[0]);
      setSlot('h1', t.h[1]);
      setSlot('m0', t.m[0]);
      setSlot('m1', t.m[1]);
      setSlot('s0', t.s[0]);
      setSlot('s1', t.s[1]);

      var hint = container.querySelector('[data-role="hint"]');
      if (hint) {
        hint.textContent = showDays
          ? t.d + 'd ' + t.h + ':' + t.m + ':' + t.s
          : t.h + ':' + t.m + ':' + t.s;
      }

      var bar = container.querySelector('[data-role="bar"]');
      if (bar) {
        var progress = (remaining % 60) / 60;
        bar.style.transform = 'scaleX(' + (progress === 0 ? 1 : progress) + ')';
      }
    }

    render();
    var intervalId = global.setInterval(function () {
      remaining = remaining > 0 ? remaining - 1 : initialSeconds;
      render();
    }, 1000);
    timers.push(intervalId);
  }

  function clearTimers() {
    while (timers.length) {
      global.clearInterval(timers.pop());
    }
  }

  function buildMarkup(cfg) {
    var isPine = cfg.theme !== 'snow';
    var xmasClass = isPine ? 'spp-xmas-pine' : 'spp-xmas-snow';
    var showShared = cfg.timerMode === 'shared';
    var showBfTimer = cfg.timerMode === 'both' || cfg.timerMode === 'offer';
    var showXmasTimer = cfg.timerMode === 'both' || cfg.timerMode === 'draw';

    var fairyStroke = isPine ? 'rgba(254,243,199,0.35)' : 'rgba(20,69,50,0.28)';
    var bulbsSvg = FAIRY_BULBS.map(function (b) {
      return (
        '<circle cx="' + b.cx + '" cy="' + b.cy + '" r="5.5" fill="' + b.color + '" fill-opacity="0.22"/>' +
        '<circle cx="' + b.cx + '" cy="' + b.cy + '" r="2.7" fill="' + b.color + '"/>'
      );
    }).join('');

    var flakesHtml = SNOWFLAKES.map(function (f) {
      return (
        '<div class="spp-flake" style="left:' + f.left + ';width:' + f.size + 'px;height:' + f.size + 'px;--dur:' + f.dur + ';--delay:' + f.delay + ';--drift:' + f.drift + '">' +
          ICONS.snowflake.replace('width="16" height="16"', 'width="' + f.size + '" height="' + f.size + '"') +
        '</div>'
      );
    }).join('');

    var launchCount = Number(cfg.toolCount) || 33;
    var launchDesc = cfg.launchDesc ||
      ('Asset Bench is a suite of ' + launchCount + ' fast, browser-based game dev tools. Optimise GLBs, reduce polys, bake PBR maps, inspect rigs, convert sprites, and pack textures — all running locally on your device with zero installs.');
    var launchHeaderHtml = cfg.launchHeader
      ? '<section class="spp-launch" aria-label="What is Asset Bench?">' +
          '<div class="spp-launch-media">' +
            '<img src="' + escapeHtml(cfg.launchImage || '/assets/what-is-assetbench.webp?v=20261211') + '" alt="Asset Bench game dev tools" loading="lazy" decoding="async" />' +
          '</div>' +
          '<div class="spp-launch-copy">' +
            '<div class="spp-launch-top">' +
              '<span class="spp-launch-eyebrow">' + escapeHtml(cfg.launchEyebrow || 'Game Dev Tools') + '</span>' +
              '<span class="spp-launch-dl-badge" data-spp-dl-badge hidden>' + ICONS.check + '<span>Download started</span></span>' +
              '<button type="button" class="spp-launch-close" data-spp-close aria-label="Close popup">' + ICONS.x + '</button>' +
            '</div>' +
            '<h2 class="spp-launch-title" id="spp-modal-title">' + escapeHtml(cfg.launchTitle || 'Browser tools for game-ready 3D & 2D assets') + '</h2>' +
            '<p class="spp-launch-desc">' + escapeHtml(launchDesc) + '</p>' +
          '</div>' +
        '</section>'
      : '';

    return (
      '<div class="spp-backdrop" data-spp-close></div>' +
      '<div class="spp-dialog">' +
        '<div class="spp-top-stripe" aria-hidden="true">' +
          '<div class="spp-stripe-bf"></div>' +
          '<div class="spp-stripe-xmas"></div>' +
        '</div>' +
        launchHeaderHtml +
        (showShared ? buildSharedTimerMarkup() : '') +
        '<div class="spp-grid">' +
          /* LEFT: BLACK FRIDAY */
          '<section class="spp-panel spp-bf" aria-label="Black Friday Deal">' +
            '<div class="spp-bf-header">' +
              '<div class="spp-brand-row">' +
                ICONS.zap +
                '<span class="spp-bf-title">Black Friday</span>' +
              '</div>' +
              '<span class="spp-bf-tag">10% Off Flash Deal</span>' +
            '</div>' +
            '<div class="spp-bf-glow" aria-hidden="true"></div>' +
            '<svg class="spp-bf-lines" viewBox="0 0 200 200" fill="none" aria-hidden="true">' +
              '<line x1="20" y1="180" x2="180" y2="20" stroke="currentColor" stroke-width="1.5"/>' +
              '<line x1="50" y1="190" x2="190" y2="50" stroke="currentColor" stroke-width="1.5"/>' +
              '<line x1="80" y1="200" x2="200" y2="80" stroke="currentColor" stroke-width="1.5"/>' +
              '<path d="M118 28 L174 28 L174 84 L132 126 L76 70 Z" stroke="currentColor" stroke-width="1.2"/>' +
              '<circle cx="152" cy="50" r="6" stroke="currentColor" stroke-width="1.2"/>' +
            '</svg>' +
            '<div class="spp-body">' +
              '<div class="spp-stack">' +
                '<div>' +
                  '<div class="spp-kicker">Black Friday Event &middot; Complete Unlocks</div>' +
                  '<h2 class="spp-heading"' + (cfg.launchHeader ? '' : ' id="spp-modal-title"') + '>10% off all complete unlocks at &pound;15</h2>' +
                  '<p class="spp-desc">Our Black Friday markdown drops every &pound;15 complete unlock pack by 10%. One-time payment, instant full access.</p>' +
                '</div>' +
                '<div class="spp-price-strip">' +
                  '<div class="spp-price-group">' +
                    '<span class="spp-price-now">&pound;13.50</span>' +
                    '<span class="spp-price-was">&pound;15.00</span>' +
                  '</div>' +
                  '<span class="spp-price-save">Save &pound;1.50 &middot; 10% off</span>' +
                '</div>' +
                (showBfTimer ? buildPanelTimerMarkup('bf', 'Black Friday ends in', 'spp-timer-bf', '#F59E0B') : '') +
              '</div>' +
              '<div class="spp-footer">' +
                '<a class="spp-cta-bf" href="' + escapeHtml(cfg.stripeUrl) + '" target="_blank" rel="noopener noreferrer">' +
                  '<span>Claim Black Friday 10% Off &mdash; &pound;13.50</span>' +
                  ICONS.arrowRight +
                '</a>' +
                '<div class="spp-code-row">' +
                  '<span>Code <strong>' + escapeHtml(cfg.promoCode) + '</strong> auto-applied at checkout</span>' +
                  '<button type="button" class="spp-copy-btn" data-spp-copy>' + ICONS.copy + '<span>Copy code</span></button>' +
                '</div>' +
              '</div>' +
            '</div>' +
          '</section>' +

          /* RIGHT: CHRISTMAS */
          '<section class="spp-panel ' + xmasClass + '" aria-label="Christmas License Giveaway">' +
            '<div class="spp-xmas-header">' +
              '<div class="spp-brand-row">' +
                '<span style="color:#FDE68A;display:inline-flex">' + ICONS.snowflake + '</span>' +
                '<span class="spp-xmas-title">Christmas Giveaway</span>' +
              '</div>' +
              '<div class="spp-xmas-header-right">' +
                '<span class="spp-xmas-tag">50 Free Keys</span>' +
                (cfg.launchHeader ? '' : '<button type="button" class="spp-close-btn" data-spp-close aria-label="Close seasonal offer popup">' + ICONS.x + '</button>') +
              '</div>' +
            '</div>' +
            '<svg class="spp-fairy-lights" viewBox="0 0 480 22" preserveAspectRatio="none" fill="none" aria-hidden="true">' +
              '<path d="M0 3 Q60 18 120 4 T240 5 T360 5 T480 3" stroke="' + fairyStroke + '" stroke-width="1.2"/>' +
              bulbsSvg +
            '</svg>' +
            '<div class="spp-snow-layer" aria-hidden="true">' + flakesHtml + '</div>' +
            '<div class="spp-tree-watermark" aria-hidden="true">' + ICONS.tree + '</div>' +
            '<div class="spp-body">' +
              '<div class="spp-stack">' +
                '<div>' +
                  '<div class="spp-kicker">Festive Prize Draw &middot; All Tools Included</div>' +
                  '<h2 class="spp-heading">Win a free license key for all tools</h2>' +
                  '<p class="spp-desc">We are giving away 50 free all-tools license keys for the holidays.</p>' +
                '</div>' +
                '<div class="spp-prize-strip">' +
                  '<div class="spp-prize-left">' +
                    '<div class="spp-gift-badge">' + ICONS.gift + '</div>' +
                    '<div>' +
                      '<div class="spp-prize-count">50 free</div>' +
                      '<div class="spp-prize-sub">All-tools license keys</div>' +
                    '</div>' +
                  '</div>' +
                  '<div class="spp-prize-right">' +
                    '<strong>Christmas Draw</strong>' +
                    '<span>No purchase needed</span>' +
                  '</div>' +
                '</div>' +
                (showXmasTimer
                  ? buildPanelTimerMarkup(
                      'xmas',
                      'Christmas draw closes in',
                      isPine ? 'spp-timer-pine' : 'spp-timer-snow',
                      isPine ? '#F2C97D' : '#B91C1C'
                    )
                  : '') +
              '</div>' +
              '<div class="spp-footer" data-spp-draw-container>' +
                (typeof cfg.onDrawSubmit === 'function'
                  ? '<form class="spp-form" data-spp-form novalidate>' +
                    '<div>' +
                      '<label class="spp-label" for="spp-email-input">Your email for the Christmas draw</label>' +
                      '<input id="spp-email-input" class="spp-input" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" />' +
                      '<p class="spp-error" data-spp-error hidden></p>' +
                    '</div>' +
                    '<button type="submit" class="spp-cta-xmas">' + ICONS.gift + '<span>Enter the Christmas Draw</span></button>' +
                    '<p class="spp-fineprint">One entry per email. 50 winning all-tools keys sent out for Christmas.</p>' +
                  '</form>'
                  : '<p class="spp-fineprint">Email entries are not connected from this popup yet.</p>') +
              '</div>' +
            '</div>' +
          '</section>' +
        '</div>' +
      '</div>'
    );
  }

  function mount(userOptions) {
    destroy();
    activeConfig = Object.assign({}, DEFAULTS, userOptions || {});

    rootEl = document.createElement('div');
    rootEl.className = 'spp-overlay';
    rootEl.setAttribute('role', 'dialog');
    rootEl.setAttribute('aria-modal', 'true');
    rootEl.setAttribute('aria-labelledby', 'spp-modal-title');
    rootEl.innerHTML = buildMarkup(activeConfig);
    document.body.appendChild(rootEl);

    // Close triggers
    var closeEls = rootEl.querySelectorAll('[data-spp-close]');
    for (var i = 0; i < closeEls.length; i++) {
      closeEls[i].addEventListener('click', close);
    }

    // Copy promo code
    var copyBtn = rootEl.querySelector('[data-spp-copy]');
    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(activeConfig.promoCode).catch(function () {});
        }
        copyBtn.innerHTML = '<span style="color:#34D399;display:inline-flex">' + ICONS.check + '</span><span>Copied</span>';
        global.setTimeout(function () {
          copyBtn.innerHTML = ICONS.copy + '<span>Copy code</span>';
        }, 2000);
      });
    }

    // Draw form
    bindDrawForm();

    // Timers
    startTimer(rootEl.querySelector('[data-spp-timer="shared"]'), activeConfig.sharedSeconds);
    startTimer(rootEl.querySelector('[data-spp-timer="bf"]'), activeConfig.bfSeconds);
    startTimer(rootEl.querySelector('[data-spp-timer="xmas"]'), activeConfig.xmasSeconds);

    document.addEventListener('keydown', onKeyDown);

    if (activeConfig.autoOpen) {
      if (activeConfig.delayMs > 0) {
        global.setTimeout(open, activeConfig.delayMs);
      } else {
        requestAnimationFrame(open);
      }
    }
  }

  function bindDrawForm() {
    if (!rootEl) return;
    var form = rootEl.querySelector('[data-spp-form]');
    var input = rootEl.querySelector('#spp-email-input');
    var errorEl = rootEl.querySelector('[data-spp-error]');
    var container = rootEl.querySelector('[data-spp-draw-container]');
    if (!form || !input || !errorEl || !container) return;

    input.addEventListener('input', function () {
      errorEl.hidden = true;
      input.classList.remove('spp-input-error');
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var trimmed = input.value.trim();
      var valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);

      if (!trimmed) {
        errorEl.textContent = 'Please enter your email address to join the Christmas draw.';
        errorEl.hidden = false;
        input.classList.add('spp-input-error');
        return;
      }
      if (!valid) {
        errorEl.textContent = 'Enter a valid email address (for example, alex@domain.co.uk).';
        errorEl.hidden = false;
        input.classList.add('spp-input-error');
        return;
      }

      // This ZIP's demo only makes a local ticket. Never claim an entry was received unless a real
      // server callback is configured and confirms it.
      if (typeof activeConfig.onDrawSubmit !== 'function') {
        errorEl.textContent = 'Email entries are not connected from this popup yet.';
        errorEl.hidden = false;
        return;
      }

      var ticket = generateTicketCode(trimmed);
      if (activeConfig.onDrawSubmit(trimmed, ticket) !== true) {
        errorEl.textContent = 'Your entry could not be submitted. Please try again later.';
        errorEl.hidden = false;
        return;
      }

      container.innerHTML =
        '<div class="spp-ticket">' +
          '<div class="spp-ticket-top">' +
            '<div class="spp-ticket-status">' + ICONS.check + '<span>You are in the Christmas draw</span></div>' +
            '<span class="spp-ticket-code">#' + ticket + '</span>' +
          '</div>' +
          '<p class="spp-ticket-text"><strong>' + escapeHtml(trimmed) + '</strong> is entered to win one of 50 free all-tools Christmas license keys.</p>' +
          '<button type="button" class="spp-ticket-reset" data-spp-reset>Use a different email</button>' +
        '</div>';

      var resetBtn = container.querySelector('[data-spp-reset]');
      if (resetBtn) {
        resetBtn.addEventListener('click', function () {
          container.innerHTML =
            '<form class="spp-form" data-spp-form novalidate>' +
              '<div>' +
                '<label class="spp-label" for="spp-email-input">Your email for the Christmas draw</label>' +
                '<input id="spp-email-input" class="spp-input" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" />' +
                '<p class="spp-error" data-spp-error hidden></p>' +
              '</div>' +
              '<button type="submit" class="spp-cta-xmas">' + ICONS.gift + '<span>Enter the Christmas Draw</span></button>' +
              '<p class="spp-fineprint">One entry per email. 50 winning all-tools keys sent out for Christmas.</p>' +
            '</form>';
          bindDrawForm();
        });
      }
    });
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') close();
  }

  function open(opts) {
    if (!rootEl) mount(activeConfig || {});
    if (rootEl) {
      var dlBadge = rootEl.querySelector('[data-spp-dl-badge]');
      if (dlBadge) dlBadge.hidden = !(opts && opts.source === 'download');
      rootEl.classList.add('spp-open');
    }
  }

  function close() {
    if (rootEl) rootEl.classList.remove('spp-open');
    if (activeConfig && typeof activeConfig.onClose === 'function') {
      try { activeConfig.onClose(); } catch (e) {}
    }
  }

  function destroy() {
    clearTimers();
    document.removeEventListener('keydown', onKeyDown);
    if (rootEl && rootEl.parentNode) {
      rootEl.parentNode.removeChild(rootEl);
    }
    rootEl = null;
  }

  global.SeasonalPromoPopup = {
    init: mount,
    open: open,
    close: close,
    destroy: destroy,
  };
})(typeof window !== 'undefined' ? window : globalThis);
