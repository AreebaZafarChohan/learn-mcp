#!/usr/bin/env python3
"""The work-checker skill's code half for Build and Sell MCP Apps: a fixed,
rule-based check of one step folder of a learner's fork.

There is no AI inside it, so the same folder always gives the same report.
It never changes a file except the report you ask it to save with --save.
Python standard library only. It runs git and, with --run, npm, when they
are installed.

Run it from the root of the learner's fork, for example:

    python3 scripts/check.py stepcheck step-07-multi-tenancy --run --save step-07-multi-tenancy/step-check.md

(Use the path to this file wherever the skill is installed.)

Commands (see references/commands.md for each one in full):

    stepcheck  before you commit a step: files, NOTES.md, secrets, git hygiene,
               the bootcamp's stack and tenancy rules, and (with --run) the
               typecheck, the tests and the architecture check, and (with --live)
               whether the deployed /mcp URL answers, and refuses callers who
               haven't signed in from step 4
    secrets    look for keys, tokens, passwords and connection strings in a folder
    rules      only the stack and tenancy rules, for one step folder
    selftest   build a tiny fork with planted mistakes and show each is caught
"""
import argparse, glob, hashlib, json, os, re, shutil, subprocess, sys, tempfile

TOOL = "the work-checker skill (scripts/check.py)"
MILESTONE_STEPS = {4, 8, 10, 15, 18, 21}   # steps that end a milestone and need a defence video
EXAM_STEPS = {22, 23, 24}                   # exam preparation: no server, no screenshots
SKIP_DIRS = {"node_modules", ".git", ".wrangler", ".cloudflare", "dist", ".vite", "coverage", ".turbo"}
TEXT_EXT = {".ts", ".tsx", ".js", ".mjs", ".cjs", ".json", ".jsonc", ".toml", ".md", ".sql", ".yaml", ".yml", ".env", ".txt", ".sh", ".html", ".css"}

# ---------- the report ----------

class Report:
    def __init__(self, title, read):
        self.title, self.read, self.lines, self.flags = title, read, [], []
    def add(self, line=""): self.lines.append(line)
    def flag(self, text): self.flags.append(text)
    def text(self):
        out = [f"# Checker report: {self.title}", "",
               f"Made by {TOOL}. No AI: the same files always give the same report. Saved unedited; to change it, run the check again.", "",
               "**Read:** " + "; ".join(self.read), ""]
        out += [f"## Exceptions to look into ({len(self.flags)})", ""]
        out += [f"- [ ] {f}" for f in self.flags] if self.flags else ["None found. That means these rules hold, not that the step is right: the review and your own checks still decide."]
        out += ["", "## What the code checked", ""] + self.lines + [""]
        body = "\n".join(out)
        return body + "\n" + SEAL + seal(body) + "\n"

SEAL = "Seal (lets `stepcheck` confirm this report is unedited): "
def seal(body):
    return hashlib.sha256(body.strip().encode("utf-8")).hexdigest()[:16]

def sealed_ok(text):
    """True if a saved report still matches its seal, None if it has no seal."""
    i = text.rfind(SEAL)
    if i < 0: return None
    return text[i + len(SEAL):i + len(SEAL) + 16] == seal(text[:i])

def finish(rep, save):
    t = rep.text()
    print(t)
    if save:
        os.makedirs(os.path.dirname(save) or ".", exist_ok=True)
        open(save, "w", encoding="utf-8").write(t)
        print(f"\nSaved to {save}")

# ---------- helpers ----------

def step_number(step):
    m = re.search(r"step-(\d\d)-", os.path.basename(step.rstrip("/")) + "-")
    if not m: sys.exit(f"{step} isn't a step folder (step-NN-name). Run from the root of your fork.")
    return int(m.group(1))

def resolve(step):
    """Lets "step 7" or "7" stand for the step folder."""
    if os.path.isdir(step): return step.rstrip("/")
    m = re.fullmatch(r"(?:step\s*)?0*(\d{1,2})", step.strip().lower())
    if m:
        hits = [h for h in sorted(glob.glob(f"step-{int(m.group(1)):02d}-*")) if os.path.isdir(h)]
        if hits: return hits[0]
    sys.exit(f"Can't find the step folder for '{step}'. Run from the root of your fork, for example: stepcheck step-07-multi-tenancy")

def git(*args):
    try:
        r = subprocess.run(["git", *args], capture_output=True, text=True, timeout=60)
        return r.returncode, r.stdout
    except (OSError, subprocess.TimeoutExpired):
        return 1, ""

def walk(folder):
    """Every file under folder, skipping installed and built folders."""
    for root, dirs, files in os.walk(folder):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for f in sorted(files):
            yield os.path.join(root, f)

def read(p):
    try: return open(p, encoding="utf-8", errors="replace").read()
    except OSError: return ""

def source_files(step):
    """The Worker's own code: src/ if the step has one (scripts/ run on the learner's machine, with the owner's connection string, and are allowed the driver)."""
    base = os.path.join(step, "src") if os.path.isdir(os.path.join(step, "src")) else step
    return [p for p in walk(base) if os.path.splitext(p)[1] in (".ts", ".tsx", ".js", ".mjs") and "/test" not in p.replace(step, "") and ".test." not in p and ".spec." not in p]

def test_files(step):
    return [p for p in walk(step) if re.search(r"(\.test\.|\.spec\.|/tests?/)", p) and os.path.splitext(p)[1] in (".ts", ".tsx", ".js", ".mjs")]

def strip_comments(t):
    """Blank out // and /* */ comments, keeping line numbers, so a comment that names McpAgent isn't a use of it."""
    t = re.sub(r"/\*.*?\*/", lambda m: re.sub(r"[^\n]", " ", m.group(0)), t, flags=re.S)
    return re.sub(r"(?m)(^|[^:'\"])//[^\n]*", r"\1", t)

def ln(text, i):
    return text.count("\n", 0, i) + 1

# ---------- secrets ----------

