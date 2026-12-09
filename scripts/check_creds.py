import sys
import subprocess
import json

def main():
    # 1. Verification avec boto3 si disponible, sinon fallback AWS CLI direct
    try:
        import boto3
        sts = boto3.client('sts')
        account = sts.get_caller_identity()['Account']
        ec2 = boto3.client('ec2', region_name='us-east-1')
        ec2.describe_regions()
        print(f"[OK] Connecte au compte AWS Academy: {account}")
        sys.exit(0)
    except ModuleNotFoundError:
        # Fallback universel : AWS CLI ou python -m awscli
        for cmd_prefix in [["aws"], [sys.executable, "-m", "awscli"]]:
            try:
                res = subprocess.run(
                    cmd_prefix + ["sts", "get-caller-identity", "--output", "json"],
                    capture_output=True, text=True, check=True
                )
                data = json.loads(res.stdout)
                account = data.get("Account", "Inconnu")

                subprocess.run(
                    cmd_prefix + ["ec2", "describe-regions", "--region", "us-east-1", "--output", "json"],
                    capture_output=True, text=True, check=True
                )
                print(f"[OK] Connecte au compte AWS Academy: {account}")
                sys.exit(0)
            except FileNotFoundError:
                continue
            except subprocess.CalledProcessError as e:
                _handle_error(e.stderr or str(e))
        _handle_error("Ni boto3 ni AWS CLI ('aws') ne sont installes.")
    except Exception as e:
        _handle_error(str(e))

def _handle_error(err):
    print("\n======================================================================", file=sys.stderr)
    print("[ERREUR] IDENTIFIANTS AWS ACADEMY INVALIDES OU LAB ARRETE", file=sys.stderr)
    print("======================================================================", file=sys.stderr)
    if "voc-cancel-cred" in str(err):
        print("Cause : Le Learner Lab est actuellement en pause ou arrete.", file=sys.stderr)
    elif "ExpiredToken" in str(err):
        print("Cause : Le token de session AWS (4h) est expire.", file=sys.stderr)
    else:
        print(f"Details : {err}", file=sys.stderr)

    print("\nProcedure pour relancer :", file=sys.stderr)
    print("1. Ouvrez AWS Academy Learner Lab et cliquez sur 'Start Lab'.", file=sys.stderr)
    print("2. Attendez que le voyant 'AWS' devienne VERT.", file=sys.stderr)
    print("3. Cliquez sur 'AWS Details' puis 'Show' a cote de AWS CLI credentials.", file=sys.stderr)
    print("4. Copiez les identifiants dans ~/.aws/credentials", file=sys.stderr)
    print("======================================================================\n", file=sys.stderr)
    sys.exit(1)

if __name__ == '__main__':
    main()
