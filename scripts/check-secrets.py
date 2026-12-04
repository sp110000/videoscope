#!/usr/bin/env python3
"""Defensive secret-pattern scan: report locations only, never matched values."""
import re
import subprocess
import sys
from itertools import chain
from pathlib import Path

PATTERNS = [
    re.compile(rb'AIza[0-9A-Za-z_-]{30,}'),
    re.compile(rb'github_pat_[A-Za-z0-9_]{20,}'),
    re.compile(rb'gh[pousr]_[A-Za-z0-9]{30,}'),
    re.compile(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----'),
    re.compile(rb'(?i)(?:api[_-]?key|client[_-]?secret|access[_-]?token)\s*[:=]\s*["\']?[A-Za-z0-9_./+\-=]{20,}'),
]


def scan(label: str, blob: bytes) -> list[str]:
    findings = []
    for pattern in PATTERNS:
        for match in pattern.finditer(blob):
            line = blob.count(b'\n', 0, match.start()) + 1
            findings.append(f'{label}:{line} pattern={PATTERNS.index(pattern) + 1}')
    return findings


def main() -> int:
    findings: list[str] = []
    try:
        current = subprocess.run(['git', 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], check=True, stdout=subprocess.PIPE).stdout
        tracked_and_unignored = (name.decode(errors='replace') for name in current.split(b'\0') if name)
        local_credential_candidates = chain(
            (str(path) for path in Path('.').glob('.env*')),
            ('.streamlit/secrets.toml',),
        )
        for name in sorted(set(chain(tracked_and_unignored, local_credential_candidates))):
            try:
                path = Path(name)
                if path.is_symlink() or not path.is_file():
                    continue
                data = path.read_bytes()
            except OSError:
                continue
            findings.extend(scan(name, data))
        commits = subprocess.run(['git', 'rev-list', '--all', '--objects'], check=True, stdout=subprocess.PIPE).stdout
        objects = sorted({line.split(b' ', 1)[0].decode() for line in commits.splitlines() if line})
        for oid in objects:
            kind = subprocess.run(['git', 'cat-file', '-t', oid], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
            if kind.stdout.strip() != 'blob':
                continue
            data = subprocess.run(['git', 'cat-file', 'blob', oid], check=True, stdout=subprocess.PIPE).stdout
            findings.extend(scan(f'git-object:{oid[:12]}', data))
    except (subprocess.CalledProcessError, FileNotFoundError) as error:
        print(f'Scan could not complete: {type(error).__name__}', file=sys.stderr)
        return 2
    if findings:
        print('\n'.join(sorted(set(findings))))
        return 1
    print('No configured secret patterns found in the working tree or reachable Git objects.')
    return 0

if __name__ == '__main__':
    raise SystemExit(main())
