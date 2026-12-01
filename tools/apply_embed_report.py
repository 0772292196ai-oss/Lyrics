"""Turn an embed-check report into data/blocklist.json entries, or serve the checker locally.

Usage
  python tools/apply_embed_report.py [REPORT.json] [--dry] [--force] [--timeouts-once] [--prune]
  python tools/apply_embed_report.py --serve [PORT]        # local server for tools/embed_check.html (default 8082)

REPORT defaults to _dev/audit/embed-report.json (written by tools/embed_check.html, see tools/README.md).

What gets blocklisted (written to data/blocklist.json as {"ids": [...], "notes": {id: reason}}):
  * status "error" with code 100 (not found / private / removed), 101 or 150 (embedding disabled),
    153 (player configuration), 5 (html5 error) or 2 (invalid parameter);
  * status "timeout" only when it timed out in >= 2 separate runs (field "timeouts" >= 2) -
    use --timeouts-once to accept a single timeout.
  Existing entries and manual notes are never removed or overwritten (idempotent).
  Safety stop: if more than 30% of the checked videos fail with the SAME code the environment (referrer, network)
  is probably the problem, not the videos - nothing is written unless --force.
  --prune  removes ids that this tool blocked earlier (note starts with "embed-check") but that are OK in the report.
After changing the blocklist run:  python tools/merge_shards.py   (or tools/build_all.py).

--serve  serves the project root over http://127.0.0.1:PORT (bound to loopback only) and accepts POST
  /__save_embed_report from the checker (page option autosave=1), writing _dev/audit/embed-report.json.
Exit code: 0 ok, 1 safety stop / bad input.
"""
import argparse, datetime, json, os, pathlib, sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

R = pathlib.Path(__file__).resolve().parent.parent
REPORT = R / "_dev" / "audit" / "embed-report.json"
BLOCK = R / "data" / "blocklist.json"
BLOCK_CODES = {2, 5, 100, 101, 150, 153}
CODE_TXT = {2: "invalid parameter", 5: "html5 player error", 100: "video not found / private / removed",
            101: "embedding disabled by the owner", 150: "embedding disabled by the owner",
            153: "player configuration / referrer error"}


def atomic_write(path, obj):
    path = pathlib.Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp-" + str(os.getpid()))
    tmp.write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding="utf-8")
    os.replace(tmp, path)


def apply(report_path, dry, force, once, prune):
    try:
        rep = json.loads(pathlib.Path(report_path).read_text(encoding="utf-8"))
    except Exception as e:
        print("cannot read report:", e)
        return 1
    res = rep.get("results", [])
    try:
        bl = json.loads(BLOCK.read_text(encoding="utf-8"))
    except FileNotFoundError:
        bl = {}
    bl.setdefault("ids", [])
    bl.setdefault("notes", {})
    today = datetime.date.today().isoformat()
    bad = {}
    for r in res:
        st, code = r.get("status"), r.get("code")
        if st == "error" and code in BLOCK_CODES:
            bad[r["id"]] = (f"embed-check {today}: code {code} ({CODE_TXT.get(code, '?')})", code, r)
        elif st == "timeout" and (once or r.get("timeouts", 0) >= 2):
            bad[r["id"]] = (f"embed-check {today}: timeout x{r.get('timeouts', 1)}", "timeout", r)
    n = len(res)
    by = {}
    for _, c, _ in bad.values():
        by[c] = by.get(c, 0) + 1
    print(f"report: {n} videos, ok={sum(1 for r in res if r.get('status') == 'ok')}, failing={len(bad)} {by}")
    unconfirmed = [r["id"] for r in res if r.get("status") == "timeout" and r["id"] not in bad]
    if unconfirmed:
        print(f"{len(unconfirmed)} timeout(s) not yet confirmed (re-run the checker with retry=1): {unconfirmed[:10]}")
    if n >= 10 and by and max(by.values()) > 0.3 * n and not force:
        print("SAFETY STOP: more than 30% of all videos fail with the same code - probably a referrer/network problem of the"
              " checker, not broken videos. Nothing written (use --force to override).")
        return 1
    added = 0
    for i, (why, _, r) in bad.items():
        if i in bl["ids"]:
            continue
        label = r.get("songId") or r.get("title") or ""
        bl["ids"].append(i)
        bl["notes"][i] = why + (f" [{label}]" if label else "")
        added += 1
        print(" +", i, "-", bl["notes"][i])
    pruned = 0
    if prune:
        okids = {r["id"] for r in res if r.get("status") == "ok"}
        for i in list(bl["ids"]):
            if i in okids and bl["notes"].get(i, "").startswith("embed-check"):
                bl["ids"].remove(i)
                bl["notes"].pop(i, None)
                pruned += 1
                print(" -", i, "(ok again)")
    print(f"blocklist: +{added} -{pruned}, total {len(bl['ids'])}", "(dry run, not written)" if dry else "")
    if not dry and (added or pruned):
        atomic_write(BLOCK, bl)
    return 0


def serve(port):
    import http.server, functools

    class H(http.server.SimpleHTTPRequestHandler):
        def do_POST(self):
            if self.path != "/__save_embed_report":
                self.send_error(404)
                return
            n = int(self.headers.get("Content-Length", "0") or 0)
            if n <= 0 or n > 4_000_000:
                self.send_error(413)
                return
            try:
                data = json.loads(self.rfile.read(n).decode("utf-8"))
                assert isinstance(data.get("results"), list)
            except Exception:
                self.send_error(400)
                return
            atomic_write(REPORT, data)
            body = json.dumps({"path": str(REPORT.relative_to(R)).replace("\\", "/"), "n": len(data["results"])}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, fmt, *a):
            pass

    h = functools.partial(H, directory=str(R))
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), h) as srv:
        print(f"serving {R} on http://127.0.0.1:{port}/  (Ctrl+C to stop)")
        print(f"checker: http://127.0.0.1:{port}/tools/embed_check.html?auto=1&autosave=1&skipOk=1")
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass
    return 0


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("report", nargs="?", default=str(REPORT))
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--timeouts-once", action="store_true")
    ap.add_argument("--prune", action="store_true")
    ap.add_argument("--serve", nargs="?", const=8082, type=int, metavar="PORT")
    a = ap.parse_args()
    if a.serve is not None:
        return serve(a.serve)
    return apply(a.report, a.dry, a.force, a.timeouts_once, a.prune)


if __name__ == "__main__":
    sys.exit(main())
