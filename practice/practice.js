"use strict";

/*
  The practice page of every step and both mocks (step-01.html to step-24.html,
  mock-a.html and mock-b.html). It holds no questions: it reads them from the
  step's README.md, or from a mock's questions.md and answers.md, each time a
  page opens. So change a question there, and never here.

  A page says what it shows on its <body>:
    data-step="step-12-queues"                  a step's practice questions
    data-mock="step-24-timed-practice/mock/"    a mock, as a timed sitting
    data-answers="step-24-timed-practice/..."   where the learner keeps a mock's answers

  GitHub Pages serves the pages. On github.com itself, and as a file on your
  own computer, a browser can't load the questions.
*/

const REPO = "https://github.com/panaversity/learn-mcp/blob/main/";
const MOCK_MINUTES = 120;

const app = document.getElementById("app");
const ROOT = new URL("../", document.currentScript.src).href;

// ---- Reading the questions ----

async function read(path) {
  const answer = await fetch(ROOT + path, { cache: "no-cache" });
  if (!answer.ok) throw new Error(`${path} could not be read (${answer.status}).`);
  return (await answer.text()).replace(/\r\n/g, "\n");
}

/** The text with every fenced block blanked, so that a log in a question is never read as a heading. */
const withoutCode = (text) => text.replace(/^```[\s\S]*?^```/gm, (block) => block.replace(/[^\n]/g, " "));

