"""Deploy-size guard: fail if any file outside _dev/ and .git/ is larger than 5 MB.

Usage:  python tools/check_size.py [--limit-mb 5] [--max-files 100] [--root PATH]

The site is uploaded to GitHub through the browser (25 MB per file, roughly 100 files per drag-and-drop batch),
so this prints: the 10 largest files, total size, number of files per top-level folder, and a WARNING for any
folder (or the repository root) holding more than --max-files files.
Skipped: _dev/, .git/, __pycache__/, node_modules/.  Leftover '*.tmp-*' files are reported as warnings.
Exit code: 0 ok, 1 when some file exceeds the limit.
"""
import argparse, os, pathlib, sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

SKIP = {"_dev", ".git", "__pycache__", "node_modules"}


def human(n):
    for u in ("B", "KB", "MB", "GB"):
        if n < 1024 or u == "GB":
            return f"{n:.0f} {u}" if u == "B" else f"{n:.1f} {u}"
        n /= 1024


def main():
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--limit-mb", type=float, default=5)
    ap.add_argument("--max-files", type=int, default=100)
    ap.add_argument("--root", default=str(pathlib.Path(__file__).resolve().parent.parent))
    a = ap.parse_args()
    root = pathlib.Path(a.root)
    limit = int(a.limit_mb * 1024 * 1024)
    files, per = [], {}
    for d, ds, fs in os.walk(root):
        ds[:] = [x for x in ds if x not in SKIP]
        for f in fs:
            p = pathlib.Path(d) / f
            try:
                sz = p.stat().st_size
            except OSError:
                continue
            files.append((sz, p))
            rel = p.relative_to(root)
            top = rel.parts[0] if len(rel.parts) > 1 else "(root files)"
            per[top] = per.get(top, 0) + 1
    files.sort(key=lambda x: -x[0])
    total = sum(s for s, _ in files)
    print(f"size check: {len(files)} files, total {human(total)} (limit {a.limit_mb:g} MB per file)")
    print("largest files:")
    for sz, p in files[:10]:
        print(f"  {human(sz):>9}  {p.relative_to(root).as_posix()}")
    print("files per top-level folder:")
    warn = []
    for k in sorted(per):
        flag = "  <-- WARNING: more than %d files, upload in several batches" % a.max_files if per[k] > a.max_files else ""
        print(f"  {k:<16}{per[k]:>5}{flag}")
        if flag:
            warn.append(k)
    if len(files) > a.max_files:
        print(f"note: {len(files)} files in total - upload folder by folder (about {a.max_files} files per batch)")
    for sz, p in files:
        if ".tmp-" in p.name or p.name.endswith(".tmp"):
            print("WARNING: leftover temp file", p.relative_to(root).as_posix())
    bad = [(s, p) for s, p in files if s > limit]
    for s, p in bad:
        print(f"TOO BIG: {p.relative_to(root).as_posix()} ({human(s)})")
    print("RESULT:", "FAIL" if bad else "ok")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
