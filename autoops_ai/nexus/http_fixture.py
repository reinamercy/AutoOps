"""Loopback HTTP fixtures for the Nexus laboratory."""
from http.client import HTTPConnection, HTTPException
from http.server import ThreadingHTTPServer
import threading

TARGET = b"expected target fixture\n"
CONTROL = b"expected control fixture\n"


class Listener:
    def __init__(self, handler, port=0):
        self.port = port
        self.handler = handler
        self.server = None
        self.thread = None

    def start(self):
        if self.server is not None:
            raise RuntimeError("listener already active")
        self.server = ThreadingHTTPServer(("127.0.0.1", self.port), self.handler)
        self.port = self.server.server_port
        self.thread = threading.Thread(target=self.server.serve_forever,
                                       kwargs={"poll_interval": .025}, daemon=True)
        self.thread.start()

    def stop(self):
        if self.server is None:
            return
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()
        self.server = None
        self.thread = None


def probe(port, path, timeout):
    client = HTTPConnection("127.0.0.1", port, timeout=timeout)
    try:
        client.request("GET", path)
        response = client.getresponse()
        return response.status, response.read(4096)
    except (OSError, HTTPException):
        return 502, b"unavailable"
    finally:
        client.close()
