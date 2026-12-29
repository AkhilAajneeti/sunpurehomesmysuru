/* =====================================================================
   SUNPURE HOMES, MYSURU — shared behaviour
   GSAP 3 + ScrollTrigger, Bootstrap 5 modal, popup form logic
   ===================================================================== */
(function () {
  'use strict';
  document.documentElement.classList.remove('no-js');

  var hasGSAP = typeof gsap !== 'undefined';
  if (hasGSAP && typeof ScrollTrigger !== 'undefined') gsap.registerPlugin(ScrollTrigger);

  // ?static=1 renders the page without the preloader or motion (debugging / screenshots)
  var staticMode = /[?&]static=1/.test(location.search);
  var prefersReduced = staticMode || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (staticMode) {
    var l0 = document.querySelector('.loader'); if (l0) l0.remove();
    document.documentElement.classList.add('static');
    window.addEventListener('load', function () {
      var cw = document.documentElement.clientWidth;
      console.log('DBG viewport=' + cw + ' bodyScrollW=' + document.body.scrollWidth + ' docScrollW=' + document.documentElement.scrollWidth);
      Array.prototype.forEach.call(document.querySelectorAll('body *'), function (el) {
        var r = el.getBoundingClientRect();
        if (r.width > 0 && r.right > cw + 1 && r.width < 4000) console.log('DBG overflow ' + el.tagName + '.' + String(el.className).replace(/\s+/g, '.') + ' right=' + Math.round(r.right) + ' w=' + Math.round(r.width));
      });
    });
  }

  /* ------------------------------------------------------------------
     Preloader
  ------------------------------------------------------------------ */
  var loader = document.querySelector('.loader');
  function killLoader() {
    if (!loader) return;
    if (hasGSAP && !prefersReduced) {
      gsap.timeline()
        .to(loader.querySelector('.bar i'), { width: '100%', duration: 0.5, ease: 'power2.inOut' })
        .to(loader, { yPercent: -100, duration: 0.9, ease: 'power4.inOut' }, '+=0.1')
        .set(loader, { display: 'none' })
        .add(introHero, '-=0.6');
    } else {
      loader.style.display = 'none';
      introHero();
    }
  }
  if (loader) {
    if (hasGSAP && !prefersReduced) gsap.to(loader.querySelector('.bar i'), { width: '70%', duration: 0.9, ease: 'power2.out' });
    if (document.readyState === 'complete') killLoader();
    else window.addEventListener('load', killLoader);
    setTimeout(killLoader, 3500); // safety net
  } else {
    introHero();
  }

  /* ------------------------------------------------------------------
     Split headline into words for reveal
  ------------------------------------------------------------------ */
  function splitWords(el) {
    if (!el || el.dataset.split) return;
    el.dataset.split = '1';
    var nodes = Array.prototype.slice.call(el.childNodes);
    el.innerHTML = '';
    nodes.forEach(function (n) {
      if (n.nodeType === 3) {
        n.textContent.split(/(\s+)/).forEach(function (w) {
          if (!w) return;
          if (/^\s+$/.test(w)) { el.appendChild(document.createTextNode(' ')); return; }
          var s = document.createElement('span');
          s.className = 'w'; s.style.display = 'inline-block'; s.textContent = w;
          el.appendChild(s);
        });
      } else if (n.nodeType === 1) {
        var wrap = n.cloneNode(true);
        var txt = wrap.textContent;
        wrap.innerHTML = '';
        txt.split(/(\s+)/).forEach(function (w) {
          if (!w) return;
          if (/^\s+$/.test(w)) { wrap.appendChild(document.createTextNode(' ')); return; }
          var s = document.createElement('span');
          s.className = 'w'; s.style.display = 'inline-block'; s.textContent = w;
          wrap.appendChild(s);
        });
        el.appendChild(wrap);
      }
    });
  }

  var heroIntroDone = false;
  function introHero() {
    if (heroIntroDone) return; heroIntroDone = true;
    var hero = document.querySelector('.hero');
    if (!hero || !hasGSAP || prefersReduced) return;

    var title = hero.querySelector('.display');
    splitWords(title);

    var tl = gsap.timeline({ defaults: { ease: 'power4.out' } });
    tl.from(hero.querySelector('.hero-media'), { opacity: 0, duration: 0.8, ease: 'power2.out' }, 0)
      .from(hero.querySelectorAll('.eyebrow'), { y: 20, opacity: 0, duration: 0.8 }, 0.3)
      .from(title.querySelectorAll('.w'), { yPercent: 110, opacity: 0, duration: 1.1, stagger: 0.05 }, 0.45)
      .from(hero.querySelectorAll('.lead-2, .hero-tags, .hero-cta'), { y: 24, opacity: 0, duration: 0.9, stagger: 0.12 }, 0.9)
      .from(hero.querySelectorAll('.hero-side, .trio a'), { y: 30, opacity: 0, duration: 1, stagger: 0.1 }, 1.0)
      .from(hero.querySelectorAll('.nav-x'), { y: -20, opacity: 0, duration: 0.8 }, 0.2);


  }

  /* ------------------------------------------------------------------
     Navbar state + mobile menu
  ------------------------------------------------------------------ */
  var nav = document.querySelector('.nav-x');
  function onScroll() { if (nav) nav.classList.toggle('scrolled', window.scrollY > 40); }
  window.addEventListener('scroll', onScroll, { passive: true }); onScroll();

  var toggle = document.querySelector('.nav-toggle');
  var mobile = document.querySelector('.mobile-menu');
  if (toggle && mobile) {
    toggle.addEventListener('click', function () { mobile.classList.add('open'); document.body.style.overflow = 'hidden'; });
    mobile.querySelectorAll('a, .close-menu').forEach(function (a) {
      a.addEventListener('click', function () { mobile.classList.remove('open'); document.body.style.overflow = ''; });
    });
    mobile.addEventListener('click', function (e) { if (e.target === mobile) { mobile.classList.remove('open'); document.body.style.overflow = ''; } });
  }

  /* ------------------------------------------------------------------
     Scroll reveals
  ------------------------------------------------------------------ */
  if (hasGSAP && !prefersReduced && typeof ScrollTrigger !== 'undefined') {
    // generic reveal-up
    gsap.utils.toArray('.reveal').forEach(function (el) {
      gsap.from(el, {
        y: 40, opacity: 0, duration: 1.1, ease: 'power3.out',
        scrollTrigger: { trigger: el, start: 'top 88%', once: true }
      });
    });

    // staggered groups
    gsap.utils.toArray('[data-stagger]').forEach(function (group) {
      var kids = group.children;
      gsap.from(kids, {
        y: 36, opacity: 0, duration: 0.9, ease: 'power3.out', stagger: 0.1,
        scrollTrigger: { trigger: group, start: 'top 85%', once: true }
      });
    });

    // section headings word reveal
    gsap.utils.toArray('.display-2[data-words]').forEach(function (h) {
      splitWords(h);
      gsap.from(h.querySelectorAll('.w'), {
        yPercent: 100, opacity: 0, duration: 0.9, ease: 'power4.out', stagger: 0.04,
        scrollTrigger: { trigger: h, start: 'top 85%', once: true }
      });
    });

    // image frames parallax
    gsap.utils.toArray('.frame img').forEach(function (img) {
      gsap.fromTo(img, { yPercent: -6 }, {
        yPercent: 6, ease: 'none',
        scrollTrigger: { trigger: img.closest('.frame'), start: 'top bottom', end: 'bottom top', scrub: true }
      });
    });

    // counters
    gsap.utils.toArray('[data-count]').forEach(function (el) {
      var target = parseFloat(el.dataset.count);
      var decimals = (el.dataset.count.split('.')[1] || '').length;
      var obj = { v: 0 };
      gsap.to(obj, {
        v: target, duration: 1.8, ease: 'power2.out',
        scrollTrigger: { trigger: el, start: 'top 90%', once: true },
        onUpdate: function () { el.textContent = obj.v.toFixed(decimals); }
      });
    });

    // big word strip horizontal drift
    gsap.utils.toArray('.bigword').forEach(function (el) {
      gsap.fromTo(el, { xPercent: 4 }, {
        xPercent: -8, ease: 'none',
        scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true }
      });
    });

    // marquee
    document.querySelectorAll('.marquee-track').forEach(function (track) {
      track.innerHTML += track.innerHTML;
      gsap.to(track, { xPercent: -50, ease: 'none', duration: 28, repeat: -1 });
    });
  } else {
    // no-motion fallback: show final counter values
    document.querySelectorAll('[data-count]').forEach(function (el) { el.textContent = el.dataset.count; });
  }

  /* ------------------------------------------------------------------
     Cursor glow on cards
  ------------------------------------------------------------------ */
  document.querySelectorAll('.glow-card').forEach(function (card) {
    card.addEventListener('pointermove', function (e) {
      var r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      card.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });

  /* ------------------------------------------------------------------
     Popup enquiry form (dedicated pages)
  ------------------------------------------------------------------ */
  var modalEl = document.getElementById('enquiryModal');
  if (modalEl && typeof bootstrap !== 'undefined') {
    var modal = new bootstrap.Modal(modalEl);
    var pageKey = 'popup_seen_' + (document.body.dataset.theme || 'home');
    var autoDelay = parseInt(modalEl.dataset.autoOpen || '7000', 10);

    // auto-open once per session
    var seen = false;
    try { seen = sessionStorage.getItem(pageKey) === '1'; } catch (e) {}
    if (!seen && autoDelay > 0 && !staticMode) {
      setTimeout(function () {
        try { if (sessionStorage.getItem(pageKey) === '1') return; } catch (e) {}
        if (document.visibilityState === 'visible' && !document.querySelector('.modal.show')) {
          modal.show();
          try { sessionStorage.setItem(pageKey, '1'); } catch (e) {}
        }
      }, autoDelay);
    }

    // a visitor who has already enquired does not need the popup
    document.addEventListener('aajlead:saved', function () {
      try { sessionStorage.setItem(pageKey, '1'); } catch (e) {}
    });

    // open triggers
    document.querySelectorAll('[data-open-enquiry]').forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        var interest = btn.getAttribute('data-interest') || '';
        var hid = modalEl.querySelector('[name="form_interest"]');
        if (hid) hid.value = interest;
        modal.show();
        try { sessionStorage.setItem(pageKey, '1'); } catch (e) {}
      });
    });

  }

  /* ------------------------------------------------------------------
     Gallery lightbox (reuses the shared .gallery markup)
  ------------------------------------------------------------------ */
  var galModalEl = document.getElementById('galleryModal');
  if (galModalEl && typeof bootstrap !== 'undefined') {
    var galModal = new bootstrap.Modal(galModalEl);
    var galImg = galModalEl.querySelector('img');
    var galCap = galModalEl.querySelector('.gcap');
    document.querySelectorAll('.gallery .g').forEach(function (g) {
      g.addEventListener('click', function () {
        var img = g.querySelector('img');
        if (!img || !galImg) return;
        galImg.src = img.getAttribute('src');
        galImg.alt = img.getAttribute('alt') || '';
        var cap = g.querySelector('span');
        if (galCap) galCap.textContent = cap ? cap.textContent : '';
        galModalEl.addEventListener('hidden.bs.modal', function () { g.focus({ preventScroll: true }); }, { once: true });
        galModal.show();
      });
    });
  }

  /* Lead submission is handled by form.js (handleFormSubmit) for
     #ajax-header-contact and #ajax-popup-contact. Inline red-outline
     clearing stays here for a tidy UX. */
  document.querySelectorAll("form.form-x .form-control").forEach(function (f) {
    f.addEventListener("input", function () { f.classList.remove("is-invalid"); });
  });

  /* ------------------------------------------------------------------
     Smooth anchor offset for fixed nav
  ------------------------------------------------------------------ */
  document.querySelectorAll('a[href^="#"]').forEach(function (a) {
    a.addEventListener('click', function (e) {
      var id = a.getAttribute('href');
      if (id.length < 2) return;
      var t = document.querySelector(id);
      if (!t) return;
      e.preventDefault();
      var y = t.getBoundingClientRect().top + window.scrollY - 80;
      window.scrollTo({ top: y, behavior: 'smooth' });
    });
  });

  /* Year in footer */
  document.querySelectorAll('[data-year]').forEach(function (el) { el.textContent = new Date().getFullYear(); });

  /* Hide the floating enquiry button while the hero form is on screen */
  var fab = document.querySelector('.fab'), heroForm = document.querySelector('.form-card');
  if (fab && heroForm && 'IntersectionObserver' in window) {
    new IntersectionObserver(function (e) { fab.classList.toggle('is-off', e[0].isIntersecting); }).observe(heroForm);
  }

  /* Home hero: rotate the project images and mark the matching project below */
  var slides = document.querySelector('[data-slides]');
  if (slides && !prefersReduced) {
    var shots = slides.querySelectorAll('img');
    var cells = document.querySelectorAll('.home .pillbar .cell');
    var at = 0;
    var mark = function () { cells.forEach(function (c, i) { c.classList.toggle('is-on', i === at); }); };
    mark();
    slides.classList.add('is-live');
    setInterval(function () {
      var next = (at + 1) % shots.length;
      if (document.hidden || !shots[next].complete || !shots[next].naturalWidth) return;
      slides.classList.add('is-moving');
      shots.forEach(function (s) { s.classList.remove('is-prev'); });
      shots[at].classList.replace('is-on', 'is-prev');
      shots[next].classList.add('is-on');
      at = next;
      mark();
    }, 5000);
  }

  /* Price planner: each tab carries its own ready-made figures */
  document.querySelectorAll('[data-planner]').forEach(function (box) {
    var tabs = box.querySelectorAll('.ptabs button');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        tabs.forEach(function (t) { t.setAttribute('aria-pressed', String(t === tab)); });
        box.querySelectorAll('[data-out]').forEach(function (o) { o.textContent = tab.getAttribute('data-' + o.dataset.out); });
        box.querySelector('.pbar i').style.width = tab.dataset.w + '%';
      });
    });
  });
})();
