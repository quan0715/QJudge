from types import SimpleNamespace
from unittest.mock import Mock

import pytest
from rest_framework.permissions import AllowAny, IsAuthenticated

from apps.users.views import action_link as links


@pytest.fixture
def lookup(monkeypatch):
    teacher = Mock(return_value=None)
    room = Mock(return_value=None)
    monkeypatch.setattr(links.EmailAuthService, "get_teacher_activation_invite_by_token", teacher)
    monkeypatch.setattr(links, "_find_classroom_by_token", room)
    return teacher, room


@pytest.mark.parametrize("view, method", [(links.ActionLinkInspectView, "get"), (links.ActionLinkRedeemView, "post")])
@pytest.mark.parametrize("token, status, code", [("  ", 400, "token_required"), (" unknown ", 404, "action_link_not_found")])
def test_invalid_tokens_have_the_same_error_contract(view, method, token, status, code, lookup):
    response = getattr(view(), method)(SimpleNamespace(), token)
    assert response.status_code == status
    assert response.data["errors"][0]["code"] == code
    for query in lookup:
        if status == 400:
            query.assert_not_called()
        else:
            query.assert_called_once_with("unknown")


@pytest.mark.parametrize("is_teacher", [True, False])
def test_inspection_and_redemption_dispatch_separately(monkeypatch, lookup, is_teacher):
    assert links.ActionLinkInspectView.permission_classes == [AllowAny]
    assert links.ActionLinkRedeemView.permission_classes == [IsAuthenticated]
    request, target = SimpleNamespace(), object()
    teacher, room = lookup
    (teacher if is_teacher else room).return_value = target
    payload = Mock(return_value={"valid": True})
    monkeypatch.setattr(links, "_teacher_action_link_payload" if is_teacher else "_classroom_action_link_payload", payload)
    view = links.ActionLinkRedeemView()
    redeem = Mock()
    monkeypatch.setattr(view, "_redeem_teacher_activation" if is_teacher else "_redeem_classroom_join", redeem)
    assert links.ActionLinkInspectView().get(request, " token ").data == {"valid": True}
    payload.assert_called_once_with(target, request)
    redeem.assert_not_called()
    assert view.post(request, " token ") is redeem.return_value
    redeem.assert_called_once_with(request, target)
    if is_teacher:
        room.assert_not_called()
    else:
        room.assert_called_with("token")
