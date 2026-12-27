"""Validation of the decisions a teacher posts for paused tool calls."""

from __future__ import annotations

import pytest

from application.approval_decisions import InvalidApprovalDecision, resolve_decisions

UPDATE = {"name": "qjudge_exam", "args": {"action": "update", "contest_id": "c1", "question_id": "q1", "score": 10, "prompt": "P"}}
CREATE = {"name": "qjudge_exam", "args": {"action": "create", "contest_id": "c1", "question_type": "essay", "prompt": "P"}}
BATCH = {"name": "qjudge_exam", "args": {"action": "batch_create", "contest_id": "c1", "items": [{"prompt": "A"}, {"prompt": "B"}]}}


def edit(args):
    return [{"type": "edit", "args": args}]


def without(args, key):
    return {name: value for name, value in args.items() if name != key}


def test_edit_may_change_add_or_drop_question_fields():
    args = {"action": "update", "contest_id": "c1", "question_id": "q1", "score": 6, "explanation": "E", "existing_grades_action": "keep"}
    assert resolve_decisions([UPDATE], edit(args)) == [
        {"type": "edit", "edited_action": {"name": "qjudge_exam", "args": args}}
    ]


@pytest.mark.parametrize("change", [
    {"contest_id": "c2"}, {"question_id": "q2"}, {"action": "delete"}, {"items": []}, {"unknown": 1},
])
def test_edit_cannot_change_the_target(change):
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([UPDATE], edit({**UPDATE["args"], **change}))


@pytest.mark.parametrize("key", ["action", "contest_id", "question_id"])
@pytest.mark.parametrize("value", [None, 1, True, ["c1"], {"id": "c1"}])
def test_edit_cannot_retype_the_target(key, value):
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([UPDATE], edit({**UPDATE["args"], key: value}))


@pytest.mark.parametrize("key", ["action", "contest_id", "question_id"])
def test_edit_cannot_drop_the_target(key):
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([UPDATE], edit(without(UPDATE["args"], key)))


def test_target_comparison_does_not_equate_booleans_with_numbers():
    request = {**UPDATE, "args": {**UPDATE["args"], "question_id": 1}}
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([request], edit({**request["args"], "question_id": True}))


def test_edit_cannot_add_a_target_the_request_did_not_have():
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([CREATE], edit({**CREATE["args"], "question_id": "q1"}))


@pytest.mark.parametrize("args", [
    {"action": "update", "contest_id": "c1", "question_id": "q1", "existing_grades_action": "keep"},
    {"action": "update", "contest_id": "c1", "question_id": "q1", "prompt": None},
])
def test_edit_must_keep_at_least_one_question_field(args):
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([UPDATE], edit(args))


@pytest.mark.parametrize("fields", [
    {"score": 6, "correct_answer": [0, "2"], "options": ["A", "B"]},
    {"correct_answer": 0},
    {"correct_answer": "text"},
    {"prompt": "P", "explanation": None},
])
def test_edit_accepts_every_question_field_value_the_tool_takes(fields):
    args = {"action": "update", "contest_id": "c1", "question_id": "q1", **fields}
    [resolved] = resolve_decisions([UPDATE], edit(args))
    assert resolved["edited_action"]["args"] == args


@pytest.mark.parametrize("fields", [
    {"question_type": 1}, {"prompt": {"text": "P"}}, {"explanation": ["E"]},
    {"score": True}, {"score": "6"}, {"score": 6.5}, {"score": 0}, {"score": -1},
    {"options": "AB"}, {"options": ["A", 1]},
    {"correct_answer": True}, {"correct_answer": [True]}, {"correct_answer": 1.0}, {"correct_answer": {"index": 1}},
])
def test_question_fields_must_have_the_tool_types(fields):
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([UPDATE], edit({**UPDATE["args"], **fields}))
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([BATCH], edit({**BATCH["args"], "items": [{"prompt": "A", **fields}]}))


@pytest.mark.parametrize("value", ["delete", "", 1, ["keep"], {"action": "keep"}])
def test_existing_grades_action_must_be_a_known_value(value):
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([UPDATE], edit({**UPDATE["args"], "existing_grades_action": value}))


@pytest.mark.parametrize("request_", [CREATE, BATCH])
def test_existing_grades_action_is_only_allowed_on_update(request_):
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([request_], edit({**request_["args"], "existing_grades_action": "keep"}))


@pytest.mark.parametrize("value", ["regrade", "keep", "mark_pending"])
def test_grade_handling_filled_in_by_the_model_cannot_be_approved(value):
    request = {**UPDATE, "args": {**UPDATE["args"], "existing_grades_action": value}}
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([request], [{"type": "approve"}])
    # An edit is the teacher's own choice, with or without the field.
    for args in (request["args"], UPDATE["args"]):
        [resolved] = resolve_decisions([request], edit(args))
        assert resolved["edited_action"]["args"] == args
    assert resolve_decisions([request], [{"type": "reject"}]) == [{"type": "reject"}]


