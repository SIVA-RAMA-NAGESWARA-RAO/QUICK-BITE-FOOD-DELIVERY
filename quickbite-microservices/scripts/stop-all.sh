#!/usr/bin/env bash
cd "$(dirname "$0")/.."
[ -f logs/pids ] && xargs -r kill < logs/pids 2>/dev/null
rm -f logs/pids
echo "QuickBite services stopped."
