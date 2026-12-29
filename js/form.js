/*!
 * AAJneeti lead form v2.0.0
 * Submits landing-page lead forms to the lead API and runs the WhatsApp OTP
 * step in the page's own popup. No dependencies.
 *
 *   <script src="https://YOUR-CDN/lead-form.js" defer></script>
 *
 * It works only with markup that follows the contract in
 * LEAD-FORM-GUIDELINES.md:
 *   - <form data-aaj-form="header">       a lead form (any number per page)
 *   - <input name="form_name">            only form_* fields are sent;
 *                                         the server gets them without "form_"
 *   - <div data-aaj-otp hidden> ... </div> the page's OTP popup
 * Run AajLead.check() in the browser console to list markup problems.
 */
(function () {
  "use strict";
  if (window.AajLead && window.AajLead.version) return; // loaded twice

  /* ---------------------------------------------------------------------
   * Configuration: window.AajLeadConfig first, then data-* on the tag.
   * ------------------------------------------------------------------- */
  var tag = document.currentScript;
  var attrs = (tag && tag.dataset) || {};
  var user = window.AajLeadConfig || {};

  function option(key, fallback) {
    if (user[key] !== undefined && user[key] !== null) return user[key];
    if (attrs[key] !== undefined) return attrs[key];
    return fallback;
  }

  var CFG = {
    api: String(option("api", "https://api.aajneeti.com")).replace(/\/+$/, ""),
    thankyou: String(option("thankyou", "")),
    analytics: String(option("analytics", "on")) !== "off",
    timeoutMs: 20000
  };

  var TEXT = Object.assign(
    {
      success: "Thank you! We have received your details.",
      verified: "Thank you! Your number is verified.",
      invalidName: "Please enter your name.",
      invalidMobile: "Please enter a valid 10-digit mobile number.",
      invalidEmail: "Please enter a valid email address.",
      enterCode: "Please enter the code you received on WhatsApp.",
      resent: "A new code has been sent on WhatsApp.",
      resendIn: "in {time}",
      network: "Network error. Please check your connection and try again.",
      generic: "Something went wrong. Please try again.",
      // Used only by the fallback popup, when the page has no [data-aaj-otp].
      title: "Verify your mobile number",
      sent: "Enter the code sent on WhatsApp to",
      placeholder: "Enter code",
      verify: "Verify",
      resend: "Resend code",
      help: "Didn't get it? Check that the number is correct and uses WhatsApp.",
      change: "Change number",
      close: "Close"
    },
    user.text || {}
  );

  /* ---------------------------------------------------------------------
   * The field contract
   * ------------------------------------------------------------------- */
  var PREFIX = "form_";
  var KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;
  var SKIP_TYPES = { submit: 1, button: 1, reset: 1, image: 1, file: 1, password: 1 };

  // Keys the script or the server sets itself; a form_ field may not use them.
  var RESERVED = {
    form: 1, page_href: 1, referrer: 1, page_url: 1, datetime: 1, ip_location: 1,
    otp_verified: 1, verified_at: 1, lead_id: 1, token: 1, otp: 1, phone: 1
  };

  // Common wrong names, and the standard name to use instead.
  var STANDARD = { name: 1, mobile: 1, city: 1, email: 1, project_name: 1 };
  var ALIASES = {
    full_name: "name", fullname: "name", your_name: "name", name1: "name", fname: "name",
    phone: "mobile", phone_number: "mobile", phone_no: "mobile", mobile_number: "mobile",
    mobile_no: "mobile", contact: "mobile", contact_number: "mobile", contact_no: "mobile",
    whatsapp: "mobile", whatsapp_number: "mobile", number: "mobile", tel: "mobile",
    location: "city", town: "city", city_name: "city",
    email_id: "email", email_address: "email", mail: "email",
    project: "project_name", projectname: "project_name"
  };
  var UNPREFIXED_LEAD_NAME =
    /^(name\d*|full_?name|fullname|your_?name|phone|mobile|tel|contact|whatsapp|city|location|email|project_?name)$/i;

  function keyOf(name) {
    return name && name.indexOf(PREFIX) === 0 ? name.slice(PREFIX.length) : "";
  }

  function field(form, key) {
    return form.querySelector('[name="' + PREFIX + key + '"]');
  }

  function labelOf(form) {
    return form.getAttribute("data-aaj-form") || "";
  }

  /* ---------------------------------------------------------------------
   * Collecting and validating a submission
   * ------------------------------------------------------------------- */
  function normalizeMobile(value) {
    var raw = String(value || "").trim();
    var digits = raw.replace(/\D/g, "");
    var withCode = raw.charAt(0) === "+";
    if (!withCode && digits.indexOf("00") === 0) { digits = digits.slice(2); withCode = true; }
    if (withCode) {
      if (digits.indexOf("91") !== 0) return "";
      digits = digits.slice(2);
      if (digits.length === 11 && digits.charAt(0) === "0") digits = digits.slice(1);
    } else if (digits.length === 12 && digits.indexOf("91") === 0) {
      digits = digits.slice(2);
    } else if (digits.length === 13 && digits.indexOf("910") === 0) {
      digits = digits.slice(3);
    } else if (digits.length === 11 && digits.charAt(0) === "0") {
      digits = digits.slice(1);
    }
    return /^[6-9]\d{9}$/.test(digits) ? digits : "";
  }

  /** Every form_* field, sent without the prefix. Nothing else from the form is sent. */
  function collect(form) {
    var data = {};
    for (var i = 0; i < form.elements.length; i++) {
      var el = form.elements[i];
      var key = keyOf(el.name);
      if (!key || el.disabled || SKIP_TYPES[el.type]) continue;
      if ((el.type === "checkbox" || el.type === "radio") && !el.checked) continue;

      var value = el.type === "select-multiple"
        ? [].filter.call(el.options, function (o) { return o.selected; })
            .map(function (o) { return o.value; }).join(", ")
        : String(el.value || "").trim();
      if (!value) continue;

      key = key.toLowerCase().replace(/[^a-z0-9_]+/g, "_").slice(0, 40);
      if (!/^[a-z]/.test(key) || RESERVED[key]) continue;
      data[key] = data[key] ? data[key] + ", " + value : value; // checkbox groups
    }

    data.name = data.name || "";
    data.mobile = normalizeMobile(data.mobile) || data.mobile || "";
    for (var k in ATTRIBUTION) if (!data[k]) data[k] = ATTRIBUTION[k];
    if (labelOf(form)) data.form = labelOf(form).slice(0, 60);
    data.page_href = location.href.slice(0, 500);
    if (document.referrer) data.referrer = document.referrer.slice(0, 500);
    return data;
  }

  function validate(data) {
    if (data.name.length < 2) return { key: "name", message: TEXT.invalidName };
    if (!normalizeMobile(data.mobile)) return { key: "mobile", message: TEXT.invalidMobile };
    if (data.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
      return { key: "email", message: TEXT.invalidEmail };
    }
    return null;
  }

  /* ---------------------------------------------------------------------
   * Submitting
   * ------------------------------------------------------------------- */
  // One capturing listener on window handles every lead form, including forms
  // added later. It runs before the page's own submit handlers and stops them,
  // so a theme's ajax script cannot submit the form a second time.
  window.addEventListener("submit", function (event) {
    var form = event.target;
    if (!form || form.tagName !== "FORM") return;

    // Enter pressed inside the OTP popup (also when the popup sits in a form).
    if (session && ui && (ui.root.contains(form) || ui.root.contains(event.submitter || document.activeElement))) {
      event.preventDefault();
      event.stopImmediatePropagation();
      verify();
      return;
    }
    if (!form.hasAttribute("data-aaj-form")) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    submitLead(form);
  }, true);

  function submitLead(form) {
    if (!form || form.__aajBusy) return;
    if (!field(form, "name") || !field(form, "mobile")) {
      console.error('[AajLead] This form needs fields named "form_name" and "form_mobile".', form);
      formMessage(form, TEXT.generic, "error");
      return;
    }

    clearFeedback(form);
    var data = collect(form);
    var problem = validate(data);
    if (problem) {
      fieldError(form, problem.key, problem.message);
      return;
    }

    setBusy(form, true);
    post("/lead/save", data).then(function (res) {
      setBusy(form, false);
      if (!res.ok) {
        var error = res.body.error || {};
        var message = errorMessage(res);
        if (error.field && field(form, error.field)) fieldError(form, error.field, message);
        else formMessage(form, message, "error");
        emit(form, "error", { stage: "save", code: error.code || "network_error", message: message });
        return;
      }
      var reply = res.body;
      emit(form, "saved", { otp_required: !!reply.otp_required });
      if (reply.otp_required && reply.token) openOtp(form, reply, data.mobile);
      else finish(form, TEXT.success, true);
    });
  }

  /** The lead is saved. Redirect, or show the page's success block or message. */
  function finish(form, message, redirect) {
    form.reset();
    var url = form.getAttribute("data-aaj-thankyou") || CFG.thankyou;
    if (redirect && url) {
      window.location.href = url;
      return;
    }
    setState(form, "success");
    var block = successBlock(form);
    if (block) {
      formMessage(form, "", "");
      block.hidden = false;
    } else {
      formMessage(form, message, "success");
    }
  }

  /** POST JSON as text/plain: a "simple" CORS request, so no preflight round trip. */
  function post(path, data) {
    var controller = window.AbortController ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, CFG.timeoutMs) : null;
    return fetch(CFG.api + path, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(data),
      credentials: "omit",
      signal: controller ? controller.signal : undefined
    })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (body) {
          return { ok: r.ok && body.success === true, status: r.status, body: body || {} };
        });
      })
      .catch(function () {
        return { ok: false, status: 0, body: {} };
      })
      .then(function (res) {
        if (timer) clearTimeout(timer);
        return res;
      });
  }

  function errorMessage(res) {
    if (res.status === 0) return TEXT.network;
    return (res.body.error && res.body.error.message) || TEXT.generic;
  }

  /* ---------------------------------------------------------------------
   * The OTP popup: the page's [data-aaj-otp], or a plain fallback
   * ------------------------------------------------------------------- */
  var ui = null;       // the popup in use
  var session = null;  // { form, token, length, busy }
  var countdown = null;

  function findPopup() {
    var root = document.querySelector('[data-aaj-otp]:not([data-aaj-otp="fallback"])');
    if (root && !root.querySelector("[data-aaj-otp-input]")) {
      console.error("[AajLead] The OTP popup has no [data-aaj-otp-input]; using the fallback popup.", root);
      root = null;
    }
    if (!root) {
      root = document.querySelector('[data-aaj-otp="fallback"]') || buildFallback();
      console.warn("[AajLead] No [data-aaj-otp] popup on this page; showing the plain fallback popup. " +
        "See LEAD-FORM-GUIDELINES.md.");
    }
    bindPopup(root);
    return root;
  }

  function parts(root) {
    var all = function (sel) { return [].slice.call(root.querySelectorAll(sel)); };
    return {
      root: root,
      inputs: all("[data-aaj-otp-input]"),
      verify: all("[data-aaj-otp-verify]"),
      resend: all("[data-aaj-otp-resend]"),
      timer: all("[data-aaj-otp-timer]"),
      message: all("[data-aaj-otp-message]"),
      mobile: all("[data-aaj-otp-mobile]"),
      length: all("[data-aaj-otp-length]")
    };
  }

  // Delegated listeners, so the page may re-render the popup's insides.
  function bindPopup(root) {
    if (root.__aajBound) return;
    root.__aajBound = true;

    root.addEventListener("click", function (e) {
      if (!session || !e.target.closest) return;
      var hit = function (attr) { var el = e.target.closest("[" + attr + "]"); return el && root.contains(el) ? el : null; };
      var action =
        hit("data-aaj-otp-verify") ? verify :
        hit("data-aaj-otp-resend") ? resend :
        hit("data-aaj-otp-change") ? changeNumber :
        hit("data-aaj-otp-close") ? dismiss : null;
      if (!action) return;
      e.preventDefault();
      action();
    });

    root.addEventListener("input", function (e) {
      if (!session || !e.target.hasAttribute("data-aaj-otp-input")) return;
      var boxes = ui.inputs;
      var digits = e.target.value.replace(/\D/g, "");
      if (boxes.length > 1 && digits.length > 1) {
        // Paste or autofill into one box: spread the digits over the boxes.
        var start = boxes.indexOf(e.target);
        for (var i = 0; i < digits.length && start + i < boxes.length; i++) boxes[start + i].value = digits.charAt(i);
        focusBox(Math.min(start + digits.length, boxes.length - 1));
      } else {
        e.target.value = boxes.length > 1 ? digits.slice(-1) : digits.slice(0, session.length);
        if (boxes.length > 1 && e.target.value) focusBox(boxes.indexOf(e.target) + 1);
      }
      if (code().length === session.length) verify();
    });

    root.addEventListener("keydown", function (e) {
      if (!session) return;
      if (e.key === "Escape") { e.preventDefault(); dismiss(); return; }
      if (!e.target.hasAttribute || !e.target.hasAttribute("data-aaj-otp-input")) return;
      if (e.key === "Enter") { e.preventDefault(); verify(); return; }
      var boxes = ui.inputs;
      var at = boxes.indexOf(e.target);
      if (e.key === "Backspace" && boxes.length > 1 && !e.target.value && at > 0) {
        e.preventDefault();
        boxes[at - 1].value = "";
        focusBox(at - 1);
      }
    });

    // <dialog>: Escape fires "cancel"; treat it like the close button.
    root.addEventListener("cancel", function (e) {
      e.preventDefault();
      dismiss();
    });
  }

  function code() {
    return ui.inputs.map(function (el) { return el.value.replace(/\D/g, ""); }).join("");
  }

  function focusBox(i) {
    var el = ui.inputs[Math.max(0, Math.min(i, ui.inputs.length - 1))];
    if (el) { el.focus(); if (el.select) el.select(); }
  }

  function clearCode() {
    ui.inputs.forEach(function (el) { el.value = ""; });
    focusBox(0);
  }

  function openOtp(form, reply, mobile) {
    if (session) closeOtp(); // a second form submitted while a popup was open
    ui = parts(findPopup());
    session = { form: form, token: reply.token, length: reply.otp_length || 6, busy: false };

    var single = ui.inputs.length === 1;
    if (!single && ui.inputs.length !== session.length) {
      console.warn("[AajLead] The popup has " + ui.inputs.length + " code boxes but the code has " +
        session.length + " digits.");
    }
    ui.inputs.forEach(function (el) {
      el.value = "";
      // No maxlength: the browser would cut a pasted or autofilled code to
      // one box. The input handler spreads the digits over the boxes instead.
      el.removeAttribute("maxlength");
      el.setAttribute("inputmode", "numeric");
      el.setAttribute("autocomplete", "one-time-code");
    });
    setText(ui.mobile, "+91 " + mobile);
    setText(ui.length, String(session.length));
    popupMessage("", "");
    setBusyButtons(ui.verify, false);

    setState(form, "otp");
    ui.root.setAttribute("data-aaj-state", "open");
    document.documentElement.classList.add("aaj-otp-open");
    if (emit(ui.root, "otp-open", { form: labelOf(form) }, true)) {
      if (ui.root.tagName === "DIALOG" && ui.root.showModal) {
        if (!ui.root.open) ui.root.showModal();
      } else {
        ui.root.hidden = false;
      }
    }
    startCountdown(reply.resend_after || 60);
    setTimeout(function () { focusBox(0); }, 50);
  }

  function closeOtp() {
    var s = session;
    session = null;
    clearInterval(countdown);
    if (!ui) return;
    ui.root.removeAttribute("data-aaj-state");
    document.documentElement.classList.remove("aaj-otp-open");
    if (emit(ui.root, "otp-close", { form: s ? labelOf(s.form) : "" }, true)) {
      if (ui.root.tagName === "DIALOG" && ui.root.close) {
        if (ui.root.open) ui.root.close();
      } else {
        ui.root.hidden = true;
      }
    }
  }

  function verify() {
    var s = session;
    if (!s || s.busy) return;
    var otp = code();
    if (otp.length < 4) {
      popupMessage(TEXT.enterCode, "error");
      focusBox(otp.length);
      return;
    }
    s.busy = true;
    ui.root.setAttribute("data-aaj-state", "verifying");
    setBusyButtons(ui.verify, true);
    popupMessage("", "");

    post("/lead/verifyOTP", { token: s.token, otp: otp }).then(function (res) {
      if (session !== s) return; // popup closed meanwhile
      s.busy = false;
      ui.root.setAttribute("data-aaj-state", "open");
      setBusyButtons(ui.verify, false);

      if (res.ok) {
        closeOtp();
        emit(s.form, "verified", {});
        finish(s.form, TEXT.verified, true);
        return;
      }
      var error = res.body.error || {};
      var message = errorMessage(res);
      if (endsSession(error.code)) {
        closeOtp();
        setState(s.form, "error");
        formMessage(s.form, message, "error");
      } else {
        ui.root.setAttribute("data-aaj-state", "error");
        popupMessage(message, "error");
        clearCode();
      }
      emit(s.form, "error", { stage: "verify", code: error.code || "network_error", message: message });
    });
  }

  function resend() {
    var s = session;
    if (!s || s.resending || ui.resend.some(function (b) { return b.disabled; })) return;
    s.resending = true;
    setBusyButtons(ui.resend, true);

    post("/lead/resendOTP", { token: s.token }).then(function (res) {
      if (session !== s) return;
      s.resending = false;
      if (res.ok) {
        popupMessage(TEXT.resent, "success");
        clearCode();
        startCountdown(res.body.resend_after || 60);
        emit(s.form, "resent", {});
        return;
      }
      var error = res.body.error || {};
      var message = errorMessage(res);
      if (endsSession(error.code)) {
        closeOtp();
        setState(s.form, "error");
        formMessage(s.form, message, "error");
      } else {
        popupMessage(message, "error");
        startCountdown(error.retry_after || 15);
      }
      emit(s.form, "error", { stage: "resend", code: error.code || "network_error", message: message });
    });
  }

  function endsSession(code) {
    return code === "token_expired" || code === "invalid_token" || code === "already_verified" ||
      code === "otp_not_enabled" || code === "project_inactive";
  }

  /** Closing without verifying: the lead is already saved, so thank the user and stay. */
  function dismiss() {
    var s = session;
    if (!s) return;
    closeOtp();
    emit(s.form, "unverified", {});
    finish(s.form, TEXT.success, false);
  }

  function changeNumber() {
    var s = session;
    if (!s) return;
    closeOtp();
    setState(s.form, "");
    var mobile = field(s.form, "mobile");
    if (mobile) {
      mobile.focus();
      if (mobile.select) mobile.select();
    }
  }

  function startCountdown(seconds) {
    clearInterval(countdown);
    var left = Math.max(1, Math.ceil(seconds));
    setBusyButtons(ui.resend, true);
    var tick = function () {
      if (left <= 0) {
        clearInterval(countdown);
        setBusyButtons(ui.resend, false);
        ui.timer.forEach(function (el) { el.textContent = ""; el.hidden = true; });
        return;
      }
      var time = left > 60
        ? Math.floor(left / 60) + ":" + ("0" + (left % 60)).slice(-2)
        : left + "s";
      ui.timer.forEach(function (el) { el.textContent = fill(TEXT.resendIn, { time: time }); el.hidden = false; });
      left--;
    };
    tick();
    countdown = setInterval(tick, 1000);
  }

  function popupMessage(text, state) {
    ui.message.forEach(function (el) { show(el, text, state); });
  }

  function buildFallback() {
    injectStyles();
    var root = document.createElement("div");
    root.className = "aaj-otp";
    root.setAttribute("data-aaj-otp", "fallback");
    root.hidden = true;
    root.innerHTML =
      '<div class="aaj-otp__box" role="dialog" aria-modal="true" aria-labelledby="aaj-otp-title">' +
        '<button type="button" class="aaj-otp__close" data-aaj-otp-close>&times;</button>' +
        '<h3 class="aaj-otp__title" id="aaj-otp-title"></h3>' +
        '<p class="aaj-otp__text"><span class="aaj-otp__sent"></span> <b data-aaj-otp-mobile></b></p>' +
        '<div class="aaj-otp__row">' +
          '<input class="aaj-otp__input" data-aaj-otp-input type="text" pattern="[0-9]*">' +
          '<button type="button" class="aaj-otp__verify" data-aaj-otp-verify></button>' +
        '</div>' +
        '<p class="aaj-otp__note" data-aaj-otp-message role="alert" hidden></p>' +
        '<p class="aaj-otp__small"><button type="button" class="aaj-otp__link" data-aaj-otp-resend></button> ' +
          '<span data-aaj-otp-timer></span></p>' +
        '<p class="aaj-otp__small"><span class="aaj-otp__help"></span> ' +
          '<button type="button" class="aaj-otp__link" data-aaj-otp-change></button></p>' +
      '</div>';
    var q = function (sel) { return root.querySelector(sel); };
    q(".aaj-otp__close").setAttribute("aria-label", TEXT.close);
    q(".aaj-otp__title").textContent = TEXT.title;
    q(".aaj-otp__sent").textContent = TEXT.sent;
    q(".aaj-otp__input").placeholder = TEXT.placeholder;
    q(".aaj-otp__input").setAttribute("aria-label", TEXT.placeholder);
    q(".aaj-otp__verify").textContent = TEXT.verify;
    q("[data-aaj-otp-resend]").textContent = TEXT.resend;
    q(".aaj-otp__help").textContent = TEXT.help;
    q("[data-aaj-otp-change]").textContent = TEXT.change;
    document.body.appendChild(root);
    return root;
  }

  /* ---------------------------------------------------------------------
   * Form feedback, all through data-aaj-* hooks the page styles itself
   * ------------------------------------------------------------------- */
  function show(el, text, state) {
    el.textContent = text || "";
    el.hidden = !text;
    if (state) el.setAttribute("data-aaj-state", state);
    else el.removeAttribute("data-aaj-state");
  }

  function setText(list, text) {
    list.forEach(function (el) { el.textContent = text; });
  }

  function byLabel(form, attr) {
    var inside = form.querySelector("[" + attr + "]");
    if (inside) return inside;
    var label = labelOf(form);
    return label ? document.querySelector("[" + attr + '="' + label.replace(/"/g, '\\"') + '"]') : null;
  }

  function successBlock(form) {
    return byLabel(form, "data-aaj-success");
  }

  function formMessage(form, text, state) {
    var box = byLabel(form, "data-aaj-message");
    if (!box) {
      if (!text) return;
      injectStyles();
      box = document.createElement("p");
      box.className = "aaj-message";
      box.setAttribute("data-aaj-message", "");
      box.setAttribute("role", "status");
      box.setAttribute("aria-live", "polite");
      form.appendChild(box);
    }
    show(box, text, state);
  }

  function fieldError(form, key, text) {
    setState(form, "error");
    var el = field(form, key);
    var slot = form.querySelector('[data-aaj-error-for="' + key + '"]');
    if (slot) show(slot, text, "error");
    else formMessage(form, text, "error");
    if (!el) return;
    el.setAttribute("aria-invalid", "true");
    el.focus();
    var clear = function () {
      el.removeAttribute("aria-invalid");
      if (slot) show(slot, "", "");
      el.removeEventListener("input", clear);
      el.removeEventListener("change", clear);
    };
    el.addEventListener("input", clear);
    el.addEventListener("change", clear);
  }

  function clearFeedback(form) {
    setState(form, "");
    formMessage(form, "", "");
    var block = successBlock(form);
    if (block) block.hidden = true;
    [].forEach.call(form.querySelectorAll("[data-aaj-error-for]"), function (el) { show(el, "", ""); });
    [].forEach.call(form.querySelectorAll('[aria-invalid="true"]'), function (el) {
      if (keyOf(el.name)) el.removeAttribute("aria-invalid");
    });
  }

  function setState(el, state) {
    if (state) el.setAttribute("data-aaj-state", state);
    else el.removeAttribute("data-aaj-state");
  }

  function setBusy(form, on) {
    form.__aajBusy = on;
    form.setAttribute("aria-busy", on ? "true" : "false");
    if (on) setState(form, "loading");
    else if (form.getAttribute("data-aaj-state") === "loading") setState(form, "");
    setBusyButtons([].slice.call(
      form.querySelectorAll('button[type="submit"], button:not([type]), input[type="submit"]')), on);
  }

  /** Disable buttons; swap the label only when the button has data-aaj-loading-text. */
  function setBusyButtons(buttons, on) {
    buttons.forEach(function (b) {
      var isInput = b.tagName === "INPUT";
      var busyText = b.getAttribute("data-aaj-loading-text");
      if (on) {
        if (b.__aajBusy) return;
        b.__aajBusy = true;
        b.__aajWasDisabled = b.disabled;
        b.disabled = true;
        if (busyText) {
          b.__aajLabel = isInput ? b.value : b.innerHTML;
          if (isInput) b.value = busyText; else b.textContent = busyText;
        }
      } else if (b.__aajBusy) {
        b.__aajBusy = false;
        b.disabled = !!b.__aajWasDisabled;
        if (b.__aajLabel !== undefined) {
          if (isInput) b.value = b.__aajLabel; else b.innerHTML = b.__aajLabel;
          delete b.__aajLabel;
        }
      }
    });
  }

  /**
   * Events bubble to document. On the form: aajlead:saved, :verified,
   * :unverified, :resent, :error. On the popup: aajlead:otp-open and
   * :otp-close, which the page may cancel to open/close the popup itself.
   * Returns false when a cancelable event was cancelled.
   */
  function emit(target, name, detail, cancelable) {
    var d = detail || {};
    if (target.tagName === "FORM" && d.form === undefined) d.form = labelOf(target);
    try {
      return target.dispatchEvent(new CustomEvent("aajlead:" + name, {
        bubbles: true, cancelable: !!cancelable, detail: d
      }));
    } catch (e) {
      return true; // very old browser
    }
  }

  function fill(template, values) {
    return String(template).replace(/\{(\w+)\}/g, function (m, k) {
      return values[k] !== undefined ? values[k] : m;
    });
  }

  /* ---------------------------------------------------------------------
   * Markup check: problems go to the console when the page loads
   * ------------------------------------------------------------------- */
  function check(print) {
    var found = [];
    var add = function (level, message, el) { found.push({ level: level, message: message, element: el || null }); };

    var forms = [].slice.call(document.querySelectorAll("form[data-aaj-form]"));
    [].forEach.call(document.querySelectorAll("[data-aaj-form]:not(form)"), function (el) {
      add("error", "data-aaj-form must be on a <form> element.", el);
    });
    if (!forms.length) add("warn", "No <form data-aaj-form> on this page, so no lead form is handled.");

    var labels = {};
    forms.forEach(function (form) {
      var label = labelOf(form);
      if (!label) add("warn", 'Give the form a name: data-aaj-form="header" (sent as "form").', form);
      else if (labels[label]) add("warn", 'Two forms are named "' + label + '"; names should be unique.', form);
      labels[label] = 1;

      if (!field(form, "name")) add("error", 'Missing a field named "form_name".', form);
      if (!field(form, "mobile")) add("error", 'Missing a field named "form_mobile".', form);
      if (form.querySelector("[data-aaj-otp]")) add("error", "Put the OTP popup outside the form.", form);

      var seen = {};
      for (var i = 0; i < form.elements.length; i++) {
        var el = form.elements[i];
        var name = el.name;
        if (!name || seen[name] || SKIP_TYPES[el.type] && el.type !== "file") continue;
        seen[name] = 1;
        var key = keyOf(name);
        if (!key) {
          if (UNPREFIXED_LEAD_NAME.test(name)) {
            add("warn", 'Field "' + name + '" is not sent. Fields for the server need the form_ prefix.', el);
          }
          continue;
        }
        if (el.type === "file") add("warn", 'File fields are not sent: "' + name + '".', el);
        else if (ALIASES[key]) add("error", 'Use the standard name "form_' + ALIASES[key] + '" instead of "' + name + '".', el);
        else if (RESERVED[key]) add("error", '"' + name + '" is reserved and is not sent. Pick another name.', el);
        else if (!KEY_PATTERN.test(key)) add("warn", '"' + name + '": use lowercase letters, digits and _ only, e.g. form_course_name.', el);
      }
    });

    var popups = [].slice.call(document.querySelectorAll('[data-aaj-otp]:not([data-aaj-otp="fallback"])'));
    if (popups.length > 1) add("warn", "More than one [data-aaj-otp] popup; only the first is used.", popups[1]);
    if (popups.length && !popups[0].querySelector("[data-aaj-otp-input]")) {
      add("error", "The OTP popup needs a [data-aaj-otp-input].", popups[0]);
    }
    if (!popups.length && forms.length) {
      add("info", "No [data-aaj-otp] popup. If this page uses OTP, a plain fallback popup is shown.");
    }

    if (print) {
      found.forEach(function (p) {
        (console[p.level] || console.log).call(console, "[AajLead] " + p.message, p.element || "");
      });
    }
    return found;
  }

  /* ---------------------------------------------------------------------
   * Ad attribution: UTM tags and click ids, kept for the browser tab
   * ------------------------------------------------------------------- */
  var ATTRIBUTION_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id",
    "gclid", "gbraid", "wbraid", "fbclid"];

  var ATTRIBUTION = (function () {
    var found = {};
    var hit = false;
    try {
      var params = new URLSearchParams(location.search);
      ATTRIBUTION_KEYS.forEach(function (k) {
        var v = params.get(k);
        if (v) { found[k] = v.slice(0, 200); hit = true; }
      });
      if (hit) sessionStorage.setItem("aaj_attr", JSON.stringify(found));
      else found = JSON.parse(sessionStorage.getItem("aaj_attr") || "{}") || {};
    } catch (e) { /* storage blocked */ }
    return found;
  })();

  /* ---------------------------------------------------------------------
   * Analytics
   * ------------------------------------------------------------------- */
  function track(event) {
    var url = CFG.api + "/traffic/analytics";
    var body = JSON.stringify({ event: event || "page_load", referrer: document.referrer || "" });
    try {
      if (navigator.sendBeacon && navigator.sendBeacon(url, new Blob([body], { type: "text/plain;charset=UTF-8" }))) return;
    } catch (e) { /* fall through */ }
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: body,
      credentials: "omit",
      keepalive: true
    }).catch(function () {});
  }

  if (CFG.analytics) {
    if (document.readyState === "complete") track("page_load");
    else window.addEventListener("load", function () { track("page_load"); });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { check(true); });
  } else {
    check(true);
  }

  /* ---------------------------------------------------------------------
   * Styles for the fallback popup and an auto-created message only
   * ------------------------------------------------------------------- */
  var stylesInjected = false;
  function injectStyles() {
    if (stylesInjected) return;
    stylesInjected = true;
    var css =
      ".aaj-otp{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;" +
        "padding:16px;background:rgba(0,0,0,.55)}" +
      ".aaj-otp[hidden]{display:none}" +
      ".aaj-otp-open{overflow:hidden}" +
      ".aaj-otp__box{position:relative;box-sizing:border-box;width:100%;max-width:380px;padding:26px 20px 18px;" +
        "border-radius:12px;background:#fff;color:#222;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.3);" +
        "font:15px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}" +
      ".aaj-otp__box p{margin:0 0 10px}" +
      ".aaj-otp__close{position:absolute;top:6px;right:8px;padding:4px 8px;border:0;background:none;color:#888;" +
        "font-size:26px;line-height:1;cursor:pointer}" +
      ".aaj-otp__title{margin:0 0 6px;font-size:19px;font-weight:600;color:inherit}" +
      ".aaj-otp__row{display:flex;gap:8px;margin:14px 0 8px}" +
      ".aaj-otp__input{flex:1;display:block;width:auto;min-width:0;height:auto;margin:0;box-sizing:border-box;" +
        "padding:10px 12px;border:1px solid #bbb;border-radius:8px;font-size:20px;letter-spacing:4px;" +
        "text-align:center;color:#222;background:#fff}" +
      ".aaj-otp__verify{width:auto;margin:0;padding:10px 16px;border:0;border-radius:8px;background:#128c7e;" +
        "color:#fff;font:inherit;font-weight:600;cursor:pointer}" +
      ".aaj-otp__verify[disabled]{opacity:.6;cursor:default}" +
      ".aaj-otp__note{font-size:14px}" +
      ".aaj-otp__small{font-size:13px;color:#666}" +
      ".aaj-otp__link{padding:0;border:0;background:none;color:#1565c0;font:inherit;text-decoration:underline;cursor:pointer}" +
      ".aaj-otp__link[disabled]{color:#999;text-decoration:none;cursor:default}" +
      ".aaj-message{margin:10px 0 0;font-size:14px}" +
      "[data-aaj-otp=fallback] [data-aaj-state=error],.aaj-message[data-aaj-state=error]{color:#c62828}" +
      "[data-aaj-otp=fallback] [data-aaj-state=success],.aaj-message[data-aaj-state=success]{color:#2e7d32}";
    var style = document.createElement("style");
    style.setAttribute("data-aaj-lead", "");
    style.textContent = css;
    (document.head || document.documentElement).appendChild(style);
  }

  window.AajLead = {
    version: "2.0.0",
    config: CFG,
    text: TEXT,
    track: track,
    check: function () { return check(true); },
    submit: submitLead,
    normalizeMobile: normalizeMobile,
    otp: {
      verify: function () { verify(); },
      resend: function () { resend(); },
      dismiss: function () { dismiss(); },
      isOpen: function () { return !!session; }
    }
  };
})();
