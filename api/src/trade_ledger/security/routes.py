"""Google sign-in. Authlib owns the state, nonce, code and signature checks."""

from __future__ import annotations

from fastapi import APIRouter, Request, Response
from fastapi.responses import JSONResponse, RedirectResponse

from trade_ledger.security.auth import FLOW_COOKIE, SESSION_COOKIE, GoogleOwner, SessionStore

router = APIRouter(prefix="/api/auth", tags=["auth"])


@router.get("/status")
async def status(request: Request) -> dict[str, bool]:
    settings = request.app.state.settings
    sessions: SessionStore = request.app.state.sessions
    return {
        "public": settings.public,
        "authenticated": not settings.public
        or sessions.validate(request.cookies.get(SESSION_COOKIE)),
        "read_only": settings.demo_readonly,
        "persistent": settings.persist_journal,
    }


@router.get("/login")
async def login(request: Request) -> Response:
    owner: GoogleOwner | None = request.app.state.owner
    if not owner:
        return Response(status_code=404)
    try:
        flow, request.scope["session"] = owner.start()
        response: Response = await owner.client.authorize_redirect(request, owner.redirect)
    except Exception:
        request.app.state.security_log.record("auth_failure", reason="start")
        return RedirectResponse("/?signin=failed", 303)
    response.set_cookie(FLOW_COOKIE, flow, max_age=300, secure=True, httponly=True, samesite="lax")
    request.app.state.security_log.record("auth_start")
    return response


@router.get("/callback")
async def callback(request: Request) -> Response:
    owner: GoogleOwner | None = request.app.state.owner
    if not owner:
        return Response(status_code=404)
    sessions: SessionStore = request.app.state.sessions
    account = None
    failure = "failed"
    try:
        request.scope["session"] = owner.consume(request.cookies.get(FLOW_COOKIE, ""))
        token = await owner.client.authorize_access_token(
            request,
            leeway=0,
            claims_options={
                "iss": {
                    "essential": True,
                    "values": ["https://accounts.google.com", "accounts.google.com"],
                },
                "aud": {"essential": True, "value": owner.client_id},
                "exp": {"essential": True},
                "iat": {"essential": True},
            },
        )
        account = owner.accept(token["userinfo"])
        if account:
            failure = ""
        else:
            failure = "denied"
    except Exception:
        # Never log tokens, raw provider responses, callback parameters or exception text.
        failure = "failed"
    response = RedirectResponse("/?signin=" + failure if failure else "/", 303)
    response.delete_cookie(FLOW_COOKIE, secure=True, httponly=True, samesite="lax")
    if failure or not account:
        request.app.state.security_log.record("auth_failure", reason=failure)
    else:
        sessions.destroy(request.cookies.get(SESSION_COOKIE))
        response.set_cookie(
            SESSION_COOKIE, sessions.create(account), secure=True, httponly=True, samesite="lax"
        )
        request.app.state.security_log.record("auth_success")
    return response


@router.post("/logout")
async def logout(request: Request) -> Response:
    request.app.state.sessions.destroy(request.cookies.get(SESSION_COOKIE))
    response = JSONResponse({"authenticated": False})
    response.delete_cookie(SESSION_COOKIE, secure=True, httponly=True, samesite="lax")
    request.app.state.security_log.record("logout")
    return response
