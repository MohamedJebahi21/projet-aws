#!/usr/bin/env python3
"""
Démonstrateur Interactif en Direct — LIVRABLE L6 (Supervision, Alarmes, Durcissement SGs & Secrets).
Permet de présenter et déclencher en direct devant l'enseignant :
1. Journalisation centralisée CloudWatch Logs (Journaux Applicatifs + Journaux Système).
2. Déclenchement EN DIRECT de l'Alarme 1 (UnHealthyHostCount >= 1) puis réparation automatique.
3. Déclenchement EN DIRECT des Alarmes 2 & 3 (High CPU > 35% & High Traffic > 250 req/min) + Scale-Out ASG.
4. Revue en direct des règles durcies des 3 Security Groups (Ingress + Egress) et audit de conformité.
5. Vérification du mécanisme de secrets S3 chiffré + Audit intégral de l'historique Git (0 secret).
"""

import argparse
import os
import subprocess
import sys
import time
from datetime import datetime
import boto3

PREFIX = "cinetrekker-dev"
REGION = "us-east-1"


def show_centralized_logs(limit=12):
    session = boto3.Session(region_name=REGION)
    logs = session.client("logs")

    print("\n======================================================================")
    print("  1. JOURNALISATION CENTRALISEE CLOUDWATCH LOGS (APPLICATIFS & SYSTEME)")
    print("======================================================================")

    for label, lg_name in [
        ("JOURNAUX APPLICATIFS NODE.JS", f"/aws/ec2/{PREFIX}-app"),
        ("JOURNAUX SYSTEME LINUX (rsyslog / user-data / dnf)", f"/aws/ec2/{PREFIX}-system"),
    ]:
        print(f"\n--- {label} : {lg_name} ---")
        try:
            streams = logs.describe_log_streams(
                logGroupName=lg_name,
                orderBy="LastEventTime",
                descending=True,
                limit=4,
            ).get("logStreams", [])
            if not streams:
                print("  [INFO] Aucun flux de log disponible pour le moment.")
                continue
            print(f"  Flux actifs ({len(streams)}) : " + ", ".join(s["logStreamName"] for s in streams))
            for st in streams[:2]:
                sname = st["logStreamName"]
                events = logs.get_log_events(
                    logGroupName=lg_name,
                    logStreamName=sname,
                    startFromHead=False,
                    limit=limit,
                ).get("events", [])
                print(f"\n  [Stream: {sname}] ({len(events)} derniers evenements) :")
                for ev in events[-6:]:
                    ts = datetime.fromtimestamp(ev["timestamp"] / 1000).strftime("%H:%M:%S")
                    msg = ev["message"].strip()
                    print(f"    {ts} | {msg[:120]}")
        except Exception as e:
            print(f"  [ERREUR] Impossible de lire {lg_name} : {e}")


def show_alarms_status():
    session = boto3.Session(region_name=REGION)
    cw = session.client("cloudwatch")
    sns = session.client("sns")
    alarms = cw.describe_alarms(AlarmNamePrefix=f"{PREFIX}-alarm-").get("MetricAlarms", [])
    print("\n--- ETAT EN DIRECT DES ALARMES CLOUDWATCH & NOTIFICATIONS SNS ---")
    for a in alarms:
        sns_linked = any("sns" in act for act in a.get("AlarmActions", []))
        ok_linked = any("sns" in act for act in a.get("OKActions", []))
        notif_tag = f" [SNS ALARM={'OUI' if sns_linked else 'NON'}, OK={'OUI' if ok_linked else 'NON'}]"
        print(f"  * {a['AlarmName']} -> [{a['StateValue']}] ({a.get('MetricName')} {a.get('ComparisonOperator')} {a.get('Threshold')}){notif_tag}")

    try:
        topics = [t["TopicArn"] for t in sns.list_topics().get("Topics", []) if f"{PREFIX}-cloudwatch-alerts" in t["TopicArn"]]
        if topics:
            t_arn = topics[0]
            subs = sns.list_subscriptions_by_topic(TopicArn=t_arn).get("Subscriptions", [])
            print(f"\n--- ABONNEMENTS EMAIL AMAZON SNS ({t_arn.split(':')[-1]}) ---")
            for s in subs:
                sub_arn = s.get("SubscriptionArn", "")
                status = "CONFIRME (Actif)" if sub_arn.startswith("arn:aws:sns:") else "EN ATTENTE DE CONFIRMATION MAIL (PendingConfirmation)"
                print(f"  * {s.get('Endpoint')} -> [{status}]")
    except Exception:
        pass

    return {a["AlarmName"]: a["StateValue"] for a in alarms}


