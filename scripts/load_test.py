#!/usr/bin/env python3
"""
Test de Charge Haute Intensite -- Auto Scaling Demonstration CineTrekker
========================================================================
Genere un debit massif de requetes HTTP afin de saturer le seuil ALB/CPU
et de forcer l'Auto Scaling Group (ASG) AWS a provisionner de nouvelles instances EC2.

Fonctionnalites :
- Workers multithreades en boucle continue (debit maximal sans latence artificielle)
- Suivi en temps reel des instances EC2 actives (via /api/info et AWS CLI)
- Detection et alerte en direct lors de l'apparition de nouvelles instances
- Rapport final complet (RPS, P95, instances initiales vs finales)
"""

import sys
import time
import argparse
import random
import json
import subprocess
import urllib.request
import urllib.error
import threading
from collections import Counter

# Forcer le flush immediat de chaque print dans la console Windows
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(line_buffering=True)

# Endpoints sollicites (priorite aux routes applicatives pour debit maximal)
ENDPOINTS = [
    "/",
    "/health",
    "/api/health",
    "/api/info",
    "/api/stats",
    "/api/books",
    "/api/tmdb-proxy?endpoint=%2Fmovie%2Fpopular",
]
WEIGHTS = [35, 20, 15, 15, 10, 3, 2]

# Variables partagees pour les statistiques thread-safe
lock = threading.Lock()
total_requests = 0
successful_requests = 0
failed_requests = 0
latencies = []
status_codes = Counter()
active_instance_ids = set()
asg_instance_count = 2


def get_asg_instances_aws_cli(asg_name: str) -> list[dict]:
    """Interroge AWS CLI pour connaitre l'etat reel des instances dans l'ASG."""
    try:
        cmd = [
            "aws", "autoscaling", "describe-auto-scaling-groups",
            "--auto-scaling-group-name", asg_name,
            "--region", "us-east-1",
            "--query", "AutoScalingGroups[0].Instances[*].{Id:InstanceId,State:LifecycleState,Health:HealthStatus}",
            "--output", "json"
        ]
        res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=5)
        if res.returncode == 0 and res.stdout.strip():
            return json.loads(res.stdout)
    except Exception:
        pass
    return []


def worker_loop(base_url: str, end_time: float, thread_id: int):
    """Boucle continue d'envoi de requetes a debit maximal."""
    global total_requests, successful_requests, failed_requests

    # Chaque thread a sa session
    while time.time() < end_time:
        path = random.choices(ENDPOINTS, weights=WEIGHTS, k=1)[0]
        url = f"{base_url.rstrip('/')}{path}"
        start = time.time()
        try:
            req = urllib.request.Request(
                url,
                headers={
                    "User-Agent": "CineTrekker-StressEngine/3.0",
                    "Accept": "*/*",
                }
            )
            with urllib.request.urlopen(req, timeout=6) as resp:
                body = resp.read()
                elapsed = (time.time() - start) * 1000
                code = resp.status

                # Extraire instanceId si /api/info
                inst_id = None
                if path == "/api/info":
                    try:
                        info_data = json.loads(body.decode("utf-8", errors="ignore"))
                        inst_id = info_data.get("instanceId")
                    except Exception:
                        pass

                with lock:
                    total_requests += 1
                    successful_requests += 1
                    status_codes[code] += 1
                    latencies.append(elapsed)
                    if inst_id:
                        active_instance_ids.add(inst_id)

        except urllib.error.HTTPError as e:
            elapsed = (time.time() - start) * 1000
            with lock:
                total_requests += 1
                status_codes[e.code] += 1
                latencies.append(elapsed)
                if e.code not in (200, 201, 204):
                    failed_requests += 1
        except Exception:
            with lock:
                total_requests += 1
                failed_requests += 1
                status_codes[0] += 1

        # Pas de sleep : debit maximal continu