SECRET_PATTERNS = [
    ("an Anthropic API key", r"sk-ant-[A-Za-z0-9_\-]{20,}"),
    ("an OpenAI API key", r"sk-(?:proj-)?[A-Za-z0-9]{32,}"),
    ("a Stripe secret key", r"\b(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}"),
    ("a Stripe webhook secret", r"\bwhsec_[A-Za-z0-9]{16,}"),
    ("a Postgres connection string with a password", r"postgres(?:ql)?://[^\s:/@'\"]+:[^\s@'\"]{6,}@[^\s'\"]+"),
    ("a GitHub token", r"\bgh[pousr]_[A-Za-z0-9]{30,}"),
    ("a private key", r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
    ("a Cloudflare API token", r"(?i)cloudflare_api_token\s*[=:]\s*['\"]?[A-Za-z0-9_\-]{30,}"),
    ("a secret assigned in code or config", r"(?i)\b(?:BETTER_AUTH_SECRET|STRIPE_SECRET_KEY|STRIPE_WEBHOOK_SECRET|ANTHROPIC_API_KEY|CONFIRM_SECRET|HMAC_SECRET|[A-Z_]*SIGNING_KEY)\s*[=:]\s*['\"]?(?!\$\{|<|your|change|placeholder|xxx|\.\.\.|replace|example|test-only|dummy)[A-Za-z0-9+/=_\-]{16,}"),
]

def find_secrets(folder, only=None):
    """Returns [(path, line, what)]. Placeholders in .example files are fine; their real values are not."""
    hits = []
    files = only if only is not None else list(walk(folder))
    for p in files:
        if os.path.splitext(p)[1] not in TEXT_EXT and not os.path.basename(p).startswith(".dev.vars") and not os.path.basename(p).startswith(".env"): continue
        t = read(p)
        for what, pat in SECRET_PATTERNS:
            for m in re.finditer(pat, t):
                s = m.group(0)
                if re.search(r"(?i)(example|placeholder|your[-_]|xxxx|yyyy|\.\.\.|<[^>]+>|changeme|localhost:5432/|:password@|:pass@|:\*+@|postgres:postgres@|\$\{)", s): continue
                hits.append((p, ln(t, m.start()), what))
    return hits

def cmd_secrets(a):
    folder = a.folder.rstrip("/")
    rep = Report(f"secrets in {folder}", [f"every text file in `{folder}` except installed and built folders"])
    hits = find_secrets(folder)
    if not hits: rep.add("No key, token, password or connection string pattern found.")
    else:
        rep.add("| File | Line | Looks like |"); rep.add("| --- | --- | --- |")
        for p, n, what in hits:
            rep.add(f"| `{p}` | {n} | {what} |")
            rep.flag(f"`{p}` line {n} looks like {what}: if it is real and was ever committed, rotate it, then remove it")
    finish(rep, a.save)

# ---------- the bootcamp's rules ----------

def rules_findings(step, n):
    """The stack and tenancy rules every step from 1 to 21 keeps (AGENTS.md, Tech stack and Multi-tenancy). Returns [(ok, label, detail)]."""
    out = []
    pkg_p = os.path.join(step, "package.json")
    pkg = {}
    if os.path.exists(pkg_p):
        try: pkg = json.loads(read(pkg_p))
        except ValueError: out.append((False, "package.json is valid JSON", "it doesn't parse"))
    deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
    scripts = pkg.get("scripts", {})
    cfg_p = os.path.join(step, "cloudflare.config.ts")
    cfg = read(cfg_p)
    srcs = source_files(step)
    alltext = {p: strip_comments(read(p)) for p in srcs}

    out.append((not os.path.exists(os.path.join(step, "wrangler.jsonc")) and not os.path.exists(os.path.join(step, "wrangler.toml")) and not os.path.exists(os.path.join(step, "wrangler.json")),
                "No wrangler config: the step is configured in cloudflare.config.ts", "a wrangler.jsonc, wrangler.json or wrangler.toml is still in the step (Copying a step: convert with cf migrate)"))
    out.append(("wrangler" not in deps, "No wrangler dependency", "wrangler is still in package.json"))
    m = re.search(r"compatibilityDate\s*:\s*['\"](\d{4}-\d{2}-\d{2})['\"]", cfg)
    out.append((bool(m), "compatibilityDate is set in cloudflare.config.ts", "no compatibilityDate found"))
    out.append(("nodejs_compat" not in cfg, "No nodejs_compat flag (on by default from 2026-08-04)", "cloudflare.config.ts still sets nodejs_compat"))
    want = f"learn-mcp-step-{n:02d}"
    out.append((want in cfg or n == 21, f"The Worker is named {want}" if n != 21 else "Worker name (the capstone may use its own)", f"`{want}` isn't in cloudflare.config.ts: a name copied from an earlier step deploys over it"))
    old = [k for k in (f"learn-mcp-step-{k:02d}" for k in range(1, 22)) if k != want and re.search(re.escape(k) + r"(?!\d)", cfg + read(os.path.join(step, "package.json")))]
    out.append((not old, "No earlier step's name left in the config", f"still names {', '.join(old)}: rename everything to {want} (Copying a step)"))
    out.append(("@modelcontextprotocol/sdk" not in deps, "MCP SDK v2 (@modelcontextprotocol/server), not v1", "@modelcontextprotocol/sdk (v1) is a dependency"))
    mcpagent = [p for p, t in alltext.items() if re.search(r"\bMcpAgent\b", t)]
    out.append((not mcpagent, "No deprecated McpAgent class", "McpAgent appears in " + ", ".join(f"`{p}`" for p in mcpagent[:3])))
    handler = any("createMcpHandler" in t for t in alltext.values())
    out.append((handler, "The server uses createMcpHandler", "createMcpHandler isn't used in the source"))
    zv = deps.get("zod", "")
    out.append((bool(re.search(r"\b4\.", zv)) or zv.startswith(("^4", "~4", "4")), "Zod 4 is a dependency", f"zod is {zv or 'missing'} in package.json"))
    sdkv1_shape = [p for p, t in alltext.items() if re.search(r"inputSchema\s*:\s*\{\s*\w+\s*:\s*z\.", t)]
    out.append((not sdkv1_shape, "Input schemas are wrapped in z.object(...)", "a bare shape (inputSchema: { name: z... }) in " + ", ".join(f"`{p}`" for p in sdkv1_shape[:3])))
    for s in ("dev", "deploy", "typecheck") + (("test",) if n >= 7 else ()) + (("build:widgets",) if n >= 9 else ()):
        out.append((s in scripts, f"package.json has a `{s}` script", f"no `{s}` script in package.json"))
    if "deploy" in scripts:
        out.append(("wrangler" not in scripts["deploy"], "The deploy script uses cf, not wrangler", f"deploy runs: {scripts['deploy']}"))
    # state in memory: a module-level Map/array that a handler writes to
    mem = []
    for p, t in alltext.items():
        for m in re.finditer(r"^(?:export\s+)?(?:const|let)\s+(\w+)\s*(?::[^=]+)?=\s*(?:new\s+(?:Map|Set)\s*[<(]|\[\s*\])", t, re.M):
            name = m.group(1)
            if re.search(rf"\b{name}\.(?:set|push|add)\(", t): mem.append(f"`{p}` line {ln(t, m.start())} (`{name}`)")
    out.append((not mem, "No data kept in the Worker's memory between requests", "a module-level collection is written to: " + "; ".join(mem[:3]) + " (check it is a constant, not data)"))
    if n >= 4:
        # tenancy: no tool takes a company or user ID as input
        bad = []
        for p, t in alltext.items():
            for m in re.finditer(r"(?:inputSchema\s*:|z\.object\s*\()\s*\{([^{}]{0,1500})\}", t):
                for f in re.findall(r"\b(org_?[iI]d|orgId|companyId|company_id|tenantId|tenant_id|organizationId|userId|user_id|ownerId)\s*:", m.group(1)):
                    bad.append(f"`{p}` line {ln(t, m.start())} (`{f}`)")
        out.append((not bad, "No tool input takes a company or user ID", "a schema has an ID field that may let the caller choose the company or user: " + "; ".join(sorted(set(bad))[:4]) + " (fine only if it isn't a tool's input)"))
    if n >= 6:
        joined = "\n".join(re.sub(r"--[^\n]*", "", read(p)) for p in walk(step) if p.endswith(".sql"))
        out.append(("FORCE ROW LEVEL SECURITY" in joined.upper(), "Migrations force row-level security", "no FORCE ROW LEVEL SECURITY in the step's .sql files"))
        out.append(("BYPASSRLS" not in re.sub(r"NOBYPASSRLS", "", joined.upper()), "No role is given BYPASSRLS", "a migration grants BYPASSRLS"))
        setcfg = [p for p, t in alltext.items() if "set_config" in t]
        out.append((bool(setcfg), "The company is set per transaction with set_config", "set_config isn't used in the source"))
    if n >= 7:
        db = [p for p, t in alltext.items() if re.search(r"""from\s+['"](?:postgres|pg|@neondatabase/serverless)['"]""", t)]
        out.append((len(db) <= 2, "Only a small tenant/data module imports the database driver", f"{len(db)} files import the driver: " + ", ".join(f"`{p}`" for p in db[:5])))
        cross = [p for p in test_files(step) if re.search(r"(?i)(cross[-_ ]?tenant|tenant[-_ ]?isolation|other company|another company|isolation)", read(p) + p)]
        out.append((bool(cross), "A cross-tenant test suite is in the step", "no test file mentions cross-tenant or isolation"))
    if n >= 17:
        out.append((os.path.exists(os.path.join(step, "ARCHITECTURE.md")), "ARCHITECTURE.md is in the step", "ARCHITECTURE.md is missing"))
        out.append((os.path.exists(os.path.join(step, "scripts", "check-architecture.sh")), "scripts/check-architecture.sh is in the step", "scripts/check-architecture.sh is missing"))
    return out

# ---------- files and NOTES.md ----------

def required_files(step, n):
    """The files the step's submission checklist (and the bootcamp's rules) ask for."""
    if n == 0: return ["NOTES.md"]
    if n in EXAM_STEPS:
        t = read(os.path.join(step, "README.md"))
        s = t.find("## Submission checklist"); e = t.find("\n## ", s + 5)
        out = ["NOTES.md"]
        for p in re.findall(r"`((?:work|scorer)/[^`<>*]+)`", t[s:e]):
            if p not in out: out.append(p)
        return out
    out = ["package.json", "cloudflare.config.ts", "tsconfig.json", "NOTES.md", "claude.png", "chatgpt.png"]
    if n >= 5: out.append(".dev.vars.example")
    t = read(os.path.join(step, "README.md"))
    s = t.find("## Submission checklist"); e = t.find("\n## ", s + 5)
    for p in re.findall(r"\b([A-Z][A-Z_]+\.md)\b", t[s:e]):
        if p not in ("NOTES.md", "README.md", "SUBMITTING.md") and p not in out: out.append(p)
    for p in re.findall(r"`((?:evals|scripts|migrations)/[^`<>*\s]+)`", t[s:e]):
        if p not in out: out.append(p)
    return out

URL_RE = re.compile(r"https://[^\s)>\]]+/mcp\b")
VIDEO_RE = re.compile(r"https?://(?:www\.)?(?:youtu\.be|youtube\.com|loom\.com|drive\.google\.com|vimeo\.com)/\S+")

def notes_findings(step, n):
    p = os.path.join(step, "NOTES.md")
    if not os.path.exists(p): return [(False, "NOTES.md is in the step", "NOTES.md is missing")]
    t = read(p); out = []
    head = "\n".join(t.strip().splitlines()[:8])
    if 1 <= n <= 21:
        out.append((bool(URL_RE.search(head)), "NOTES.md starts with the live /mcp URL", "no https://…/mcp URL in the first lines of NOTES.md"))
        if URL_RE.search(head):
            u = URL_RE.search(head).group(0)
            out.append((f"step-{n:02d}" in u or n == 21 or "workers.dev" not in u, "The URL is this step's Worker", f"the URL `{u}` names another step"))
    route = re.search(r"^Route:\s*(.+)$", t, re.M); hours = re.search(r"^Hours:\s*(.+)$", t, re.M)
    out.append((bool(route) and "/" not in route.group(1), "A Route line (one route kept)", "no `Route:` line, or more than one route left in it (layout in docs/notes-template.md)"))
    out.append((bool(hours) and "___" not in hours.group(1) and bool(re.search(r"\d", hours.group(1))), "An Hours line with your hours", "no `Hours:` line with numbers (layout in docs/notes-template.md)"))
    if 1 <= n <= 21:
        out.append((bool(re.search(r"(?im)^practice:\s*1\s*[.:)]?\s*[A-D]", t)), "Practice answers line (`Practice: 1 B, 2 D, …`)", "no `Practice:` line: step 22's scorer reads it (not graded)"))
    if n in MILESTONE_STEPS:
        out.append((bool(VIDEO_RE.search(t)), "A defence video link", "no YouTube, Loom, Google Drive or Vimeo link: this step ends a milestone and needs its defence"))
    if n == 21:
        out.append((len(VIDEO_RE.findall(t)) >= 2, "Two video links (defence and demo)", "the capstone needs a defence and a demo video"))
    refl = t[t.lower().rfind("reflection"):] if "reflection" in t.lower() else t[-1500:]
    for label, pat in (("what you learned", r"(?i)learn(?:ed|t)"), ("what was hard and how you got past it", r"(?i)hard"), ("what you will learn next on your own", r"(?i)next")):
        m = re.search(pat + r"[^\n]*?:[ \t]*(\S.{3,})", refl)
        out.append((bool(m), f"Reflection: {label}", f"the reflection line on {label} is missing or empty"))
    return out

def git_findings(step, n):
    out = []
    code, tracked = git("ls-files", "--", step)
    if code != 0:
        return [(None, "Git checks", "git isn't available here, so tracked files and tags weren't checked")]
    files = tracked.splitlines()
    for bad, why in ((r"(^|/)\.dev\.vars$", "`.dev.vars` (local secrets)"), (r"(^|/)\.env$", "`.env`"), (r"(^|/)node_modules/", "`node_modules/`"),
                     (r"(^|/)\.wrangler/", "`.wrangler/`"), (r"(^|/)\.cloudflare/", "`.cloudflare/`"), (r"(^|/)dist/", "`dist/` (build output)")):
        hit = [f for f in files if re.search(bad, f)]
        out.append((not hit, f"{why} is not committed", f"{why} is tracked by git ({len(hit)} file(s), e.g. `{hit[0]}`)" if hit else ""))
    lock = any(f.endswith(("package-lock.json", "pnpm-lock.yaml", "yarn.lock")) for f in files)
    if 1 <= n <= 21: out.append((lock, "A lockfile is committed", "no package-lock.json committed: pin versions"))
    code, tags = git("tag", "-l", f"step-{n:02d}-done")
    out.append((None if not tags.strip() else True, f"Tag step-{n:02d}-done", f"not tagged yet: tag the commit in GitHub Desktop once the step is finished" if not tags.strip() else ""))
    code, st = git("status", "--porcelain", "--", step)
    changed = [l for l in st.splitlines() if l.strip()]
    out.append((None if changed else True, "Everything is committed", f"{len(changed)} changed or new file(s) not committed yet (review them in GitHub Desktop)" if changed else ""))
    return out

def run_cmd(cmd, cwd, timeout=900):
    try:
        r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout, shell=isinstance(cmd, str))
        return r.returncode, (r.stdout + r.stderr)
    except subprocess.TimeoutExpired:
        return 124, "timed out"
    except OSError as e:
        return 127, str(e)