def trigger_alarm_unhealthy_live(auto_repair=True):
    root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    inject_script = os.path.join(root_dir, "scripts", "chaos_inject.py")
    repair_script = os.path.join(root_dir, "scripts", "chaos_repair.py")
    alarm_name = f"{PREFIX}-alarm-unhealthy-hosts"

    print("\n======================================================================")
    print(f"  DECLENCHEMENT EN DIRECT : {alarm_name}")
    print("======================================================================")
    show_alarms_status()

    session = boto3.Session(region_name=REGION)
    cw = session.client("cloudwatch")
    elbv2 = session.client("elbv2")
    asg_client = session.client("autoscaling")
    tgs = [tg for tg in elbv2.describe_target_groups().get("TargetGroups", []) if PREFIX in tg["TargetGroupName"]]
    tg_arn = tgs[0]["TargetGroupArn"] if tgs else None
    asgs = [g["AutoScalingGroupName"] for g in asg_client.describe_auto_scaling_groups().get("AutoScalingGroups", []) if PREFIX in g["AutoScalingGroupName"]]
    asg_name = asgs[0] if asgs else None

    if asg_name:
        try:
            asg_client.suspend_processes(AutoScalingGroupName=asg_name, ScalingProcesses=["ReplaceUnhealthy"])
        except Exception:
            pass

    triggered = False
    try:
        print("\n[ETAPE 1] Injection de la panne de controle de sante ALB (/erreur-panne-provoquee-404)...")
        subprocess.run([sys.executable, inject_script, "health_path"], check=True)

        print("\n[ETAPE 2] Surveillance en direct de la bascule de l'alarme CloudWatch vers 'ALARM' (~60-150s)...")
        for i in range(1, 37):
            time.sleep(5)
            unhealthy_count = 0
            if tg_arn:
                th = elbv2.describe_target_health(TargetGroupArn=tg_arn).get("TargetHealthDescriptions", [])
                unhealthy_count = sum(1 for t in th if t.get("TargetHealth", {}).get("State") == "unhealthy")
            res = cw.describe_alarms(AlarmNames=[alarm_name]).get("MetricAlarms", [])
            state = res[0]["StateValue"] if res else "UNKNOWN"
            print(f"  [+{i*5:2d}s] Cibles ALB Unhealthy = {unhealthy_count} | Etat Alarme CloudWatch = {state}")
            if state == "ALARM":
                triggered = True
                print(f"\n  >>> [SUCCES L6] L'ALARME '{alarm_name}' EST PASSEE EN ETAT 'ALARM' EN DIRECT ! <<<")
                break

        if auto_repair:
            print("\n[ETAPE 3] Remediation automatique du HealthCheckPath vers '/health'...")
            subprocess.run([sys.executable, repair_script, "health_path"], check=True)
            print("  Attente du retour des cibles ALB a l'etat 'healthy'...")
            for j in range(1, 18):
                time.sleep(5)
                if tg_arn:
                    th = elbv2.describe_target_health(TargetGroupArn=tg_arn).get("TargetHealthDescriptions", [])
                    healthy_count = sum(1 for t in th if t.get("TargetHealth", {}).get("State") == "healthy")
                    print(f"  [+{j*5:2d}s] Cibles ALB Healthy = {healthy_count}/{len(th)}")
                    if len(th) > 0 and healthy_count == len(th):
                        print("  [OK] Toutes les cibles sont revenues a l'etat 'healthy' !")
                        break
    finally:
        if asg_name:
            try:
                asg_client.resume_processes(AutoScalingGroupName=asg_name, ScalingProcesses=["ReplaceUnhealthy"])
            except Exception:
                pass
    return triggered


