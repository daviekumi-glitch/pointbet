#!/usr/bin/env bash
# Run before every push: stamps index.html and sw.js with the content hashes of the files they load,
# so a phone can never pair a new page with an old script or stylesheet.
set -euo pipefail
cd "$(dirname "$0")"
python3 - <<'PY'
from pathlib import Path
import re, hashlib
tag = lambda n: hashlib.md5(Path(n).read_bytes()).hexdigest()[:8]
h = Path("index.html"); s = h.read_text()
s = re.sub(r'href="styles\.css[^"]*"', f'href="styles.css?v={tag("styles.css")}"', s)
s = re.sub(r'src="app\.js[^"]*"', f'src="app.js?v={tag("app.js")}"', s)
h.write_text(s)
build = hashlib.md5((tag("styles.css") + tag("app.js") + tag("index.html")).encode()).hexdigest()[:8]
w = Path("sw.js"); t = w.read_text()
t = re.sub(r'const CACHE = "[^"]+";', f'const CACHE = "wb-{build}";', t)
t = re.sub(r'"styles\.css[^"]*", "app\.js[^"]*"', f'"styles.css?v={tag("styles.css")}", "app.js?v={tag("app.js")}"', t)
w.write_text(t)
print("stamped", tag("styles.css"), tag("app.js"), "cache wb-" + build)
PY
