#!/usr/bin/env python3
"""The practice-questions skill's code half: reads a step's practice questions
(or a mock exam) exactly as written, shows one at a time, checks an answer
against the bootcamp's own key, and scores a set. No AI inside, and nothing
to install beyond Python.

    python3 scripts/practice.py count step-03-first-whole-job
    python3 scripts/practice.py show  step-03-first-whole-job 4
    python3 scripts/practice.py check step-03-first-whole-job 4 --given "B"
    python3 scripts/practice.py score step-03-first-whole-job --answers "1 A, 2 C, 3 B D"

A mock (step 24's Mock A and Mock B, or a Claude-written Mock C on) is sat
timed: 120 minutes, one question at a time, no verdict and no help until the
sitting ends. Its questions can't be shown before mock-begin, and no answer is
checked before mock-finish. The answers go where step 24 asks
(step-24-timed-practice/work/mock/my-answers.md, one line per question):

    python3 scripts/practice.py mock-begin  "mock a"
    python3 scripts/practice.py mock-begin  step-24-timed-practice/work/mock-c
    python3 scripts/practice.py mock-answer step-24-timed-practice/work/mock-c 12 --given "B"
    python3 scripts/practice.py mock-status step-24-timed-practice/work/mock-c
    python3 scripts/practice.py mock-finish step-24-timed-practice/work/mock-c

A SOURCE is a step folder (its README's "## Practice questions" section) or a
Claude-written set holding questions.md and answers.md (step-24-timed-practice/work/mock-c).
"""
import argparse, datetime as dt, difflib, glob, html as htmlmod, json, os, re, sys
from collections import defaultdict

Q_RE = re.compile(r"^\*\*(\d+)\.\*\* ", re.M)
A_RE = re.compile(r"^\*\*(\d+)\. ([A-D](?:, [A-D])*)\.\*\*\s*(.*)$", re.M)

def find_step(n, root="."):
    hits = sorted(glob.glob(os.path.join(root, f"step-{int(n):02d}-*")))
    hits = [h for h in hits if os.path.isdir(h)]
    if not hits: sys.exit(f"There is no step {int(n):02d} in {os.path.abspath(root)}. Run from the root of the bootcamp folder.")
    return hits[0]

def resolve(source):
    """Lets the learner's words stand for a folder: "step 5", "5", "Mock B"."""
    if os.path.exists(source): return source
    s = source.strip().lower()
    m = re.fullmatch(r"(?:step\s*)?0*(\d{1,2})", s)
    if m: return find_step(m.group(1))
    m = re.fullmatch(r"mock\s*([ab])", s)
    if m: return os.path.join(find_step(24), "mock" if m.group(1) == "a" else "mock-b")
    m = re.fullmatch(r"mock\s*([c-z])", s)
    if m: return os.path.join(find_step(24), "work", f"mock-{m.group(1)}")
    return source

def class_steps(n, root="."):
    """The steps a class covers, read from its workspace page (docs/classes/class-NN.md)."""
    n = int(n)
    p = os.path.join(root, "docs", "classes", f"class-{n:02d}.md")
    if not os.path.exists(p): sys.exit(f"There is no class {n}: classes run from 1 to 15. For step 24's mocks, ask for Mock A or Mock B.")
    line = next((l for l in open(p, encoding="utf-8") if l.startswith("**Steps:**")), "")
    return [find_step(x, root) for x in re.findall(r"step-(\d\d)-", line)]

def load(source):
    """Return (questions {n: text}, key {n: (letters, explanation)}, is_mock)."""
    source = resolve(source).rstrip("/")
    qf, af = os.path.join(source, "questions.md"), os.path.join(source, "answers.md")
    if os.path.exists(qf) and os.path.exists(af):
        qtext, atext = open(qf, encoding="utf-8").read(), open(af, encoding="utf-8").read()
        mock = os.path.basename(source).startswith("mock") or "Mock" in qtext.splitlines()[0]
    else:
        rd = os.path.join(source, "README.md")
        if not os.path.exists(rd): sys.exit(f"Can't find {rd} or a questions.md and answers.md in {source}.")
        t = open(rd, encoding="utf-8").read()
        s = t.find("## Practice questions")
        if s < 0: sys.exit(f"{rd} has no Practice questions section.")
        e = t.find("\n## ", s + 5); sec = t[s:e if e > 0 else len(t)]
        k = sec.find("### Answers")
        if k < 0: sys.exit(f"{rd} has no Answers for its practice questions.")
        qtext, atext, mock = sec[:k], sec[k:], False
    qs = {}
    starts = [(int(m.group(1)), m.start()) for m in Q_RE.finditer(qtext)]
    for i, (n, st) in enumerate(starts):
        end = starts[i + 1][1] if i + 1 < len(starts) else len(qtext)
        block = qtext[st:end].strip()
        block = re.split(r"\n(?:###|<details>|---)", block)[0].strip()
        qs[n] = block
    key = {int(m.group(1)): (set(m.group(2).replace(" ", "").split(",")), m.group(3).strip()) for m in A_RE.finditer(atext)}
    if set(qs) != set(key):
        sys.exit(f"Questions and answers don't line up in {source}: questions {sorted(set(qs) - set(key))} have no answer, answers {sorted(set(key) - set(qs))} have no question.")
    return qs, key, mock

