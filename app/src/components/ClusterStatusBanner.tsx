import React, { useEffect, useState } from "react";
import { Server, Activity, Database, Cloud } from "lucide-react";

interface SystemInfo {
  availabilityZone: string;
  instanceId: string;
  region: string;
  database: string;
  s3: string;
  status: string;
  uptimeSeconds: number;
}

export function ClusterStatusBanner() {
  const [info, setInfo] = useState<SystemInfo>({
    availabilityZone: "us-east-1a",
    instanceId: "i-cinetrekker-ec2",
    region: "us-east-1",
    database: "RDS PostgreSQL 15 (Connected)",
    s3: "Ready",
    status: "UP",
    uptimeSeconds: 0,
  });
  const [isOnline, setIsOnline] = useState<boolean>(true);

  useEffect(() => {
    let isMounted = true;

    const fetchInfo = async () => {
      try {
        const res = await fetch("/api/info");
        if (!res.ok) throw new Error("ALB Unreachable");
        const data = await res.json();
        if (isMounted) {
          setInfo(data);
          setIsOnline(true);
        }
      } catch {
        if (isMounted) {
          setIsOnline(false);
        }
      }
    };

    fetchInfo();
    const interval = setInterval(fetchInfo, 5000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, []);

  return (
    <div className="border-b border-border/40 bg-muted/20 py-1.5 px-4 text-xs font-mono">
      <div className="container mx-auto max-w-[82rem] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span
            className={`inline-block h-2 w-2 rounded-full ${
              isOnline ? "bg-emerald-500 animate-pulse" : "bg-rose-500"
            }`}
          />
          <span className="font-semibold tracking-tight text-foreground/80 flex items-center gap-1.5">
            <Server className="h-3 w-3 text-primary" />
            AWS 3-Tiers ALB :
          </span>
          <span className="rounded bg-emerald-500/10 px-1.5 py-0.5 font-semibold text-emerald-400 border border-emerald-500/20">
            AZ: {info.availabilityZone || "us-east-1"}
          </span>
          <span className="hidden sm:inline-block rounded bg-primary/10 px-1.5 py-0.5 text-primary border border-primary/20">
            EC2: {info.instanceId || "asg-node"}
          </span>
        </div>

        <div className="flex items-center gap-3 text-muted-foreground">
          <span className="hidden md:flex items-center gap-1 text-sky-400">
            <Database className="h-3 w-3" />
            {info.database}
          </span>
          <span className="hidden lg:flex items-center gap-1 text-amber-400">
            <Cloud className="h-3 w-3" />
            S3: {info.s3}
          </span>
          <span className="flex items-center gap-1 text-emerald-400/90 font-medium">
            <Activity className="h-3 w-3" />
            ALB Health: {isOnline ? "Healthy (200)" : "Degraded"}
          </span>
        </div>
      </div>
    </div>
  );
}