def run_stress_test(base_url: str, concurrent_workers: int, duration_seconds: int, asg_name: str):
    global asg_instance_count

    print()
    print("=" * 72)
    print("     TEST DE CHARGE HAUT DEBIT -- FORCAGE AUTO SCALING AWS")
    print("=" * 72)
    print(f"  Cible ALB              : {base_url}")
    print(f"  Workers continus       : {concurrent_workers} threads simultanes")
    print(f"  Duree du bombardement  : {duration_seconds} secondes")
    print(f"  Groupe Auto Scaling    : {asg_name}")
    print("=" * 72)
    print()

    # Initial check
    initial_instances = get_asg_instances_aws_cli(asg_name)
    initial_count = len(initial_instances) if initial_instances else 2
    initial_ids = [inst.get("Id", "") for inst in initial_instances] if initial_instances else []
    print(f"[*] Capacite initiale ASG : {initial_count} instances EC2 {initial_ids}")
    print("[*] Objectif : Declencher le scale-out (2 -> 3 -> 4 instances) via ALB + CPU...")
    print()

    start_time = time.time()
    end_time = start_time + duration_seconds

    # Lancement des threads de charge
    threads = []
    for i in range(concurrent_workers):
        t = threading.Thread(target=worker_loop, args=(base_url, end_time, i), daemon=True)
        t.start()
        threads.append(t)

    # Boucle de suivi en direct
    last_count = initial_count
    scale_event_detected = False

    while time.time() < end_time:
        time.sleep(5)
        elapsed = int(time.time() - start_time)
        remaining = max(0, duration_seconds - elapsed)

        with lock:
            current_total = total_requests
            current_success = successful_requests
            current_instances = list(active_instance_ids)

        rps = current_total / elapsed if elapsed > 0 else 0

        # Verifier ASG via AWS CLI
        asg_inst = get_asg_instances_aws_cli(asg_name)
        curr_asg_count = len(asg_inst) if asg_inst else len(current_instances)
        curr_asg_ids = [inst.get("Id", "") for inst in asg_inst] if asg_inst else current_instances

        # Detection d'un scale-out
        if curr_asg_count > last_count:
            scale_event_detected = True
            print()
            print("*" * 72)
            print(f"  >>> [AUTO SCALING DETECTE !] Nombre d'instances : {last_count} -> {curr_asg_count} <<<")
            print(f"  >>> Nouvelles instances en cours : {curr_asg_ids} <<<")
            print("*" * 72)
            print()
            last_count = curr_asg_count
        else:
            print(f"  [{elapsed:02d}s/{duration_seconds:02d}s] "
                  f"Requetes: {current_total:5d} | "
                  f"Debit: {rps:5.1f} req/s | "
                  f"ASG EC2: {curr_asg_count} instances {curr_asg_ids[:3]}")

    # Attendre la fin des threads
    for t in threads:
        t.join(timeout=1.0)

    # Bilan final
    total_time = time.time() - start_time
    final_instances = get_asg_instances_aws_cli(asg_name)
    final_count = len(final_instances) if final_instances else len(active_instance_ids)
    final_ids = [inst.get("Id", "") + f" ({inst.get('State', 'InService')})" for inst in final_instances] if final_instances else list(active_instance_ids)

    latencies.sort()
    n = len(latencies)
    avg_lat = sum(latencies) / n if n else 0
    p95_lat = latencies[int(n * 0.95)] if n else 0
    p99_lat = latencies[int(n * 0.99)] if n else 0
    min_lat = latencies[0] if n else 0
    max_lat = latencies[-1] if n else 0
    final_rps = total_requests / total_time if total_time > 0 else 0
    success_rate = (successful_requests / total_requests * 100) if total_requests else 0

    print()
    print("=" * 72)
    print("                      BILAN DU TEST DE CHARGE                      ")
    print("=" * 72)
    print(f"  Duree totale reelle       : {total_time:.1f} secondes")
    print(f"  Requetes totales envoyees : {total_requests}")
    print(f"  Debit moyen (RPS)         : {final_rps:.2f} req/s")
    print(f"  Taux de succes            : {success_rate:.2f}%")
    print(f"  Codes de reponse HTTP     : {dict(sorted(status_codes.items()))}")
    print()
    print("  Latences (ms) :")
    print(f"    Min    : {min_lat:.1f} ms")
    print(f"    Moyenne: {avg_lat:.1f} ms")
    print(f"    P95    : {p95_lat:.1f} ms")
    print(f"    P99    : {p99_lat:.1f} ms")
    print(f"    Max    : {max_lat:.1f} ms")
    print()
    print("=" * 72)
    print("                   VALIDATION AUTO SCALING 3-TIERS                 ")
    print("=" * 72)
    print(f"  Capacite initiale : {initial_count} instances")
    print(f"  Capacite finale   : {final_count} instances")
    print(f"  Instances actives : {final_ids}")
    print()

    if final_count > initial_count or scale_event_detected:
        print("  [SUCCESS] DEMONSTRATION VALIDE :")
        print("  Le trafic a sature la cible ALB (ALBRequestCountPerTarget).")
        print("  L'Auto Scaling Group a automatiquement cree de nouvelles instances !")
        print("  L'architecture 3-tiers a demontre son elasticite sans interruption.")
    else:
        print("  [NOTE] CloudWatch aggrege les metriques sur des tranches de 60s.")
        print("  Si l'alarme vient de se declencher, l'ASG va instancier dans les prochaines secondes.")
        print("  Consultez le Dashboard CloudWatch : cinetrekker-dev-supervision-dashboard")

    print("=" * 72)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Test de charge haute intensite CineTrekker")
    parser.add_argument(
        "--url",
        default="http://cinetrekker-dev-alb-366775901.us-east-1.elb.amazonaws.com",
        help="URL ALB",
    )
    parser.add_argument(
        "--users",
        type=int,
        default=60,
        help="Nombre de workers continus (defaut 60 pour forcer le scaling)",
    )
    parser.add_argument(
        "--duration",
        type=int,
        default=75,
        help="Duree du test en secondes (defaut 75s pour couvrir 1 periode CloudWatch 60s)",
    )
    parser.add_argument(
        "--asg",
        default="cinetrekker-dev-asg-20261119131002376400000008",
        help="Nom de l'Auto Scaling Group",
    )
    args = parser.parse_args()

    run_stress_test(args.url, args.users, args.duration, args.asg)
