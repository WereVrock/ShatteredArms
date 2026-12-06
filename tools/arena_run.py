"""Parallel AI-arena runner: many headless Chrome tabs, one results file.

    python tools/arena_run.py tools/jobs/example.json

Job file (JSON):
    {
      "parallel": 10,                  # Chrome processes at once (default: cores - 4)
      "sets": 4,                       # sets of 4 games per variant and scenario
      "scenarios": ["mixed", "cavalry", "archers", "infantry"],
      "setsPerTask": 1,                # sets one Chrome process plays before it exits
      "variants": [
        {"name": "base"},                                   # experimental vs best_possible
        {"name": "def", "flags": {"forceStance": "defence"}},
        {"name": "ctl", "base": "best_possible"},           # control
        {"name": "bot", "bot": "straightAttack"}            # vs a scripted bot
      ]
    }
Per-variant keys: flags, base (tier the flags go on, default experimental),
ref, refFlags, bot, scenarios, sets, opponents.
"opponents" (job or variant): a pool, e.g. ["best", "straightAttack", "edgeStack"];
"best" = the ref tier, any other name = a bot from src/headless/PlayerBots.js.
With a pool every variant plays every opponent and the report adds a pool score
(mean of the per-opponent margins, each opponent weighted the same).

Serves the project on a free port with caching off (edited modules are always
fresh), takes POST /result from tools/arena-batch.html, appends every game to
tools/arena-results/<job>-<time>.jsonl and prints a summary per variant.
No Node, no packages: Python standard library and the installed Chrome.
"""
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
from collections import defaultdict
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from functools import partial

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CHROME_PATHS = [
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
]

results_lock = threading.Lock()
done_tasks = set()
last_seen = {}  # task id -> time of its last POST (or launch)
task_games = defaultdict(int)
games = []
out_file = None


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def log_message(self, *args):
        pass

    def do_POST(self):
        n = int(self.headers.get("Content-Length", 0))
        body = self.rfile.read(n).decode("utf-8")
        rec = json.loads(body)
        with results_lock:
            last_seen[rec["task"]] = time.time()
            if rec.get("done"):
                done_tasks.add(rec["task"])
                if rec.get("error"):
                    print(f"\n[task {rec['task']}] ERROR {rec['error']}", flush=True)
            else:
                games.append(rec)
                task_games[rec["task"]] += 1
                out_file.write(body + "\n")
                out_file.flush()
        self.send_response(204)
        self.end_headers()


def summarize(vals):
    n = len(vals)
    if n == 0:
        return 0.0, 0.0
    m = sum(vals) / n
    sd = math.sqrt(sum((v - m) ** 2 for v in vals) / (n - 1)) if n > 1 else 0.0
    return m, 1.96 * sd / math.sqrt(n) if n > 1 else 0.0


def report(variants):
    by = defaultdict(list)
    for g in games:
        by[g["name"]].append(g)
    lines = []
    opps = sorted({g.get("opp") or "best" for g in games})
    if len(opps) > 1:
        lines.append(f"{'pool':<14} " + "  ".join(f"{o:>14}" for o in opps) + "   pool")
        for v in variants:
            gs = by.get(v["name"], [])
            if not gs:
                continue
            cells, ms = [], []
            for o in opps:
                og = [g for g in gs if (g.get("opp") or "best") == o]
                if og:
                    m, ci = summarize([g["margin"] for g in og])
                    ms.append(m)
                    cells.append(f"{m:+.2f}+-{ci:.2f}({len(og)})")
                else:
                    cells.append("-")
            lines.append(f"{v['name']:<14} " + "  ".join(f"{c:>14}" for c in cells) + f"   {sum(ms) / len(ms):+.3f}")
        lines.append("")
    for v in variants:
        gs = by.get(v["name"], [])
        if not gs:
            continue
        m, ci = summarize([g["margin"] for g in gs])
        t = defaultdict(int)
        for g in gs:
            t[g["verdict"]] += 1
        per = defaultdict(list)
        for g in gs:
            per[g["sc"]].append(g)
        per_s = "  ".join(
            f"{sc}:{summarize([g['margin'] for g in pg])[0]:+.2f}"
            f"({sum(g['verdict'] == 'win' for g in pg)}-{sum(g['verdict'] == 'loss' for g in pg)}-{sum(g['verdict'] == 'draw' for g in pg)})"
            for sc, pg in per.items())
        lr = [g["metrics"]["lossRatio"] for g in gs if g.get("metrics")]
        lr_m = sum(lr) / len(lr) if lr else 0
        lines.append(f"{v['name']:<14} n={len(gs):<4} margin {m:+.3f} +-{ci:.3f}  "
                     f"W-L-D {t['win']}-{t['loss']}-{t['draw']}  lossRatio {lr_m:.2f}  | {per_s}")
    return "\n".join(lines)