def letters(text):
    # Only letters standing alone count, so "C because..." gives C, not A, B and C.
    return {l.upper() for l in re.findall(r"(?<![A-Za-z])[A-Da-d](?![A-Za-z])", text)}

def parse_given(text):
    out = {}
    for n, ls in re.findall(r"(\d+)\s*[.):=-]?\s*((?:[A-Da-d]\s*(?:,|and|&)?\s*)+)", text):
        out[int(n)] = set(re.findall(r"[A-D]", ls.upper()))
    return out

def domain_of(expl):
    m = re.search(r"\*?(Domain \d)", expl)
    if m: return m.group(1)
    m = re.search(r"\*Book lesson: ([^*]+)\*", expl); return m.group(1).strip().rstrip(".") if m else "(no domain)"

def read_of(expl):
    m = re.search(r"Read:\*?\s*((?:\[[^\]]+\]\([^)]+\)[;, ]*(?:and )?)+)", expl); return m.group(1).strip() if m else ""

def need(qs, n):
    if n not in qs: sys.exit(f"There is no question {n}. Questions run from {min(qs)} to {max(qs)}.")

MOCK_MINUTES = 120

def is_bootcamp_mock(source):
    """True for the bootcamp's own Mock A or Mock B folder (not a mock under work/)."""
    parts = os.path.normpath(os.path.abspath(source)).split(os.sep)
    return len(parts) >= 2 and parts[-1] in ("mock", "mock-b") and parts[-2].startswith("step-24-")

def sitting_finished(source):
    path = answers_file(resolve(source).rstrip("/"))
    return os.path.exists(path) and re.search(r"^Finished: ", open(path, encoding="utf-8").read(), re.M) is not None

def answers_file(source):
    source = source.rstrip("/")
    if "/work/" in source + "/" and source.split("/").count("work"): return os.path.join(source, "my-answers.md")
    step, name = os.path.split(source)
    return os.path.join(step, "work", name, "my-answers.md")

def read_sitting(path):
    if not os.path.exists(path): sys.exit(f"No sitting started: {path} doesn't exist. Run mock-begin first.")
    t = open(path, encoding="utf-8").read()
    start = re.search(r"^Started: (\S+)", t, re.M); fin = re.search(r"^Finished: (\S+)", t, re.M)
    ans = {int(n): set(re.findall(r"[A-D]", l)) for n, l in re.findall(r"^(\d+)\. ([A-D](?:, [A-D])*)\s*$", t, re.M)}
    return t, dt.datetime.fromisoformat(start.group(1)) if start else None, fin.group(1) if fin else None, ans

def now():
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0)

def write_sitting(path, start, ans, finished=None):
    lines = [f"# My answers: {os.path.basename(os.path.dirname(path))}", "", "Taken with the practice-questions skill, one question at a time, with no help until the end.", "", f"Started: {start.isoformat()}"]
    if finished: lines.append(f"Finished: {finished}")
    lines += [""] + [f"{n}. {', '.join(sorted(ans[n]))}" for n in sorted(ans)] + [""]
    os.makedirs(os.path.dirname(path), exist_ok=True)
    open(path, "w", encoding="utf-8").write("\n".join(lines))

