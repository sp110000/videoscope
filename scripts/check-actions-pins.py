#!/usr/bin/env python3
"""Fail if GitHub workflows reference actions by movable tags/branches."""
from pathlib import Path
import re
import sys

bad = []
for path in Path('.github/workflows').glob('*.y*ml'):
    for number, line in enumerate(path.read_text().splitlines(), 1):
        match = re.search(r'uses:\s*([^\s#]+)', line)
        if not match:
            continue
        reference = match.group(1)
        action_ref = reference.rsplit('@', 1)[-1]
        if not re.fullmatch(r'[0-9a-f]{40}', action_ref):
            bad.append(f'{path}:{number}: action reference is not a full pinned SHA')
if bad:
    print('\n'.join(bad))
    raise SystemExit(1)
print('All workflow actions use full 40-character commit references.')
