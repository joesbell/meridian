#!/usr/bin/env bash
# Verify the staged snapshot rather than a mixture of staged and unstaged files.
set -euo pipefail
root=$(git rev-parse --show-toplevel)
cd "$root"
git diff --cached --check
command -v gitleaks >/dev/null || { echo "需要安装 Gitleaks" >&2; exit 1; }
gitleaks git --staged --redact --no-banner
export python="$root/.venv/bin/python"
audit="${PIP_AUDIT:-$(command -v pip-audit || true)}"
if [[ -z "$audit" ]]; then audit="$(git rev-parse --absolute-git-dir)/meridian-verify/python/bin/pip-audit"; fi
[[ -x "$audit" && -x "$python" ]] || { echo "需要 pip-audit 和项目的 .venv 环境" >&2; exit 1; }

export audit
# Keep generated files and dependency installs out of the checkout.
python3 -c '
import subprocess, tempfile
with tempfile.TemporaryDirectory(prefix="meridian-check-") as snapshot:
    subprocess.run(["git", "checkout-index", "--all", "--prefix=" + snapshot + "/"], check=True)
    result = subprocess.run(["bash", "-seu", "-o", "pipefail"], cwd=snapshot)
raise SystemExit(result.returncode)
' <<'CHECKS'
gitleaks dir . --redact --no-banner
echo "检查暂存版本的 Node.js 和 Python 依赖"
npm audit --audit-level=moderate
uv pip compile --python-platform=x86_64-unknown-linux-gnu --python-version=3.12 --quiet \
  --no-header --no-annotate --generate-hashes requirements.txt -o linux-deps.txt
"$audit" --disable-pip --require-hashes --progress-spinner off -r linux-deps.txt
echo "验证干净安装、生产构建和测试"
npm ci --prefer-offline --no-fund --no-audit
npm run build
npm run test:sites
node --test tests/*.test.mjs
"$python" -B -m unittest discover -s tests
for file in scripts/*.sh; do bash -n "$file"; done
test -s dist/client/index.html
test -s dist/server/index.js
test -s dist/.openai/hosting.json
CHECKS