def tail(text, k=12):
    lines = [l for l in re.sub(r"\x1b\[[0-9;]*m", "", text).splitlines() if l.strip()]
    return lines[-k:]

def error_lines(text):
    """The lines that say what went wrong (errors, failed tests), not the stack trace under them."""
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    hits = [l for l in lines if re.search(r"(?i)(error|fail|✗|×|expected|assert)", l) and not l.startswith("at ")]
    if hits: return "What it said: " + " | ".join(dict.fromkeys(hits))[:500]
    return "Last lines: " + " | ".join(lines[-6:])[:500]

def run_findings(step, n):
    out = []
    if not os.path.isdir(os.path.join(step, "node_modules")):
        return [(None, "Typecheck and tests", "node_modules is missing: run `npm install` in the step first (or run the check without --run)")]
    if not shutil.which("npm"):
        return [(None, "Typecheck and tests", "npm isn't installed here (the chat tab can't run them): run the check in your project thread or the Code tab")]
    pkg = json.loads(read(os.path.join(step, "package.json")) or "{}")
    for s in ("typecheck", "test"):
        if s not in pkg.get("scripts", {}): continue
        cmd = ["npm", "run", s] if s != "test" else ["npm", "test", "--", "--run"]
        code, text = run_cmd(cmd, step)
        summary = " / ".join(l.strip() for l in tail(text, 40) if re.search(r"(?i)(tests?\s+\d|passed|failed|error TS|Test Files)", l))[:400]
        out.append((code == 0, f"`npm {'run ' if s != 'test' else ''}{s}` passes", f"`npm {s}` exited with code {code}. " + error_lines(text)))
        if code == 0 and summary: out.append((True, f"`{s}` summary", summary))
    arch = os.path.join(step, "scripts", "check-architecture.sh")
    if n >= 17 and os.path.exists(arch):
        code, text = run_cmd(["bash", "scripts/check-architecture.sh"], step, 300)
        out.append((code == 0, "The architecture check passes", f"scripts/check-architecture.sh exited with code {code}: " + " | ".join(tail(text, 4))[:400]))
    return out

