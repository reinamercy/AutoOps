import type { Metadata } from "next";
import { cookies } from "next/headers";
import Nexus from "../../components/nexus/Nexus";
import type { NexusPreference } from "../../components/nexus/theme";
import "./nexus.css";
import "./layout.css";

async function preference(): Promise<NexusPreference> {
  const stored = (await cookies()).get("nexus-theme")?.value;
  return stored === "light" || stored === "system" ? stored : "dark";
}

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "AutoOps Nexus · Mission Control",
    description: "Evidence-grounded infrastructure remediation and digital twin laboratory",
    other: { "nexus-startup-theme": await preference() },
  };
}

export default async function NexusPage() {
  const density = (await cookies()).get("nexus-density")?.value;
  return <Nexus initialTheme={await preference()} initialDensity={density === "compact" ? "compact" : "comfortable"} />;
}
