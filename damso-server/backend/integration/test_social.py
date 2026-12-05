from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from sqlmodel import select

from app import social
from app.auth_sessions import secret_hash
from app.core.config import settings
from app.domain_models import SocialAttempt, SocialIdentity, now_utc
from app.models import User
from integration.test_flows import API, PASSWORD, account

PREFIX = API + "/login/social"
VERIFIER = "a" * 64
REDIRECT = "http://localhost:8081/auth/callback"


@pytest.fixture(autouse=True)
def providers(monkeypatch):
    for provider in social.PROVIDERS:
        monkeypatch.setattr(settings, provider.upper() + "_CLIENT_ID", "test-client")
        monkeypatch.setattr(
            settings, provider.upper() + "_CLIENT_SECRET", "test-secret"
        )
    monkeypatch.setattr(settings, "OAUTH_PUBLIC_BASE_URL", "http://127.0.0.1:8000")
    monkeypatch.setattr(
        social,
        "fetch_identity",
        lambda provider, code, state: social.Identity(
            subject=provider + ":" + code, name="소셜이름"
        ),
    )


def start(client, provider="kakao", headers=None, **overrides):
    response = client.post(
        f"{PREFIX}/{provider}/{'link/' if headers else ''}start",
        headers=headers,
        json={
            "redirect_uri": REDIRECT,
            "code_challenge": social.challenge(VERIFIER),
            **overrides,
        },
    )
    assert response.status_code == 200, response.text
    url = response.json()["authorization_url"]
    return parse_qs(urlsplit(url).query)["state"][0]


def authorize(client, provider="kakao", code="person", headers=None):
    state = start(client, provider, headers)
    response = client.get(
        f"{PREFIX}/{provider}/callback",
        params={"state": state, "code": code},
        follow_redirects=False,
    )
    assert response.status_code == 303
    query = parse_qs(urlsplit(response.headers["location"]).query)
    assert (
        set(query) == {"ticket"} and "access_token" not in response.headers["location"]
    )
    return {"ticket": query["ticket"][0], "verifier": VERIFIER}


def signup(client, proof, role="child"):
    return client.post(
        PREFIX + "/signup",
        json={**proof, "full_name": "가족이름", "role": role, "consent": True},
    )


def headers(result):
    return {"Authorization": "Bearer " + result["tokens"]["access_token"]}


@pytest.mark.parametrize("provider", social.PROVIDERS)
def test_social_signup_without_email_returns_normal_session_and_repeat_login_same_user(
    client, db, provider
):
    proof = authorize(client, provider)
    initial = client.post(PREFIX + "/exchange", json=proof)
    assert initial.json() == {
        "status": "signup",
        "name": "소셜이름",
        "provider": provider,
    }
    assert db.exec(select(User)).first() is None
    result = signup(client, proof)
    assert result.status_code == 200, result.text
    user = client.get(API + "/profile", headers=headers(result.json())).json()
    assert user["email"] is None and user["password_enabled"] is False
    assert user["role"] == "child" and user["full_name"] == "가족이름"
    assert (
        client.get(API + "/families/me", headers=headers(result.json())).json()[
            "status"
        ]
        == "unlinked"
    )
    assert signup(client, proof).status_code == 400
    again = client.post(PREFIX + "/exchange", json=authorize(client, provider))
    assert again.status_code == 200 and again.json()["status"] == "authenticated"
    assert (
        client.get(API + "/profile", headers=headers(again.json())).json()["id"]
        == user["id"]
    )
    assert len(db.exec(select(User)).all()) == 1


def test_redirect_state_provider_expiry_and_verifier_are_enforced(client, db):
    assert (
        client.post(
            PREFIX + "/kakao/start",
            json={
                "redirect_uri": "https://evil.example/auth/callback",
                "code_challenge": social.challenge(VERIFIER),
            },
        ).status_code
        == 422
    )
    assert (
        client.post(
            PREFIX + "/kakao/start",
            json={"redirect_uri": REDIRECT, "code_challenge": "x"},
        ).status_code
        == 422
    )
    state = start(client)
    assert (
        client.get(
            PREFIX + "/google/callback", params={"state": state, "code": "person"}
        ).status_code
        == 400
    )
    assert (
        client.get(
            PREFIX + "/kakao/callback", params={"state": "guessed", "code": "person"}
        ).status_code
        == 400
    )
    attempt = db.exec(
        select(SocialAttempt).where(SocialAttempt.state_hash == secret_hash(state))
    ).one()
    assert attempt.state_hash != state
    attempt.expires_at = now_utc() - timedelta(seconds=1)
    db.add(attempt)
    db.commit()
    assert (
        client.get(
            PREFIX + "/kakao/callback", params={"state": state, "code": "person"}
        ).status_code
        == 400
    )
    proof = authorize(client)
    assert (
        client.post(
            PREFIX + "/exchange", json={**proof, "verifier": "b" * 64}
        ).status_code
        == 400
    )
    assert signup(client, proof).status_code == 200


