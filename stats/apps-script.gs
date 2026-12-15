/**
 * Приём статистики с сайта в Google Таблицу.
 * Листы создаются сами: «Визиты», «Анкета», «Ответы — <тест>», «Действия».
 * Как подключить, написано в README.md.
 */

var SHEETS = {
  visit: "Визиты",
  survey: "Анкета",
  start: "Действия",
  result: "Ответы",
  pdf: "Действия",
  share: "Действия"
};

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.tryLock(10000);
  try {
    var p = JSON.parse(e.postData.contents);
    var name = SHEETS[p.event] || "Действия";
    // ответы каждого теста на своём листе
    if (p.event === "result") name = "Ответы — " + ((p.data && p.data.test) || "тест");
    var d = p.data || {};
    var row = {
      "Время": new Date(),
      "Пользователь": p.sid || "",
      "Устройство": p.device || ""
    };

    if (p.event === "survey") {
      Object.keys(d).forEach(function (k) { row[k] = d[k]; });
    } else if (p.event === "result") {
      row["Тест"] = d.test;
      row["Часть"] = d.part;
      Object.keys(d.answers || {}).forEach(function (k) { row[k] = d.answers[k]; });
      row["Рекомендации"] = (d.recs || []).join(", ");
      row["Число рекомендаций"] = (d.recs || []).length;
    } else if (p.event === "visit") {
      row["Страница"] = d.page || "";
      row["Откуда"] = d.ref || "";
    } else {
      row["Действие"] = p.event;
      row["Тест"] = d.test || "";
      row["Часть"] = d.part || "";
      row["Способ"] = d.how || "";
    }

    appendRow(name, row);
    return ContentService.createTextOutput("ok");
  } catch (err) {
    return ContentService.createTextOutput("error: " + err);
  } finally {
    lock.releaseLock();
  }
}

// Проверка в браузере: адрес веб-приложения должен отвечать «работает»
function doGet() {
  return ContentService.createTextOutput("работает");
}

function appendRow(sheetName, row) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
  var keys = Object.keys(row);
  var lastCol = sh.getLastColumn();
  var header = lastCol ? sh.getRange(1, 1, 1, lastCol).getValues()[0] : [];

  keys.forEach(function (k) {
    if (header.indexOf(k) === -1) header.push(k);
  });
  sh.getRange(1, 1, 1, header.length).setValues([header]).setFontWeight("bold");
  sh.setFrozenRows(1);

  var values = header.map(function (h) { return row[h] === undefined ? "" : row[h]; });
  sh.appendRow(values);
}
