"""Server-side OAuth adapters. Provider tokens are used once and never stored."""

import base64
import hashlib
import hmac
import json
from typing import Any, Literal
from urllib.parse import urlencode, urlsplit

import httpx
from fastapi import HTTPException
from pydantic import BaseModel, EmailStr, TypeAdapter, ValidationError

from app.core.config import settings

Provider = Literal["kakao", "google", "naver"]
PROVIDERS: tuple[Provider, ...] = ("kakao", "google", "naver")
ENDPOINTS = {
    "kakao": (
        "https://kauth.kakao.com/oauth/authorize",
        "https://kauth.kakao.com/oauth/token",
        "https://kapi.kakao.com/v2/user/me",
    ),
    "google": (
        "https://accounts.google.com/o/oauth2/v2/auth",
        "https://oauth2.googleapis.com/token",
        "https://openidconnect.googleapis.com/v1/userinfo",
    ),
    "naver": (
        "https://nid.naver.com/oauth2.0/authorize",
        "https://nid.naver.com/oauth2.0/token",
        "https://openapi.naver.com/v1/nid/me",
    ),
}


class Identity(BaseModel):
    subject: str
    name: str = ""
    email: EmailStr | None = None


def challenge(verifier: str) -> str:
    return (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
        .decode()
        .rstrip("=")
    )


def provider_verifier(state: str) -> str:
    return hmac.new(
        settings.SECRET_KEY.encode(), ("oauth:" + state).encode(), hashlib.sha256
    ).hexdigest()


def credentials(provider: Provider) -> tuple[str, str]:
    return str(getattr(settings, f"{provider.upper()}_CLIENT_ID")), str(
        getattr(settings, f"{provider.upper()}_CLIENT_SECRET")
    )


def configured(provider: Provider) -> bool:
    client_id, secret = credentials(provider)
    return bool(client_id and (secret or provider == "kakao"))


def callback_url(provider: Provider) -> str:
    base = settings.OAUTH_PUBLIC_BASE_URL.rstrip("/")
    parsed = urlsplit(base)
    if (
        parsed.query
        or parsed.fragment
        or parsed.username
        or (
            parsed.scheme != "https"
            and not (
                parsed.scheme == "http"
                and parsed.hostname in {"localhost", "127.0.0.1"}
            )
        )
    ):
        raise HTTPException(503, "Social login is not configured")
    return f"{base}{settings.API_V1_STR}/login/social/{provider}/callback"


def authorization_url(provider: Provider, state: str) -> str:
    client_id, _ = credentials(provider)
    params = {
        "response_type": "code",
        "client_id": client_id,
        "redirect_uri": callback_url(provider),
        "state": state,
    }
    if provider == "google":
        params.update(
            scope="openid email profile",
            code_challenge=challenge(provider_verifier(state)),
            code_challenge_method="S256",
            prompt="select_account",
        )
    # Kakao/Naver consent items are configured in their developer console.
    return ENDPOINTS[provider][0] + "?" + urlencode(params)


def read_json(
    client: httpx.Client, method: str, url: str, **kwargs: Any
) -> dict[str, Any]:
    with client.stream(method, url, **kwargs) as response:
        if response.status_code != 200:
            raise ValueError("Provider rejected request")
        content = bytearray()
        for chunk in response.iter_bytes():
            content.extend(chunk)
            if len(content) > 65536:
                raise ValueError("Provider response too large")
        result = json.loads(content)
        if not isinstance(result, dict) or result.get("error"):
            raise ValueError("Invalid response")
        return result


def fetch_identity(
    provider: Provider,
    code: str,
    state: str,
    *,
    transport: httpx.BaseTransport | None = None,
) -> Identity:
    client_id, secret = credentials(provider)
    data = {
        "grant_type": "authorization_code",
        "code": code,
        "client_id": client_id,
        "redirect_uri": callback_url(provider),
    }
    if secret:
        data["client_secret"] = secret
    if provider == "naver":
        data["state"] = state
    if provider == "google":
        data["code_verifier"] = provider_verifier(state)
    try:
        with httpx.Client(
            timeout=15, follow_redirects=False, trust_env=False, transport=transport
        ) as client:
            result = read_json(client, "POST", ENDPOINTS[provider][1], data=data)
            token = result.get("access_token")
            if not isinstance(token, str) or not token or len(token) > 8192:
                raise ValueError("No access token")
            profile = read_json(
                client,
                "GET",
                ENDPOINTS[provider][2],
                headers={"Authorization": "Bearer " + token},
            )
        email = None
        if provider == "google":
            subject, name = profile.get("sub"), profile.get("name", "")
            if profile.get("email_verified") is True:
                email = profile.get("email")
        elif provider == "kakao":
            subject = profile.get("id")
            if not isinstance(subject, int) or isinstance(subject, bool):
                raise ValueError("Invalid subject")
            subject = str(subject)
            account = profile.get("kakao_account", {})
            name = account.get("profile", {}).get("nickname", "")
            if (
                account.get("is_email_verified") is True
                and account.get("is_email_valid") is True
            ):
                email = account.get("email")
        else:
            if profile.get("resultcode") != "00":
                raise ValueError("Invalid profile")
            account = profile.get("response", {})
            subject, name = (
                account.get("id"),
                account.get("nickname") or account.get("name", ""),
            )
            # Naver's email field alone does not attest mailbox ownership.
        if not isinstance(subject, str) or not subject.strip() or len(subject) > 255:
            raise ValueError("Invalid subject")
        if email is not None:
            try:
                email = str(TypeAdapter(EmailStr).validate_python(email)).lower()
            except ValidationError:
                email = None
        return Identity(
            subject=subject,
            name=name[:50] if isinstance(name, str) else "",
            email=email,
        )
    except httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError:
        raise HTTPException(502, "Social provider is unavailable") from None