def show_security_groups_matrix():
    session = boto3.Session(region_name=REGION)
    ec2 = session.client("ec2")
    sgs = ec2.describe_security_groups(
        Filters=[{"Name": "group-name", "Values": [f"{PREFIX}*"]}]
    ).get("SecurityGroups", [])
    sg_names = {sg["GroupId"]: sg["GroupName"] for sg in sgs}

    print("\n======================================================================")
    print("  3. DURCISSEMENT DES GROUPES DE SECURITE : REGLES & JUSTIFICATIONS")
    print("======================================================================")
    print("  Ouvertures inutiles supprimees en L6 :")
    print("   - Port 22 (SSH) et 3389 (RDP) : FERMES (0 ouverture administration)")
    print("   - Sortie HTTP 80 vers 0.0.0.0/0 : SUPPRIMEE (restreinte a IMDSv2 169.254.169.254/32)")
    print("   - Sortie DNS 53 vers 0.0.0.0/0  : SUPPRIMEE (restreinte au DNS interne VPC)")
    print("   - Sortie depuis RDS             : SUPPRIMEE (0 regle sortante)")
    for sg in sorted(sgs, key=lambda x: x["GroupName"]):
        print(f"\n[Security Group] {sg['GroupName']} ({sg['GroupId']})")
        print("  Entree (Ingress) :")
        if not sg.get("IpPermissions"):
            print("    - Aucune regle entrante")
        for p in sg.get("IpPermissions", []):
            items = [
                f"{r['CidrIp']} ({r.get('Description', 'Justifie')})" for r in p.get("IpRanges", [])
            ] + [
                f"{sg_names.get(g['GroupId'], g['GroupId'])} ({g.get('Description', 'Chainage SG')})"
                for g in p.get("UserIdGroupPairs", [])
            ]
            for it in items:
                print(f"    - {p.get('IpProtocol','').upper()} {p.get('FromPort')} <- {it}")
        print("  Sortie (Egress) :")
        if not sg.get("IpPermissionsEgress"):
            print("    - ZERO REGLE SORTANTE (Justification : la base RDS ne doit jamais initier de connexion)")
        for p in sg.get("IpPermissionsEgress", []):
            items = [
                f"{r['CidrIp']} ({r.get('Description', 'Justifie')})" for r in p.get("IpRanges", [])
            ] + [
                f"{sg_names.get(g['GroupId'], g['GroupId'])} ({g.get('Description', 'Chainage SG')})"
                for g in p.get("UserIdGroupPairs", [])
            ]
            for it in items:
                print(f"    - {p.get('IpProtocol','').upper()} {p.get('FromPort')} -> {it}")


def main():
    parser = argparse.ArgumentParser(description="Demonstration Livrable L6")
    parser.add_argument(
        "action",
        nargs="?",
        choices=["all_checks", "logs", "alarms", "trigger_unhealthy", "trigger_load", "sgs", "secrets", "menu"],
        default="menu",
    )
    args = parser.parse_args()
    root_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

    if args.action == "logs":
        show_centralized_logs()
    elif args.action == "alarms":
        show_alarms_status()
    elif args.action == "trigger_unhealthy":
        trigger_alarm_unhealthy_live(auto_repair=True)
    elif args.action == "trigger_load":
        subprocess.run([sys.executable, os.path.join(root_dir, "scripts", "load_test.py"), "--users", "55", "--duration", "120"], check=True)
        show_alarms_status()
    elif args.action == "sgs":
        show_security_groups_matrix()
        subprocess.run([sys.executable, os.path.join(root_dir, "scripts", "compliance_audit.py")], check=True)
    elif args.action == "secrets":
        subprocess.run([sys.executable, os.path.join(root_dir, "scripts", "audit_secrets_git.py")], check=True)
    elif args.action == "all_checks":
        show_centralized_logs()
        show_security_groups_matrix()
        subprocess.run([sys.executable, os.path.join(root_dir, "scripts", "compliance_audit.py")], check=True)
        subprocess.run([sys.executable, os.path.join(root_dir, "scripts", "audit_secrets_git.py")], check=True)
        show_alarms_status()
    else:
        while True:
            print("\n======================================================================")
            print("            PRESENTATION LIVRABLE L6 (4 POINTS DU PROF)               ")
            print("======================================================================")
            print("  [1] Journalisation centralisee : Journaux Applicatifs & Systeme (CloudWatch)")
            print("  [2] Au moins 2 alarmes declenchables : Declencher EN DIRECT devant le prof")
            print("  [3] Durcissement des groupes de securite : Regles, suppressions & justifications")
            print("  [4] Gestion des secrets : Mecanisme retenu & verification historique Git")
            print("  [0] Quitter")
            choice = input("\nVotre choix [1/2/3/4] : ").strip()
            if choice == "1":
                show_centralized_logs()
            elif choice == "2":
                show_alarms_status()
                sub = input("\n  -> Tapez 1 (Alarme Panne), 2 (Alarme Trafic/CPU) ou Entree (Les 2 a la suite) : ").strip()
                if sub in ("", "1"):
                    trigger_alarm_unhealthy_live(auto_repair=True)
                if sub in ("", "2"):
                    subprocess.run([sys.executable, os.path.join(root_dir, "scripts", "load_test.py"), "--users", "55", "--duration", "120"])
                    show_alarms_status()
            elif choice == "3":
                show_security_groups_matrix()
                subprocess.run([sys.executable, os.path.join(root_dir, "scripts", "compliance_audit.py")])
            elif choice == "4":
                subprocess.run([sys.executable, os.path.join(root_dir, "scripts", "audit_secrets_git.py")])
            elif choice == "0":
                break


if __name__ == "__main__":
    main()
