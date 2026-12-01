#!/usr/bin/env python3
"""Bake an overlay export (admin panel -> "ייצוא וייבוא" -> export) into data/catalog.json.

  python tools/apply_overlay.py nigun-overlay-2026-12-01.json            # merge + validate + write
  python tools/apply_overlay.py overlay.json --dry-run                    # show what would change
  python tools/apply_overlay.py overlay.json --out data/catalog.new.json  # write elsewhere

Same rules as the browser (js/api.js mergeOverlay): item.deleted removes it, an existing id is shallow-merged with
item.data, an unknown id is appended. Songs removed from the catalog are also removed from playlists.
The result is checked with tools/validate_catalog.py; nothing is written if validation fails (unless --force).
A backup of the previous catalog goes to _dev/.
"""
import argparse, json, shutil, subprocess, sys, time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LISTS = {'song': 'songs', 'artist': 'artists', 'album': 'albums', 'playlist': 'playlists', 'category': 'categories'}
DEFAULTS = {
    'song': {'artistIds': [], 'albumId': None, 'categories': [], 'occasions': [], 'kind': 'studio', 'year': None, 'durationSec': None, 'credits': {}, 'featured': False},
    'artist': {'type': 'solo', 'aliases': [], 'tags': []},
    'album': {'artistIds': [], 'year': None},
    'playlist': {'songIds': [], 'featured': False},
    'category': {'group': 'style'},
}
VALID_NEW = {
    'song': lambda d: bool(d.get('title')) and isinstance(d.get('youtubeId'), str) and len(d['youtubeId']) == 11,
    'artist': lambda d: bool(d.get('name')), 'album': lambda d: bool(d.get('title')),
    'playlist': lambda d: bool(d.get('title')), 'category': lambda d: bool(d.get('name')),
}


def merge(cat, items):
    stats = {'added': 0, 'changed': 0, 'removed': 0, 'skipped': 0}
    for k in LISTS.values():
        cat.setdefault(k, [])
    dead = {e: set() for e in LISTS}
    for it in items:
        e, iid = it.get('entity'), it.get('id')
        if e not in LISTS or not iid:
            stats['skipped'] += 1
            continue
        lst = cat[LISTS[e]]
        cur = next((x for x in lst if x.get('id') == iid), None)
        if it.get('deleted'):
            if cur is not None:
                dead[e].add(iid)
            continue
        data = it.get('data') if isinstance(it.get('data'), dict) else {}
        if cur is not None:
            cur.update(data)
            stats['changed'] += 1
        elif VALID_NEW[e](data):
            new = {'id': iid, **DEFAULTS[e], **data}
            if e == 'song':
                new.setdefault('addedAt', time.strftime('%Y-%m-%d'))
            lst.append(new)
            stats['added'] += 1
        else:
            stats['skipped'] += 1
    for e, ids in dead.items():
        if ids:
            cat[LISTS[e]] = [x for x in cat[LISTS[e]] if x.get('id') not in ids]
            stats['removed'] += len(ids)
    if dead['song']:
        for p in cat['playlists']:
            p['songIds'] = [s for s in p.get('songIds', []) if s not in dead['song']]
    return stats


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('overlay')
    ap.add_argument('--catalog', default=str(ROOT / 'data' / 'catalog.json'))
    ap.add_argument('--out')
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--force', action='store_true', help='write even if validation reports errors')
    a = ap.parse_args()
    ov = json.loads(Path(a.overlay).read_text(encoding='utf8'))
    items = ov if isinstance(ov, list) else ov.get('items')
    if not isinstance(items, list):
        sys.exit('overlay file must be a list or {"items": [...]}')
    cat_path = Path(a.catalog)
    cat = json.loads(cat_path.read_text(encoding='utf8'))
    st = merge(cat, items)
    cat['updated'] = time.strftime('%Y-%m-%d')
    print('overlay items: %d -> added %d, changed %d, removed %d, skipped %d' % (len(items), st['added'], st['changed'], st['removed'], st['skipped']))
    out = Path(a.out) if a.out else cat_path
    tmp = out.with_suffix('.tmp.json')
    tmp.write_text(json.dumps(cat, ensure_ascii=False, indent=1) + '\n', encoding='utf8')
    r = subprocess.run([sys.executable, str(ROOT / 'tools' / 'validate_catalog.py'), str(tmp)], capture_output=True, text=True, encoding='utf8')
    print(r.stdout.strip())
    if r.returncode != 0 and not a.force:
        tmp.unlink(missing_ok=True)
        sys.exit('validation FAILED - nothing written (use --force to write anyway)')
    if a.dry_run:
        tmp.unlink(missing_ok=True)
        print('dry run: nothing written')
        return
    if out == cat_path and cat_path.exists():
        bk = ROOT / '_dev' / ('catalog.backup-%s.json' % time.strftime('%Y%m%d-%H%M%S'))
        bk.parent.mkdir(exist_ok=True)
        shutil.copyfile(cat_path, bk)
        print('backup:', bk)
    tmp.replace(out)
    print('written:', out)


if __name__ == '__main__':
    main()
