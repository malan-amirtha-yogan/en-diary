import hmac

from fastapi import Header, HTTPException, status

from app.config import get_settings


async def require_secret(authorization: str = Header(default="")) -> None:
    """One shared secret, one user. Compared in constant time so a wrong
    secret cannot be recovered by timing the response."""
    settings = get_settings()
    if not settings.api_secret:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Server is missing API_SECRET.",
        )

    scheme, _, token = authorization.partition(" ")
    if scheme.lower() != "bearer" or not hmac.compare_digest(token, settings.api_secret):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing bearer token.",
        )
