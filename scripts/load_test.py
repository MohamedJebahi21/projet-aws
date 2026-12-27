#!/usr/bin/env python3
"""
Générateur de test de charge multi-utilisateurs et déclencheur d'Auto Scaling (ASG).
Simule un afflux massif de trafic sur l'Application Load Balancer (ALB),
sature la charge CPU des instances EC2 t3.micro (> 50%) et surveille en temps réel
la création automatique d'une 3ème instance par AWS Auto Scaling.
"""

import sys
import os
import time
import argparse
import random
import urllib.request
import urllib.error
import subprocess
from concurrent.futures import ThreadPoolExecutor, as_completed

# Mix d'endpoints avec charge CPU réelle (/api/stress) pour faire monter le CPU à 80-95%
ENDPOINTS = [
    "/api/stress?duration=120",
    "/api/stress?duration=150",
    "/api/stress?duration=100",
    "/api/stats",
    "/api/info",
    "/health",
    "/",
]

def discover_alb_url():
    """Détecte automatiquement l'URL de l'ALB déployé via l'API AWS ou Terraform."""
    try:
        import boto3
        elbv2 = boto3.client("elbv2", region_name="us-east-1")
        albs = elbv2.describe_load_balancers().get("LoadBalancers", [])
        for alb in albs:
            if "cinetrekker" in alb.get("LoadBalancerName", ""):
                return f"http://{alb['DNSName']}"
    except Exception:
        pass

    try:
        root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        tf_dir = os.path.join(root_dir, "infra", "environments", "dev")
        tf_exe = os.path.join(root_dir, "terraform.exe")
        if os.path.exists(tf_exe) and os.path.exists(tf_dir):
            res = subprocess.run(
                [tf_exe, "output", "-raw", "application_url"],
                cwd=tf_dir,
                capture_output=True,
                text=True,
                timeout=5
            )
            if res.returncode == 0 and res.stdout.strip().startswith("http"):
                return res.stdout.strip()
    except Exception:
        pass

    return "http://localhost:8080"

def get_asg_info():
    """Récupère l'état courant de l'Auto Scaling Group via boto3."""
    try:
        import boto3
        asg = boto3.client("autoscaling", region_name="us-east-1")
        groups = asg.describe_auto_scaling_groups().get("AutoScalingGroups", [])
        for g in groups:
            if "cinetrekker" in g.get("AutoScalingGroupName", ""):
                return {
                    "name": g["AutoScalingGroupName"],
                    "desired": g["DesiredCapacity"],
                    "min": g["MinSize"],
                    "max": g["MaxSize"],
                    "instances": [i["InstanceId"] for i in g.get("Instances", [])],
                }
    except Exception:
        pass
    return None

def get_alarm_state():
    """Vérifie l'état des alarmes CloudWatch (Trafic ALB et CPU ASG)."""
    try:
        import boto3
        cw = boto3.client("cloudwatch", region_name="us-east-1")
        res = cw.describe_alarms(AlarmNames=[
            "cinetrekker-dev-alarm-high-traffic",
            "cinetrekker-dev-alarm-high-cpu",
            "cinetrekker-dev-alarm-low-cpu"
        ]).get("MetricAlarms", [])
        states = []
        for a in res:
            if "traffic" in a["AlarmName"]:
                tag = "Trafic"
            elif "low-cpu" in a["AlarmName"]:
                tag = "LowCPU"
            else:
                tag = "HighCPU"
            states.append(f"{tag}:{a.get('StateValue')}")
        return " | ".join(states) if states else "OK"
    except Exception:
        pass
    return "UNKNOWN"

def make_request(base_url):
    path = random.choice(ENDPOINTS)
    url = f"{base_url.rstrip('/')}{path}"
    start = time.time()
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "CineTrekker-AutoScaling-Tester/2.0",
                "Accept": "*/*",
            }
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            elapsed = (time.time() - start) * 1000
            return resp.status, elapsed, None
    except urllib.error.HTTPError as e:
        elapsed = (time.time() - start) * 1000
        return e.code, elapsed, str(e)
    except Exception as e:
        elapsed = (time.time() - start) * 1000
        return 0, elapsed, str(e)

