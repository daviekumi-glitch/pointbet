#!/usr/bin/env bash
# Run before every push. Gives every script and the stylesheet a version made from its own
# contents, and lists them all in the offline cache, so a phone can never pair a new page with
# an old script. Any <script src="x.js"> added to index.html is picked up automatically.
set -euo pipefail
cd "$(dirname "$0")"
python3 - <<'PY'
from pathlib import Path
import re, hashlib

tag = lambda n: hashlib.md5(Path(n).read_bytes()).hexdigest()[:8]
html = Path("index.html"); s = html.read_text()

# every local script, in the order the page loads them
scripts = re.findall(r'<script src="([^"?]+\.js)(?:\?v=[a-f0-9]+)?"></script>', s)
for name in scripts:
    s = re.sub(r'<script src="%s(?:\?v=[a-f0-9]+)?"></script>' % re.escape(name),
               '<script src="%s?v=%s"></script>' % (name, tag(name)), s)
s = re.sub(r'href="styles\.css[^"]*"', 'href="styles.css?v=%s"' % tag("styles.css"), s)
html.write_text(s)

# the offline cache lists exactly what the page loads, versioned the same way
shell = ['"./"', '"index.html"', '"styles.css?v=%s"' % tag("styles.css")]
shell += ['"%s?v=%s"' % (n, tag(n)) for n in scripts]
shell += ['"manifest.webmanifest"', '"icon-192.png"', '"icon-512.png"', '"splash-bg.jpg"', '"splash-bg-small.jpg"']

# one build id from everything, so any change makes a new cache
parts = [tag("styles.css"), tag("index.html"), tag("icon-512.png"), tag("splash-bg.jpg")] + [tag(n) for n in scripts]
build = hashlib.md5("".join(parts).encode()).hexdigest()[:8]

w = Path("sw.js"); t = w.read_text()
t = re.sub(r'const CACHE = "[^"]+";', 'const CACHE = "wb-%s";' % build, t)
t = re.sub(r'const SHELL = \[.*?\];', 'const SHELL = [\n  %s,\n];' % ",\n  ".join(
    [", ".join(shell[i:i + 3]) for i in range(0, len(shell), 3)]), t, flags=re.S)
w.write_text(t)
print("stamped %d scripts + styles, cache wb-%s" % (len(scripts), build))
PY
