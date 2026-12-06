"""
Build an upload-ready copy of the app for shared PHP hosting (InfinityFree, cPanel hosts, …).

    python tools/make-deploy.py

Creates deploy/upload/ (and deploy/ledger-upload.zip) laid out for the site's root folder
(htdocs / public_html):
    index.html, assets/, .htaccess   ← React app (calls the API at /backend/api)
    backend/                         ← PHP API, without migrations, dumps or local secrets
The deploy/ folder is git-ignored. Run `npm run build` prerequisites first (node_modules).
"""
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'deploy' / 'upload'

# Backend files that must never go to the server.
SKIP_DIRS = {'migrations'}
SKIP_FILES = {'database.sql', 'local.php', '.jwt_secret'}

if OUT.exists():
    shutil.rmtree(OUT)
OUT.mkdir(parents=True)

npx = 'npx.cmd' if sys.platform == 'win32' else 'npx'
subprocess.run([npx, 'vite', 'build', '--outDir', str(OUT), '--emptyOutDir'], cwd=ROOT / 'frontend', check=True)

src = ROOT / 'backend'
for path in src.rglob('*'):
    rel = path.relative_to(src)
    if rel.parts[0] in SKIP_DIRS or path.name in SKIP_FILES:
        continue
    # Receipts are user data: keep only the folder's own .htaccess / .gitkeep.
    if rel.parts[:2] == ('uploads', 'receipts') and path.is_file() and path.name not in ('.gitkeep', '.htaccess'):
        continue
    dest = OUT / 'backend' / rel
    if path.is_dir():
        dest.mkdir(parents=True, exist_ok=True)
    else:
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(path, dest)
(OUT / 'backend' / 'uploads' / 'receipts').mkdir(parents=True, exist_ok=True)

zip_path = OUT.parent / 'ledger-upload.zip'
with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as z:
    for f in sorted(OUT.rglob('*')):
        if f.is_file():
            z.write(f, f.relative_to(OUT).as_posix())
print(f'Ready: {OUT}\nZip:   {zip_path}')
