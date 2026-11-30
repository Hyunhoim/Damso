"""Regression checks for recovery paths surfaced by the full app audit."""

import uuid
from concurrent.futures import ThreadPoolExecutor

from app.domain_models import ProcessingJob
from app.utils import generate_password_reset_token
from integration.test_flows import API, draft, pair


def test_replaced_input_does_not_expose_failed_jobs_from_older_revisions(client, db):
    parent, _ = pair(client)
    answer = draft(client, parent, text="시장에 다녀왔어요.")
    state = client.get(
        f"{API}/answers/{answer['id']}/processing", headers=parent["headers"]
    ).json()
    job = db.get(ProcessingJob, uuid.UUID(state["jobs"][0]["id"]))
    job.status = "failed"
    job.error_code = "PROVIDER_TIMEOUT"
    db.add(job)
    db.commit()
    changed = client.post(
        f"{API}/answers/{answer['id']}/replace-input",
        headers=parent["headers"],
        json={"text": "오늘은 도서관에 갔어요."},
    )
    assert changed.status_code == 200
    state = client.get(
        f"{API}/answers/{answer['id']}/processing", headers=parent["headers"]
    ).json()
    assert len(state["jobs"]) == 1
    assert state["jobs"][0]["revision"] == changed.json()["revision"]
    assert state["jobs"][0]["error_code"] is None


def test_input_history_is_private_and_restore_preserves_both_versions(client):
    parent, child = pair(client)
    answer = draft(client, parent, text="시장에 다녀왔어요.")
    url = f"{API}/answers/{answer['id']}"
    assert (
        client.post(
            url + "/replace-input",
            headers=parent["headers"],
            json={"text": "도서관에 갔어요."},
        ).status_code
        == 200
    )
    history = client.get(url + "/input-history", headers=parent["headers"]).json()
    assert len(history) == 1 and history[0]["original_text"] == "시장에 다녀왔어요."
    assert (
        client.get(url + "/input-history", headers=child["headers"]).status_code == 404
    )
    restored = client.post(
        url + f"/input-history/{history[0]['revision']}/restore",
        headers=parent["headers"],
    )
    assert (
        restored.status_code == 200
        and restored.json()["original_text"] == "시장에 다녀왔어요."
    )
    assert (
        len(client.get(url + "/input-history", headers=parent["headers"]).json()) == 2
    )


def test_password_recovery_without_mail_service_fails_clearly(client, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "SMTP_HOST", None)
    response = client.post(f"{API}/password-recovery/not-registered@example.com")
    assert response.status_code == 503
    assert response.json()["detail"] == "Email delivery is not configured"


def test_reset_link_is_single_use_even_for_simultaneous_requests(client):
    parent, _ = pair(client)
    token = generate_password_reset_token(parent["user"]["email"])

    def reset(_):
        return client.post(
            f"{API}/reset-password/",
            json={"token": token, "new_password": "Changed-safe-password-123!"},
        ).status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(reset, range(2))) == [200, 400]
    assert client.get(f"{API}/profile", headers=parent["headers"]).status_code == 401


def test_mail_rejection_does_not_claim_recovery_email_sent(client, monkeypatch):
    from types import SimpleNamespace

    from app.core.config import settings
    from integration.test_flows import account

    person = account(client)
    monkeypatch.setattr(settings, "SMTP_HOST", "127.0.0.1")
    monkeypatch.setattr(settings, "EMAILS_FROM_EMAIL", "test@example.com")
    monkeypatch.setattr(
        "emails.message.Message.send",
        lambda *_args, **_kwargs: SimpleNamespace(status_code=550),
    )
    response = client.post(f"{API}/password-recovery/{person['email']}")
    assert response.status_code == 503
    assert response.json()["detail"] == "Email delivery failed"


def test_draft_pagination_is_owner_scoped(client):
    parent, child = pair(client)
    answer = draft(client, parent, text="오늘 시장에 다녀왔어요.")
    headers = parent["headers"]
    assert (
        client.get(f"{API}/answers/drafts?limit=1", headers=headers).json()[0]["id"]
        == answer["id"]
    )
    assert client.get(f"{API}/answers/drafts?skip=1", headers=headers).json() == []
    assert client.get(f"{API}/answers/drafts", headers=child["headers"]).json() == []
