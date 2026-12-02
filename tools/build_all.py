"""One-command rebuild of the catalog and all audits.

Usage:  python tools/build_all.py [-v] [--no-merge]

Steps (in order):  merge_shards -> auto_playlists -> validate_catalog -> check_dupes -> audit_attribution -> check_size
  -v         print the full output of every step
  --no-merge skip the first two steps (only re-run validation and audits on the existing catalog)
Reports are written to _dev/audit/ (attribution.md/.json, dupes.md/.json).
Exit code: 0 ok; 1 when merge, validation or the size check fails (dupes / attribution findings are only reported).
"""
import argparse, json, pathlib, subprocess, sys, time

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

T = pathlib.Path(__file__).resolve().parent
R = T.parent
FATAL = {"merge_shards", "validate_catalog", "check_size"}


def run(name, *args):
    t0 = time.time()
    p = subprocess.run([sys.executable, str(T / f"{name}.py"), *args], cwd=str(R), capture_output=True, text=True,
                       encoding="utf-8", errors="replace")
    return p.returncode, (p.stdout or "") + (p.stderr or ""), time.time() - t0


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("-v", "--verbose", action="store_true")
    ap.add_argument("--no-merge", action="store_true")
    a = ap.parse_args()
    steps = [] if a.no_merge else [("merge_shards", []), ("auto_playlists", [])]
    steps += [("validate_catalog", []), ("check_dupes", ["-q"]), ("audit_attribution", ["-q"]), ("check_size", [])]
    failed = []
    for name, args in steps:
        rc, out, dt = run(name, *args)
        lines = [l for l in out.strip().splitlines() if l.strip()]
        if a.verbose:
            print(f"--- {name} (exit {rc}, {dt:.1f}s)")
            print(out.rstrip())
            continue
        if name == "check_size":
            keep = [l for l in lines if l.startswith(("size check", "RESULT", "WARNING", "TOO BIG"))]
        elif name == "validate_catalog":
            keep = lines[:6]
        elif name == "merge_shards":
            keep = [lines[0][:200]] + [l[:160] for l in lines[1:] if l.startswith(("SKIPPED", "NOTE: 1 block", "NOTE: song id coll"))][:3] if lines else []
        else:
            keep = lines[:2]
        print(f"[{'FAIL' if rc and name in FATAL else 'ok' if not rc else 'note'}] {name}: " + " | ".join(keep))
        if rc and name in FATAL:
            failed.append(name)
    try:
        c = json.loads((R / "data" / "catalog.json").read_text(encoding="utf-8"))
        bl = json.loads((R / "data" / "blocklist.json").read_text(encoding="utf-8")).get("ids", [])
        print(f"catalog: {len(c['songs'])} songs, {len(c['artists'])} artists, {len(c['albums'])} albums, "
              f"{len(c['playlists'])} playlists, blocklist {len(bl)}")
    except Exception as e:
        print("catalog unreadable:", e)
        failed.append("catalog")
    print("BUILD", "FAILED: " + ", ".join(failed) if failed else "OK")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
