#!/usr/bin/env bash
# يشغّل كل اختبارات المشروع (مرحلة بعد مرحلة) ويطبع ملخصًا. التشغيل من مجلد desktop:  bash tests/run-all.sh
# المتطلبات: npm ci • pip install playwright && playwright install chromium • (لاختبار Electron) node node_modules/electron/install.js + Xvfb على لينكس
# المخرجات تُبثّ حيّة إلى السجل وتُحفظ أيضًا في tests/.last-logs/ (مستثناة من git) حتى لا تضيع عند إلغاء المهمة.
cd "$(dirname "$0")/.." || exit 1
set -o pipefail
mkdir -p tests/.last-logs
fail=0; ok=0
run() { local name="$1"; shift; local slug; slug=$(printf '%s' "$name" | tr -cs 'A-Za-z0-9_.-' '_'); if "$@" 2>&1 | tee "/tmp/aman-test.$$.log" | tee "tests/.last-logs/$slug.log"; then ok=$((ok+1)); echo "✔ $name"; else fail=$((fail+1)); echo "✘ $name"; tail -15 "/tmp/aman-test.$$.log"; fi; }
run "library" node tests/library.test.js
run "updater" node tests/update/updater.test.mjs
run "phase1 (Vue lint/forms)" node tests/phase1/run.mjs
run "phase2" python3 tests/phase2/run.py
run "phase3" python3 tests/phase3/run.py
run "phase4" python3 tests/phase4/run.py
run "phase4 scan" python3 tests/phase4/scan.py
run "phase5" python3 tests/phase5/run.py
run "phase5 fixes" python3 tests/phase5/fixes.py
run "phase5 scanwatch" node tests/phase5/scanwatch.test.mjs
run "phase6" python3 tests/phase6/run.py
run "phase7 datastore" node tests/phase7/datastore.test.mjs
run "phase7 sqljs-shim" node tests/phase7/sqljs-shim.test.mjs
run "phase7 page" python3 tests/phase7/run.py
run "golden (matching)" node tests/golden/run.mjs
# golden (wave4) هنا لا بعد wave3: سطر packaging (PR 45) أُضيف بعد wave3، فوضع wave4 في الموضع نفسه يعيد التعارض عند كل دمج مع main.
run "golden (wave4)" node tests/golden/wave4-run.mjs
run "golden (wave5)" node tests/golden/wave5-run.mjs
run "golden (wave1)" node tests/golden/wave1-run.mjs
run "golden (wave2a)" node tests/golden/wave2a-run.mjs
run "golden (wave2b)" node tests/golden/wave2b-run.mjs
run "golden (wave2c)" node tests/golden/wave2c-run.mjs
run "golden (wave3)" node tests/golden/wave3-run.mjs
run "golden (form2)" node tests/golden/form2-run.mjs
run "golden (monthly)" node tests/golden/monthly-run.mjs
run "golden (dated-rules)" node tests/golden/dated-rules-run.mjs
run "golden (share)" node tests/golden/share-run.mjs
run "golden (voice)" node tests/golden/voice-run.mjs
run "golden (nosi-notify)" node tests/golden/nosi-notify-run.mjs
run "golden (task-notify)" node tests/golden/task-notify-run.mjs
run "golden (absence)" node tests/golden/absence-run.mjs
run "golden (dup-exit)" node tests/golden/dup-exit-run.mjs
run "golden (bank-codes)" node tests/golden/bank-codes-run.mjs
run "golden (brand)" node tests/golden/brand-run.mjs
run "golden (packaging)" node tests/golden/packaging-run.mjs
run "phase9 lock" python3 tests/phase9/lock.py
run "phase9 sync" python3 tests/phase9/sync.py
run "recover" node tests/recover/recover.test.mjs
run "recover page" python3 tests/recover/page.py
run "security: secrets vault" node tests/sec/secrets.test.mjs
run "app paths in library" node tests/sec/apppaths.test.mjs
run "security: rules" node tests/sec/security.test.mjs
run "security: gemini client" node tests/sec/gemini.test.mjs
if [ -x node_modules/electron/dist/electron ] && { [ -n "$DISPLAY" ] || command -v xvfb-run >/dev/null; }; then
  if [ -n "$DISPLAY" ]; then run "security: Electron smoke" timeout 600 python3 tests/sec/electron-smoke.py; else run "security: Electron smoke" xvfb-run -a timeout 600 python3 tests/sec/electron-smoke.py; fi
else echo "- تخطّي اختبار Electron (لا ملف Electron أو لا شاشة)"; fi
echo "== نجح $ok • فشل $fail"; exit $((fail>0))
