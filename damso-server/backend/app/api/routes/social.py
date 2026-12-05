import hmac
import secrets
from datetime import timedelta
from typing import Any, Literal
from urllib.parse import urlencode, urlsplit

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlmodel import col, delete, select

from app import crud, social
from app.api.deps import CurrentUser, SessionDep
from app.auth_sessions import issue_tokens, revoke_all, secret_hash
from app.core.config import settings
from app.core.security import get_password_hash
from app.domain_models import SocialAttempt, SocialIdentity, now_utc
from app.models import User
from app.rate_limit import client_key, enforce_limit

router = APIRouter(prefix="/login/social", tags=["social-login"])


class Start(BaseModel):
    model_config = ConfigDict(extra="forbid")
    redirect_uri: str = Field(max_length=500)
    code_challenge: str = Field(pattern=r"^[A-Za-z0-9_-]{43}$")


class Proof(BaseModel):
    model_config = ConfigDict(extra="forbid")
    ticket: str = Field(min_length=40, max_length=128)
    verifier: str = Field(pattern=r"^[A-Za-z0-9._~-]{43,128}$")


class Signup(Proof):
    full_name: str = Field(min_length=1, max_length=50)
    role: Literal["parent", "child"]
    consent: Literal[True]


def start_attempt(
    provider: social.Provider,
    body: Start,
    request: Request,
    session: SessionDep,
    user: User | None = None,
) -> Any:
    enforce_limit(client_key(request, "social-start"), limit=20, seconds=600)
    if not social.configured(provider):
        raise HTTPException(503, "Social login is not configured")
    redirect = urlsplit(body.redirect_uri)
    if (
        body.redirect_uri not in settings.OAUTH_REDIRECT_URIS
        or redirect.query
        or redirect.fragment
        or redirect.username
    ):
        raise HTTPException(422, "Invalid social redirect")
    session.exec(delete(SocialAttempt).where(col(SocialAttempt.expires_at) < now_utc()))
    state = secrets.token_urlsafe(32)
    url = social.authorization_url(provider, state)
    session.add(
        SocialAttempt(
            provider=provider,
            state_hash=secret_hash(state),
            challenge=body.code_challenge,
            redirect_uri=body.redirect_uri,
            link_user_id=user.id if user else None,
            token_version=user.token_version if user else None,
            expires_at=now_utc() + timedelta(minutes=10),
        )
    )
    session.commit()
    return {"authorization_url": url}


@router.get("/providers")
def providers() -> Any:
    return [
        {"provider": provider, "configured": social.configured(provider)}
        for provider in social.PROVIDERS
    ]


@router.post("/{provider}/start")
def start(
    provider: social.Provider, body: Start, request: Request, session: SessionDep
) -> Any:
    return start_attempt(provider, body, request, session)


@router.post("/{provider}/link/start")
def start_link(
    provider: social.Provider,
    body: Start,
    request: Request,
    session: SessionDep,
    current_user: CurrentUser,
) -> Any:
    return start_attempt(provider, body, request, session, current_user)


@router.get("/{provider}/callback")
def callback(
    provider: social.Provider,
    session: SessionDep,
    request: Request,
    state: str = "",
    code: str = "",
    error: str = "",
) -> RedirectResponse:
    enforce_limit(client_key(request, "social-callback"), limit=40, seconds=600)
    if not state or len(state) > 128 or len(code) > 4096:
        raise HTTPException(400, "Invalid social callback")
    attempt = session.exec(
        select(SocialAttempt)
        .where(SocialAttempt.state_hash == secret_hash(state))
        .with_for_update()
    ).first()
    if (
        not attempt
        or attempt.provider != provider
        or attempt.callback_used
        or attempt.expires_at <= now_utc()
    ):
        raise HTTPException(400, "Invalid social callback")
    attempt.callback_used = True
    session.add(attempt)
    session.commit()
    params = {"error": "canceled" if error else "provider_failed"}
    if code and not error:
        try:
            identity = social.fetch_identity(provider, code, state)
            ticket = secrets.token_urlsafe(32)
            attempt.subject, attempt.name, attempt.email = (
                identity.subject,
                identity.name,
                identity.email,
            )
            attempt.ticket_hash = secret_hash(ticket)
            attempt.expires_at = now_utc() + timedelta(minutes=5)
            session.add(attempt)
            session.commit()
            params = {"ticket": ticket}
        except HTTPException:
            pass
    response = RedirectResponse(
        attempt.redirect_uri + "?" + urlencode(params), status_code=303
    )
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response


