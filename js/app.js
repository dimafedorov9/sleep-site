(function () {
  "use strict";

  var CFG = window.SITE_CONFIG || {};
  var C = window.CONTENT;
  var STORE_KEY = "sleep-site-v1";
  var app = document.getElementById("app");

  /* ---------- хранилище ---------- */

  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (s && s.sid) return s;
    } catch (e) { /* приватный режим или повреждённые данные */ }
    return { sid: makeId(), survey: null, answers: {}, done: {} };
  }
  function save() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch (e) { }
  }
  function makeId() {
    var a = "abcdefghijkmnpqrstuvwxyz23456789", s = "";
    for (var i = 0; i < 10; i++) s += a[Math.floor(Math.random() * a.length)];
    return s;
  }
  var state = load();

  /* ---------- статистика ---------- */

  function track(event, data) {
    if (!CFG.statsEndpoint) return;
    var payload = {
      sid: state.sid,
      event: event,
      time: new Date().toISOString(),
      device: /Mobi|Android|iPhone/i.test(navigator.userAgent) ? "телефон" : "компьютер",
      data: data || {}
    };
    try {
      fetch(CFG.statsEndpoint, {
        method: "POST",
        mode: "no-cors",
        headers: { "Content-Type": "text/plain;charset=utf-8" },
        body: JSON.stringify(payload),
        keepalive: true
      }).catch(function () { });
    } catch (e) { }
  }

  /* ---------- вспомогательные ---------- */

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function findTest(id) {
    for (var i = 0; i < C.tests.length; i++) if (C.tests[i].id === id) return C.tests[i];
    return null;
  }
  function findPart(test, id) {
    for (var i = 0; i < test.parts.length; i++) if (test.parts[i].id === id) return test.parts[i];
    return null;
  }
  function answersOf(tid, pid) {
    state.answers[tid] = state.answers[tid] || {};
    state.answers[tid][pid] = state.answers[tid][pid] || {};
    return state.answers[tid][pid];
  }
  function isDone(tid, pid) { return !!(state.done[tid] && state.done[tid][pid]); }
  function setDone(tid, pid, v) {
    state.done[tid] = state.done[tid] || {};
    state.done[tid][pid] = v;
  }
  function recIds(opt) {
    if (!opt || !opt.rec) return [];
    return Array.isArray(opt.rec) ? opt.rec : [opt.rec];
  }
  function siteUrl() {
    return CFG.siteUrl || (location.origin + location.pathname);
  }
  function plural(n, one, few, many) {
    var m10 = n % 10, m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return one;
    if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
    return many;
  }
  function toast(msg) {
    var t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.classList.remove("show"); }, 2600);
  }
  function go(hash) { location.hash = hash; }

  // Рекомендации по пройденным частям теста, без повторов
  function collectRecs(test, onlyPart) {
    var groups = [];
    var seen = {};
    test.parts.forEach(function (part) {
      if (onlyPart && part.id !== onlyPart) return;
      if (!isDone(test.id, part.id)) return;
      var ans = answersOf(test.id, part.id);
      var items = [];
      part.questions.forEach(function (q) {
        var idx = ans[q.id];
        if (idx == null) return;
        var opt = q.options[idx];
        recIds(opt).forEach(function (rid) {
          if (seen[rid] || !C.recs[rid]) return;
          seen[rid] = true;
          items.push({ id: rid, rec: C.recs[rid], question: q.text, answer: opt.text });
        });
      });
      groups.push({ part: part, items: items });
    });
    return groups;
  }

  /* ---------- главная ---------- */

  function renderHome() {
    var a = C.about;
    var html = '<section class="card hero"><div>' +
      '<h1>' + esc(a.title) + '</h1>' +
      a.paragraphs.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join("") +
      '<div class="disclaimer">' + esc(a.disclaimer) + '</div>' +
      '<div class="actions"><a class="btn" href="#tests" id="to-tests">Перейти к тестам</a></div>' +
      '</div></section>';

    html += '<section class="card" id="survey-card">' + surveyBlock(false) + '</section>';

    if (!state.survey) html += '<p class="lock-note">Тесты откроются после того, как вы ответите на вопросы для улучшения сайта.</p>';
    html += '<div class="tests" id="tests">' + C.tests.map(testCard).join("") + '</div>';

    html += '<section class="card sources"><details><summary>Список литературы</summary>' +
      sourcesList() + '</details></section>';

    app.innerHTML = html;
    bindSurvey(false);
    bindTestCards();
    document.getElementById("to-tests").addEventListener("click", function (e) {
      e.preventDefault();
      document.getElementById("tests").scrollIntoView({ behavior: "smooth" });
    });
  }

  function testCard(t) {
    var total = 0;
    t.parts.forEach(function (p) { total += p.questions.length; });
    var doneParts = t.parts.filter(function (p) { return isDone(t.id, p.id); }).length;
    var parts = t.parts.map(function (p, i) {
      var ans = answersOf(t.id, p.id);
      var n = Object.keys(ans).length;
      var badge;
      if (isDone(t.id, p.id)) badge = '<span class="badge done">пройдена</span>';
      else if (n > 0) badge = '<span class="badge prog">' + n + ' из ' + p.questions.length + '</span>';
      else if (!state.survey) badge = '<span class="badge">после анкеты</span>';
      else badge = '<span class="badge new">' + p.questions.length + ' ' + plural(p.questions.length, "вопрос", "вопроса", "вопросов") + '</span>';
      return '<button class="part-btn' + (state.survey ? '' : ' locked') + '" type="button" data-test="' + t.id + '" data-part="' + p.id + '">' +
        '<span><span class="pt">Часть ' + (i + 1) + '</span><br><span class="pm">' + esc(p.title) + '</span></span>' + badge + '</button>';
    }).join("");
    var foot = doneParts > 0
      ? '<div class="test-foot"><a class="btn ghost" href="#/result/' + t.id + '">Мои рекомендации и памятка</a></div>'
      : '<div class="test-foot note">Части можно проходить в любом порядке и в разное время, ответы сохраняются в этом браузере.</div>';
    return '<section class="card test-card"><div class="test-head"><h3>' + esc(t.title) + '</h3><p>' + esc(t.subtitle || "") +
      ' ' + total + ' ' + plural(total, "вопрос", "вопроса", "вопросов") + '.</p></div>' + parts + foot + '</section>';
  }

  function bindTestCards() {
    app.querySelectorAll(".part-btn").forEach(function (b) {
      b.addEventListener("click", function () {
        var t = b.getAttribute("data-test"), p = b.getAttribute("data-part");
        if (isDone(t, p)) go("#/result/" + t + "/" + p);
        else startPart(t, p);
      });
    });
  }

  function startPart(tid, pid) {
    if (!state.survey) {
      needSurvey();
      return;
    }
    var ans = answersOf(tid, pid);
    var part = findPart(findTest(tid), pid);
    var first = 0;
    for (var i = 0; i < part.questions.length; i++) {
      if (ans[part.questions[i].id] == null) { first = i; break; }
    }
    if (Object.keys(ans).length === 0) track("start", { test: findTest(tid).title, part: "Часть " + (findTest(tid).parts.indexOf(findPart(findTest(tid), pid)) + 1) });
    go("#/test/" + tid + "/" + pid + "/" + (first + 1));
  }

  // Тесты доступны только после анкеты
  function needSurvey() {
    if ((location.hash || "#/").replace(/^#\/?/, "") !== "") go("#/");
    setTimeout(function () {
      var card = document.getElementById("survey-card");
      if (card) card.scrollIntoView({ behavior: "smooth", block: "start" });
      toast("Сначала ответьте на вопросы для улучшения сайта, после этого тесты откроются.");
    }, 50);
  }

  /* ---------- анкета ---------- */

  var draft = {};

  function surveyBlock(standalone) {
    if (state.survey && !standalone) {
      return '<h2>Вопросы для улучшения сайта</h2>' +
        '<div class="survey-done">Спасибо, ваши ответы учтены.</div>' +
        '<p class="note" style="margin-top:8px">Анкета анонимная. Она помогает понять, кому и насколько полезен этот сайт.</p>';
    }
    draft = state.survey ? JSON.parse(JSON.stringify(state.survey)) : {};
    var qs = C.survey.map(function (q) {
      var body;
      if (q.type === "scale") {
        var dots = "";
        for (var i = 1; i <= 5; i++) {
          dots += '<button type="button" class="dot" data-q="' + q.id + '" data-v="' + i + '" aria-pressed="' + (draft[q.id] === i) + '" aria-label="' + i + ' из 5">' + i + '</button>';
        }
        body = '<div class="scale"><div><div class="scale-dots">' + dots + '</div>' +
          '<div class="scale-labels"><span>' + esc(q.scale.min_label) + '</span><span>' + esc(q.scale.max_label) + '</span></div></div></div>';
      } else {
        body = '<div class="chips">' + q.options.map(function (o, i) {
          return '<button type="button" class="chip" data-q="' + q.id + '" data-v="' + i + '" aria-pressed="' + (draft[q.id] === i) + '">' + esc(o) + '</button>';
        }).join("") + '</div>';
      }
      return '<div class="sq"><div class="sq-title">' + esc(q.text) + '</div>' + body + '</div>';
    }).join("");
    return '<h2>Вопросы для улучшения сайта</h2>' +
      '<p class="note">' + C.survey.length + ' ' + plural(C.survey.length, "короткий вопрос", "коротких вопроса", "коротких вопросов") + ', ответы на них обязательны перед тестами. Анкета анонимная: мы не спрашиваем имя и контакты. Ответы помогут понять, насколько тема сна важна для людей разного возраста.</p>' +
      '<div class="survey-grid">' + qs + '</div>' +
      '<div class="survey-actions"><button class="btn" id="survey-send" type="button" disabled>Отправить ответы</button>' +
      
      '<span class="note" id="survey-left"></span></div>';
  }

  function bindSurvey(standalone, after) {
    var root = standalone ? app : document.getElementById("survey-card");
    if (!root) return;
    var send = root.querySelector("#survey-send");
    if (!send) return;
    function refresh() {
      var left = C.survey.filter(function (q) { return draft[q.id] == null; }).length;
      send.disabled = left > 0;
      root.querySelector("#survey-left").textContent = left > 0 ? "Осталось ответить: " + left : "";
    }
    root.querySelectorAll(".chip, .dot").forEach(function (b) {
      b.addEventListener("click", function () {
        var q = b.getAttribute("data-q"), v = +b.getAttribute("data-v");
        draft[q] = v;
        root.querySelectorAll('[data-q="' + q + '"]').forEach(function (x) {
          x.setAttribute("aria-pressed", String(+x.getAttribute("data-v") === v));
        });
        refresh();
      });
    });
    send.addEventListener("click", function () {
      state.survey = draft;
      save();
      var readable = {};
      C.survey.forEach(function (q) {
        readable[q.text] = q.type === "scale" ? draft[q.id] : q.options[draft[q.id]];
      });
      track("survey", readable);
      toast("Спасибо! Теперь можно проходить тесты.");
      if (after) { after(); return; }
      renderHome();
      document.getElementById("tests").scrollIntoView({ behavior: "smooth", block: "start" });
    });
    refresh();
  }

  /* ---------- вопросы ---------- */

  function renderQuestion(tid, pid, num) {
    var test = findTest(tid);
    var part = test && findPart(test, pid);
    if (!part) return go("#/");
    if (!state.survey) return needSurvey();
    var qs = part.questions;
    var i = Math.min(Math.max(num - 1, 0), qs.length - 1);
    var q = qs[i];
    var ans = answersOf(tid, pid);
    var picked = ans[q.id];
    var partNo = test.parts.indexOf(part) + 1;
    var answered = qs.filter(function (x) { return ans[x.id] != null; }).length;
    var left = qs.length - answered;

    // к неотвеченному вопросу можно перейти, только если ответы есть на все предыдущие
    var firstEmpty = qs.length;
    for (var k = 0; k < qs.length; k++) if (ans[qs[k].id] == null) { firstEmpty = k; break; }

    var map = qs.map(function (x, k) {
      var cls = k === i ? "current" : (ans[x.id] != null ? "answered" : "");
      var dis = (k > firstEmpty) ? " disabled" : "";
      return '<button type="button" class="' + cls + '" data-n="' + (k + 1) + '"' + dis + ' aria-label="Вопрос ' + (k + 1) + '">' + (k + 1) + '</button>';
    }).join("");

    var opts = q.options.map(function (o, k) {
      return '<button type="button" class="opt" role="radio" data-k="' + k + '" aria-checked="' + (picked === k) + '">' +
        '<span class="r"></span><span>' + esc(o.text) + '</span></button>';
    }).join("");

    var isLast = i === qs.length - 1;
    var nextLabel = isLast && left <= 1 ? "Подтвердить и посмотреть результат" : "Подтвердить ответ";
    var editing = isDone(tid, pid);

    app.innerHTML = '<section class="card">' +
      '<div class="quiz-top"><div class="crumb"><a href="#/">Главная</a> / <b>' + esc(test.title) + '</b> / Часть ' + partNo + ': ' + esc(part.title) + '</div>' +
      '<div class="progress-text">Вопрос ' + (i + 1) + ' из ' + qs.length + ' <span>· осталось ' + left + '</span></div></div>' +
      '<div class="bar"><i style="width:' + Math.round(answered / qs.length * 100) + '%"></i></div>' +
      '<div class="qmap">' + map + '</div>' +
      '<h2 class="question" style="outline:none">' + esc(q.text) + '</h2>' +
      (q.hint ? '<div class="disclaimer" style="margin:-6px 0 16px">' + esc(q.hint) + '</div>' : '') +
      '<div class="options" role="radiogroup">' + opts + '</div>' +
      '<div class="quiz-nav">' +
      '<button class="btn ghost" id="prev" type="button">' + (i === 0 ? "К списку тестов" : "Назад") + '</button>' +
      '<span style="display:flex;gap:10px;flex-wrap:wrap">' +
      (editing && !isLast ? '<button class="btn light" id="finish" type="button">Сохранить и к результату</button>' : '') +
      '<button class="btn" id="confirm" type="button"' + (picked == null ? " disabled" : "") + '>' + nextLabel + '</button></span>' +
      '</div>' +
      '<div class="hint">Выберите вариант и нажмите «Подтвердить». Вернуться к любому отвеченному вопросу можно по номеру вверху. Ответы сохраняются, тест можно закрыть и продолжить позже.</div>' +
      '</section>';

    var choice = picked;
    var confirmBtn = document.getElementById("confirm");
    var warned = false;
    // не даём молча потерять выбранный, но не подтверждённый ответ
    function leave(hash) {
      if (choice != null && choice !== picked && !warned) {
        warned = true;
        toast("Ответ выбран, но не подтверждён. Нажмите ещё раз, чтобы уйти без сохранения.");
        return;
      }
      go(hash);
    }
    function saveAndResult() {
      if (choice != null && choice !== ans[q.id]) { ans[q.id] = choice; save(); sendResult(test, part); }
      go("#/result/" + tid + "/" + pid);
    }
    var fin = document.getElementById("finish");
    if (fin) fin.addEventListener("click", saveAndResult);
    var optBtns = app.querySelectorAll(".opt");
    optBtns.forEach(function (b, k) {
      b.setAttribute("tabindex", (picked == null ? k === 0 : picked === k) ? "0" : "-1");
      b.addEventListener("keydown", function (e) {
        var d = (e.key === "ArrowDown" || e.key === "ArrowRight") ? 1 : (e.key === "ArrowUp" || e.key === "ArrowLeft") ? -1 : 0;
        if (!d) return;
        e.preventDefault();
        var n = (k + d + optBtns.length) % optBtns.length;
        optBtns[n].focus();
        optBtns[n].click();
      });
    });
    app.querySelectorAll(".opt").forEach(function (b) {
      b.addEventListener("click", function () {
        choice = +b.getAttribute("data-k");
        app.querySelectorAll(".opt").forEach(function (x) {
          x.setAttribute("aria-checked", String(+x.getAttribute("data-k") === choice));
          x.setAttribute("tabindex", +x.getAttribute("data-k") === choice ? "0" : "-1");
        });
        confirmBtn.disabled = false;
      });
    });
    app.querySelectorAll(".qmap button").forEach(function (b) {
      b.addEventListener("click", function () {
        leave("#/test/" + tid + "/" + pid + "/" + b.getAttribute("data-n"));
      });
    });
    document.getElementById("prev").addEventListener("click", function () {
      if (i === 0) leave("#/"); else leave("#/test/" + tid + "/" + pid + "/" + i);
    });
    confirmBtn.addEventListener("click", function () {
      if (choice == null) return;
      var changed = ans[q.id] !== choice;
      ans[q.id] = choice;
      save();
      var nextEmpty = -1;
      for (var k = 0; k < qs.length; k++) if (ans[qs[k].id] == null) { nextEmpty = k; break; }
      if (i + 1 < qs.length) {
        go("#/test/" + tid + "/" + pid + "/" + (i + 2));
      } else if (nextEmpty === -1) {
        var wasDone = isDone(tid, pid);
        setDone(tid, pid, true);
        save();
        if (!wasDone || changed) sendResult(test, part);
        go("#/result/" + tid + "/" + pid);
      } else {
        go("#/test/" + tid + "/" + pid + "/" + (nextEmpty + 1));
      }
    });
    var qh = app.querySelector(".question");
    qh.setAttribute("tabindex", "-1");
    qh.focus({ preventScroll: true });
  }

  function sendResult(test, part) {
    var ans = answersOf(test.id, part.id);
    var partNo = test.parts.indexOf(part) + 1;
    var data = { test: test.title, part: "Часть " + partNo, answers: {}, recs: [] };
    part.questions.forEach(function (q) {
      var o = q.options[ans[q.id]];
      data.answers[q.text] = o ? o.text : "";
      recIds(o).forEach(function (r) {
        var t = C.recs[r] ? C.recs[r].title : r;
        if (data.recs.indexOf(t) < 0) data.recs.push(t);
      });
    });
    track("result", data);
  }

  /* ---------- результаты ---------- */

  function recHtml(item) {
    var r = item.rec;
    var list = r.list && r.list.length ? '<ul>' + r.list.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ul>' : "";
    return '<div class="rec' + (r.doctor ? " doctor" : "") + '">' +
      '<h4>' + esc(r.title) + '</h4>' +
      '<div class="why">Ваш ответ: «' + esc(item.answer) + '»</div>' +
      String(r.text).split(/\n+/).map(function (p) { return '<p>' + esc(p) + '</p>'; }).join("") + list + '</div>';
  }

  function renderResult(tid, pid) {
    var test = findTest(tid);
    if (!test) return go("#/");
    var groups = collectRecs(test, pid || null);
    if (!groups.length) return go("#/");
    var total = 0;
    groups.forEach(function (g) { total += g.items.length; });

    var body = groups.map(function (g) {
      var no = test.parts.indexOf(g.part) + 1;
      var head = '<div class="group-title">Часть ' + no + '. ' + esc(g.part.title) + '</div>';
      if (!g.items.length) return head + '<div class="good">По этой части рекомендаций нет: судя по ответам, здесь всё в порядке.</div>';
      return head + g.items.map(recHtml).join("");
    }).join("");

    var notDone = test.parts.filter(function (p) { return !isDone(tid, p.id); });
    var nextBtn = notDone.length
      ? '<button class="btn" id="next-part" type="button">Пройти часть ' + (test.parts.indexOf(notDone[0]) + 1) + '</button>' : "";
    var allLink = pid && test.parts.filter(function (p) { return isDone(tid, p.id); }).length > 1
      ? '<a class="btn ghost" href="#/result/' + tid + '">Все рекомендации теста</a>' : "";
    var editBtn = pid ? '<a class="btn ghost" href="#/test/' + tid + '/' + pid + '/1">Изменить ответы</a>' : "";

    var title = pid ? "Результат: часть " + (test.parts.indexOf(findPart(test, pid)) + 1) : "Ваши рекомендации";
    app.innerHTML = '<section class="card">' +
      '<div class="crumb" style="margin-bottom:8px"><a href="#/">Главная</a> / ' + esc(test.title) + '</div>' +
      '<div class="res-head"><div><h2>' + title + '</h2>' +
      '<div class="res-count">' + (total ? "Найдено " + total + " " + plural(total, "рекомендация", "рекомендации", "рекомендаций") : "Рекомендаций нет") + '</div></div></div>' +
      '<div class="actions">' +
      '<button class="btn" id="pdf" type="button">' + iconDown + 'Скачать памятку (PDF)</button>' +
      '<button class="btn light" id="share" type="button">' + iconShare + 'Поделиться</button>' +
      '</div>' + body +
      (notDone.length ? '<p class="note">В памятку попадут рекомендации по всем пройденным частям этого теста. Пройдите оставшуюся часть, чтобы памятка была полной.</p>' : "") +
      '<div class="actions">' + nextBtn + allLink + editBtn + '<a class="btn ghost" href="#/">На главную</a></div>' +
      basicsHtml() +
      '<div class="disclaimer" style="margin-top:18px">' + esc(C.about.disclaimer) + '</div>' +
      '</section>';

    document.getElementById("pdf").addEventListener("click", function () { makePdf(test, "download"); });
    document.getElementById("share").addEventListener("click", function () { makePdf(test, "share"); });
    var nb = document.getElementById("next-part");
    if (nb) nb.addEventListener("click", function () { startPart(tid, notDone[0].id); });
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }

  function basicsHtml() {
    if (!C.basics) return "";
    return '<div class="group-title">' + esc(C.basics.title) + '</div><div class="rec"><ul style="margin:0">' +
      C.basics.list.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join("") + '</ul></div>';
  }

  var iconDown = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M11 3h2v10l3.5-3.5 1.4 1.4L12 16.8l-5.9-5.9 1.4-1.4L11 13V3zM5 19h14v2H5z"/></svg>';
  var iconShare = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M18 16a3 3 0 0 0-2.4 1.2l-6.7-3.4a3 3 0 0 0 0-1.6l6.7-3.4A3 3 0 1 0 15 7c0 .3 0 .5.1.8L8.4 11.2a3 3 0 1 0 0 3.6l6.7 3.4A3 3 0 1 0 18 16z"/></svg>';

  /* ---------- PDF-памятка ---------- */

  var pdfLoading = null;
  function loadScript(src) {
    return new Promise(function (res, rej) {
      var s = document.createElement("script");
      s.src = src; s.onload = res; s.onerror = rej;
      document.head.appendChild(s);
    });
  }
  function ensurePdfLib() {
    if (window.pdfMake && window.pdfMake.vfs) return Promise.resolve();
    if (!pdfLoading) {
      pdfLoading = loadScript("lib/pdfmake.min.js").then(function () { return loadScript("lib/vfs_fonts.js"); });
    }
    return pdfLoading;
  }

  function buildDoc(test) {
    var groups = collectRecs(test, null);
    var date = new Date().toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
    var name = CFG.siteName || "НАЗВАНИЕ";
    var content = [];

    content.push({
      table: {
        widths: ["*", 70],
        body: [[
          {
            stack: [
              { text: name.toUpperCase(), color: "#C9D6EE", fontSize: 9, bold: true, characterSpacing: 1 },
              { text: "Памятка: рекомендации по сну", color: "#FFFFFF", fontSize: 20, bold: true, margin: [0, 4, 0, 4] },
              { text: test.title + " · " + date, color: "#DCE5F4", fontSize: 10 }
            ],
            fillColor: "#0F2A61", margin: [14, 12, 6, 12], border: [false, false, false, false]
          },
          { qr: siteUrl(), fit: 62, foreground: "#0F2A61", fillColor: "#FFFFFF", margin: [4, 8, 4, 4], border: [false, false, false, false] }
        ]]
      },
      layout: { fillColor: function (r, n, c) { return c === 0 ? "#0F2A61" : "#EEF2F9"; }, hLineWidth: function () { return 0; }, vLineWidth: function () { return 0; } },
      margin: [0, 0, 0, 14]
    });

    var total = 0;
    groups.forEach(function (g) { total += g.items.length; });
    var partsDone = groups.map(function (g) { return "часть " + (test.parts.indexOf(g.part) + 1) + " («" + g.part.title + "»)"; }).join(", ");
    content.push({
      text: "Памятка составлена по вашим ответам: " + partsDone + ". " +
        (total ? "Ниже " + total + " " + plural(total, "рекомендация", "рекомендации", "рекомендаций") + "." : "Рекомендаций по вашим ответам нет."),
      fontSize: 10.5, color: "#5B6475", margin: [0, 0, 0, 8]
    });

    var n = 0;
    groups.forEach(function (g) {
      content.push({ text: ("Часть " + (test.parts.indexOf(g.part) + 1) + ". " + g.part.title).toUpperCase(), fontSize: 9.5, bold: true, color: "#5B6475", characterSpacing: .6, margin: [0, 10, 0, 6] });
      if (!g.items.length) {
        content.push({ text: "По этой части рекомендаций нет, судя по ответам, здесь всё в порядке.", color: "#2E7D5B", fontSize: 11, margin: [0, 0, 0, 6] });
        return;
      }
      g.items.forEach(function (it) {
        n++;
        var r = it.rec;
        var stack = [
          { text: n + ". " + r.title, bold: true, fontSize: 12.5, color: r.doctor ? "#B4531A" : "#1F4A93", margin: [0, 0, 0, 4] }
        ];
        String(r.text).split(/\n+/).forEach(function (p) { stack.push({ text: p, fontSize: 10.5, lineHeight: 1.25, margin: [0, 0, 0, 3] }); });
        if (r.list && r.list.length) stack.push({ ul: r.list.slice(), fontSize: 10.5, lineHeight: 1.2, margin: [0, 2, 0, 0] });
        content.push({
          table: { widths: ["*"], body: [[{ stack: stack, margin: [10, 8, 10, 8] }]] },
          layout: {
            hLineWidth: function () { return .6; }, vLineWidth: function () { return .6; },
            hLineColor: function () { return r.doctor ? "#F0C9AE" : "#D9D9D9"; },
            vLineColor: function () { return r.doctor ? "#F0C9AE" : "#D9D9D9"; },
            fillColor: function () { return r.doctor ? "#FFF8F2" : null; }
          },
          unbreakable: stack.length < 6,
          margin: [0, 0, 0, 8]
        });
      });
    });

    if (C.basics) {
      content.push({ text: C.basics.title.toUpperCase(), fontSize: 9.5, bold: true, color: "#5B6475", characterSpacing: .6, margin: [0, 12, 0, 6] });
      content.push({
        table: { widths: ["*"], body: [[{ ul: C.basics.list.slice(), fontSize: 10.5, lineHeight: 1.25, margin: [10, 8, 10, 8] }]] },
        layout: { hLineWidth: function () { return .6; }, vLineWidth: function () { return .6; }, hLineColor: function () { return "#D9D9D9"; }, vLineColor: function () { return "#D9D9D9"; } },
        unbreakable: true
      });
    }

    content.push({
      table: { widths: ["*"], body: [[{ text: C.about.disclaimer, fontSize: 9.5, color: "#0F2A61", margin: [10, 7, 10, 7] }]] },
      layout: "noBorders", fillColor: "#EEF2F9", margin: [0, 12, 0, 0]
    });
    content[content.length - 1].table.body[0][0].fillColor = "#EEF2F9";

    return {
      info: { title: "Памятка по сну — " + name, author: CFG.author || name },
      pageSize: "A4",
      pageMargins: [40, 40, 40, 50],
      defaultStyle: { font: "Roboto", color: "#1B2233" },
      content: content,
      footer: function (cur, count) {
        return {
          columns: [
            { text: name + " · " + siteUrl(), fontSize: 8, color: "#8A93A6" },
            { text: cur + " / " + count, alignment: "right", fontSize: 8, color: "#8A93A6" }
          ],
          margin: [40, 16, 40, 0]
        };
      }
    };
  }

  function makePdf(test, mode) {
    var btn = document.getElementById(mode === "share" ? "share" : "pdf");
    var old = btn.innerHTML;
    btn.disabled = true;
    btn.textContent = "Готовлю памятку…";
    ensurePdfLib().then(function () {
      var fileName = "pamyatka-son-" + new Date().toISOString().slice(0, 10) + ".pdf";
      var pdf = window.pdfMake.createPdf(buildDoc(test));
      if (mode === "download") {
        pdf.download(fileName);
        track("pdf", { test: test.title });
        done();
        return;
      }
      pdf.getBlob(function (blob) {
        var file = null;
        try { file = new File([blob], fileName, { type: "application/pdf" }); } catch (e) { }
        var shareText = "Мои рекомендации по сну. Пройти тест можно здесь: " + siteUrl();
        if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: "Памятка по сну", text: shareText })
            .then(function () { track("share", { test: test.title, how: "file" }); })
            .catch(function () { });
        } else if (navigator.share) {
          navigator.share({ title: CFG.siteName, text: "Тест о сне с рекомендациями", url: siteUrl() })
            .then(function () { track("share", { test: test.title, how: "link" }); })
            .catch(function () { });
        } else {
          copyLink();
          track("share", { test: test.title, how: "copy" });
        }
        done();
      });
    }).catch(function () {
      toast("Не получилось загрузить модуль PDF. Проверьте интернет и попробуйте ещё раз.");
      pdfLoading = null;
      done();
    });
    function done() { btn.disabled = false; btn.innerHTML = old; }
  }

  function copyLink() {
    var url = siteUrl();
    if (navigator.clipboard) {
      navigator.clipboard.writeText(url).then(function () { toast("Ссылка на сайт скопирована"); }, function () { toast(url); });
    } else {
      toast(url);
    }
  }

  /* ---------- литература ---------- */

  function sourcesList() {
    return '<ol>' + C.sources.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join("") + '</ol>';
  }
  function renderSources() {
    app.innerHTML = '<section class="card sources"><div class="crumb"><a href="#/">Главная</a> / литература</div>' +
      '<h2 style="margin-top:8px">Список литературы</h2>' +
      '<p class="note">Здесь будут ссылки на книги и исследования, на которые опирались при составлении вопросов и рекомендаций.</p>' + sourcesList() + '</section>';
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }

  /* ---------- маршруты ---------- */

  function route() {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    var parts = (location.hash || "#/").replace(/^#\/?/, "").split("/");
    switch (parts[0]) {
      case "test": return renderQuestion(parts[1], parts[2], +parts[3] || 1);
      case "result": return renderResult(parts[1], parts[2]);
      case "survey": return needSurvey();
      case "sources": return renderSources();
      default: return renderHome();
    }
  }

  document.title = CFG.siteName || document.title;
  document.getElementById("site-name").textContent = CFG.siteName || "";
  var tg = document.getElementById("site-tagline");
  if (CFG.siteTagline) tg.textContent = CFG.siteTagline; else tg.remove();
  document.getElementById("footer-author").textContent = CFG.author || "";
  window.addEventListener("hashchange", route);
  route();

  // одно событие «визит» в сутки на браузер
  var today = new Date().toISOString().slice(0, 10);
  if (state.lastVisit !== today) {
    state.lastVisit = today;
    save();
    track("visit", { page: location.hash || "#/", ref: document.referrer ? document.referrer.split("/")[2] : "" });
  }
})();
