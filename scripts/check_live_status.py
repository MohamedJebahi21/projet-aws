import boto3
import sys

def main():
    try:
        session = boto3.Session(region_name="us-east-1")
        elbv2 = session.client("elbv2")
        ec2 = session.client("ec2")
        asg = session.client("autoscaling")
        
        print("=== 1. TARGET GROUPS & TARGET HEALTH ===")
        tgs = elbv2.describe_target_groups().get("TargetGroups", [])
        for tg in tgs:
            arn = tg["TargetGroupArn"]
            name = tg["TargetGroupName"]
            print(f"TargetGroup: {name} (Port: {tg.get('Port')}, HealthCheckPath: {tg.get('HealthCheckPath')})")
            health = elbv2.describe_target_health(TargetGroupArn=arn)
            for th in health.get("TargetHealthDescriptions", []):
                t = th.get("Target", {})
                h = th.get("TargetHealth", {})
                print(f"  Target: {t.get('Id')}:{t.get('Port')} -> State: {h.get('State')}, Reason: {h.get('Reason')}, Desc: {h.get('Description')}")

        print("\n=== 2. RUNNING EC2 INSTANCES ===")
        reservations = ec2.describe_instances(
            Filters=[{"Name": "instance-state-name", "Values": ["running", "pending"]}]
        ).get("Reservations", [])
        for r in reservations:
            for inst in r.get("Instances", []):
                tags = {t["Key"]: t["Value"] for t in inst.get("Tags", [])}
                name = tags.get("Name", "N/A")
                print(f"EC2: {inst['InstanceId']} ({name}) - State: {inst['State']['Name']} - Private IP: {inst.get('PrivateIpAddress')} - Subnet: {inst.get('SubnetId')}")

        print("\n=== 3. S3 BUCKET ARTIFACTS ===")
        s3 = session.client("s3")
        buckets = [b["Name"] for b in s3.list_buckets().get("Buckets", []) if "cinetrekker" in b["Name"]]
        for b in buckets:
            print(f"Bucket: {b}")
            objs = s3.list_objects_v2(Bucket=b).get("Contents", [])
            for o in objs:
                print(f"  - {o['Key']} ({o['Size']} bytes)")

    except Exception as e:
        print(f"Erreur API AWS: {e}")

if __name__ == "__main__":
    main()