def score_text(source, key, given):
    right = 0; by = defaultdict(lambda: [0, 0]); missed = []; rows = []
    for n in sorted(key):
        want, expl = key[n]; got = given.get(n); ok = got == want
        right += ok; d = domain_of(expl); by[d][1] += 1; by[d][0] += ok
        rows.append(f"| {n} | {', '.join(sorted(got)) if got else '(none)'} | {'yes' if ok else 'no'} |")
        if not ok: missed.append((n, d, read_of(expl)))
    out = f"# Practice score: {source}\n\n**{right} of {len(key)}** ({round(100 * right / len(key))} percent).\n\n"
    out += "| Question | Your answer | Right? |\n| --- | --- | --- |\n" + "\n".join(rows) + "\n\n"
    out += "| Exam domain (or book lesson) | Right |\n| --- | --- |\n" + "\n".join(f"| {d} | {by[d][0]} of {by[d][1]} |" for d in sorted(by)) + "\n"
    if missed:
        out += "\n**Missed** (go through these one at a time):\n\n" + "\n".join(f"- Question {n} ({d}): {r or 'see its explanation'}" for n, d, r in missed) + "\n"
    return out

# The PCDV-F Connector sample exam's domain counts (CCDV-F 1.1 domains), which both mocks follow.
BLUEPRINT = {"Domain 1": 2, "Domain 2": 16, "Domain 3": 9, "Domain 4": 10, "Domain 5": 2, "Domain 6": 5, "Domain 7": 13, "Domain 8": 13}
GENERATED_MARK = "Claude-written"

def options_of(block):
    return dict(re.findall(r"^- \*\*([A-D])\.\*\* (.*)$", block, re.M))

def stem_of(block):
    return re.sub(r"^\*\*\d+\.\*\* ", "", block.split("\n")[0]).strip().lower()

def bootcamp_root(source):
    d = os.path.abspath(source)
    while d != os.path.dirname(d):
        if glob.glob(os.path.join(d, "step-0[0-9]-*")): return d
        d = os.path.dirname(d)
    return None

def validate(source, as_mock):
    """Checks a Claude-written set before it is used. Returns a list of problems."""
    qs, key, _ = load(source)
    probs = []
    qtext = open(os.path.join(source, "questions.md"), encoding="utf-8").read()
    if GENERATED_MARK not in qtext[:600]: probs.append(f"questions.md must open with a note that the set is {GENERATED_MARK}, with the date, and that its keys aren't checked by an expert")
    if sorted(qs) != list(range(1, len(qs) + 1)): probs.append("questions aren't numbered 1, 2, 3 ... without gaps")
    longest = shortest = 0; spread = defaultdict(int); doms = defaultdict(int)
    for n in sorted(qs):
        b = qs[n]; opts = options_of(b); want, expl = key[n]
        if sorted(opts) != ["A", "B", "C", "D"]: probs.append(f"question {n} needs exactly four options, A to D"); continue
        two = "Choose two" in b; one = "Choose one" in b
        if not (one or two): probs.append(f"question {n} must say *Choose one.* or *Choose two.*")
        if two != (len(want) == 2) or len(want) > 2: probs.append(f"question {n}: the key has {len(want)} letter(s) but the question says {'Choose two' if two else 'Choose one'}")
        for l in want: spread[l] += 1
        lens = {k: len(v) for k, v in opts.items()}
        if len(want) == 1:
            w = next(iter(want))
            longest += lens[w] == max(lens.values()); shortest += lens[w] == min(lens.values())
        if not re.search(r"Domain [1-8]", expl): probs.append(f"answer {n} must name its exam domain (*Domain N, Name (N.N Objective).*)")
        else: doms[domain_of(expl)] += 1
        if "Read:" not in expl: probs.append(f"answer {n} must end with a Read: link to a lesson")
        for l in "ABCD":
            if l not in want and f"({l})" not in expl and f"{l} " not in expl and f"{l}," not in expl: probs.append(f"answer {n} must say why option {l} is wrong"); break
    singles = sum(1 for n in key if len(key[n][0]) == 1)
    if singles >= 8:
        if longest > 0.3 * singles: probs.append(f"the right answer is the longest option in {longest} of {singles} questions: keep it to about a quarter")
        if shortest > 0.35 * singles: probs.append(f"the right answer is the shortest option in {shortest} of {singles} questions")
        for l in "ABCD":
            if spread[l] > 0.4 * len(key): probs.append(f"{l} is right too often ({spread[l]} of {len(key)}): spread the answers across A to D")
            if spread[l] == 0 and len(key) >= 10: probs.append(f"{l} is never right: spread the answers across A to D")
    if as_mock:
        if len(qs) != 70: probs.append(f"a mock has 70 questions, not {len(qs)}")
        for d, c in BLUEPRINT.items():
            if doms[d] != c: probs.append(f"{d} has {doms[d]} questions; the blueprint asks for {c}")
    root = bootcamp_root(source)
    if root:
        known_urls = set()
        old = []
        mine = os.path.abspath(source)
        for f in glob.glob(os.path.join(root, "step-*", "README.md")) + glob.glob(os.path.join(root, "step-*", "mock*", "*.md")) + glob.glob(os.path.join(root, "step-*", "work", "**", "questions.md"), recursive=True):
            if os.path.abspath(f).startswith(mine + os.sep): continue
            t = open(f, encoding="utf-8").read(); known_urls |= set(re.findall(r"https://agentfactory\.panaversity\.org/[^)\s#]*", t))
            old += [stem_of(m.group(0)) for m in re.finditer(r"^\*\*\d+\.\*\* .*$", t, re.M)]
        for n, (_, expl) in key.items():
            if not re.search(r"Read:.*https://agentfactory\.panaversity\.org/", expl): probs.append(f"answer {n} must link the book lesson it was written from (Read: [lesson](https://agentfactory.panaversity.org/...))")
            for u in re.findall(r"https://agentfactory\.panaversity\.org/[^)\s#]*", expl):
                if u not in known_urls: probs.append(f"answer {n} links {u}, which no step links: use a lesson link from the step's README"); break
        for n in sorted(qs):
            st = stem_of(qs[n])
            close = difflib.get_close_matches(st, old, n=1, cutoff=0.8)
            if close: probs.append(f"question {n} is too close to an existing bootcamp question: \"{close[0][:80]}\"")
    return probs