def proof_attempt(body: Proof, request: Request, session: SessionDep) -> SocialAttempt:
    enforce_limit(client_key(request, "social-exchange"), limit=30, seconds=600)
    attempt = session.exec(
        select(SocialAttempt)
        .where(SocialAttempt.ticket_hash == secret_hash(body.ticket))
        .with_for_update()
    ).first()
    if (
        not attempt
        or attempt.provider not in social.PROVIDERS
        or attempt.consumed
        or not attempt.subject
        or attempt.expires_at <= now_utc()
        or not hmac.compare_digest(attempt.challenge, social.challenge(body.verifier))
    ):
        raise HTTPException(400, "Social login expired")
    return attempt


def existing_identity(
    session: SessionDep, attempt: SocialAttempt
) -> SocialIdentity | None:
    return session.exec(
        select(SocialIdentity).where(
            SocialIdentity.provider == attempt.provider,
            SocialIdentity.subject == attempt.subject,
        )
    ).first()


def check_email(session: SessionDep, attempt: SocialAttempt) -> None:
    if attempt.email and crud.get_user_by_email(session=session, email=attempt.email):
        raise HTTPException(409, "Sign in to your existing account to link")


@router.post("/exchange")
def exchange(body: Proof, request: Request, session: SessionDep) -> Any:
    attempt = proof_attempt(body, request, session)
    if attempt.link_user_id:
        raise HTTPException(400, "Invalid social callback")
    identity = existing_identity(session, attempt)
    if not identity:
        check_email(session, attempt)
        return {"status": "signup", "name": attempt.name, "provider": attempt.provider}
    user = session.get(User, identity.user_id)
    if not user or not user.is_active:
        raise HTTPException(403, "Account is unavailable")
    attempt.consumed = True
    session.add(attempt)
    return {"status": "authenticated", "tokens": issue_tokens(session, user)}


@router.post("/signup")
def signup(body: Signup, request: Request, session: SessionDep) -> Any:
    attempt = proof_attempt(body, request, session)
    if attempt.link_user_id or existing_identity(session, attempt):
        raise HTTPException(409, "Social account is already connected")
    check_email(session, attempt)
    name = body.full_name.strip()
    if not name:
        raise HTTPException(422, "Provide your name")
    assert attempt.subject is not None
    user = User(
        email=attempt.email,
        full_name=name,
        role=body.role,
        password_enabled=False,
        hashed_password=get_password_hash(secrets.token_urlsafe(48)),
    )
    session.add(user)
    session.flush()
    session.add(
        SocialIdentity(
            provider=attempt.provider, subject=attempt.subject, user_id=user.id
        )
    )
    attempt.consumed = True
    session.add(attempt)
    return {"status": "authenticated", "tokens": issue_tokens(session, user)}


@router.get("/connections")
def connections(session: SessionDep, current_user: CurrentUser) -> Any:
    items = session.exec(
        select(SocialIdentity).where(SocialIdentity.user_id == current_user.id)
    ).all()
    linked = {item.provider for item in items}
    return {
        "password_enabled": current_user.password_enabled,
        "providers": [
            {
                "provider": provider,
                "connected": provider in linked,
                "configured": social.configured(provider),
            }
            for provider in social.PROVIDERS
        ],
    }


@router.post("/link/exchange")
def exchange_link(
    body: Proof, request: Request, session: SessionDep, current_user: CurrentUser
) -> Any:
    attempt = proof_attempt(body, request, session)
    # Same user lock serializes link/unlink so concurrent actions cannot remove every login method.
    user = session.exec(
        select(User)
        .where(User.id == current_user.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).one()
    if attempt.link_user_id != user.id or attempt.token_version != user.token_version:
        raise HTTPException(403, "Social connection belongs to another account")
    identity = existing_identity(session, attempt)
    if identity and identity.user_id != user.id:
        raise HTTPException(409, "Social account is already connected")
    if not identity:
        assert attempt.subject is not None
        session.add(
            SocialIdentity(
                provider=attempt.provider, subject=attempt.subject, user_id=user.id
            )
        )
    attempt.consumed = True
    session.add(attempt)
    session.commit()
    return {"connected": True}


@router.delete("/connections/{provider}")
def unlink(
    provider: social.Provider, session: SessionDep, current_user: CurrentUser
) -> Any:
    user = session.exec(
        select(User)
        .where(User.id == current_user.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).one()
    items = session.exec(
        select(SocialIdentity).where(SocialIdentity.user_id == user.id)
    ).all()
    identity = next((item for item in items if item.provider == provider), None)
    if not identity:
        raise HTTPException(404, "Social connection not found")
    available = {value for value in social.PROVIDERS if social.configured(value)}
    if not user.password_enabled and not any(
        item.id != identity.id and item.provider in available for item in items
    ):
        raise HTTPException(409, "Keep at least one login method")
    session.delete(identity)
    user.token_version += 1
    session.add(user)
    revoke_all(session, user.id)
    session.commit()
    return {"relogin_required": True}