/** The questions in order: { n, text, options, many, group }, where group says which case, if any, they share. */
function readQuestions(text) {
  const bare = withoutCode(text);
  const marks = [...bare.matchAll(/^(?:#{2,4} (.*)|\*\*(\d+)\.\*\* |<details>|---$)/gm)];
  const questions = [];
  let group = null;
  marks.forEach((mark, i) => {
    const block = text.slice(mark.index, marks[i + 1]?.index ?? text.length).trim();
    if (mark[1] !== undefined) {
      const isCase = /^Case \d+\b/.test(mark[1]);
      group = isCase ? { title: mark[1], text: block.slice(block.indexOf("\n")).replace(/^> ?/gm, "").trim() } : null;
    } else if (mark[2]) {
      const options = [...block.matchAll(/^- \*\*([A-F])\.\*\* (.*)$/gm)].map((o) => ({ letter: o[1], text: o[2] }));
      const stem = block.slice(mark[0].length, block.search(/^- \*\*A\.\*\* /m)).trim();
      questions.push({ n: Number(mark[2]), text: stem, options, many: /Choose two/.test(stem) ? 2 : 1, group });
    }
  });
  return questions;
}

/** The key: question number to { letters, why, domain }. */
function readKey(text) {
  const key = new Map();
  for (const m of text.matchAll(/^\*\*(\d+)\. ([A-F](?:, [A-F])*)\.\*\*\s*(.*)$/gm)) {
    const domain = m[3].match(/Domain \d[,:] [^(.*]+/);
    key.set(Number(m[1]), { letters: m[2].split(", "), why: m[3], domain: domain ? domain[0].trim() : "No domain" });
  }
  return key;
}

/** A step's Practice questions section, in two parts: the questions and the answers. */
function sections(readme) {
  const bare = withoutCode(readme);
  const start = bare.indexOf("\n## Practice questions");
  if (start < 0) return null;
  const next = bare.indexOf("\n## ", start + 5);
  const end = next < 0 ? readme.length : next;
  const answers = bare.indexOf("### Answers", start);
  return answers < 0 || answers > end ? null : [readme.slice(start, answers), readme.slice(answers, end)];
}

// ---- Showing Markdown: only what the questions use ----

const escape = (text) => text.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function inline(text, from) {
  const code = [];
  return escape(text)
    .replace(/`([^`]+)`/g, (_, c) => `\u0000${code.push(c) - 1}\u0000`)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (all, words, to) => {
      const url = new URL(to.replace(/&amp;/g, "&"), REPO + from);
      return url.protocol === "https:" ? `<a href="${escape(url.href)}" target="_blank" rel="noopener">${words}</a>` : words;
    })
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${code[i]}</code>`);
}

/** Markdown as HTML. `paragraph` and `item` let the case make each sentence and constraint a button. */
function markdown(text, from, paragraph = (t) => inline(t, from), item = paragraph) {
  return text
    .split(/(^```[\s\S]*?^```)/m)
    .map((part) => {
      if (part.startsWith("```")) return `<pre>${escape(part.replace(/^```.*\n/, "").replace(/\n?```$/, ""))}</pre>`;
      return part.split(/\n{2,}/).map((block) => {
        const b = block.trim();
        if (!b) return "";
        if (/^\*\*[^*]+\*\*$/.test(b)) return `<h3>${inline(b.slice(2, -2), from)}</h3>`;
        const list = b.match(/^(\d+\.|-) /);
        if (!list) return `<p>${paragraph(b)}</p>`;
        const items = b.split(/\n(?=(?:\d+\.|-) )/).map((l) => l.replace(/^(\d+\.|-) /, ""));
        return list[1] === "-" ? `<ul>${items.map((l) => `<li>${inline(l, from)}</li>`).join("")}</ul>` : `<ol>${items.map((l, i) => `<li>${item(l, i + 1)}</li>`).join("")}</ol>`;
      }).join("");
    })
    .join("");
}

/** A paragraph's sentences. A break inside `code` or **bold** is not one. */
function sentences(text) {
  const lines = [];
  for (const part of text.split(/(?<=[.?!]["”’)*`]*)\s+(?=["“‘(*`]*[A-Z0-9])/)) {
    const last = lines.at(-1);
    const open = last && ((last.match(/`/g)?.length ?? 0) % 2 || (last.match(/\*\*/g)?.length ?? 0) % 2);
    if (open) lines[lines.length - 1] = `${last} ${part}`; else lines.push(part);
  }
  return lines;
}

/** A question in two parts: the situation, and the ask, which is its last sentence. */
function askOf(q) {
  const cut = q.text.lastIndexOf("\n\n") + 1;
  const [, words, choose] = q.text.slice(cut).trim().match(/^([\s\S]*?)\s*(\*Choose \w+\.\*)?$/);
  const lines = sentences(words);
  const ask = lines.pop();
  return { before: `${q.text.slice(0, cut)}\n\n${lines.join(" ")}`.trim(), ask, choose: choose ? choose.replace(/\*/g, "") : "" };
}

/**
 * An explanation in parts: why the answer is right, then a line for each wrong
 * option, then the exam domain and the lesson to read. When the wrong options
 * can't be told apart safely, the text stays whole.
 */
function explain(q, answer) {
  const tail = answer.why.search(/\*Domain \d/);
  const body = (tail < 0 ? answer.why : answer.why.slice(0, tail)).trim();
  const read = tail < 0 ? "" : answer.why.slice(tail);
  const start = body.search(/(?<=[.?!:]["”)*`]*\s)\([A-F]\)/);
  if (start < 0) return { because: body, others: [], read };
  const others = body.slice(start)
    .split(/(?:(?<=[.?!]["”)*`]*)\s+|[,;]\s+(?:and |but |while )?|\s+and )(?=\([A-F]\)(?:, \([A-F]\))*(?:,? and \([A-F]\))? [a-z`“"])/)
    .reduce((lines, line) => {
      // "(A) and (C) invent a rule" is one line about two options.
      const alone = /^\([A-F]\)(?:,? \([A-F]\))*,?$/;
      if (lines.length && alone.test(lines.at(-1))) lines[lines.length - 1] += ` ${line}`; else lines.push(line);
      return lines;
    }, [])
    .map((line) => {
      const [names] = line.match(/^\([A-F]\)(?:(?:,? and |,? )\([A-F]\))*/);
      return { letters: names.match(/[A-F]/g), text: line.slice(names.length).trim().replace(/[,;]?$/, "").replace(/([^.?!*)”"])$/, "$1.") };
    });
  const told = others.flatMap((o) => o.letters).sort().join();
  const wrong = q.options.map((o) => o.letter).filter((l) => !answer.letters.includes(l)).join();
  // "(A) is stopped by a role, (C) by an expiry": the second half leans on the first.
  const leans = others.some((o) => /^(by|from|in|with|for)\b/.test(o.text));
  return told === wrong && !leans ? { because: body.slice(0, start).trim(), others, read } : { because: body, others: [], read };
}

// ---- The pages ----

async function openStep(folder) {
  const readme = await read(`${folder}/README.md`);
  const parts = sections(readme);
  if (!parts) throw new Error(`${folder} has no practice questions.`);
  const key = readKey(parts[1]);
  const title = readme.match(/^# (.*)$/m)[1];
  run({ id: folder, title, from: `${folder}/README.md`, questions: readQuestions(parts[0]), key: async () => key });
}

async function openMock(folder, answers) {
  const text = await read(`${folder}questions.md`);
  const title = text.match(/^# (.*)$/m)[1];
  run({
    id: folder, title, from: `${folder}answers.md`, mock: { answers }, questions: readQuestions(text),
    // The answers are fetched only when the sitting is over.
    key: async () => readKey(await read(`${folder}answers.md`)),
  });
}

/** The list of steps: how far the learner is with each one, in this browser. */
function openList() {
  for (const link of document.querySelectorAll(".sets a")) {
    const seen = recall(`practice:${REPO}${link.getAttribute("href")}`);
    if (seen) link.querySelector("small").textContent = seen;
  }
}

// A private window may refuse to keep anything. The pages work without it.
function recall(name) { try { return JSON.parse(localStorage.getItem(name)); } catch { return null; } }
function keep(name, value) { try { localStorage.setItem(name, JSON.stringify(value)); } catch { /* nothing is kept */ } }

/** A short text that changes with any word of a question, its options or its case. It is no secret. */
function fingerprint(question) {
  let sum = 5381;
  for (const c of JSON.stringify(question)) sum = (Math.imul(sum, 33) ^ c.codePointAt(0)) >>> 0;
  return sum.toString(36);
}

// ---- A set of questions ----

function run(set) {
  const { questions, mock, from } = set;
  const slot = `practice:${REPO}${set.id}`;
  const page = location.pathname.split("/").pop();
  const fresh = () => ({ at: 0, given: {}, out: {}, checked: {}, flagged: {}, marks: {}, prints: {}, noKeys: false, atEnd: Boolean(mock), started: null, finished: null });
  let state = { ...fresh(), ...recall(slot) };
  let news = "";
  let key = new Map();
  let clock = null;
  const said = document.createElement("p");
  said.className = "said";
  said.setAttribute("role", "status");
  app.after(said);

  // The questions in runs: each case with its questions, and the single ones between them.
  const groups = [];
  questions.forEach((q, i) => {
    if (!groups.length || groups.at(-1).group !== q.group) groups.push({ group: q.group, items: [] });
    groups.at(-1).items.push(i);
  });

  const given = (q) => state.given[q.n] ?? [];
  const full = (q) => given(q).length === q.many;
  const isRight = (q) => given(q).slice().sort().join() === key.get(q.n)?.letters.join();
  const shown = (q) => Boolean(state.finished || state.checked[q.n]);
  const left = () => MOCK_MINUTES * 60 - Math.floor((Date.now() - state.started) / 1000);
  const time = (s) => `${Math.floor(Math.max(s, 0) / 60)}:${String(Math.max(s, 0) % 60).padStart(2, "0")}`;
  /** Question numbers in words, with runs shortened: "2, 5 to 9". */
  const numbers = (list) => {
    const runs = [];
    for (const { n } of list) { if (runs.at(-1)?.[1] === n - 1) runs.at(-1)[1] = n; else runs.push([n, n]); }
    return runs.map(([a, b]) => (a === b ? `${a}` : b === a + 1 ? `${a}, ${b}` : `${a} to ${b}`)).join(", ");
  };
  const get = (id) => document.getElementById(id);
  const on = (id, act) => { if (get(id)) get(id).onclick = act; };

  /** Takes away the answers to questions that have changed since, so that an old answer is never put on a new question. */
  function renew() {
    const changed = questions.filter((q) => state.prints[q.n] && state.prints[q.n] !== fingerprint(q));
    const cleared = changed.filter((q) => given(q).length);
    for (const q of changed) {
      for (const part of [state.given, state.checked]) delete part[q.n];
      for (const o of q.options) delete state.out[q.n + o.letter];
      // The marks in a case are kept by place, and its sentences may have moved.
      const name = q.group?.title.match(/\d+/)[0];
      for (const id of Object.keys(state.marks)) if (name && id.startsWith(`${name}.`)) delete state.marks[id];
    }
    state.prints = Object.fromEntries(questions.map((q) => [q.n, fingerprint(q)]));
    if (cleared.length) news = `${cleared.length === 1 ? "Question" : "Questions"} ${numbers(cleared)} changed since your last visit, so your ${cleared.length === 1 ? "answer was" : "answers were"} taken away. ${state.finished ? "Start again to answer." : "Please answer again."}`;
  }

  function save() {
    keep(slot, state);
    const answered = questions.filter((q) => given(q).length).length;
    keep(`practice:${REPO}${page}`, state.finished ? `${questions.filter(isRight).length} of ${questions.length} right` : state.started ? `${answered} of ${questions.length} answered` : "");
  }

  function start() {
    const span = (g) => `${g.items.length === 1 ? "Question" : "Questions"} ${questions[g.items[0]].n}${g.items.length > 1 ? ` to ${questions[g.items.at(-1)].n}` : ""}`;
    const cases = groups.filter((g) => g.group).length;
    app.innerHTML = `<div class="page"><a class="up" href="./">All steps and mocks</a>
      <h1 tabindex="-1">${escape(set.title)}</h1>
      <p class="lead">${questions.length} practice questions${cases ? `, ${groups.filter((g) => g.group).reduce((n, g) => n + g.items.length, 0)} of them on ${cases} shared ${cases === 1 ? "case" : "cases"}` : ""}. Allow ${mock ? MOCK_MINUTES : questions.length * 2} minutes.</p>
      <div class="begin"><div>
        ${mock ? `<h2>Before you start</h2><ul class="rules"><li>Sit it in one go. The clock runs on if you close the page.</li>
          <li>Close every AI app and your code. You sit a mock once.</li>
          <li>You see no answers before the end. Flag a question to come back to it.</li></ul>`
        : `<fieldset class="when"><legend>When do you want to see the answers?</legend>
          <label><input type="radio" name="when" value="each" checked><span>After each question<small>To learn as you go</small></span></label>
          <label><input type="radio" name="when" value="end"><span>After the last question<small>As in the exam</small></span></label></fieldset>`}
        ${keysHtml()}
        <button class="main" id="go">${mock ? "Start the clock" : "Start"}</button></div>
      ${cases ? `<div><h2>What is in it</h2><ul class="contents">${groups.map((g) => `<li>${escape(g.group ? g.group.title.replace(/^Case \d+: /, "") : "Single questions")}<span>${span(g)}</span></li>`).join("")}</ul></div>` : ""}
      </div></div>`;
    on("keys", () => { state.noKeys = !get("keys").checked; });
    on("go", () => {
      state.atEnd = Boolean(mock || app.querySelector("[value=end]").checked);
      state.started = Date.now();
      move(0);
    });
  }

  const keysHtml = () => `<p class="tip keys">With a keyboard: A to D pick an option, and the left and right arrows change the question. <label><input type="checkbox" id="keys" ${state.noKeys ? "" : "checked"}> Use these keys</label></p>`;

  /** The case, with each sentence and constraint a button that marks it. */
  function caseHtml(group, decides) {
    let p = 0;
    const press = (id) => `data-mark="${id}" aria-pressed="${Boolean(state.marks[id])}"`;
    const name = group.title.match(/\d+/)[0];
    return markdown(group.text, from,
      (text) => { p += 1; return sentences(text).map((line, i) => `<span class="line" role="button" tabindex="0" ${press(`${name}.${p}.${i}`)}>${inline(line, from)}</span>`).join(" "); },
      (text, n) => `<button ${press(`${name}.rule.${n}`)} class="${decides.includes(n) ? "decides" : ""}"><b>${n}</b><span>${inline(text, from)}${decides.includes(n) ? "<small>This decides it</small>" : ""}</span></button>`);
  }

  function optionHtml(q, o, answer) {
    const mine = given(q).includes(o.letter);
    const good = answer?.letters.includes(o.letter);
    const out = Boolean(state.out[q.n + o.letter]);
    const look = answer ? (good ? "right" : mine ? "wrong" : "other") : mine ? "picked" : out ? "out" : "open";
    const note = !answer ? "" : good ? (mine ? "Your answer, and the right one" : "The right answer") : mine ? "Your answer" : "";
    return `<li data-s="${look}"><button class="pick" id="pick-${o.letter}" data-pick="${o.letter}" aria-pressed="${mine}" ${shown(q) ? "disabled" : ""}><b>${o.letter}</b><span>${inline(o.text, from)}${note ? `<small>${note}</small>` : ""}</span></button>
      ${shown(q) ? "" : `<button class="out" id="out-${o.letter}" data-out="${o.letter}" aria-pressed="${out}" aria-label="${out ? "Bring back" : "Rule out"} option ${o.letter}">${out ? "Undo" : "Rule out"}</button>`}</li>`;
  }

  function whyHtml(q, answer) {
    const { because, others, read } = explain(q, answer);
    const verdict = isRight(q) ? "Right" : given(q).length ? "Not right" : "Not answered";
    return `<div class="why" id="why" tabindex="-1"><h3 class="${isRight(q) ? "yes" : "no"}">${verdict}. The answer is ${answer.letters.join(" and ")}.</h3>
      <p>${inline(because, from)}</p>
      ${others.length ? `<h4>Why not the others</h4><ul>${others.map((o) => `<li><b>${o.letters.join(", ").replace(/, (?=\w$)/, " and ")}</b> ${inline(o.text, from)}</li>`).join("")}</ul>` : ""}
      ${read ? `<p class="read">${inline(read.replace(/^\*(.*?)\*/, "$1"), from)}</p>` : ""}</div>`;
  }

  function mapHtml(at) {
    const button = (i) => {
      const q = questions[i];
      const s = shown(q) ? (isRight(q) ? "right" : "missed") : given(q).length ? "answered" : "open";
      const flag = state.flagged[q.n] && !shown(q);
      const mark = { right: "✓", missed: "✕" }[s] ?? (flag ? "⚑" : "");
      const said = { right: "right", missed: "missed", answered: "answered", open: "not answered" }[s];
      return `<button data-go="${i}" data-s="${s}" ${i === at ? 'aria-current="true"' : ""} aria-label="Question ${q.n}, ${said}${flag ? ", flagged" : ""}">${mark ? `<i aria-hidden="true"><b>${mark}</b></i>` : "<i></i>"}${q.n}</button>`;
    };
    return groups.map((g) => `<div style="--n:${g.items.length}">${groups.length > 1 ? `<small>${g.group ? g.group.title.split(":")[0] : g.items.length > 1 ? "Single questions" : "Single"}</small>` : ""}<span>${g.items.map(button).join("")}</span></div>`).join("");
  }

  /**
   * Draws question `at`. Within one question the panes, the focus and the reader's place stay as they were.
   * `quiet` draws what another tab has saved, without saving it once more.
   */
  function show(at, quiet) {
    const same = state.at === at && app.querySelector(".test");
    const q = questions[at];
    const answer = shown(q) ? key.get(q.n) : null;
    const place = (what) => app.querySelector(what)?.scrollTop ?? 0;
    const casePlace = app.querySelector(".case")?.dataset.title === q.group?.title ? place(".case") : 0;
    const questionPlace = same ? place(".question") : 0;
    const mapPlace = app.querySelector(".map")?.scrollLeft ?? 0;
    const focus = same ? document.activeElement?.id : "";
    state.at = at;
    if (!quiet) save();

    // "(constraint 2)", "constraints 2 and 3" or "constraints 1 to 3" in the explanation points at those lines of the case.
    // Only the reason for the right answer counts: a constraint that rules out one option doesn't decide the question.
    const decides = answer ? [...explain(q, answer).because.matchAll(/constraints? (\d+(?:(?:, | and |, and | to )\d+)*)/gi)].flatMap((m) => {
      const [first, last] = m[1].split(" to ").map(Number);
      return last ? Array.from({ length: last - first + 1 }, (_, i) => first + i) : m[1].match(/\d+/g).map(Number);
    }) : [];
    const { before, ask, choose: many } = askOf(q);
    const items = groups.find((g) => g.items.includes(at)).items;
    const last = at === questions.length - 1;
    const check = !state.atEnd && !shown(q);
    app.innerHTML = `<div class="test">
      <header class="bar"><h1>${escape(set.title)}</h1>${mock && !state.finished ? '<span class="clock" id="clock"></span>' : '<a href="./">All steps</a>'}</header>
      <nav class="map" aria-label="Questions">${mapHtml(at)}</nav>
      <div class="panes ${q.group ? "" : "alone"}">
        ${q.group ? `<section class="case" aria-label="The case" tabindex="0"><button class="skip" id="skip">Skip to the question</button><h2>${escape(q.group.title)}</h2>${caseHtml(q.group, decides)}<p class="tip">Select a sentence or a constraint to mark it. Your marks stay for every question on this case.</p></section>` : ""}
        <section class="question" aria-label="The question" tabindex="0">
          <div class="where"><h2 id="heading" tabindex="-1">Question ${q.n} of ${questions.length}</h2>${q.group ? `<span>${at - items[0] + 1} of ${items.length} on this case</span>` : ""}</div>
          ${news ? `<p class="news">${news}</p>` : ""}
          ${markdown(before, from)}
          <p class="ask">${inline(ask, from)} <em>${many}</em></p>
          <ul class="options ${q.many > 1 ? "many" : ""}">${q.options.map((o) => optionHtml(q, o, answer)).join("")}</ul>
          ${answer ? whyHtml(q, answer) : ""}
          ${keysHtml()}
        </section></div>
      <footer class="foot">
        <button id="back" ${at ? "" : "disabled"}>Back</button>
        ${shown(q) ? "" : `<button id="flag" aria-pressed="${Boolean(state.flagged[q.n])}">${state.flagged[q.n] ? "Flagged" : "Flag"}</button>`}
        ${state.atEnd && !state.finished && !last ? '<button id="end">Finish</button>' : ""}
        ${check ? `<button id="next" class="push">${last ? "Finish" : "Skip"}</button><button id="check" class="main" ${full(q) ? "" : "disabled"}>Check</button>`
        : `<button id="next" class="push main">${last ? (state.finished ? "Results" : "Finish") : "Next"}</button>`}
      </footer></div>`;

    const pane = app.querySelector(".case");
    if (pane) {
      pane.dataset.title = q.group.title;
      pane.scrollTop = casePlace;
      const line = pane.querySelector(".decides");
      if (line) {
        const box = pane.getBoundingClientRect(), its = line.getBoundingClientRect();
        if (its.top < box.top || its.bottom > box.bottom) pane.scrollTop += its.top - box.top - 40;
      }
    }
    app.querySelector(".question").scrollTop = questionPlace;
    const map = app.querySelector(".map"), here = map.querySelector("[aria-current]").getBoundingClientRect();
    map.scrollLeft = mapPlace;
    const x = here.left + map.scrollLeft;
    if (x < map.scrollLeft + 20 || x + 60 > map.scrollLeft + map.clientWidth) map.scrollLeft = x - map.clientWidth / 2;
    if (focus) get(focus)?.focus({ preventScroll: true });

    app.querySelectorAll("[data-go]").forEach((b) => { b.onclick = () => move(Number(b.dataset.go)); });
    app.querySelectorAll("[data-pick]").forEach((b) => { b.onclick = () => choose(q, b.dataset.pick); });
    app.querySelectorAll("[data-out]").forEach((b) => { b.onclick = () => ruleOut(q, b.dataset.out); });
    app.querySelectorAll("[data-mark]").forEach((b) => {
      const press = () => {
        state.marks[b.dataset.mark] = !state.marks[b.dataset.mark];
        b.setAttribute("aria-pressed", state.marks[b.dataset.mark]);
        save();
      };
      b.onclick = () => { if (getSelection().isCollapsed) press(); };
      if (b.tagName === "SPAN") b.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); press(); } };
    });
    on("keys", () => { state.noKeys = !get("keys").checked; save(); });
    on("skip", () => get("heading").focus());
    on("back", () => move(at - 1));
    on("next", () => (last ? finish() : move(at + 1)));
    on("end", finish);
    on("flag", () => { state.flagged[q.n] = !state.flagged[q.n]; show(at); });
    on("check", () => {
      state.checked[q.n] = true;
      show(at);
      get("why").focus({ preventScroll: true });
      get("why").scrollIntoView({ block: "nearest" });
    });
    tick();
  }

  function choose(q, letter) {
    if (mock && left() <= 0) return tick();
    const now = given(q);
    if (q.many === 1) state.given[q.n] = [letter];
    else if (now.includes(letter)) state.given[q.n] = now.filter((l) => l !== letter);
    else if (now.length < q.many) state.given[q.n] = [...now, letter];
    if (given(q).includes(letter)) state.out[q.n + letter] = false;
    show(state.at);
  }

  function ruleOut(q, letter) {
    if (mock && left() <= 0) return tick();
    const out = !state.out[q.n + letter];
    state.out[q.n + letter] = out;
    if (out) state.given[q.n] = given(q).filter((l) => l !== letter);
    show(state.at);
  }

  function move(at) {
    show(at);
    get("heading").focus({ preventScroll: true });
  }

  function tick() {
    if (!mock || state.finished) return clearInterval(clock);
    if (!clock) clock = setInterval(tick, 1000);
    if (left() <= 0) return end(state.started + MOCK_MINUTES * 60000);
    if (left() <= 60) tell("1 minute left."); else if (left() <= 600) tell("10 minutes left.");
    const spot = get("clock");
    if (spot) { spot.textContent = `${time(left())} left`; spot.classList.toggle("late", left() < 600); }
  }

  /** Says something to a screen reader, wherever the learner is on the page. */
  function tell(words) { if (said.textContent !== words) said.textContent = words; }

  /** Asks before a step that can't be taken back. `yes` runs only on the main button. */
  function sure(title, text, button, yes) {
    const box = document.createElement("dialog");
    box.setAttribute("aria-labelledby", "asks");
    box.innerHTML = `<h2 id="asks">${title}</h2><p>${text}</p><div><button value="no" autofocus>Go back</button><button class="main" value="yes">${button}</button></div>`;
    box.onclick = (e) => { if (e.target.value) { box.close(); if (e.target.value === "yes") yes(); } };
    box.onclose = () => box.remove();
    app.append(box);
    box.showModal();
  }

  function finish() {
    if (state.finished) return results();
    const open = questions.filter((q) => (state.atEnd ? !full(q) : !state.checked[q.n]));
    const picked = state.atEnd ? [] : open.filter(full);
    const flags = questions.filter((q) => state.flagged[q.n] && !shown(q));
    if (!open.length && !(mock && flags.length)) return end(Date.now());
    sure("Finish now?", `${open.length ? `${open.length} of ${questions.length} questions ${open.length === 1 ? "is" : "are"} still open: ${numbers(open)}.` : ""} ${picked.length ? `You picked an answer for ${numbers(picked)} but didn't check it. It will be marked too.` : ""} ${flags.length ? `You flagged ${numbers(flags)}.` : ""}`, "Finish", () => end(Date.now()));
  }

  async function end(when) {
    app.querySelector("dialog")?.close();
    clearInterval(clock);
    clock = null;
    state.finished = when;
    if (!key.size) {
      keep(slot, state);
      app.innerHTML = '<p class="page">Marking your answers…</p>';
      try { key = await set.key(); } catch { return waiting(); }
    }
    save();
    results();
  }

  /** The sitting is over, but the answers page can't be read: say that nothing is lost. */
  function waiting() {
    app.innerHTML = `<div class="page"><h1 tabindex="-1">Your answers are saved</h1>
      <p>The sitting is over, but this page can't load the right answers. Check your internet connection, then try again. Nothing is lost if you close the page: your result will be here when you open it again in this browser.</p>
      <button class="main" id="retry">Try again</button></div>`;
    on("retry", () => end(state.finished));
    app.querySelector("h1").focus({ preventScroll: true });
  }

  function results() {
    const late = mock && state.finished - state.started >= MOCK_MINUTES * 60000;
    if (late) tell("Time is up.");
    const right = questions.filter(isRight);
    const missed = questions.filter((q) => !isRight(q));
    const domains = new Map();
    for (const q of questions) {
      const name = key.get(q.n).domain;
      const row = domains.get(name) ?? [0, 0];
      domains.set(name, [row[0] + isRight(q), row[1] + 1]);
    }
    const answered = questions.filter((q) => given(q).length);
    const lines = mock
      ? answered.map((q) => `${q.n}. ${given(q).slice().sort().join(", ")}`).join("\n")
      : `Practice: ${answered.map((q) => `${q.n} ${given(q).slice().sort().join(" ")}`).join(", ")}`;
    const list = (some) => `<ul class="list">${some.map((q) => `<li><button data-go="${questions.indexOf(q)}"><b>${q.n}</b><span>${inline(q.text.replace(/^```[\s\S]*?^```/gm, "").replace(/\*Choose \w+\.\*/, "").replace(/\[([^\]]+)\]\([^)]*\)/g, "$1"), from)}</span></button></li>`).join("")}</ul>`;
    app.innerHTML = `<div class="page"><a class="up" href="./">All steps and mocks</a>
      <div class="head"><p class="soft">${escape(set.title)}</p>
        ${news ? `<p class="news">${news}</p>` : ""}
        ${late ? '<p class="late">Time is up. Your answers up to that moment count.</p>' : ""}
        <div class="score"><h1 tabindex="-1">${right.length} of ${questions.length} right</h1><span>${Math.round((100 * right.length) / questions.length)} percent${mock ? `, in ${Math.min(MOCK_MINUTES, Math.round((state.finished - state.started) / 60000))} minutes` : ""}</span></div></div>
      <div class="end">
        <section><h2>By exam domain</h2><dl class="domains">${[...domains].sort().map(([name, [a, b]]) => `<div><dt>${escape(name.replace(/^Domain (\d)[,:] /, "$1. "))}</dt><dd>${a} of ${b}</dd><i style="--part:${(100 * a) / b}%"></i></div>`).join("")}</dl></section>
        <section>${missed.length ? `<h2>Go through what you missed</h2>${list(missed)}` : "<h2>You missed nothing</h2>"}
          ${right.length ? `<details><summary>${right.length === 1 ? "The question" : `The ${right.length} questions`} you got right</summary>${list(right)}</details>` : ""}</section>
      </div>
      <section class="keep"><h2>Keep your answers</h2>
        <p>${mock ? `Copy these lines into <code>${escape(mock.answers)}</code> in your fork, then run your scorer.` : "Copy this line into the step's <code>NOTES.md</code>."} Your answers are kept only in this browser.</p>
        <textarea id="lines" readonly rows="${mock ? 8 : 2}" aria-label="Your answers">${escape(lines)}</textarea>
        <button id="copy" class="main">Copy</button> <button id="again">${mock ? "Clear this sitting" : "Start again"}</button></section></div>`;
    app.querySelectorAll("[data-go]").forEach((b) => { b.onclick = () => move(Number(b.dataset.go)); });
    on("copy", async () => {
      try { await navigator.clipboard.writeText(get("lines").value); get("copy").textContent = "Copied"; } catch { get("lines").select(); }
    });
    on("again", () => sure("Clear your answers?", "Your answers and marks on this page will be removed from this browser. Copy your answers first if you need them.", "Clear", () => {
      state = { ...fresh(), noKeys: state.noKeys };
      news = "";
      renew();
      if (mock) key = new Map();
      save();
      start();
      scrollTo(0, 0);
    }));
    app.querySelector("h1").focus({ preventScroll: true });
    scrollTo(0, 0);
  }

  // The same page in two tabs: the other tab saved something, so this one takes it over, and stays at its own question.
  addEventListener("storage", (e) => {
    if (e.key !== slot && e.key !== null) return;
    const { at } = state;
    state = { ...fresh(), ...recall(slot) };
    if (state.finished) end(state.finished);
    else if (state.started) show(at, true);
    else start();
  });

  // A to F choose an option, and the left and right arrows change the question.
  document.addEventListener("keydown", (e) => {
    if (state.noKeys || e.ctrlKey || e.metaKey || e.altKey || !app.querySelector(".test") || app.querySelector("dialog")) return;
    const pick = get(`pick-${e.key.toUpperCase()}`);
    if (/^[a-f]$/i.test(e.key) && pick && !pick.disabled) { pick.focus({ preventScroll: true }); pick.click(); }
    if (e.key === "ArrowLeft" && state.at > 0) move(state.at - 1);
    if (e.key === "ArrowRight" && state.at < questions.length - 1) move(state.at + 1);
  });

  (async () => {
    renew();
    if (state.finished) return end(state.finished);
    if (!mock) key = await set.key();
    if (state.started && mock && left() <= 0) end(state.started + MOCK_MINUTES * 60000);
    else if (state.started) move(Math.min(state.at, questions.length - 1));
    else { save(); start(); }
  })().catch(fail);
}

function fail(error) {
  const local = location.protocol === "file:";
  app.innerHTML = `<div class="page"><h1>The questions could not be loaded</h1>
    <p>${local ? "A browser can't read the questions when this page is opened as a file. Open it on the bootcamp's website instead." : escape(String(error.message ?? error))}</p>
    <p><a href="${REPO}README.md">The bootcamp on GitHub</a></p></div>`;
}

const { step, mock, answers } = document.body.dataset;
if (step) openStep(step).catch(fail);
else if (mock) openMock(mock, answers).catch(fail);
else openList();