def main():
    global out_file
    job_path = sys.argv[1]
    job = json.load(open(job_path, encoding="utf-8"))
    chrome = next(p for p in CHROME_PATHS if os.path.exists(p))
    parallel = job.get("parallel") or max(2, (os.cpu_count() or 8) - 4)
    run_id = time.strftime("%H%M%S")
    res_dir = os.path.join(ROOT, "tools", "arena-results")
    os.makedirs(res_dir, exist_ok=True)
    job_name = os.path.splitext(os.path.basename(job_path))[0]
    out_path = os.path.join(res_dir, f"{job_name}-{run_id}.jsonl")
    out_file = open(out_path, "w", encoding="utf-8")

    server = ThreadingHTTPServer(("127.0.0.1", 0), partial(Handler, directory=ROOT))
    port = server.server_address[1]
    threading.Thread(target=server.serve_forever, daemon=True).start()

    variants = job["variants"]
    tasks = []
    for v in variants:
        sets = v.get("sets", job.get("sets", 4))
        per_task = v.get("setsPerTask", job.get("setsPerTask", 1))
        opps = v.get("opponents", job.get("opponents")) or [v.get("bot") or "best"]
        for opp, sc in [(o, s_) for o in opps for s_ in v.get("scenarios", job.get("scenarios", ["mixed", "cavalry", "archers", "infantry"]))]:
            left = sets
            while left > 0:
                k = min(per_task, left)
                left -= k
                spec = {
                    "run": run_id, "task": len(tasks), "name": v["name"], "flags": v.get("flags", {}),
                    "base": v.get("base"), "ref": v.get("ref"), "refFlags": v.get("refFlags"),
                    "scenario": sc, "sets": k, "bot": None if opp == "best" else opp, "opp": opp,
                }
                tasks.append(spec)

    total_games = sum(t["sets"] * 4 for t in tasks)
    print(f"{len(tasks)} tasks, {total_games} games, {parallel} parallel, port {port}", flush=True)
    pending = list(tasks)
    by_id = {t["task"]: t for t in tasks}
    stall_s = job.get("stallSeconds", 240)
    running = {}  # task id -> (proc, profile dir, started)
    t0 = time.time()
    last_print = 0
    try:
        while pending or running:
            # One launch per loop (~1 s): Chrome processes started at the same
            # moment sometimes never load the page.
            if pending and len(running) < parallel:
                spec = pending.pop(0)
                prof = tempfile.mkdtemp(prefix="arena-chrome-")
                url = f"http://127.0.0.1:{port}/tools/arena-batch.html?spec=" + urllib.parse.quote(json.dumps(spec))
                proc = subprocess.Popen([
                    chrome, "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check",
                    "--disable-extensions", "--disable-background-timer-throttling",
                    "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
                    # Windows 11 puts hidden renderers in efficiency mode (EcoQoS, E-cores):
                    # games then ran 3-40x slower and tasks hit the timeout.
                    "--disable-features=UseEcoQoSForBackgroundProcess,CalculateNativeWinOcclusion,IntensiveWakeUpThrottling",
                    "--mute-audio", f"--user-data-dir={prof}", url,
                ], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                running[spec["task"]] = (proc, prof, time.time())
                with results_lock:
                    last_seen[spec["task"]] = time.time()
            time.sleep(1)
            with results_lock:
                finished = [tid for tid in running if tid in done_tasks]
                seen = dict(last_seen)
            for tid, (proc, prof, started) in list(running.items()):
                # No game for stall_s seconds: the tab hung. Restart the task,
                # skipping the games it already sent.
                stalled = time.time() - seen.get(tid, started) > stall_s
                dead = proc.poll() is not None and tid not in finished
                if tid in finished or stalled or dead:
                    proc.kill()
                    proc.wait()
                    shutil.rmtree(prof, ignore_errors=True)
                    del running[tid]
                    if tid not in finished:
                        spec = by_id[tid]
                        spec["skip"] = task_games[tid]
                        spec["retries"] = spec.get("retries", 0) + 1
                        print(f"\n[task {tid}] {'stalled' if stalled else 'died'}, "
                              f"restart {spec['retries']} (skip {spec['skip']})", flush=True)
                        if spec["retries"] <= 3:
                            pending.insert(0, spec)
            if time.time() - last_print > 30:
                last_print = time.time()
                print(f"  {len(games)}/{total_games} games, {time.time() - t0:.0f}s", flush=True)
    finally:
        for proc, prof, _ in running.values():
            proc.kill()
            shutil.rmtree(prof, ignore_errors=True)
        server.shutdown()
        out_file.close()
    print(f"\n{len(games)} games in {time.time() - t0:.0f}s -> {os.path.relpath(out_path, ROOT)}")
    print(report(variants))


if __name__ == "__main__":
    main()
