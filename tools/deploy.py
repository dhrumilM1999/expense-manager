"""
One-command update of the live site over FTP.

    python tools/deploy.py              build, then upload only what changed
    python tools/deploy.py --dry-run    show what would be uploaded, change nothing
    python tools/deploy.py --no-build   upload the existing deploy/upload/ as-is
    python tools/deploy.py --all        upload every file, not just changed ones
    python tools/deploy.py --clean      also delete old build files from htdocs/assets on the server

FTP details live in deploy/ftp.ini (git-ignored) — copy tools/ftp.example.ini there and fill it in.
Leave the password empty to be asked for it each time instead of storing it.

Safety:
- Never uploads or deletes backend/config/local.php or .jwt_secret on the server.
- Remembers what it uploaded (deploy/.uploaded.json) so the next run sends only changed files.
- Warns when there's a new database migration to run in phpMyAdmin first.
"""
import argparse
import configparser
import ftplib
import getpass
import hashlib
import json
import posixpath
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UPLOAD_DIR = ROOT / 'deploy' / 'upload'
CONFIG = ROOT / 'deploy' / 'ftp.ini'
STATE = ROOT / 'deploy' / '.uploaded.json'
MIGRATIONS = ROOT / 'backend' / 'migrations'
NEVER_TOUCH = {'backend/config/local.php', 'backend/config/.jwt_secret'}


def sha256(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 16), b''):
            h.update(chunk)
    return h.hexdigest()


def local_files() -> dict[str, str]:
    """relative posix path -> hash, for everything in deploy/upload/."""
    if not UPLOAD_DIR.is_dir():
        sys.exit('deploy/upload/ not found — run without --no-build first.')
    out = {}
    for p in sorted(UPLOAD_DIR.rglob('*')):
        if p.is_file():
            rel = p.relative_to(UPLOAD_DIR).as_posix()
            if rel not in NEVER_TOUCH:
                out[rel] = sha256(p)
    return out


def load_state() -> dict:
    try:
        return json.loads(STATE.read_text(encoding='utf-8'))
    except (FileNotFoundError, ValueError):
        return {}


class Remote:
    """Thin wrapper over ftplib: makes folders as needed and ignores 'already exists'."""

    def __init__(self, ftp: ftplib.FTP, base: str):
        self.ftp, self.base, self.made = ftp, base.rstrip('/') or '/', set()

    def _ensure_dir(self, remote_dir: str):
        parts = [p for p in remote_dir.split('/') if p]
        path = ''
        for part in parts:
            path += '/' + part
            if path in self.made:
                continue
            try:
                self.ftp.mkd(path)
            except ftplib.error_perm:
                pass  # exists
            self.made.add(path)

    def upload(self, local: Path, rel: str):
        remote = posixpath.join(self.base, rel)
        self._ensure_dir(posixpath.dirname(remote))
        with open(local, 'rb') as f:
            self.ftp.storbinary(f'STOR {remote}', f)

    def list_dir(self, rel: str) -> list[str]:
        try:
            return [posixpath.basename(n) for n in self.ftp.nlst(posixpath.join(self.base, rel))]
        except ftplib.error_perm:
            return []

    def delete(self, rel: str):
        self.ftp.delete(posixpath.join(self.base, rel))


def connect(cfg: configparser.SectionProxy) -> ftplib.FTP:
    host = cfg.get('host', '').strip()
    user = cfg.get('user', '').strip()
    if not host or not user or 'xxxx' in user:
        sys.exit(f'Fill in host and user in {CONFIG.relative_to(ROOT)} first.')
    password = cfg.get('password', '').strip() or getpass.getpass(f'FTP password for {user}@{host}: ')
    port = cfg.getint('port', 21)
    tls = cfg.get('tls', 'auto').strip().lower()

    if tls in ('auto', 'yes', 'true', '1'):
        try:
            ftp = ftplib.FTP_TLS(timeout=30)
            ftp.connect(host, port)
            ftp.login(user, password)
            ftp.prot_p()
            print('Connected (encrypted FTP).')
            return ftp
        except ftplib.error_perm as e:
            if str(e).startswith('530'):
                sys.exit('Login failed: check the FTP username and password.')
            if tls != 'auto':
                raise
        except (ftplib.Error, OSError) as e:
            if tls != 'auto':
                raise
            print(f'Encrypted FTP not available ({e.__class__.__name__}); using plain FTP.')
    ftp = ftplib.FTP(timeout=30)
    ftp.connect(host, port)
    try:
        ftp.login(user, password)
    except ftplib.error_perm:
        sys.exit('Login failed: check the FTP username and password.')
    print('Connected (plain FTP — your host does not offer encryption).')
    return ftp