def test_cancel_callback_replay_and_provider_failure_do_not_create_accounts(
    client, db, monkeypatch
):
    state = start(client)
    url = PREFIX + "/kakao/callback"
    result = client.get(
        url, params={"state": state, "error": "access_denied"}, follow_redirects=False
    )
    assert result.status_code == 303 and "error=canceled" in result.headers["location"]
    assert client.get(url, params={"state": state, "code": "person"}).status_code == 400
    state = start(client)

    def unavailable(*_args):
        from fastapi import HTTPException

        raise HTTPException(502, "Provider error with secret must not be returned")

    monkeypatch.setattr(social, "fetch_identity", unavailable)
    failed = client.get(
        url, params={"state": state, "code": "person"}, follow_redirects=False
    )
    assert failed.headers["location"] == REDIRECT + "?error=provider_failed"
    assert db.exec(select(User)).first() is None


def test_signup_requires_explicit_role_name_and_consent(client):
    proof = authorize(client)
    for body in (
        {**proof, "full_name": "이름", "consent": True},
        {**proof, "full_name": "이름", "role": "admin", "consent": True},
        {**proof, "full_name": "이름", "role": "parent", "consent": False},
        {**proof, "full_name": "  ", "role": "parent", "consent": True},
    ):
        assert client.post(PREFIX + "/signup", json=body).status_code == 422


def test_matching_email_never_automatically_links_an_existing_family_account(
    client, db, monkeypatch
):
    person = account(client)
    monkeypatch.setattr(
        social,
        "fetch_identity",
        lambda *args: social.Identity(
            subject="google-person", email=person["email"], name="다른이름"
        ),
    )
    proof = authorize(client, "google")
    assert client.post(PREFIX + "/exchange", json=proof).status_code == 409
    assert signup(client, proof).status_code == 409
    assert db.exec(select(SocialIdentity)).first() is None
    assert (
        client.get(API + "/profile", headers=person["headers"]).json()["full_name"]
        == person["user"]["full_name"]
    )


def test_authenticated_link_rejects_other_user_and_unlink_revokes_sessions(client, db):
    person, attacker = account(client), account(client, "child")
    proof = authorize(client, headers=person["headers"])
    assert client.post(PREFIX + "/exchange", json=proof).status_code == 400
    assert (
        client.post(
            PREFIX + "/link/exchange", headers=attacker["headers"], json=proof
        ).status_code
        == 403
    )
    assert (
        client.post(
            PREFIX + "/link/exchange", headers=person["headers"], json=proof
        ).status_code
        == 200
    )
    linked = client.get(PREFIX + "/connections", headers=person["headers"]).json()
    assert linked["providers"][0]["connected"] is True
    repeat = client.post(PREFIX + "/exchange", json=authorize(client))
    assert (
        client.get(API + "/profile", headers=headers(repeat.json())).json()["id"]
        == person["user"]["id"]
    )
    assert (
        client.delete(
            PREFIX + "/connections/kakao", headers=person["headers"]
        ).status_code
        == 200
    )
    assert (
        client.get(API + "/profile", headers=headers(repeat.json())).status_code == 401
    )
    assert client.get(API + "/profile", headers=person["headers"]).status_code == 401
    assert not db.exec(select(SocialIdentity)).all()


def test_last_login_method_is_preserved_and_revoked_link_cannot_finish(client):
    result = signup(client, authorize(client)).json()
    auth = headers(result)
    assert client.delete(PREFIX + "/connections/kakao", headers=auth).status_code == 409
    proof = authorize(client, "google", headers=auth)
    assert client.post(API + "/login/logout-all", headers=auth).status_code == 200
    assert (
        client.post(PREFIX + "/link/exchange", headers=auth, json=proof).status_code
        == 401
    )


def test_ticket_is_single_use_under_concurrent_exchange(client):
    signup(client, authorize(client))
    proof = authorize(client)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(
                lambda _: client.post(PREFIX + "/exchange", json=proof).status_code,
                range(2),
            )
        )
    assert sorted(results) == [200, 400]


