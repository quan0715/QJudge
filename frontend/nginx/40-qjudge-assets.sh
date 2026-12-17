#!/bin/sh
# Keep only versioned assets, never an old index.html. A restart of the same
# image must not evict a release. The frontend has one writer per Compose stack.
set -eu
cd /var/lib/qjudge-builds || exit 0
html=/usr/share/nginx/html
version=$(sha256sum "$html/index.html" | cut -d' ' -f1)
if [ -f current/version ] && [ "$(cat current/version)" = "$version" ]; then
    exit 0
fi

# Stage a complete generation before rotating the dedicated asset cache.
rm -rf staging
mkdir staging
cp -R "$html/assets" staging/assets
printf '%s\n' "$version" > staging/version
rm -rf older
if [ -d previous ]; then mv previous older; fi
if [ -d current ]; then mv current previous; fi
mv staging current