BOOK = "https://agentfactory.panaversity.org/"

def learn_first_links(step):
    t = open(os.path.join(step, "README.md"), encoding="utf-8").read()
    s = t.find("## Learn first")
    if s < 0: sys.exit(f"{step}/README.md has no Learn first section.")
    e = t.find("\n## ", s + 5); sec = t[s:e if e > 0 else len(t)]
    out = []
    for u in re.findall(r"\((https://agentfactory\.panaversity\.org/[^)#\s]+)", sec):
        if not u.endswith("/"): u += "/"
        # The chapter's own Check yourself round is graded and done in the book, unaided: leave it out.
        if u.rstrip("/").endswith("/check-yourself"): continue
        if u not in out: out.append(u)
    return out

def page_quiz(html):
    """The book page carries its Check yourself quiz as data: title, questions, options, answer, explanation, rationales."""
    text = html
    for s in re.findall(r'self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)', html):
        try: text += json.loads(s)
        except ValueError: pass
    title = re.search(r"<title>([^<|]+)", html)
    qs = []; path = None
    for m in re.finditer(r'"quiz":\s*\{', text):
        try: quiz, _ = json.JSONDecoder().raw_decode(text, m.end() - 1)
        except ValueError: continue
        path = path or quiz.get("path")
        for q in quiz.get("questions") or []:
            if isinstance(q, dict) and q.get("question") and len(q.get("options") or []) == 4 and isinstance(q.get("answer"), int):
                if q["question"] not in [x["question"] for x in qs]: qs.append(q)
    return (htmlmod.unescape(title.group(1).strip()) if title else ""), qs, path

