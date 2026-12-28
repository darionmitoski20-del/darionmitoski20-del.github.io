#!/usr/bin/env bash
# Ја снима состојбата во посебна гранка, за да не се судира со Пулс на main.
set -euo pipefail
blob=$(git hash-object -w "$STATE_FILE")
tree=$(printf '100644 blob %s\tstate.json\n' "$blob" | git mktree)
commit=$(git -c user.name=mem-bot -c user.email=mem-bot@users.noreply.github.com commit-tree "$tree" -m "Мем-бот: состојба [skip ci]")
git push -q --force origin "$commit:refs/heads/mem-bot-data"
