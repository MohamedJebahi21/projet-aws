import subprocess
import time
import urllib.request
import os
import sys
import json

# 1x1 transparent PNG in base64 for testing avatar binary extraction & S3/local serving
SAMPLE_PNG_DATA_URL = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
)

def http_json(url, method="GET", payload=None):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if payload is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    with urllib.request.urlopen(req, timeout=5) as res:
        return res.status, json.loads(res.read().decode("utf-8"))

def main():
    env = os.environ.copy()
    env["PORT"] = "8096"
    proc = subprocess.Popen(["node", "server.js"], cwd="app", env=env)
    time.sleep(2)

    base = "http://127.0.0.1:8096"
    endpoints = [
        ("/", 200),
        ("/health", 200),
        ("/api/health", 200),
        ("/api/info", 200),
        ("/api/stats", 200),
        ("/api/stress?duration=20", 200),
        ("/api/tmdb-proxy?endpoint=/movie/popular", 200),
        ("/api/tmdb-proxy?endpoint=/tv/top_rated", 200),
        ("/api/user/watchlist", 200),
        ("/api/user/watched", 200),
        ("/api/user/profile", 200),
    ]

    all_ok = True
    try:
        for path, expected_code in endpoints:
            url = f"{base}{path}"
            try:
                req = urllib.request.Request(url)
                with urllib.request.urlopen(req, timeout=5) as res:
                    status = res.status
                    content = res.read(100)
                    print(f"[TEST PASS] GET {path} -> {status} OK (sample: {content[:45]}...)")
                    if status != expected_code:
                        all_ok = False
            except Exception as e:
                print(f"[TEST FAIL] GET {path} -> {e}")
                all_ok = False

        # Test Auth Signup & Signin
        test_email = f"test_{int(time.time())}@cinetrekker.aws"
        status, signup_resp = http_json(
            f"{base}/api/auth/signup",
            method="POST",
            payload={"email": test_email, "password": "Password123!", "username": "AwsTester"},
        )
        user_id = signup_resp.get("user", {}).get("id", "test-user")
        print(f"[TEST PASS] POST /api/auth/signup -> {status} OK (user={user_id}, storage={signup_resp.get('storage')})")

        status, signin_resp = http_json(
            f"{base}/api/auth/signin",
            method="POST",
            payload={"email": test_email, "password": "Password123!"},
        )
        print(f"[TEST PASS] POST /api/auth/signin -> {status} OK (token={signin_resp.get('session', {}).get('access_token', '')[:18]}...)")

        # Test Watchlist & Watched per-user persistence
        status, wl_post = http_json(
            f"{base}/api/user/watchlist?userId={user_id}",
            method="POST",
            payload={"items": [{"id": "movie-550", "mediaId": 550, "mediaType": "movie"}]},
        )
        status_get, wl_get = http_json(f"{base}/api/user/watchlist?userId={user_id}")
        assert len(wl_get.get("items", [])) == 1, "Watchlist item not persisted!"
        print(f"[TEST PASS] Watchlist persistence (userId={user_id}) -> {len(wl_get['items'])} item(s)")

        status, wd_post = http_json(
            f"{base}/api/user/watched?userId={user_id}",
            method="POST",
            payload={"items": [{"id": "movie-27205", "mediaId": 27205, "mediaType": "movie", "rating": 5}]},
        )
        status_get, wd_get = http_json(f"{base}/api/user/watched?userId={user_id}")
        assert len(wd_get.get("items", [])) == 1, "Watched item not persisted!"
        print(f"[TEST PASS] Watched persistence (userId={user_id}) -> {len(wd_get['items'])} item(s)")

        # Test Profile + Avatar binary image extraction & serving
        status, prof_post = http_json(
            f"{base}/api/user/profile?userId={user_id}",
            method="POST",
            payload={
                "user_id": user_id,
                "display_name": "AWS Tester",
                "bio": "Testing RDS & S3 Avatar",
                "avatar_url": SAMPLE_PNG_DATA_URL,
            },
        )
        avatar_url = prof_post.get("profile", {}).get("avatar_url", "")
        assert avatar_url.startswith("/api/user/avatar"), f"Unexpected avatar_url: {avatar_url}"
        with urllib.request.urlopen(f"{base}{avatar_url}", timeout=5) as av_res:
            av_bytes = av_res.read()
            assert av_res.status == 200 and len(av_bytes) > 0, "Avatar binary fetch failed!"
            print(f"[TEST PASS] Avatar binary upload & GET {avatar_url} -> 200 OK ({len(av_bytes)} bytes, {av_res.headers.get('Content-Type')})")

        # Test S3 Export endpoint
        status, exp_resp = http_json(
            f"{base}/api/s3/export",
            method="POST",
            payload={"app": "CineTrekker", "watchlist": wl_get["items"]},
        )
        assert exp_resp.get("success") is True
        print(f"[TEST PASS] POST /api/s3/export -> {status} OK ({exp_resp.get('s3Url')})")

    except Exception as e:
        print(f"[TEST FAIL] Integration assertion error: {e}")
        all_ok = False
    finally:
        proc.terminate()
        proc.wait()

    if all_ok:
        print("\n>>> TOUS LES TESTS SONT VALIDES A 100% ! <<<")
        sys.exit(0)
    else:
        print("\n>>> ECHEC ! <<<")
        sys.exit(1)

if __name__ == "__main__":
    main()
