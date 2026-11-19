import subprocess
import time
import urllib.request
import os
import sys
import json

def main():
    env = os.environ.copy()
    env["PORT"] = "8096"
    proc = subprocess.Popen(["node", "server.js"], cwd="app", env=env)
    time.sleep(2)

    endpoints = [
        ("/", 200),
        ("/health", 200),
        ("/api/health", 200),
        ("/api/info", 200),
        ("/api/stats", 200),
        ("/api/tmdb-proxy?endpoint=trending", 200),
        ("/api/tmdb-proxy?endpoint=%2Fmovie%2Ftop_rated&language=en&page=1", 200),
        ("/api/tmdb-proxy?endpoint=%2Fmovie%2Fpopular&language=en&page=1", 200),
        ("/api/tmdb-proxy?endpoint=%2Ftv%2Ftop_rated&language=en&page=1", 200),
        ("/api/tmdb-proxy?endpoint=%2Ftv%2Fpopular&language=en&page=1", 200),
        ("/api/tmdb-proxy?endpoint=%2Fmovie%2Fnow_playing&language=en&page=1", 200),
        ("/api/tmdb-proxy?endpoint=%2Fmovie%2Fupcoming&language=en&page=1", 200),
        ("/api/tmdb-proxy?endpoint=%2Ftv%2Fon_the_air&language=en&page=1", 200),
        ("/api/tmdb-proxy?endpoint=%2Ftv%2Fairing_today&language=en&page=1", 200),
        ("/api/tmdb-proxy?endpoint=%2Fgenre%2Fmovie%2Flist", 200),
        ("/api/tmdb-proxy?endpoint=%2Fconfiguration", 200),
        ("/api/tmdb-proxy?endpoint=%2Fmovie%2F550", 200),
        ("/api/tmdb-proxy?endpoint=%2Fmovie%2F550%2Fvideos", 200),
        ("/api/tmdb-proxy?endpoint=%2Fmovie%2F999999", 200),
        ("/api/sync/watchlist", 200),
        ("/api/sync/watched", 200),
        ("/api/sync/profile", 200),
    ]

    all_ok = True
    try:
        for path, expected_code in endpoints:
            url = f"http://127.0.0.1:8096{path}"
            try:
                req = urllib.request.Request(url)
                with urllib.request.urlopen(req, timeout=3) as res:
                    status = res.status
                    content = res.read(100)
                    print(f"[TEST PASS] {path} -> {status} OK (sample: {content[:45]}...)")
                    if status != expected_code:
                        all_ok = False
            except Exception as e:
                print(f"[TEST FAIL] {path} -> {e}")
                all_ok = False

        # Test POST /api/sync/watchlist
        try:
            post_req = urllib.request.Request(
                "http://127.0.0.1:8096/api/sync/watchlist",
                data=json.dumps({"items": [{"id": "movie-550", "mediaId": 550, "mediaType": "movie"}]}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST"
            )
            with urllib.request.urlopen(post_req, timeout=3) as res:
                body = res.read().decode("utf-8")
                print(f"[TEST PASS] POST /api/sync/watchlist -> {res.status} OK (resp: {body})")
        except Exception as e:
            print(f"[TEST FAIL] POST /api/sync/watchlist -> {e}")
            all_ok = False

        # Test POST /api/sync/watched
        try:
            post_req = urllib.request.Request(
                "http://127.0.0.1:8096/api/sync/watched",
                data=json.dumps({"items": [{"id": "movie-550", "mediaId": 550, "rating": 5}]}).encode("utf-8"),
                headers={"Content-Type": "application/json"},
                method="POST"
            )
            with urllib.request.urlopen(post_req, timeout=3) as res:
                body = res.read().decode("utf-8")
                print(f"[TEST PASS] POST /api/sync/watched -> {res.status} OK (resp: {body})")
        except Exception as e:
            print(f"[TEST FAIL] POST /api/sync/watched -> {e}")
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