def main(argv=None, remote_factory=None):
    # Some Windows consoles can't print arrows or dashes; show a ? instead of crashing.
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, 'reconfigure'):
            stream.reconfigure(errors='replace')
    ap = argparse.ArgumentParser(description='Upload the app to the live site over FTP.')
    ap.add_argument('--dry-run', action='store_true', help='show what would change, upload nothing')
    ap.add_argument('--no-build', action='store_true', help='skip building; upload deploy/upload as it is')
    ap.add_argument('--all', action='store_true', help='upload every file, not only changed ones')
    ap.add_argument('--clean', action='store_true', help='delete old build files in assets/ on the server')
    args = ap.parse_args(argv)

    if not CONFIG.exists():
        sys.exit(f'No FTP settings yet. Copy tools/ftp.example.ini to {CONFIG.relative_to(ROOT)} and fill it in.')
    ini = configparser.ConfigParser()
    ini.read(CONFIG, encoding='utf-8')
    cfg = ini['ftp']

    if not args.no_build:
        subprocess.run([sys.executable, str(ROOT / 'tools' / 'make-deploy.py')], check=True)

    files = local_files()
    state = load_state()
    sent = state.get('files', {})
    changed = [rel for rel, h in files.items() if args.all or sent.get(rel) != h]

    # Database changes must go in before the code that needs them.
    known = set(state.get('migrations', []))
    current = sorted(p.name for p in MIGRATIONS.glob('*.sql'))
    new_migrations = [m for m in current if m not in known] if state else []
    if new_migrations:
        print('\n!! New database migration(s) — run each once in phpMyAdmin → SQL BEFORE uploading:')
        for m in new_migrations:
            print(f'     backend/migrations/{m}')
        if not args.dry_run and input('   Done already? Type yes to continue: ').strip().lower() != 'yes':
            sys.exit('Stopped. Run the migration(s), then try again.')

    print(f'\n{len(changed)} of {len(files)} files to upload.')
    for rel in changed[:40]:
        print('  +', rel)
    if len(changed) > 40:
        print(f'  … and {len(changed) - 40} more')

    if args.dry_run:
        print('\nDry run: nothing was uploaded.')
        return 0
    if not changed and not args.clean:
        print('Live site is already up to date.')
        state['migrations'] = current
        STATE.write_text(json.dumps(state, indent=1), encoding='utf-8')
        return 0

    remote = remote_factory() if remote_factory else Remote(connect(cfg), cfg.get('remote_dir', '/htdocs'))
    # The two pages (index.html, app.html) next to last, so visitors never load a page whose new
    # assets aren't there yet; sw.js (it saves the
    # new pages for offline use) after them; version.json very last, so the "new update" prompt only appears
    # once everything is in place.
    order = sorted(changed, key=lambda r: (r == 'version.json', r == 'sw.js', r in ('index.html', 'app.html'), r))
    for i, rel in enumerate(order, 1):
        remote.upload(UPLOAD_DIR / rel, rel)
        sent[rel] = files[rel]
        print(f'  [{i}/{len(order)}] {rel}')

    if args.clean:
        keep = {posixpath.basename(r) for r in files if r.startswith('assets/')}
        old = [n for n in remote.list_dir('assets') if n not in keep and n not in ('.', '..')]
        for name in old:
            remote.delete(f'assets/{name}')
            sent.pop(f'assets/{name}', None)
            print(f'  - removed old assets/{name}')

    state.update(files=sent, migrations=current)
    STATE.write_text(json.dumps(state, indent=1), encoding='utf-8')
    print(f'\nDone. Open the site and press Ctrl+F5.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
