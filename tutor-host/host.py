#!/opt/homebrew/bin/python3
"""Launch the fixed Uni Hub ChatGPT native host. No model or shell commands."""
import os
from pathlib import Path
import sys
ORIGIN = 'chrome-extension://YOUR_EXTENSION_ID/'
if len(sys.argv) != 2 or sys.argv[1] != ORIGIN:
    sys.exit(1)
node = Path.home() / '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/bin/node'
script = Path(__file__).resolve().with_name('chatgpt-host.mjs')
os.execv(str(node), [str(node), str(script), ORIGIN])
