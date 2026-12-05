#!/usr/bin/env bash
set -euo pipefail

python -m pip install -r backend/requirements.txt
(
    cd frontend
    yarn install --frozen-lockfile --non-interactive
    CI=true yarn build
)
