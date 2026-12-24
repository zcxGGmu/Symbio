#!/bin/zsh
set -eu
cd "${0:A:h}"
exec "./Symbio.app/Contents/MacOS/Symbio" --quit
