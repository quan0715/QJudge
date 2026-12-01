# QJudge Load Test

200 人考試壓力測試（Locust）。環境建立、執行與清理請看 [壓測流程](../docs/loadtest.md)。

監考採證由 [Resident Integrity](../docs/deployment/integrity-resident-dev.md) 處理。瀏覽器媒體容量的驗收條件見 [LiveKit 容量測試](livekit/README.md)。

## Quick Start

每次開始獨立測試前，先在隔離 stack 執行 `python manage.py seed_loadtest_data`，讓本輪使用的學生帳號可以開始考試。

```bash
pip install -r loadtest/requirements.txt

# Paper exam（auto-save + contest/info fetch）
cd loadtest
LT_CONTEST_NAME="Load Test Exam" locust -f locust_paper_exam.py --users 50 --spawn-rate 5 --run-time 3m --headless --host http://localhost:8080

# Coding exam（含 /submissions/）
LT_CONTEST_NAME="Load Test Coding" locust -f locustfile.py ExamStudentUser --users 50 --spawn-rate 5 --run-time 3m --headless --host http://localhost:8080
```
