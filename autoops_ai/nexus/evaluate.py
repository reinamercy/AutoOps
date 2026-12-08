"""A small deterministic product evaluation using newly executed local trials."""
import argparse
from copy import deepcopy
import json
from pathlib import Path
from tempfile import TemporaryDirectory

from .runtime import Runtime
from .workload import FAULTS


def run():
    with TemporaryDirectory(prefix="nexus-development-") as directory:
        lab = Runtime(Path(directory) / "journal.sqlite3", telemetry_interval=60)
        try:
            return trials(lab)
        finally:
            lab.close()


def trials(lab):
    def command(name, **data):
        return lab.command(name, data)

    def incident():
        return json.loads(lab.view)["incident"]

    def execute(result, key):
        branch = next(row for row in result["branches"] if row["id"] == key)
        approval = command("review", branch=key, decision="approve",
                           hash=branch["compilation"]["compiled_hash"], fingerprint=branch["fingerprint"])
        return command("execute", approval=approval["id"])["outcome"]

    results = []
    for fixture in FAULTS:
        command("start", scenario=fixture)
        initial = incident()["diagnosis"]["forecast"]
        command("investigate")
        observed = incident()
        plan = observed["proposal"]
        invalid_codes = []
        order_corrected = None
        if len(plan["steps"]) > 1:
            reversed_plan = {"steps": list(reversed(plan["steps"]))}
            rejected = command("compile", plan=reversed_plan)
            invalid_codes = [issue["code"] for issue in rejected["diagnostics"]]
            order_corrected = command("compile", plan=rejected["suggestion"])["ok"] if rejected["suggestion"] else False
        elif plan["steps"]:
            ungrounded = deepcopy(plan)
            ungrounded["steps"][0]["evidence"] = []
            rejected = command("compile", plan=ungrounded)
            invalid_codes = [issue["code"] for issue in rejected["diagnostics"]]
        command("compare", plan=plan)
        result = incident()
        branches = {}
        for row in result["branches"]:
            outcome = row["outcome"] or {}
            branches[row["id"]] = {
                "state": row["status"], "equivalent": row["equivalent"], "verified": outcome.get("passed"),
                "mutations": len(outcome["mutations"]) if "mutations" in outcome else None,
                "duration_ms": outcome.get("duration_ms"), "model_output_tokens": row["provenance"].get("tokens"),
                "oracle": {
                    "primary": outcome["final"]["sqlite"]["primary_ok"],
                    "control": outcome["final"]["sqlite"]["control_ok"] and outcome["final"]["http"]["control_ok"],
                    "gateway": outcome["final"]["http"]["gateway_ok"],
                } if outcome.get("final") else None,
            }
        live = execute(result, result["recommendation"]) if result["recommendation"] else None
        results.append({"fixture": fixture, "probes": observed["probes"], "initial_forecast": initial,
                        "final_forecast": observed["diagnosis"]["forecast"], "invalid_plan": invalid_codes,
                        "order_corrected": order_corrected, "branches": branches, "recommended": result["recommendation"],
                        "live_verified": live["passed"] if live else None, "live_duration_ms": live["duration_ms"] if live else None,
                        "isolation_violation": not any(event["kind"] == "comparison_finished" for event in result["events"])})
        command("reset")

    command("start", scenario="readonly_guard")
    early = command("retrieve")
    command("investigate")
    bound = command("retrieve")
    command("compare", plan=bound["plan"])
    outcome = execute(incident(), "manual")
    measured = lab.read(lab.analytics)
    return {
        "scope": "Product development, real local SQLite and HTTP fixtures",
        "mode": "rule-based offline",
        "design": "One trial per supported fixture; independent equivalent candidates and no intervention; separate memory reuse trial.",
        "fixtures": results,
        "memory": {"reused_before_diagnosis": early["plan"] is not None, "rebound": bound["plan"] is not None,
                   "verified_after_revalidation": outcome["passed"], "admitted_reuses": measured["memory_reuses"]},
        "summary": {
            "fixtures": len(results), "live_recoveries": sum(row["live_verified"] is True for row in results),
            "abstentions": sum(row["recommended"] is None for row in results),
            "isolation_violations": sum(row["isolation_violation"] for row in results),
            "invalid_edits_detected": sum(bool(row["invalid_plan"]) for row in results),
            "reversed_dependencies_corrected": sum(row["order_corrected"] is True for row in results),
            "probes": sum(row["probes"] for row in results),
            "llm_invocations": 0,
        },
    }


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    document = json.dumps(run(), indent=2) + "\n"
    if args.output:
        with args.output.open("x") as file:
            file.write(document)
    else:
        print(document, end="")