def cmd_book(step, html_files):
    pages = []
    if html_files:
        for h in html_files: pages.append((None, open(h, encoding="utf-8", errors="replace").read()))
    else:
        import urllib.request
        for u in learn_first_links(step):
            try:
                req = urllib.request.Request(u, headers={"User-Agent": "practice-questions-skill"})
                pages.append((u, urllib.request.urlopen(req, timeout=30).read().decode("utf-8", "replace")))
            except Exception as e:
                print(f"Couldn't open {u} ({e}).")
    if not pages: sys.exit("No book pages were read. Save each Learn first lesson from the browser (Save Page As, web page HTML) and pass the files with --html.")
    qlines, alines, n, used = [], [], 0, []
    L = "ABCD"
    for url, html in pages:
        title, qs, path = page_quiz(html)
        if url is None:
            url = BOOK + path[:-len(".quiz.yaml")] + "/" if path and path.endswith(".quiz.yaml") else BOOK
        if not qs: print(f"No Check yourself questions found on {url}."); continue
        used.append(f"- [{title or url}]({url}): {len(qs)} questions")
        for q in qs:
            n += 1; right = L[q["answer"]]
            qlines.append(f"**{n}.** {q['question']} *Choose one.*\n\n" + "\n".join(f"- **{L[i]}.** {o}" for i, o in enumerate(q["options"])) + "\n")
            why = [f"({L[i]}) {r}" for i, r in enumerate(q.get("rationales") or []) if i != q["answer"] and r]
            alines.append(f"**{n}. {right}.** {q.get('explanation', '')} {' '.join(why)} *Book lesson: {title or 'this lesson'}.* Read: [{title or 'the lesson'}]({url})\n")
    if not n: sys.exit("The pages had no Check yourself questions.")
    out = os.path.join(step, "work", "book-questions"); os.makedirs(out, exist_ok=True)
    head = f"# Book questions: {os.path.basename(step.rstrip('/'))}\n\n> 📖 The *Check yourself* questions from the book lessons this step's Learn first section names, copied by code on {now().date()} (UTC), with the book's own answers.\n\n"
    open(os.path.join(out, "questions.md"), "w", encoding="utf-8").write(head + "\n".join(qlines))
    open(os.path.join(out, "answers.md"), "w", encoding="utf-8").write("# Answers\n\n" + "\n".join(alines))
    print(f"Saved {n} book questions in {out}:\n" + "\n".join(used))

def cmd_reach():
    """Can this computer's code reach the book? The skill reads the book only from its website."""
    import urllib.request
    try:
        req = urllib.request.Request(BOOK, headers={"User-Agent": "practice-questions-skill"})
        code = urllib.request.urlopen(req, timeout=20).status
        print(f"The book is reachable at {BOOK} (HTTP {code})."); return True
    except Exception as e:
        print(f"Can't reach {BOOK} from here ({e}).\nIn Claude: Settings > Capabilities > Code execution and file creation: turn on network access and add agentfactory.panaversity.org to the allowed domains (or allow all domains). Then start a new chat. Until then, save each lesson page from the browser and attach it.")
        return False

