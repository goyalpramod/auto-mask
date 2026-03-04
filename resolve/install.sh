#!/bin/bash
# Install AutoMask.lua + modules into DaVinci Resolve's scripts directory

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SOURCE_LUA="$SCRIPT_DIR/AutoMask.lua"
SOURCE_MODULES="$SCRIPT_DIR/modules"

RESOLVE_SCRIPTS_DIR="$HOME/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility"
RESOLVE_MODULES_DIR="$RESOLVE_SCRIPTS_DIR/modules"

if [ ! -d "$RESOLVE_SCRIPTS_DIR" ]; then
    echo "Creating Resolve scripts directory..."
    mkdir -p "$RESOLVE_SCRIPTS_DIR"
fi

# Install AutoMask.lua (symlink)
if [ -L "$RESOLVE_SCRIPTS_DIR/AutoMask.lua" ] || [ -f "$RESOLVE_SCRIPTS_DIR/AutoMask.lua" ]; then
    echo "Removing existing AutoMask.lua..."
    rm "$RESOLVE_SCRIPTS_DIR/AutoMask.lua"
fi
ln -s "$SOURCE_LUA" "$RESOLVE_SCRIPTS_DIR/AutoMask.lua"
echo "Installed AutoMask.lua -> $RESOLVE_SCRIPTS_DIR/AutoMask.lua"

# Install modules (symlink the whole directory)
if [ -L "$RESOLVE_MODULES_DIR" ] || [ -d "$RESOLVE_MODULES_DIR" ]; then
    echo "Removing existing modules directory..."
    rm -rf "$RESOLVE_MODULES_DIR"
fi
ln -s "$SOURCE_MODULES" "$RESOLVE_MODULES_DIR"
echo "Installed modules/ -> $RESOLVE_MODULES_DIR"

echo ""
echo "Done! Access in DaVinci Resolve via: Workspace > Scripts > AutoMask"
echo "The script will start an HTTP server on port 56070."
