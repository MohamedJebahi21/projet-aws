import sys

def main():
    try:
        import boto3
        sts = boto3.client('sts')
        account = sts.get_caller_identity()['Account']

        # Verifier les autorisations reelles avec un appel EC2 (detecte voc-cancel-cred)
        ec2 = boto3.client('ec2', region_name='us-east-1')
        ec2.describe_regions()

        print(f"[OK] Connecte au compte AWS Academy: {account}")
        sys.exit(0)
    except Exception as e:
        err = str(e)
        print("\n======================================================================", file=sys.stderr)
        print("[ERREUR] IDENTIFIANTS AWS ACADEMY INVALIDES OU LAB ARRETE", file=sys.stderr)
        print("======================================================================", file=sys.stderr)
        if "voc-cancel-cred" in err:
            print("Cause : Le Learner Lab est actuellement en pause ou arrete.", file=sys.stderr)
        elif "ExpiredToken" in err:
            print("Cause : Le token de session AWS (4h) est expire.", file=sys.stderr)
        else:
            print(f"Details : {err}", file=sys.stderr)

        print("\nProcedure pour relancer :", file=sys.stderr)
        print("1. Ouvrez AWS Academy Learner Lab et cliquez sur 'Start Lab'.", file=sys.stderr)
        print("2. Attendez que le voyant 'AWS' devienne VERT.", file=sys.stderr)
        print("3. Cliquez sur 'AWS Details' puis 'Show' a cote de AWS CLI credentials.", file=sys.stderr)
        print("4. Copiez les identifiants dans C:\\Users\\user\\.aws\\credentials", file=sys.stderr)
        print("======================================================================\n", file=sys.stderr)
        sys.exit(1)

if __name__ == '__main__':
    main()
