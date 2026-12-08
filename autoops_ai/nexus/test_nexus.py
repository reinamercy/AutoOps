"""Executable, disposable local product-development checks."""
import copy
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
import json
from pathlib import Path
import tempfile
import threading
import time
import unittest

from .journal import verify_events
from .opsforge import compile_plan
from .runtime import LabError, Runtime, repair, twin
from .server import handler
from .workload import FAULTS


class NexusTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.runtime = Runtime(Path(self.temp.name) / "events.sqlite3", telemetry_interval=60)
        self.addCleanup(self.temp.cleanup)
        self.addCleanup(self.runtime.close)

    def command(self, name, **payload):
        return self.runtime.command(name, payload)

    def state(self):
        return json.loads(self.runtime.view)

    def incident(self):
        return self.state()["incident"]

    def prepare(self, fault):
        self.command("start", scenario=fault)
        self.command("investigate")
        return self.incident()["proposal"]

    def compare(self, plan):
        self.command("compare", plan=plan)
        return self.incident()

    def approve(self, key):
        branch = next(branch for branch in self.incident()["branches"] if branch["id"] == key)
        return self.command("review", branch=key, decision="approve",
                            hash=branch["compilation"]["compiled_hash"], fingerprint=branch["fingerprint"])

    def test_each_fault_actual_recovery_or_abstention(self):
        for fixture in FAULTS:
            with self.subTest(fixture=fixture):
                plan = self.prepare(fixture)
                result = self.compare(plan)
                eligible = fixture not in ("ambiguous", "stale_alert")
                self.assertEqual(result["recommendation"], "reference" if eligible else None)
                observation = next(row for row in result["branches"] if row["id"] == "observe")
                self.assertTrue(observation["equivalent"])
                self.assertFalse(observation["outcome"]["passed"])
                if eligible:
                    self.assertFalse(self.runtime.read(lambda: self.runtime.live.verified(self.runtime.live.sample())))
                    approval = self.approve("reference")
                    receipt = self.command("execute", approval=approval["id"])
                    self.assertTrue(receipt["outcome"]["passed"])
                    self.assertEqual(receipt["outcome"]["rollback"], "ready")
                    self.assertTrue(receipt["outcome"]["final"]["sqlite"]["control_ok"])
                    self.assertTrue(receipt["outcome"]["final"]["http"]["control_ok"])
                else:
                    self.assertFalse(plan["steps"])
                    self.assertEqual(result["status"], "abstained")
                self.assertTrue(self.command("reset")["verified"])

    def test_adaptive_evidence_changes_recommendation(self):
        self.command("start", scenario="readonly_guard")
        previous = self.incident()["diagnosis"]
        self.assertEqual(previous["forecast"], ["enable_writes"])
        self.assertEqual(previous["probes"][0]["id"], "remove_fixture_guard")
        self.command("probe")
        diagnosis = self.incident()["diagnosis"]
        self.assertLess(diagnosis["count"], previous["count"])
        self.assertEqual(diagnosis["forecast"], ["enable_writes", "remove_fixture_guard"])
        self.command("investigate")
        self.assertTrue(self.incident()["diagnosis"]["safe"])

    def test_compiler_errors_and_explicit_correction(self):
        plan = self.prepare("lock_guard")
        accepted = self.command("compile", plan=plan)
        self.assertTrue(accepted["ok"])
        cases = {
            "ORDER": lambda p: p["steps"].reverse(),
            "CYCLE": lambda p: p["steps"][0]["depends_on"].append(p["steps"][1]["id"]),
            "MISSING_EVIDENCE": lambda p: p["steps"][0].update(evidence=[]),
            "TARGET": lambda p: p["steps"][0].update(target="unrelated"),
            "CAPABILITY": lambda p: p["steps"][0].update(action="unsupported"),
            "TRANSITION": lambda p: p["steps"][0].update(desired=19),
            "ROLLBACK": lambda p: p["steps"][0].update(rollback=None),
            "PRECONDITION": lambda p: p["steps"].pop(0),
            "CONFLICT": lambda p: p["steps"].append(p["steps"][0] | {"desired": 3}),
            "DUPLICATE": lambda p: p["steps"].append(p["steps"][0]),
        }
        for code, edit in cases.items():
            with self.subTest(code=code):
                invalid = copy.deepcopy(plan)
                edit(invalid)
                result = self.command("compile", plan=invalid)
                self.assertIn(code, {row["code"] for row in result["diagnostics"]})
                self.assertFalse(result["ok"])
                self.assertEqual(result["original"], invalid)
                if code == "ORDER":
                    self.assertEqual(result["suggestion"], plan)
                    self.assertTrue(self.command("compile", plan=result["suggestion"])["ok"])
        self.assertEqual(accepted["checks"], self.command("compile", plan=plan)["checks"])

    def test_approval_is_state_bound_and_once_only(self):
        plan = self.prepare("read_only")
        outcome = self.compare(plan)
        reference = next(row for row in outcome["branches"] if row["id"] == "reference")
        with self.assertRaises(LabError):
            self.command("review", branch="reference", decision="approve",
                         hash="wrong", fingerprint=reference["fingerprint"])
        with self.assertRaises(LabError):
            self.command("execute", approval="unknown")
        permission = self.approve("reference")
        # Change a process-local state and return to an equivalent value. The generation still changes.
        def intervening_mutation():
            self.runtime.live.set("enable_writes", 0)
            self.runtime.live.set("enable_writes", 1)
        self.runtime.read(intervening_mutation)
        with self.assertRaisesRegex(LabError, "revalidation"):
            self.command("execute", approval=permission["id"])
        self.assertIsNone(self.incident()["approval"])
        self.command("refresh")
        self.command("investigate")
        plan = self.incident()["proposal"]
        self.compare(plan)
        permission = self.approve("reference")
        self.command("execute", approval=permission["id"])
        with self.assertRaises(LabError):
            self.command("execute", approval=permission["id"])

    def test_rollback_on_incomplete_candidate(self):
        plan = self.prepare("readonly_guard")
        initial = self.incident()["fingerprint"]
        partial = {"steps": plan["steps"][:1]}
        result = self.compare(partial)
        branch = next(row for row in result["branches"] if row["id"] == "manual")
        self.assertEqual(branch["status"], "failed")
        self.assertEqual(branch["outcome"]["rollback"], "restored")
        self.assertEqual(self.runtime.read(self.runtime.live.fingerprint), initial)
        with twin() as workload:
            workload.inject("readonly_guard")
            fingerprint = workload.fingerprint()
            stop = threading.Event()
            result = repair(workload, plan, stop, lambda kind, _: stop.set() if kind == "mutation" else None)
            self.assertEqual(result["rollback"], "restored")
            self.assertEqual(workload.fingerprint(), fingerprint)

    def test_memory_fresh_binding_and_journal_integrity(self):
        plan = self.prepare("listener_route")
        self.compare(plan)
        approval = self.approve("reference")
        certificate = self.command("execute", approval=approval["id"])
        replay = self.runtime.read(self.runtime.replay, certificate["incident"])
        self.assertTrue(replay["integrity"])
        self.assertTrue(replay["certificate_integrity"])
        edited = copy.deepcopy(replay["events"])
        edited[0]["detail"]["summary"] = "changed"
        self.assertFalse(verify_events(edited))
        self.command("reset")
        self.command("start", scenario="listener_route")
        empty = self.command("retrieve")
        self.assertIsNone(empty["plan"])
        self.assertFalse(empty["hits"][0]["compatible"])
        self.command("investigate")
        retrieved = self.command("retrieve")
        self.assertIsNotNone(retrieved["plan"])
        self.assertNotEqual(retrieved["plan"], plan)
        self.compare(retrieved["plan"])
        self.command("execute", approval=self.approve("manual")["id"])
        self.assertEqual(self.runtime.read(self.runtime.analytics)["memory_reuses"], 1)

    def test_expired_evidence_cannot_compile(self):
        plan = self.prepare("guard")
        def compile_stale():
            evidence = self.runtime.incident["evidence"]
            return compile_plan(plan, evidence, self.runtime.live.values(), self.runtime.live.baseline(),
                                self.runtime.live.generation, now=time.time() + 901)
        stale = self.runtime.read(compile_stale)
        self.assertIn("STALE_EVIDENCE", [row["code"] for row in stale["diagnostics"]])

    def test_api_and_sse_reconnection(self):
        server = ThreadingHTTPServer(("127.0.0.1", 0), handler(self.runtime, {"http://127.0.0.1:3311"}))
        worker = threading.Thread(target=server.serve_forever, daemon=True)
        worker.start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        port = server.server_port
        headers = {"Content-Type": "application/json", "X-Nexus-Operator": "local"}
        def request(method, path, payload=None, extra=None):
            client = HTTPConnection("127.0.0.1", port, timeout=4)
            try:
                client.request(method, path, body=json.dumps(payload) if payload is not None else None, headers=extra or {})
                reply = client.getresponse()
                return reply.status, json.loads(reply.read())
            finally:
                client.close()
        self.assertEqual(request("GET", "/health"), (200, {"ok": True}))
        self.assertEqual(request("POST", "/start", {"scenario": "guard"}, headers | {"Origin": "http://example.test"})[0], 409)
        self.assertEqual(request("POST", "/start", {"scenario": "guard"}, headers)[0], 200)
        for _ in range(2):
            conn = HTTPConnection("127.0.0.1", port, timeout=4)
            conn.request("GET", "/stream")
            reply = conn.getresponse()
            self.assertEqual(reply.headers["Content-Type"], "text/event-stream")
            self.assertEqual(reply.readline(), b"retry: 600\n")
            self.assertEqual(reply.readline(), b"\n")
            self.assertTrue(reply.readline().startswith(b"id: "))
            view = json.loads(reply.readline().removeprefix(b"data: "))
            self.assertEqual(view["incident"]["fault"], "guard")
            reply.close()
            conn.close()
        self.assertEqual(request("GET", "/research")[0], 404)
        self.assertEqual(request("POST", "/execute", {}, headers)[0], 202)


if __name__ == "__main__":
    unittest.main()
