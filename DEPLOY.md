# Putting Ledger live (free PHP hosting)

The app is one site: the React pages and the PHP API (`/backend/api`) live in the same folder, so
there's nothing to configure between them. These steps use **InfinityFree** (free PHP + MySQL,
`.htaccess` support, free SSL); any cPanel-style PHP 8 + MySQL host works the same way
(`htdocs` may be called `public_html`).

## What's ready on this PC (git-ignored, blocked from the web)

| File | What it is |
|---|---|
| `deploy/upload/` (also `deploy/ledger-upload.zip`) | Everything that goes into `htdocs` |
| `deploy/database/ledger-live-import.sql` | All tables + **your** account and entries (no test users). Private: contains your login hash. |
| `deploy/local.php` | Server settings with a fresh login secret already filled in — you add the database details |

Rebuild the upload folder after any code change: `python tools/make-deploy.py`

## 1. Create the hosting account (you)
1. Sign up at infinityfree.com and create a hosting account with a free subdomain
   (e.g. `myledger.infinityfreeapp.com`) or your own domain.
2. In the client area, open the account and turn on **free SSL** for the domain, so the site runs on `https://`.

## 2. Database
1. Control panel → **MySQL Databases** → create one (e.g. `ledger`).
2. Note the **MySQL host**, **database name**, **username** and **password** shown in the client area
   (Account → MySQL details). The password is the hosting account password shown there, not your InfinityFree login.
3. Open **phpMyAdmin** for that database → **Import** → choose `deploy/database/ledger-live-import.sql` → Go.
   You should see 10 tables; `transactions` has your 83 entries.

## 3. Settings file
Open `deploy/local.php` in a text editor and fill in:
```php
define('DB_HOST', 'sqlXXX.infinityfree.com');   // MySQL host from step 2
define('DB_NAME', 'if0_xxxxxxx_ledger');
define('DB_USER', 'if0_xxxxxxx');
define('DB_PASS', '…');
define('APP_URL', 'https://myledger.infinityfreeapp.com');   // your site address, no trailing /
```
Leave `JWT_SECRET` and `APP_ENV` as they are.

## 4. Upload
Use **FileZilla** (FTP details are in the client area) or the online File Manager:
1. Upload **the contents** of `deploy/upload/` into `htdocs/` (so `htdocs/index.html` and
   `htdocs/backend/api/` exist). Make sure the hidden `.htaccess` files are included
   (FileZilla: Server → Force showing hidden files).
2. Upload your filled-in `deploy/local.php` to `htdocs/backend/config/local.php`.
3. Delete InfinityFree's default `htdocs/index2.html` if there is one.

## 5. Check
- Open `https://your-site/` → log in with your usual email and password.
- Refresh on `/ledger` — it should load (not a 404).
- `https://your-site/backend/config/local.php` must show **403 Forbidden**.

## Optional: password-reset emails
InfinityFree blocks PHP `mail()`, but Gmail SMTP works. In `htdocs/backend/config/local.php`
uncomment the `SMTP_*` / `MAIL_FROM` lines and use a Gmail **App Password**
(Google account → Security → 2-Step Verification → App passwords). Without this,
"Forgot password?" won't send anything — use **Settings → Change password** while logged in.

## Updating later (one command)

**One-time setup:** copy `tools/ftp.example.ini` to `deploy/ftp.ini` and fill in the FTP host and
username from the InfinityFree client area → FTP Details. Leave `password` empty to be asked each time.

**Every update:**
```powershell
python tools/deploy.py
```
It builds the app, connects over FTP and uploads **only the files that changed** (`index.html` last).
It never uploads or deletes `backend/config/local.php` or `.jwt_secret` on the server. If there's a new
file in `backend/migrations/`, it stops and asks you to run it in phpMyAdmin → SQL first.
Then open the site and press **Ctrl+F5**.

| Command | Does |
|---|---|
| `python tools/deploy.py --dry-run` | Shows what would be uploaded, changes nothing |
| `python tools/deploy.py --clean` | Also deletes old build files from `htdocs/assets/` |
| `python tools/deploy.py --all` | Re-uploads every file (e.g. after editing files on the server by hand) |

The first run uploads everything once; after that only changes go up.

**Live data is the real data now.** Never import `ledger-live-import.sql` again — it would replace
your live entries. Before big updates, back up with phpMyAdmin → Export.

## Good to know
- Free plans limit daily traffic and CPU; fine for personal use.
- Take a backup now and then: phpMyAdmin → Export.
- Local XAMPP keeps working as before; `localhost` is always treated as development.
