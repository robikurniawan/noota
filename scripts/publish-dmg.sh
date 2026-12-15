#!/usr/bin/env bash
# Build artifact publisher: copy macOS DMG to robikurniawan.github.io/noota
# and refresh download links / version metadata on the landing page.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PAGES_REPO="${PAGES_REPO:-git@github.com:robikurniawan/robikurniawan.github.io.git}"
PAGES_BRANCH="${PAGES_BRANCH:-master}"
SITE_PATH="${SITE_PATH:-noota}"

if [[ -n "${1:-}" ]]; then
  DMG="$1"
else
  DMG="$(ls -t "$ROOT"/src-tauri/target/release/bundle/dmg/Noota_*.dmg 2>/dev/null | head -n 1 || true)"
  if [[ -z "$DMG" ]]; then
    echo "error: no DMG found under src-tauri/target/release/bundle/dmg/" >&2
    echo "run: npm run tauri -- build" >&2
    exit 1
  fi
fi

if [[ ! -f "$DMG" ]]; then
  echo "error: DMG not found: $DMG" >&2
  exit 1
fi

VERSION="$(python3 - <<'PY'
import json
from pathlib import Path
print(json.load(open("src-tauri/tauri.conf.json"))["version"])
PY
)"

ARCH="aarch64"
case "$(uname -m)" in
  x86_64|amd64) ARCH="x64" ;;
  arm64|aarch64) ARCH="aarch64" ;;
esac

# Prefer arch from filename when present.
base="$(basename "$DMG")"
if [[ "$base" =~ _(aarch64|x64|universal)\.dmg$ ]]; then
  ARCH="${BASH_REMATCH[1]}"
fi

VERSIONED="Noota_${VERSION}_${ARCH}.dmg"
LATEST="Noota_latest_${ARCH}.dmg"
BYTES="$(wc -c <"$DMG" | tr -d ' ')"
SIZE_MB="$(python3 - <<PY
print(f"{int('$BYTES') / (1024 * 1024):.1f}")
PY
)"
STAMP="$(date -u +"%Y-%m-%dT%H:%M:%SZ")"

WORKDIR="$(mktemp -d "${TMPDIR:-/tmp}/noota-pages.XXXXXX")"
cleanup() { rm -rf "$WORKDIR"; }
trap cleanup EXIT

echo "→ cloning $PAGES_REPO ($PAGES_BRANCH)"
git clone --depth 1 --branch "$PAGES_BRANCH" "$PAGES_REPO" "$WORKDIR/site"
SITE="$WORKDIR/site/$SITE_PATH"
mkdir -p "$SITE"

echo "→ copying $(basename "$DMG") → $VERSIONED + $LATEST"
cp "$DMG" "$SITE/$VERSIONED"
cp "$DMG" "$SITE/$LATEST"

# Drop older versioned builds for the same arch (keep latest + current versioned).
find "$SITE" -maxdepth 1 -type f -name "Noota_*_${ARCH}.dmg" ! -name "$VERSIONED" ! -name "$LATEST" -print -delete || true

python3 - <<PY
import json, re
from pathlib import Path

site = Path("$SITE")
index = site / "index.html"
version = "$VERSION"
latest = "$LATEST"
versioned = "$VERSIONED"
size_mb = "$SIZE_MB"
stamp = "$STAMP"
arch = "$ARCH"

meta = {
    "name": "Noota",
    "version": version,
    "arch": arch,
    "dmg": latest,
    "dmgVersioned": versioned,
    "sizeMb": float(size_mb),
    "updatedAt": stamp,
    "url": f"https://robikurniawan.github.io/noota/{latest}",
}
(site / "version.json").write_text(json.dumps(meta, indent=2) + "\n")

if index.exists():
    html = index.read_text()
    html = re.sub(r'href="\./Noota_[^"]+\.dmg"', f'href="./{latest}"', html)
    meta_line = (
        f'Apple Silicon · v<span data-noota-version>{version}</span> · '
        f'{size_mb} MB · free'
    )
    if "data-noota-version" in html:
        html = re.sub(
            r"Apple Silicon · v<span data-noota-version>[^<]*</span> · [0-9.]+ MB · free",
            meta_line,
            html,
            count=1,
        )
        html = re.sub(
            r'(<[^>]*data-noota-version[^>]*>)([^<]*)(</[^>]+>)',
            rf"\g<1>{version}\g<3>",
            html,
            count=1,
        )
    else:
        html = html.replace("Apple Silicon · DMG · free", meta_line, 1)
    index.write_text(html)
    print(f"→ updated {index}")
else:
    print(f"warn: missing {index}; uploaded DMG only")

print(json.dumps(meta, indent=2))
PY

cd "$WORKDIR/site"
git config user.name "${GIT_AUTHOR_NAME:-Noota Release}"
git config user.email "${GIT_AUTHOR_EMAIL:-noreply@robikurniawan.github.io}"

git add "$SITE_PATH"
if git diff --cached --quiet; then
  echo "→ nothing to commit (site already up to date)"
  exit 0
fi

git commit -m "Release Noota ${VERSION} (${ARCH} DMG)"
echo "→ pushing to $PAGES_REPO"
git push origin "HEAD:$PAGES_BRANCH"
echo "✓ published https://robikurniawan.github.io/noota/$LATEST"
