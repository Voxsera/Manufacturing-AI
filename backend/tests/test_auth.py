"""Sign-in: the API only answers people with a genuine Cognito token and a role.

No AWS calls: a test key pair plays the part of Cognito's signing key.
"""
import time

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient

from signal_api import auth
from signal_api.config import get_settings
from signal_api.main import app

POOL = "us-west-2_TestPool1"
CLIENT = "testclient123"
ISS = f"https://cognito-idp.us-west-2.amazonaws.com/{POOL}"
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


def token(groups=("manager",), key=KEY, kid="k1", **over):
    claims = {"iss": ISS, "aud": CLIENT, "token_use": "id", "email": "lead@profexel.com",
              "exp": int(time.time()) + 3600, "cognito:groups": list(groups)}
    claims.update(over)
    return jwt.encode(claims, key, algorithm="RS256", headers={"kid": kid})


@pytest.fixture(scope="module")
def client(db):
    settings = get_settings().model_copy(update={"cognito_user_pool_id": POOL, "cognito_client_id": CLIENT})
    mp = pytest.MonkeyPatch()
    mp.setattr(auth, "get_settings", lambda: settings)
    mp.setattr("signal_api.main.get_settings", lambda: settings)
    mp.setattr(auth, "fetch_keys", lambda s: {"k1": KEY.public_key()})
    auth._keys.by_kid, auth._keys.fetched_at = {}, 0.0
    with TestClient(app) as c:
        yield c
    mp.undo()
    auth._keys.by_kid, auth._keys.fetched_at = {}, 0.0


def get(client, path, tok=None):
    return client.get(path, headers={"Authorization": f"Bearer {tok}"} if tok else {})


def test_health_and_sign_in_settings_are_public(client):
    assert get(client, "/api/health").status_code == 200
    cfg = get(client, "/api/auth/config").json()
    assert cfg == {"enabled": True, "region": "us-west-2", "user_pool_id": POOL, "client_id": CLIENT}


def test_data_needs_sign_in(client):
    r = get(client, "/api/snapshot")
    assert r.status_code == 401 and "sign in" in r.json()["detail"].lower()


def test_signed_in_manager_gets_data_and_role(client):
    tok = token()
    assert get(client, "/api/snapshot", tok).status_code == 200
    assert get(client, "/api/me", tok).json()["role"] == "manager"


@pytest.mark.parametrize("bad", [
    token(exp=int(time.time()) - 600),          # expired
    token(aud="someone-elses-app"),             # made for another app
    token(iss="https://evil.example.com/pool"),  # not our Cognito pool
    token(key=OTHER_KEY),                        # signed by someone else
    token(kid="unknown"),                        # unknown signing key
    token(token_use="access"),                   # wrong kind of token
    "not-a-token",
])
def test_bad_tokens_are_refused(client, bad):
    assert get(client, "/api/snapshot", bad).status_code == 401


def test_account_without_a_role_is_refused(client):
    r = get(client, "/api/snapshot", token(groups=()))
    assert r.status_code == 403 and "no role" in r.json()["detail"]


def test_only_admins_can_reload(client):
    assert client.post("/api/admin/reload", headers={"Authorization": f"Bearer {token()}"}).status_code == 403
    tok = token(groups=("admin",))
    assert get(client, "/api/me", tok).json()["role"] == "admin"


def test_highest_role_wins(client):
    assert get(client, "/api/me", token(groups=("operator", "admin"))).json()["role"] == "admin"