def selftest():
    """Builds a tiny bootcamp in a temporary folder and runs every command on it. No AI, no network."""
    import subprocess, tempfile
    me = os.path.abspath(__file__); results = []
    def run(*args):
        r = subprocess.run([sys.executable, "-I", me, *args], cwd=root, capture_output=True, text=True)
        return r.returncode, r.stdout + r.stderr
    def case(name, ok): results.append((name, bool(ok)))
    root = tempfile.mkdtemp(prefix="pq-selftest-")
    url = BOOK + "x/lesson-one/"
    opts = lambda r, w: "\n".join(f"- **{l}.** {'Right option text here' if l == r else 'Wrong option text, plausible'}" for l in "ABCD")
    qs = "".join(f"**{n}.** Scenario {n}: what should she do? *Choose {'two' if n == 4 else 'one'}.*\n\n{opts('ABCD'[n % 4], 0)}\n\n" for n in range(1, 6))
    ans = "".join(f"**{n}. {'A, C' if n == 4 else 'ABCD'[n % 4]}.** Because. (A) no. (B) no. (C) no. (D) no. *Domain {1 + n % 2}: Test.* Read: [Lesson one]({url})\n\n" for n in range(1, 6))
    step = os.path.join(root, "step-01-test"); os.makedirs(step)
    open(os.path.join(step, "README.md"), "w").write(f"# Step 01\n\n## Learn first\n\n- [Lesson one]({url})\n\n## Practice questions\n\n{qs}### Answers\n\n<details>\n\n{ans}</details>\n\n## Submission checklist\n")
    mock = os.path.join(root, "step-24-timed-practice", "work", "mock-c"); os.makedirs(mock)
    os.makedirs(os.path.join(root, "step-24-timed-practice", "mock"))
    for f in ("questions.md", "answers.md"): open(os.path.join(root, "step-24-timed-practice", "mock", f), "w").write("# Mock A\n\n" + (qs if f == "questions.md" else ans))
    open(os.path.join(mock, "questions.md"), "w").write("# Generated Mock C\n\n" + qs)
    open(os.path.join(mock, "answers.md"), "w").write("# Answers\n\n" + ans)
    try:
        os.makedirs(os.path.join(root, "docs", "classes"))
        open(os.path.join(root, "docs", "classes", "class-01.md"), "w").write("# Class 1\n\n**Steps:** [Step 01](../../step-01-test/README.md) · 3 hours\n")
        c, o = run("which", "class", "1"); case("which turns 'class 1' into its steps", "step-01-test: 5 questions" in o)
        c, o = run("count", "step 1"); case("'step 1' finds the step folder", "5 questions" in o)
        c, o = run("count", "step-01-test"); case("count finds 5 questions and the choose-two", "5 questions" in o and "Choose-two questions: 4" in o)
        c, o = run("show", "step-01-test", "2"); case("show prints the question without its answer", "Scenario 2" in o and "Because" not in o)
        c, o = run("check", "step-01-test", "2", "--given", "C"); case("check: right answer", "RIGHT. The answer is C" in o and "NOT" not in o)
        c, o = run("check", "step-01-test", "2", "--given", "A"); case("check: wrong answer", "NOT RIGHT" in o)
        c, o = run("check", "step-01-test", "2", "--given", "C because it is safer"); case("check reads only standalone letters", "you answered C." in o)
        c, o = run("check", "step-01-test", "2", "--given", "A, B"); case("check refuses two letters for choose one", c != 0 and "choose one" in o)
        c, o = run("check", "step-01-test", "4", "--given", "A"); case("check refuses one letter for choose two", c != 0 and "two answers" in o)
        c, o = run("check", "step-01-test", "4", "--given", "A and C"); case("check: choose two right", "RIGHT" in o and "NOT" not in o)
        c, o = run("check", "step-01-test", "9", "--given", "A"); case("check refuses a question that doesn't exist", c != 0)
        c, o = run("score", "step-01-test", "--answers", "1 B, 2 C, 3 A, 4 A C, 5 A"); case("score counts 3 of 5", "**3 of 5**" in o and "Domain 2" in o)
        c, o = run("show", "mock a", "1"); case("Mock A's questions aren't shown before the sitting starts", c != 0 and "mock-begin" in o and "Scenario" not in o)
        c, o = run("check", "mock a", "1", "--given", "B"); case("no Mock A answer is checked before the sitting ends", c != 0 and "Because" not in o)
        c, o = run("mock-begin", "mock a"); case("mock-begin starts Mock A where step 24 asks", c == 0 and os.path.exists(os.path.join(root, "step-24-timed-practice/work/mock/my-answers.md")))
        c, o = run("show", "mock a", "1"); case("during the sitting a question is shown, without its answer", "Scenario 1" in o and "Because" not in o)
        c, o = run("check", "mock a", "1", "--given", "B"); case("still no verdict during the sitting", c != 0 and "RIGHT" not in o)
        run("mock-answer", "mock a", "1", "--given", "B")
        t = open(os.path.join(root, "step-24-timed-practice/work/mock/my-answers.md")).read(); case("answers use step 24's line format (12. B)", re.search(r"^1\. B$", t, re.M))
        c, o = run("mock-finish", "mock a"); case("mock-finish scores Mock A", "1 of 5" in o)
        c, o = run("check", "mock a", "2", "--given", "C"); case("after the sitting, a missed question can be explained", "The answer is C" in o)
        c, o = run("mock-begin", "mock c"); case("mock-begin starts a sitting of a generated mock", c == 0 and os.path.exists(os.path.join(root, "step-24-timed-practice/work/mock-c/my-answers.md")))
        c, o = run("mock-begin", "mock c"); case("a second mock-begin is refused", c != 0)
        c, o = run("mock-answer", "mock c", "1", "--given", "B"); case("mock-answer records with no verdict", "Recorded 1" in o and "RIGHT" not in o)
        c, o = run("mock-finish", "mock c"); case("mock-finish scores the sitting", "1 of 5" in o)
        c, o = run("mock-answer", "mock c", "2", "--given", "C"); case("an answer after finishing is refused", c != 0)
        p = os.path.join(root, "step-24-timed-practice/work/mock-c/my-answers.md"); os.remove(p)
        run("mock-begin", "mock c")
        t = open(p).read(); open(p, "w").write(re.sub(r"Started: \S+", "Started: 2000-01-01T00:00:00+00:00", t))
        c, o = run("mock-answer", "mock c", "1", "--given", "B"); case("an answer after 120 minutes is refused", c != 0 and "Time is up" in o)
        quiz = {"quiz": {"path": "x/lesson-one.quiz.yaml", "questions": [{"question": "Which is safest?", "options": ["One", "Two", "Three", "Four"], "answer": 2, "explanation": "Three is safest.", "rationales": ["One is risky.", "Two is risky.", None, "Four is risky."]}]}}
        page = "<html><title>Lesson one | Book</title><script>self.__next_f.push([1," + json.dumps(json.dumps(quiz)) + "])</script></html>"
        open(os.path.join(root, "page.html"), "w").write(page)
        c, o = run("book", "step-01-test", "--html", "page.html"); case("book copies a lesson's quiz from a saved page", "Saved 1 book questions" in o)
        c, o = run("check", "step-01-test/work/book-questions", "1", "--given", "C"); case("book questions keep the book's answer", "RIGHT. The answer is C" in o and "Lesson one" in o)
        ext = os.path.join(step, "work", "extra", "set-1"); os.makedirs(ext)
        open(os.path.join(ext, "questions.md"), "w").write("# Extra\n\n> 🤖 Claude-written on today.\n\n" + qs.replace("Scenario", "A different case about a clinic"))
        open(os.path.join(ext, "answers.md"), "w").write("# Answers\n\n" + ans.replace(f"Read: [Lesson one]({url})", "Read: none"))
        c, o = run("validate", "step-01-test/work/extra/set-1"); case("validate refuses answers with no book lesson link", c != 0 and "must link the book lesson" in o)
    finally:
        import shutil; shutil.rmtree(root, ignore_errors=True)
    print("# practice-questions self-test\n\n| Test | Result |\n| --- | --- |")
    for name, ok in results: print(f"| {name} | {'passed' if ok else 'FAILED'} |")
    bad = sum(1 for _, ok in results if not ok)
    print(f"\n{len(results) - bad} of {len(results)} tests passed." + (" Don't trust the code half until this is fixed." if bad else ""))
    sys.exit(1 if bad else 0)

