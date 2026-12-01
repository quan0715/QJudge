"""Shared constants and payload builders for load-test scenarios."""
from itertools import cycle

import os
import random

# Contest name created by seed_loadtest_data
# - Paper exam default: "Load Test Exam"
# - Coding contest: set LT_CONTEST_NAME="Load Test Coding"
CONTEST_NAME = os.getenv("LT_CONTEST_NAME", "Load Test Exam")

# Populated at runtime by the first user that fetches the contest list
CONTEST_ID: str | None = None

NUM_STUDENTS = 200
STUDENT_PASSWORD = "loadtest123"


_student_indices = cycle(range(1, NUM_STUDENTS + 1))


def next_student_email() -> str:
    return f"lt_{next(_student_indices):03d}@test.com"


def discover_contest(client) -> str | None:
    global CONTEST_ID
    if CONTEST_ID is None:
        page = 1
        while True:
            resp = client.get("/api/v1/contests/",
                              params={"scope": "visible", "page": page, "search": CONTEST_NAME},
                              name="/api/v1/contests/")
            if resp.status_code != 200:
                break
            data = resp.json()
            rows = data if isinstance(data, list) else data.get("results", [])
            for row in rows:
                if row.get("name") == CONTEST_NAME:
                    CONTEST_ID = row["id"]
                    return CONTEST_ID
            if isinstance(data, list) or not data.get("next"):
                break
            page += 1
    return CONTEST_ID


# ---- Payload builders ----

CPP_SOLUTIONS = {
    "A+B Problem": '#include <iostream>\nusing namespace std;\nint main(){int a,b;cin>>a>>b;cout<<a+b<<endl;}',
    "Hello World": '#include <iostream>\nusing namespace std;\nint main(){cout<<"Hello, World!"<<endl;}',
    "Factorial": '#include <iostream>\nusing namespace std;\nint main(){int n;cin>>n;int r=1;for(int i=2;i<=n;i++)r*=i;cout<<r<<endl;}',
}


def random_submission_payload(contest_id: str, contest_problems: list[dict]) -> dict | None:
    """Build a random submission payload from available contest problems."""
    if not contest_problems:
        return None
    prob = random.choice(contest_problems)
    title = prob.get("title", "")
    code = CPP_SOLUTIONS.get(title, CPP_SOLUTIONS["A+B Problem"])
    # Contest detail returns both:
    # - id: contest-problem relation id
    # - problem_id: real problem pk required by /submissions/
    problem_pk = prob.get("problem_id")
    if not problem_pk:
        return None
    return {
        "problem": problem_pk,
        "contest": contest_id,
        "code": code,
        "language": "cpp",
    }


def random_exam_answer_payload(exam_questions: list[dict]) -> dict | None:
    """Build a random exam-answer payload."""
    if not exam_questions:
        return None
    q = random.choice(exam_questions)
    qtype = q.get("question_type", "single_choice")
    options = q.get("options", [])

    if qtype == "true_false":
        answer = {"selected": random.randrange(2)}
    elif qtype in ("single_choice", "multiple_choice"):
        if not options:
            return None
        if qtype == "single_choice":
            answer = {"selected": random.randrange(len(options))}
        else:
            count = random.randint(1, len(options))
            answer = {"selected": random.sample(range(len(options)), count)}
    else:
        text = f"loadtest answer {random.randint(1, 9999)}"
        if q.get("answer_format") == "open_document":
            answer = {"document": {"version": 1, "nodes": [
                {"type": "paragraph", "children": [{"type": "text", "text": text}]}
            ]}}
        else:
            answer = {"text": text}

    return {"question_id": q["id"], "answer": answer}