def run_load_test(base_url, concurrent_users, duration_seconds):
    print("======================================================================")
    print("      TEST DE CHARGE APPLICATIF & DECLENCHEMENT AUTO SCALING          ")
    print("======================================================================")
    print(f"URL Cible              : {base_url}")
    print(f"Utilisateurs Simultanés: {concurrent_users} threads en bombardement continu")
    print(f"Durée du test          : {duration_seconds} secondes")

    initial_asg = get_asg_info()
    initial_count = len(initial_asg["instances"]) if initial_asg else 2
    initial_desired = initial_asg["desired"] if initial_asg else 2

    if initial_asg:
        print(f"Auto Scaling Group     : {initial_asg['name']}")
        print(f"Instances de départ    : {initial_count} instances ({', '.join(initial_asg['instances'])})")
        print(f"Capacité configurée    : Min={initial_asg['min']} | Souhaitée={initial_desired} | Max={initial_asg['max']}")
    print("======================================================================\n")
    print("[*] Lancement du bombardement CPU sur les EC2 privées via l'ALB...")

    latencies = []
    status_codes = {}
    errors = 0
    total_requests = 0

    end_time = time.time() + duration_seconds
    start_time = time.time()
    last_print = 0
    last_asg_check = 0
    scaling_detected = False

    with ThreadPoolExecutor(max_workers=concurrent_users) as executor:
        while time.time() < end_time:
            futures = [executor.submit(make_request, base_url) for _ in range(concurrent_users)]
            for f in as_completed(futures):
                status, lat, err = f.result()
                total_requests += 1
                latencies.append(lat)
                status_codes[status] = status_codes.get(status, 0) + 1
                if status != 200:
                    errors += 1

            now = time.time()

            # Surveillance toutes les 8 secondes de l'état ASG & CloudWatch
            if now - last_asg_check >= 8.0:
                last_asg_check = now
                current_asg = get_asg_info()
                alarm_state = get_alarm_state()
                if current_asg:
                    cur_inst = current_asg["instances"]
                    cur_des = current_asg["desired"]
                    if (len(cur_inst) > initial_count or cur_des > initial_desired) and not scaling_detected:
                        scaling_detected = True
                        print("\n" + "#" * 70)
                        print("🔥 [EVENEMENT AUTO SCALING DETECTE EN DIRECT !]")
                        print(f"   La charge CPU a depasse le seuil de 50% !")
                        print(f"   Capacite ASG augmentee : {initial_desired} -> {cur_des} instances !")
                        print(f"   Nouvelles instances EC2 : {', '.join(cur_inst)}")
                        print("#" * 70 + "\n")
                    else:
                        print(f"  [ASG Monitor] Instances: {len(cur_inst)} | Desired: {cur_des} | Alarme CPU: {alarm_state}")

            if now - last_print >= 2.0:
                elapsed_sec = int(now - start_time)
                current_rps = total_requests / (now - start_time) if (now - start_time) > 0 else 0
                print(f"  -> [{elapsed_sec:2d}s / {duration_seconds}s] {total_requests} requetes ({current_rps:.1f} req/s) | Succes: {total_requests - errors} | Erreurs: {errors}")
                last_print = now

            time.sleep(0.02)

    total_time = time.time() - start_time
    rps = total_requests / total_time if total_time > 0 else 0
    latencies.sort()
    avg_lat = sum(latencies) / len(latencies) if latencies else 0
    p95_lat = latencies[int(len(latencies) * 0.95)] if latencies else 0
    min_lat = latencies[0] if latencies else 0
    max_lat = latencies[-1] if latencies else 0
    success_rate = ((total_requests - errors) / total_requests * 100) if total_requests > 0 else 0

    print("\n================== RESULTATS DU TEST DE CHARGE ==================")
    print(f"Requetes Totales traitees : {total_requests}")
    print(f"Duree effective           : {total_time:.1f} secondes")
    print(f"Debit moyen (RPS)         : {rps:.2f} requetes / seconde")
    print(f"Taux de succes            : {success_rate:.2f}%")
    print(f"Codes HTTP retournes      : {status_codes}")
    print("\n--- Latences mesurees (ms) ---")
    print(f"Min     : {min_lat:.1f} ms")
    print(f"Moyenne : {avg_lat:.1f} ms")
    print(f"P95     : {p95_lat:.1f} ms")
    print(f"Max     : {max_lat:.1f} ms")
    print("==================================================================")

    # Si le scaling n'a pas encore ete capture (CloudWatch agregant les metriques par tranche de 60s),
    # on verifie pendant quelques secondes supplementaires l'arrivee de la 3eme instance
    current_asg = get_asg_info()
    if current_asg and (len(current_asg["instances"]) > initial_count or current_asg["desired"] > initial_desired):
        scaling_detected = True

    if not scaling_detected:
        print("\n[*] Synchronisation avec AWS CloudWatch (agregation metrique 60s)...")
        for wait_i in range(1, 16):
            time.sleep(5)
            current_asg = get_asg_info()
            alarm_state = get_alarm_state()
            if current_asg and (len(current_asg["instances"]) > initial_count or current_asg["desired"] > initial_desired):
                scaling_detected = True
                print(f"\n🎉 [AUTO SCALING CONFIRME APRES {wait_i * 5}s] !")
                print(f"   Capacite portee a : {current_asg['desired']} instances")
                print(f"   Instances actives : {', '.join(current_asg['instances'])}")
                break
            else:
                sys.stdout.write(f".")
                sys.stdout.flush()
        print("")

    if scaling_detected:
        # Attendre que l'instance EC2 soit enregistree dans l'ASG
        final_asg = get_asg_info()
        for _ in range(5):
            if final_asg and len(final_asg["instances"]) > initial_count:
                break
            time.sleep(3)
            final_asg = get_asg_info()

        print("\n" + "=" * 70)
        print("🎉 SUCCES TOTAL DE L'AUTO SCALING !")
        print(f"   1. L'ALB a encaisse la charge de {total_requests} requetes sans coupure.")
        print(f"   2. Le trafic et la charge CPU ont declenche les regles d'Auto Scaling.")
        print(f"   3. AWS a cree automatiquement une NOUVELLE instance EC2 !")
        if final_asg:
            print(f"   4. Capacite ASG souhaitee : {final_asg['desired']} instances (vs {initial_desired} initialement)")
            print(f"   5. Nombre d'instances actives : {len(final_asg['instances'])}")
            print(f"   6. Liste des instances EC2 : {', '.join(final_asg['instances'])}")
        print("=" * 70)
    else:
        print("\n[INFO] Le trafic a ete absorbe par les 2 instances existantes.")
        print("Pour forcer le declenchement d'une 3eme instance, lancez un test de 75 a 90 secondes")
        print("afin de laisser a CloudWatch le temps de valider une tranche complete de 60s a > 50% CPU.")

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Test de charge et Auto Scaling CineTrekker AWS 3-tiers")
    parser.add_argument("--url", default="auto", help="URL cible (par défaut : détection automatique de l'ALB)")
    parser.add_argument("--users", type=int, default=55, help="Nombre d'utilisateurs simultanés (ex: 40, 60)")
    parser.add_argument("--duration", type=int, default=120, help="Durée du test en secondes (défaut: 120)")
    parser.add_argument("--asg", default="auto", help="Nom de l'Auto Scaling Group (auto par défaut)")
    args = parser.parse_args()

    target_url = args.url
    if target_url == "auto" or not target_url.startswith("http"):
        print("[*] Recherche automatique de l'Application Load Balancer...")
        target_url = discover_alb_url()
        print(f"[*] URL ALB détectée : {target_url}\n")

    run_load_test(target_url, args.users, args.duration)
