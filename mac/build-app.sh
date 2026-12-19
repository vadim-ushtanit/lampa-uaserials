#!/bin/sh
# Compiles the control app to ~/Applications/Lampa UASerials Proxy.app
set -e
cd "$(dirname "$0")"
mkdir -p "$HOME/Applications"
APP="$HOME/Applications/Lampa UASerials Proxy.app"
rm -rf "$APP"
osacompile -o "$APP" LampaProxy.applescript
echo "built: $APP"