def main():
    ap = argparse.ArgumentParser(description="practice-questions: show, check and score, no AI.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("count"); p.add_argument("source")
    p = sub.add_parser("show"); p.add_argument("source"); p.add_argument("n", type=int)
    p = sub.add_parser("check"); p.add_argument("source"); p.add_argument("n", type=int); p.add_argument("--given", required=True)
    p = sub.add_parser("score"); p.add_argument("source"); p.add_argument("--answers", required=True)
    sub.add_parser("selftest"); sub.add_parser("reach")
    p = sub.add_parser("which"); p.add_argument("words", nargs="+", help='"class 4", "step 5", "5" or "Mock A"')
    p = sub.add_parser("book"); p.add_argument("source"); p.add_argument("--html", nargs="*", help="saved book pages, if the script can't reach the book")
    p = sub.add_parser("validate"); p.add_argument("source"); p.add_argument("--mock", action="store_true", help="also check 70 questions in the blueprint's domain counts")
    for c in ("mock-begin", "mock-status", "mock-finish"):
        p = sub.add_parser(c); p.add_argument("source")
    p = sub.add_parser("mock-answer"); p.add_argument("source"); p.add_argument("n", type=int); p.add_argument("--given", required=True)
    a = ap.parse_args()
    if a.cmd == "selftest": selftest()
    if a.cmd == "which":
        w = " ".join(a.words).strip().lower()
        m = re.fullmatch(r"class\s*0*(\d{1,2})", w)
        folders = class_steps(m.group(1)) if m else [resolve(w)]
        rows = []
        for f in folders:
            if not os.path.exists(f): sys.exit(f"I can't tell which step or class '{w}' means. Say, for example, 'step 5' or 'class 4'.")
            try:
                qs, key, mock = load(f); rows.append(f"- {f}: {len(qs)} questions{' (a mock: sit it timed)' if mock else ''}")
            except SystemExit: rows.append(f"- {f}: no practice questions")
        print(f"{w}: " + ("one folder" if len(rows) == 1 else f"{len(rows)} folders, in this order") + "\n" + "\n".join(rows)); return
    if a.cmd == "reach": sys.exit(0 if cmd_reach() else 1)
    if a.cmd == "book":
        cmd_book(resolve(a.source), a.html); return
    if a.cmd == "validate":
        probs = validate(a.source, a.mock)
        if probs:
            print(f"NOT READY: {len(probs)} problem(s) in {a.source}. Fix each one, then validate again before showing any question.\n")
            print("\n".join(f"- {x}" for x in probs)); sys.exit(1)
        print(f"READY: {a.source} passed every check."); return
    a.source = resolve(a.source)
    qs, key, mock = load(a.source)
    if a.cmd == "count":
        multi = [n for n, (l, _) in key.items() if len(l) > 1]
        print(f"{len(qs)} questions in {a.source}{' (a mock exam: score a full timed sitting first)' if mock else ''}, numbered {min(qs)} to {max(qs)}. Choose-two questions: {', '.join(map(str, multi)) or 'none'}.")
    elif a.cmd in ("show", "check", "score") and mock and a.cmd != "show" and not sitting_finished(a.source):
        sys.exit("This is a mock: no answer is checked until the timed sitting is finished. Record answers with mock-answer, then run mock-finish.")
    elif a.cmd == "show" and mock and not os.path.exists(answers_file(resolve(a.source).rstrip("/"))):
        sys.exit("This is a mock: its questions are shown only during a timed sitting. Run mock-begin first, when the learner is ready for 120 minutes.")
    elif a.cmd == "show":
        need(qs, a.n)
        print(f"Question {a.n} of {len(qs)}\n\n{qs[a.n]}")
    elif a.cmd == "check":
        need(qs, a.n)
        want, expl = key[a.n]; got = letters(a.given)
        if len(got) != len(want) and len(want) == 2: sys.exit(f"Question {a.n} asks for two answers; you gave {len(got)}. Ask the learner for exactly two letters.")
        if len(got) > 1 and len(want) == 1: sys.exit(f"Question {a.n} asks for one answer; you gave {', '.join(sorted(got))}. Ask the learner to choose one.")
        if not got: sys.exit("No answer letter (A to D) found in --given.")
        verdict = "RIGHT" if got == want else ("PARTLY RIGHT (a choose-two question needs both letters, and only those)" if got & want else "NOT RIGHT")
        print(f"Question {a.n}: you answered {', '.join(sorted(got))}. {verdict}. The answer is {', '.join(sorted(want))}.\n\nThe key's explanation, word for word:\n\n{expl}")
    elif a.cmd == "score":
        print(score_text(a.source, key, parse_given(a.answers)))
    elif a.cmd.startswith("mock-"):
        if not mock: sys.exit("mock commands are for a mock: Mock A, Mock B or a Claude-written mock such as step-24-timed-practice/work/mock-c.")
        path = answers_file(resolve(a.source).rstrip("/"))
        if a.cmd == "mock-begin":
            if os.path.exists(path): sys.exit(f"{path} already exists: a sitting was started. Use mock-status to carry on; a mock is sat once.")
            write_sitting(path, now(), {})
            print(f"Sitting started at {now().isoformat()} (UTC). {len(qs)} questions, {MOCK_MINUTES} minutes. Answers go in {path}.")
            return
        t, start, fin, ans = read_sitting(path)
        used = int((now() - start).total_seconds() // 60)
        if a.cmd == "mock-answer":
            if fin: sys.exit("This sitting is finished; answers can't change.")
            need(qs, a.n); got = letters(a.given)
            if not got: sys.exit("No answer letter (A to D) found in --given.")
            if used >= MOCK_MINUTES: sys.exit(f"Time is up ({used} of {MOCK_MINUTES} minutes): this answer isn't recorded. Run mock-finish.")
            ans[a.n] = got; write_sitting(path, start, ans)
            left = [n for n in sorted(qs) if n not in ans]
            print(f"Recorded {a.n}. {len(ans)} of {len(qs)} answered; {used} of {MOCK_MINUTES} minutes used. Next unanswered: {left[0] if left else 'none'}.")
        elif a.cmd == "mock-status":
            left = [n for n in sorted(qs) if n not in ans]
            print(f"{len(ans)} of {len(qs)} answered; {used} of {MOCK_MINUTES} minutes used{' (time is up)' if used >= MOCK_MINUTES else ''}. {'Finished.' if fin else ''} Unanswered: {', '.join(map(str, left)) or 'none'}.")
        elif a.cmd == "mock-finish":
            if not fin: write_sitting(path, start, ans, f"{now().isoformat()} ({used} minutes)")
            print(f"Finished after {used} minutes{' (over the time)' if used > MOCK_MINUTES else ''}. Answers saved in {path}.\n")
            print(score_text(a.source, key, ans))

if __name__ == "__main__":
    main()