def test_update_with_null_grade_handling_can_be_approved():
    request = {**UPDATE, "args": {**UPDATE["args"], "existing_grades_action": None}}
    assert resolve_decisions([request], [{"type": "approve"}]) == [{"type": "approve"}]


def test_create_may_be_edited():
    args = {**CREATE["args"], "prompt": "Clearer", "score": 5}
    [resolved] = resolve_decisions([CREATE], edit(args))
    assert resolved == {"type": "edit", "edited_action": {"name": "qjudge_exam", "args": args}}


@pytest.mark.parametrize("count", [0, 3])
def test_batch_create_cannot_grow_or_become_empty(count):
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([BATCH], edit({**BATCH["args"], "items": [{"prompt": "A"}] * count}))


def test_batch_create_may_drop_questions():
    args = {**BATCH["args"], "items": [{"prompt": "B", "score": 5}]}
    [resolved] = resolve_decisions([BATCH], edit(args))
    assert resolved["edited_action"] == {"name": "qjudge_exam", "args": args}


@pytest.mark.parametrize("items", [
    None, {"prompt": "A"}, "AB", ["A"], [None], [{}],
    [{"prompt": "A", "contest_id": "c2"}], [{"prompt": "A", "existing_grades_action": "keep"}],
])
def test_batch_items_may_only_hold_question_fields(items):
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([BATCH], edit({**BATCH["args"], "items": items}))


def test_batch_create_does_not_take_question_fields_beside_items():
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([BATCH], edit({**BATCH["args"], "prompt": "A"}))


def test_edit_keeps_the_requested_mode():
    request = {**BATCH, "args": {**BATCH["args"], "mode": "append"}}
    [resolved] = resolve_decisions([request], edit(request["args"]))
    assert resolved["edited_action"]["args"]["mode"] == "append"


def test_overwrite_batch_can_be_approved_but_not_edited():
    request = {**BATCH, "args": {**BATCH["args"], "mode": "overwrite"}}
    assert resolve_decisions([request], [{"type": "approve"}]) == [{"type": "approve"}]
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([request], edit(request["args"]))


@pytest.mark.parametrize(("original", "edited"), [
    ({}, {"mode": "overwrite"}),
    ({}, {"mode": "append"}),
    ({}, {"mode": None}),
    ({"mode": "append"}, {"mode": "overwrite"}),
    ({"mode": "append"}, {}),
])
def test_edit_cannot_change_the_mode(original, edited):
    request = {**BATCH, "args": {**BATCH["args"], **original}}
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([request], edit({**BATCH["args"], **edited}))


@pytest.mark.parametrize("request_", [
    {"name": "qjudge_exam", "args": {"action": "delete", "contest_id": "c1", "question_id": "q1"}},
    {"name": "qjudge_exam", "args": {"action": "import_from_bank", "contest_id": "c1", "items": [{"question_id": "q1"}]}},
    {"name": "qjudge_grading", "args": {"action": "grade"}},
    {"name": "qjudge_coding_problems", "args": {"action": "update", "prompt": "P"}},
    {"name": "qjudge_exam", "args": {"action": ["update"], "prompt": "P"}},
])
def test_other_actions_cannot_be_edited(request_):
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([request_], edit(request_["args"]))


@pytest.mark.parametrize("decision", [
    {"type": "edit"}, {"type": "edit", "args": None}, {"type": "edit", "args": []}, {"type": "maybe"}, {},
])
def test_malformed_decisions_are_rejected(decision):
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([UPDATE], [decision])


def test_tool_name_always_comes_from_the_request():
    decision = {
        "type": "edit",
        "args": UPDATE["args"],
        "name": "qjudge_grading",
        "edited_action": {"name": "qjudge_grading", "args": {"action": "ungrade"}},
    }
    assert resolve_decisions([UPDATE], [decision]) == [
        {"type": "edit", "edited_action": {"name": "qjudge_exam", "args": UPDATE["args"]}}
    ]


def test_decision_count_must_match():
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([UPDATE, BATCH], [{"type": "approve"}])


def test_each_decision_is_checked_against_its_own_request():
    decisions = [
        {"type": "reject", "message": "Harder options"},
        *edit(CREATE["args"]),
        {"type": "approve"},
    ]
    assert resolve_decisions([UPDATE, CREATE, BATCH], decisions) == [
        {"type": "reject", "message": "Harder options"},
        {"type": "edit", "edited_action": {"name": "qjudge_exam", "args": CREATE["args"]}},
        {"type": "approve"},
    ]
    with pytest.raises(InvalidApprovalDecision):
        resolve_decisions([CREATE, UPDATE, BATCH], decisions)


@pytest.mark.parametrize("message", [{}, {"message": None}, {"message": "  "}])
def test_reject_without_a_comment_has_no_message(message):
    assert resolve_decisions([UPDATE], [{"type": "reject", **message}]) == [{"type": "reject"}]
