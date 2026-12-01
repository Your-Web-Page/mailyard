# Puts the project's pinned Node runtime (see .node-version) on PATH.
# Usage: source scripts/env.sh && npm run dev
NODE_DIR="${APPDATA:-$HOME/AppData/Roaming}/fnm/node-versions/v24.22.3/installation"
if [ -d "$NODE_DIR" ]; then
  export PATH="$NODE_DIR:$PATH"
fi