def exam_findings(step, n):
    """Exam steps: no mock or sample exam question copied into a file the learner wrote."""
    out = []
    stems = []
    for mf in glob.glob(os.path.join(os.path.dirname(os.path.abspath(step)) or ".", "step-24-*", "mock*", "questions.md")):
        for m in re.finditer(r"^\*\*\d+\.\*\* (.{40,}?)(?:\?|\*Choose)", read(mf), re.M):
            stems.append(m.group(1).strip().lower()[:70])
    copied = []
    work = os.path.join(step, "work")
    for p in walk(step):
        if not p.endswith(".md") or os.path.basename(p) == "README.md" or "/mock/" in p.replace(work, "") and not p.startswith(work): continue
        if re.search(r"/step-24-[^/]+/mock(-b)?/", p): continue
        low = read(p).lower()
        for st in stems:
            if st and st in low: copied.append(p); break
    out.append((not copied, "No mock question copied into a file you wrote", "a Mock A or Mock B question appears in " + ", ".join(f"`{p}`" for p in copied[:3]) + ": a copied question fails the step"))
    return out

def reports_findings(step):
    out = []
    for p in walk(step):
        if not p.endswith(".md"): continue
        t = read(p)
        if t.startswith("# Checker report:"):
            ok = sealed_ok(t)
            out.append((ok is not False, f"`{p}` is unedited", f"`{p}` was changed after the checker saved it: run that check again"))
    return out

