#!/bin/bash
# Install AutoMask.lua into DaVinci Resolve's scripts directory

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SOURCE="$SCRIPT_DIR/AutoMask.lua"

RESOLVE_SCRIPTS_DIR="$HOME/Library/Application Support/Blackmagic Design/DaVinci Resolve/Fusion/Scripts/Utility"

if [ ! -d "$RESOLVE_SCRIPTS_DIR" ]; then
    echo "Creating Resolve scripts directory..."
    mkdir -p "$RESOLVE_SCRIPTS_DIR"
fi

if [ -L "$RESOLVE_SCRIPTS_DIR/AutoMask.lua" ] || [ -f "$RESOLVE_SCRIPTS_DIR/AutoMask.lua" ]; then
    echo "Removing existing AutoMask.lua..."
    rm "$RESOLVE_SCRIPTS_DIR/AutoMask.lua"
fi

ln -s "$SOURCE" "$RESOLVE_SCRIPTS_DIR/AutoMask.lua"
echo "Installed AutoMask.lua -> $RESOLVE_SCRIPTS_DIR/AutoMask.lua"
echo ""
echo "Access in DaVinci Resolve via: Workspace > Scripts > AutoMask"