def test_retired_provider_cannot_authenticate_or_count_as_a_login_method(client, db):
    assert [item["provider"] for item in client.get(PREFIX + "/providers").json()] == [
        "kakao",
        "google",
    ]
    assert (
        client.post(
            PREFIX + "/naver/start",
            json={
                "redirect_uri": REDIRECT,
                "code_challenge": social.challenge(VERIFIER),
            },
        ).status_code
        == 422
    )
    proof = authorize(client, "google")
    attempt = db.exec(
        select(SocialAttempt).where(
            SocialAttempt.ticket_hash == secret_hash(proof["ticket"])
        )
    ).one()
    attempt.provider = "naver"
    db.add(attempt)
    db.commit()
    assert client.post(PREFIX + "/exchange", json=proof).status_code == 400
    assert signup(client, proof).status_code == 400

    result = signup(client, authorize(client, "google")).json()
    auth = headers(result)
    db.add(
        SocialIdentity(
            provider="naver", subject="retired", user_id=db.exec(select(User)).one().id
        )
    )
    db.commit()
    assert (
        client.delete(PREFIX + "/connections/google", headers=auth).status_code == 409
    )
    assert db.exec(
        select(SocialIdentity).where(SocialIdentity.provider == "naver")
    ).first()


def test_unconfigured_provider_and_social_only_password_reset_fail_safely(
    client, monkeypatch
):
    monkeypatch.setattr(settings, "GOOGLE_CLIENT_SECRET", "")
    status = client.get(PREFIX + "/providers").json()
    assert status[1]["configured"] is False
    assert (
        client.post(
            PREFIX + "/google/start",
            json={
                "redirect_uri": REDIRECT,
                "code_challenge": social.challenge(VERIFIER),
            },
        ).status_code
        == 503
    )
    result = signup(client, authorize(client)).json()
    assert (
        client.patch(
            API + "/users/me/password",
            headers=headers(result),
            json={"current_password": PASSWORD, "new_password": PASSWORD + "New"},
        ).status_code
        == 409
    )


@pytest.mark.parametrize(
    ("provider", "verified", "expected_email"),
    [
        ("google", True, "parent@example.com"),
        ("google", False, None),
        ("kakao", True, "parent@example.com"),
    ],
)
def test_real_adapter_exchanges_code_and_reads_only_authoritative_profile(
    provider, verified, expected_email
):
    # Restore the actual function replaced by the module fixture for this adapter test.
    import importlib

    original = importlib.reload(social).fetch_identity
    calls = []
    authorization = urlsplit(social.authorization_url(provider, "state"))
    query = parse_qs(authorization.query)
    assert query["redirect_uri"] == [social.callback_url(provider)]
    assert query["state"] == ["state"]
    if provider == "google":
        assert authorization.hostname == "accounts.google.com"
        assert query["scope"] == ["openid email profile"]
        assert query["code_challenge_method"] == ["S256"]
        assert query["code_challenge"] == [
            social.challenge(social.provider_verifier("state"))
        ]

    def send(request):
        calls.append(request)
        if str(request.url) == social.ENDPOINTS[provider][1]:
            assert request.method == "POST"
            body = parse_qs(request.content.decode())
            assert body["client_secret"] == ["test-secret"]
            assert body["redirect_uri"] == query["redirect_uri"]
            if provider == "google":
                assert body["code_verifier"] == [social.provider_verifier("state")]
            return httpx.Response(200, json={"access_token": "private-provider-token"})
        assert request.headers["Authorization"] == "Bearer private-provider-token"
        profile = {
            "google": {
                "sub": "subject",
                "email": "Parent@example.com",
                "email_verified": verified,
            },
            "kakao": {
                "id": 42,
                "kakao_account": {
                    "is_email_verified": True,
                    "is_email_valid": True,
                    "email": "Parent@example.com",
                    "profile": {"nickname": "부모"},
                },
            },
        }[provider]
        return httpx.Response(200, json=profile)

    identity = original(provider, "code", "state", transport=httpx.MockTransport(send))
    assert len(calls) == 2
    assert identity.email == expected_email


def test_pkce_sha256_matches_rfc_vector():
    verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
    assert social.challenge(verifier) == "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"


def test_callback_query_secrets_are_removed_from_uvicorn_access_logs():
    import logging

    from app.main import SocialCallbackLogFilter

    record = logging.LogRecord(
        "uvicorn.access",
        logging.INFO,
        "",
        0,
        "%s %s %s %s %s",
        (
            "client",
            "GET",
            "/api/v1/login/social/google/callback?code=secret&state=private",
            "1.1",
            303,
        ),
        None,
    )
    assert SocialCallbackLogFilter().filter(record)
    assert "secret" not in record.getMessage() and "private" not in record.getMessage()