# ---------- the live server (--live) ----------

LIVE_PROTOCOL = "2026-07-28"
AUTH_FROM = 4   # from step 4 the server is behind sign-in

def mcp_body(method, rid=1):
    return json.dumps({"jsonrpc": "2.0", "id": rid, "method": method, "params": {"_meta": {
        "io.modelcontextprotocol/protocolVersion": LIVE_PROTOCOL,
        "io.modelcontextprotocol/clientInfo": {"name": "work-checker", "version": "1"},
        "io.modelcontextprotocol/clientCapabilities": {}}}}).encode()

def http(url, data=None, headers=None, timeout=20):
    """One request with no retries. Returns (status, headers, body text), or (None, {}, reason) if it never reached a server."""
    import urllib.request, urllib.error
    req = urllib.request.Request(url, data=data, headers=headers or {}, method="POST" if data is not None else "GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, dict(r.headers), r.read(200000).decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers or {}), e.read(20000).decode("utf-8", "replace")
    except Exception as e:  # DNS, TLS, timeout, refused: the server wasn't reached
        return None, {}, f"{type(e).__name__}: {e}"[:200]

def mcp_json(body):
    """The JSON-RPC message in a plain JSON or an SSE (data:) response."""
    for chunk in [body] + [l[5:].strip() for l in body.splitlines() if l.startswith("data:")]:
        try:
            v = json.loads(chunk)
            if isinstance(v, dict) and ("result" in v or "error" in v): return v
        except ValueError:
            pass
    return None

def live_url(step):
    m = URL_RE.search("\n".join(read(os.path.join(step, "NOTES.md")).strip().splitlines()[:8]))
    return m.group(0) if m else None

def live_findings(step, n, url=None):
    """Calls the deployed /mcp endpoint the way a client does, without signing in, and never sends a secret."""
    url = url or live_url(step)
    if not url:
        return [(False, "A live /mcp URL to call", "no https://…/mcp URL in the first lines of NOTES.md, so the live server wasn't called")]
    out = []
    h = {"Content-Type": "application/json", "Accept": "application/json, text/event-stream",
         "MCP-Protocol-Version": LIVE_PROTOCOL, "Mcp-Method": "tools/list"}
    st, hd, body = http(url, mcp_body("tools/list"), h)
    if st is None:
        return [(False, f"The live server answers at `{url}`", f"it couldn't be reached ({body}): is it deployed, and is the URL in NOTES.md right? (If the computer running the check has no network access, this line says nothing about the server.)")]
    hd = {k.lower(): v for k, v in hd.items()}
    msg = mcp_json(body)
    tools = [x.get("name", "?") for x in (msg or {}).get("result", {}).get("tools", [])] if msg and "result" in msg else None
    if n < AUTH_FROM:
        out.append((st == 200 and tools is not None, f"The live server answers `tools/list` at `{url}`",
                    f"it answered HTTP {st}" + (f" with error {msg['error']}" if msg and 'error' in msg else "") + ": " + body.strip()[:160]))
        if tools is not None:
            out.append((len(tools) > 0, "live tools summary" if tools else "The live server lists at least one tool",
                        f"{len(tools)} tool(s): " + ", ".join(f"`{t}`" for t in tools[:12]) if tools else "it lists no tools"))
        return out
    # from step 4: without a token the server must refuse and point to its sign-in
    out.append((st != 200 or tools is None, "The live server refuses a call without sign-in",
                f"it answered HTTP 200 and listed {len(tools or [])} tool(s) to a caller who never signed in: anyone can reach it" if tools is not None else f"it answered HTTP {st} to a caller who never signed in"))
    if tools is not None:
        return out   # wide open: the checks below would only repeat it
    out.append((st == 401, "It answers 401 without a token", f"it answered HTTP {st}, not 401: clients only start sign-in on a 401"))
    www = hd.get("www-authenticate", "")
    rm = re.search(r'resource_metadata="([^"]+)"', www)
    out.append((bool(rm), "The 401 names its resource metadata (WWW-Authenticate)", "no `resource_metadata=\"…\"` in the WWW-Authenticate header, so Claude and ChatGPT can't find where to sign in" + (f" (header: `{www[:120]}`)" if www else "")))
    if rm:
        st2, _, b2 = http(rm.group(1), None, {"Accept": "application/json"})
        try: meta = json.loads(b2) if st2 == 200 else {}
        except ValueError: meta = {}
        out.append((bool(meta.get("authorization_servers")), "The resource metadata names an authorization server",
                    f"`{rm.group(1)}` answered HTTP {st2}" + ("" if st2 != 200 else " without `authorization_servers`")))
    st3, _, b3 = http(url, mcp_body("tools/list"), {**h, "Authorization": "Bearer not-a-real-token"})
    m3 = mcp_json(b3) if st3 else None
    leaked = st3 == 200 and m3 is not None and "result" in m3
    out.append((st3 is not None and not leaked, "It refuses a made-up token", f"it answered HTTP {st3} and a result to the token `not-a-real-token`" if leaked else f"the second call didn't reach the server ({b3})"))
    out.append((None, "Tools behind sign-in", "the checker never signs in, so test them yourself in Claude and ChatGPT (your screenshots)"))
    return out

def stepcheck_report(step, run, live=False, url=None):
    step = resolve(step); n = step_number(step)
    readme = os.path.join(step, "README.md")
    if not os.path.exists(readme): sys.exit(f"Can't find {readme}: run from the root of your fork.")
    rep = Report(f"step check of {step}", [f"`{readme}` (its Submission checklist)", f"the files in `{step}`", "git (tracked files, tags, changes)"] + (["`npm run typecheck`, `npm test` and the architecture check"] if run else []) + (["the live /mcp URL, called without signing in"] if live else []))
    sections = []
    files = required_files(step, n)
    rows = []
    for f in files:
        ok = os.path.exists(os.path.join(step, f.rstrip("/")))
        rows.append((ok, f"`{f}`", f"`{f}` is missing"))
    sections.append(("Files the step asks for", rows))
    sections.append(("NOTES.md", notes_findings(step, n)))
    sections.append(("Git", git_findings(step, n)))
    hits = find_secrets(step)
    sections.append(("Secrets", ([(True, "No key, token, password or connection string in the step's files", "")] if not hits else []) + [(False, f"`{p}` line {k}", f"looks like {what}: if it is real and was ever committed, rotate it, then remove it") for p, k, what in hits]))
    if 1 <= n <= 21:
        sections.append(("The bootcamp's stack and tenancy rules (AGENTS.md)", rules_findings(step, n)))
    if n in EXAM_STEPS:
        sections.append(("Exam rules", exam_findings(step, n)))
    if run and 1 <= n <= 21:
        sections.append(("Typecheck, tests and architecture (--run)", run_findings(step, n)))
    elif 1 <= n <= 21:
        sections.append(("Typecheck, tests and architecture", [(None, "Not run", "run again with --run in your project thread or the Code tab, after `npm install`")]))
    if live and 1 <= n <= 21:
        sections.append(("The live server (--live)", live_findings(step, n, url)))
    reps = reports_findings(step)
    if reps: sections.append(("Saved checker reports", reps))
    for title, items in sections:
        rep.add(f"**{title}**"); rep.add(""); rep.add("| Check | Result |"); rep.add("| --- | --- |")
        for ok, label, detail in items:
            if ok is True: rep.add(f"| {label} | yes{(': ' + detail) if detail and label.endswith('summary') else ''} |")
            elif ok is None: rep.add(f"| {label} | not checked: {detail} |")
            else:
                rep.add(f"| {label} | **no**: {detail} |"); rep.flag(f"{title}: {detail or label}")
        rep.add("")
    return rep

def cmd_stepcheck(a):
    finish(stepcheck_report(a.step, a.run, a.live, a.url), a.save)

def cmd_rules(a):
    step = resolve(a.step); n = step_number(step)
    rep = Report(f"rules in {step}", [f"the files in `{step}`"])
    rep.add("| Rule | Holds? |"); rep.add("| --- | --- |")
    for ok, label, detail in rules_findings(step, n):
        rep.add(f"| {label} | {'yes' if ok else '**no**: ' + detail} |")
        if not ok: rep.flag(detail)
    finish(rep, a.save)

# ---------- self-test ----------

def cmd_selftest(a):
    """Build a tiny fork, plant known mistakes, and show each one is caught."""
    me = os.path.abspath(__file__); results = []
    def case(name, ok): results.append((name, bool(ok)))
    root = tempfile.mkdtemp(prefix="wc-selftest-")
    def w(path, text):
        p = os.path.join(root, path); os.makedirs(os.path.dirname(p), exist_ok=True); open(p, "w", encoding="utf-8").write(text)
    def run(*args):
        r = subprocess.run([sys.executable, "-I", me, *args], cwd=root, capture_output=True, text=True)
        return r.returncode, r.stdout + r.stderr
    try:
        readme = "# Step 07\n\n## Submission checklist\n\n- [ ] TENANCY.md has the comparison\n- [ ] Tagged `step-07-done`\n\n## References\n"
        good = "step-07-multi-tenancy"
        w(f"{good}/README.md", readme)
        w(f"{good}/package.json", json.dumps({"scripts": {"dev": "cf dev", "deploy": "cf deploy", "typecheck": "cf workers types && tsc", "test": "vitest"}, "dependencies": {"agents": "0.40.0", "@modelcontextprotocol/server": "2.0.0", "zod": "^4.1.0", "postgres": "3.4.0"}}))
        w(f"{good}/package-lock.json", "{}")
        w(f"{good}/cloudflare.config.ts", "export default { name: 'learn-mcp-step-07', compatibilityDate: '2026-12-15' }\n")
        w(f"{good}/tsconfig.json", "{}")
        w(f"{good}/.dev.vars.example", "BETTER_AUTH_SECRET=<generate one>\n")
        w(f"{good}/TENANCY.md", "# Tenancy\n")
        for f in ("claude.png", "chatgpt.png"): w(f"{good}/{f}", "png")
        w(f"{good}/src/index.ts", "import { createMcpHandler } from 'agents/mcp/server'\nimport { z } from 'zod'\nconst PLANS = new Map([['free', 1]])\nexport const input = z.object({ limit: z.number() })\n")
        w(f"{good}/src/tenant.ts", "import postgres from 'postgres'\nexport async function withTenant() { await sql`select set_config('app.tenant_id', ${'x'}, true)` }\n")
        w(f"{good}/migrations/001.sql", "ALTER TABLE orders FORCE ROW LEVEL SECURITY;\nCREATE ROLE app NOLOGIN NOBYPASSRLS;\n")
        w(f"{good}/test/cross-tenant.test.ts", "// cross-tenant suite\n")
        w(f"{good}/NOTES.md", "# Step 07 notes\n\nLive server: https://learn-mcp-step-07.me.workers.dev/mcp\nRoute: Semester edition\nHours: in class 3 · at home 5 · total 8\n\nPractice: 1 B, 2 C\n\n## Reflection\n\n- What I learned: tenants come from the token\n- What was hard, and how I got past it: RLS, by reading 19.8\n- What I will learn next on my own: Hyperdrive caching\n")
        # Planted fake secrets, assembled at run time so no secret-shaped
        # literal sits in this file (GitHub push protection would block it).
        FAKE_PG = "postgresql://owner:" + "Sup3r" + "S3cretPw" + "@ep-cool-1.neon.tech/db"
        FAKE_STRIPE = "_".join(["sk", "test", "51H" + "abcdefghijklmnopqrstu"])
        bad = "step-08-semantic-search-pgvector"
        w(f"{bad}/README.md", readme.replace("TENANCY.md has the comparison", "`evals/retrieval.json` runs in CI"))
        w(f"{bad}/package.json", json.dumps({"scripts": {"dev": "wrangler dev", "deploy": "wrangler deploy"}, "dependencies": {"@modelcontextprotocol/sdk": "1.0.0", "zod": "^3.23.0", "wrangler": "4.0.0"}}))
        w(f"{bad}/wrangler.jsonc", "{}")
        w(f"{bad}/cloudflare.config.ts", "export default { name: 'learn-mcp-step-07', compatibilityFlags: ['nodejs_compat'] }\n")
        w(f"{bad}/src/index.ts", "import { McpAgent } from 'agents/mcp'\nconst notes = new Map()\nnotes.set('a', 1)\nserver.registerTool('list_orders', { inputSchema: { orgId: z.string() } })\nconst url = '" + FAKE_PG + "'\n")
        w(f"{bad}/src/other.ts", "import postgres from 'postgres'\n")
        w(f"{bad}/src/third.ts", "import postgres from 'postgres'\n")
        w(f"{bad}/src/fourth.ts", "import { neon } from '@neondatabase/serverless'\n")
        w(f"{bad}/migrations/001.sql", "ALTER TABLE orders ENABLE ROW LEVEL SECURITY;\nALTER ROLE app BYPASSRLS;\n")
        w(f"{bad}/.dev.vars", "STRIPE_SECRET_KEY=" + FAKE_STRIPE + "\n")
        w(f"{bad}/NOTES.md", "# Step 08\n\nRoute: Semester edition / On my own\nHours: ___\n\nSome notes.\n")
        w(f"{bad}/step-check.md", "# Checker report: x\n\nbody\n\n" + SEAL + "0000000000000000\n")
        ex = "step-24-timed-practice"
        w(f"{ex}/README.md", "# Step 24\n\n## Submission checklist\n\n- [ ] `work/exam-plan.md`\n\n## References\n")
        w(f"{ex}/mock/questions.md", "# Mock A\n\n**1.** A connector holds an Anthropic API key for running evals in a widget bundle. What should change? *Choose one.*\n")
        w(f"{ex}/work/exam-plan.md", "My plan. I saw: a connector holds an anthropic api key for running evals in a widget bundle\n")
        w(f"{ex}/NOTES.md", "Route: On my own\nHours: 4\n")
        has_git = shutil.which("git") is not None
        if has_git:
            subprocess.run(["git", "init", "-q"], cwd=root); subprocess.run(["git", "add", "-A"], cwd=root)
            subprocess.run(["git", "-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "x"], cwd=root)
        c, o = run("stepcheck", good)
        case("a clean step has no exceptions", "## Exceptions to look into (0)" in o)
        c, o = run("stepcheck", "step 8")
        for label, needle in [("a missing screenshot", "`claude.png`"), ("a missing evals file", "`evals/retrieval.json`"),
                              ("a wrangler config left behind", "wrangler.jsonc"), ("the wrong Worker name", "`learn-mcp-step-08` isn't in"),
                              ("the nodejs_compat flag", "nodejs_compat"), ("MCP SDK v1", "@modelcontextprotocol/sdk"), ("McpAgent", "McpAgent appears"),
                              ("Zod 3", "zod is ^3"), ("a bare input shape", "bare shape"), ("data kept in memory", "`notes`"),
                              ("a company ID as tool input", "`orgId`"), ("RLS not forced", "FORCE ROW LEVEL SECURITY"), ("a BYPASSRLS grant", "grants BYPASSRLS"),
                              ("the driver imported everywhere", "files import the driver"), ("no cross-tenant suite", "cross-tenant or isolation"),
                              ("a connection string with a password", "Postgres connection string"), ("a Stripe key", "Stripe secret key"),
                              ("no live URL in NOTES.md", "no https://"), ("two routes kept", "`Route:` line"), ("hours left blank", "`Hours:` line"),
                              ("a missing defence video", "defence"), ("an empty reflection", "reflection line"), ("an edited checker report", "was changed after the checker saved it")]:
            case(f"catches {label}", needle in o)
        if has_git:
            case("catches .dev.vars committed", "`.dev.vars` (local secrets) is tracked" in o)
            case("catches no lockfile", "no package-lock.json" in o)
        c, o = run("stepcheck", ex)
        case("exam step: catches a copied mock question", "a copied question fails the step" in o)
        if shutil.which("npm"):
            r = "step-09-generative-ui-mcp-apps"
            w(f"{r}/README.md", readme); w(f"{r}/node_modules/.keep", "")
            w(f"{r}/package.json", json.dumps({"scripts": {"typecheck": "node -e \"process.exit(0)\"", "test": "node -e \"console.log('Tests 3 failed');process.exit(1)\""}}))
            c, o = run("stepcheck", r, "--run")
            case("--run reports a passing typecheck", "`npm run typecheck` passes | yes" in o)
            case("--run catches failing tests", "`npm test` exited with code" in o and "**no**" in o)
        # --live against a local stand-in server (no network needed)
        import http.server, threading
        class H(http.server.BaseHTTPRequestHandler):
            def log_message(self, *a): pass
            def send(self, code, body, ctype="application/json", extra=None):
                self.send_response(code); self.send_header("Content-Type", ctype)
                for k, v in (extra or {}).items(): self.send_header(k, v)
                self.end_headers(); self.wfile.write(body.encode())
            def do_GET(self):
                if self.path == "/auth/meta": self.send(200, json.dumps({"resource": "x", "authorization_servers": ["http://127.0.0.1/"]}))
                else: self.send(404, "{}")
            def do_POST(self):
                self.rfile.read(int(self.headers.get("Content-Length", 0)))
                tools = json.dumps({"jsonrpc": "2.0", "id": 1, "result": {"tools": [{"name": "add_note"}, {"name": "list_notes"}]}})
                bearer = self.headers.get("Authorization", "")
                if self.path == "/open/mcp": self.send(200, "event: message\ndata: " + tools + "\n\n", "text/event-stream")
                elif self.path == "/auth/mcp": self.send(401, '{"error":"unauthorized"}', extra={"WWW-Authenticate": f'Bearer resource_metadata="http://127.0.0.1:{port}/auth/meta"'})
                elif self.path == "/leaky/mcp": self.send(200, tools)
                elif self.path == "/anytoken/mcp":
                    if bearer: self.send(200, tools)
                    else: self.send(401, "{}", extra={"WWW-Authenticate": f'Bearer resource_metadata="http://127.0.0.1:{port}/auth/meta"'})
                else: self.send(500, "boom")
        srv = http.server.HTTPServer(("127.0.0.1", 0), H); port = srv.server_address[1]
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        env = {**os.environ, "NO_PROXY": "127.0.0.1,localhost", "no_proxy": "127.0.0.1,localhost"}
        def runl(*args):
            r = subprocess.run([sys.executable, "-I", me, *args], cwd=root, capture_output=True, text=True, env=env)
            return r.stdout + r.stderr
        base = f"http://127.0.0.1:{port}"
        w("step-03-resources-and-prompts/README.md", readme); w("step-03-resources-and-prompts/NOTES.md", "x\n")
        o = runl("stepcheck", "step-03-resources-and-prompts", "--live", "--url", base + "/open/mcp")
        case("--live: an open step 1-3 server lists its tools", "answers `tools/list`" in o and "`add_note`" in o)
        o = runl("stepcheck", good, "--live", "--url", base + "/auth/mcp")
        sec = o[o.find("The live server (--live)"):]
        case("--live: a signed-in server refuses, with metadata, and no exception", "**no**" not in sec[:sec.find("\n\n**")] and "names an authorization server | yes" in o)
        o = runl("stepcheck", good, "--live", "--url", base + "/leaky/mcp")
        case("--live: catches a step 4+ server open without sign-in", "anyone can reach it" in o)
        o = runl("stepcheck", good, "--live", "--url", base + "/anytoken/mcp")
        case("--live: catches a server that takes a made-up token", "not-a-real-token" in o and "It refuses a made-up token | **no**" in o)
        o = runl("stepcheck", good, "--live", "--url", "http://127.0.0.1:9/mcp")
        case("--live: an unreachable server is reported", "couldn't be reached" in o)
        srv.shutdown()
        c, o = run("secrets", bad)
        case("secrets finds both planted secrets", o.count("looks like") >= 2)
        c, o = run("stepcheck", good, "--save", f"{good}/step-check.md")
        t = open(os.path.join(root, good, "step-check.md")).read()
        case("a saved report carries a valid seal", sealed_ok(t) is True)
        open(os.path.join(root, good, "step-check.md"), "w").write(t + "\n## Claude's review\n\nA lead.\n")
        case("a review below the seal doesn't count as an edit", sealed_ok(open(os.path.join(root, good, "step-check.md")).read()) is True)
        case("an edit above the seal is caught", sealed_ok(t.replace("Exceptions", "Exception")) is False)
    finally:
        shutil.rmtree(root, ignore_errors=True)
    print("# work-checker self-test\n\n| Test | Result |\n| --- | --- |")
    for name, ok in results: print(f"| {name} | {'passed' if ok else 'FAILED'} |")
    badn = sum(1 for _, ok in results if not ok)
    print(f"\n{len(results) - badn} of {len(results)} tests passed." + (" Don't trust the code half until this is fixed." if badn else ""))
    sys.exit(1 if badn else 0)

def main():
    ap = argparse.ArgumentParser(description="work-checker for Build and Sell MCP Apps: rule-based checks, no AI.")
    sub = ap.add_subparsers(dest="cmd", required=True)
    def common(p): p.add_argument("--save", help="also save the report as this Markdown file")
    p = sub.add_parser("stepcheck"); p.add_argument("step"); p.add_argument("--run", action="store_true", help="also run the typecheck, the tests and the architecture check")
    p.add_argument("--live", action="store_true", help="also call the deployed /mcp URL from NOTES.md, without signing in"); p.add_argument("--url", help="with --live: the /mcp URL to call instead of the one in NOTES.md"); common(p); p.set_defaults(f=cmd_stepcheck)
    p = sub.add_parser("secrets"); p.add_argument("folder"); common(p); p.set_defaults(f=cmd_secrets)
    p = sub.add_parser("rules"); p.add_argument("step"); common(p); p.set_defaults(f=cmd_rules)
    p = sub.add_parser("selftest"); p.set_defaults(f=cmd_selftest)
    a = ap.parse_args(); a.f(a)

if __name__ == "__main__":
    main()
