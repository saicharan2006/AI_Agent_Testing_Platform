"""
launcher.py
Zero-Command One-Click Full-Stack Launcher:
1. Checks Python dependencies & Node modules (installs automatically if missing).
2. Starts Target Agents (:8001), Backend API (:8000), and Frontend Dashboard (:5173).
3. Waits for health checks and automatically opens http://127.0.0.1:5173 in default browser.
"""

import os
import subprocess
import sys
import time
import webbrowser
import httpx

ROOT = os.path.dirname(os.path.abspath(__file__))
BACKEND_DIR = os.path.join(ROOT, "01_backend")
TARGETS_DIR = os.path.join(ROOT, "02_target_agents")
GCET_AGENT_DIR = os.path.join(TARGETS_DIR, "gcet_agent")
FRONTEND_DIR = os.path.join(ROOT, "03_frontend")


def ensure_dependencies():
    print("[1/5] Verifying Python & Frontend dependencies...")
    missing = []
    for mod in ("fastapi", "uvicorn", "sqlalchemy", "rapidfuzz", "sklearn", "reportlab", "httpx", "jwt", "bcrypt", "yaml", "pypdf", "PIL", "multipart"):
        try:
            __import__(mod)
        except ImportError:
            missing.append(mod)

    if missing:
        print(f"      Installing Python requirements ({', '.join(missing)})...")
        subprocess.check_call([sys.executable, "-m", "pip", "install", "-r", os.path.join(BACKEND_DIR, "requirements.txt")])

    node_modules = os.path.join(FRONTEND_DIR, "node_modules")
    if not os.path.exists(node_modules):
        print("      Installing Frontend npm dependencies (first run only)...")
        npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
        subprocess.check_call([npm_cmd, "install"], cwd=FRONTEND_DIR)


def wait_for_http(url: str, timeout_sec: int = 30) -> bool:
    deadline = time.time() + timeout_sec
    client = httpx.Client(trust_env=False, timeout=2.0)
    try:
        while time.time() < deadline:
            try:
                r = client.get(url)
                if r.status_code < 500:
                    return True
            except Exception:
                pass
            time.sleep(0.5)
        return False
    finally:
        client.close()


def main():
    print("=================================================================")
    print("  AI AGENT TESTING PLATFORM — AUTOMATED ONE-CLICK LAUNCHER")
    print("  Team: Sai Charan (6216), Jashwanth (6218), Aksharya (62G9)")
    print("=================================================================")

    ensure_dependencies()

    npm_cmd = "npm.cmd" if os.name == "nt" else "npm"
    procs = []

    try:
        print("[2/5] Starting Built-in Demo Target Agents (Port 8001)...")
        procs.append(
            subprocess.Popen(
                [sys.executable, "-m", "uvicorn", "target_agents_server:app", "--host", "127.0.0.1", "--port", "8001"],
                cwd=TARGETS_DIR,
            )
        )

        print("[3/5] Starting Standalone GCET College AI Agent (Port 8002)...")
        procs.append(
            subprocess.Popen(
                [sys.executable, "-m", "uvicorn", "gcet_agent_server:app", "--host", "127.0.0.1", "--port", "8002"],
                cwd=GCET_AGENT_DIR,
            )
        )

        print("[4/5] Starting Testing Platform Backend API (Port 8000)...")
        procs.append(
            subprocess.Popen(
                [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", "8000"],
                cwd=BACKEND_DIR,
            )
        )

        print("[5/5] Starting React Analytics Dashboard (Port 5173)...")
        procs.append(
            subprocess.Popen(
                [npm_cmd, "run", "dev"],
                cwd=FRONTEND_DIR,
            )
        )

        print("\nWaiting for services to become ready...")
        wait_for_http("http://127.0.0.1:8001/health", 25)
        wait_for_http("http://127.0.0.1:8002/health", 25)
        wait_for_http("http://127.0.0.1:8000/health", 25)
        wait_for_http("http://127.0.0.1:5173", 25)

        url = "http://127.0.0.1:5173"
        print(f"\nAll systems operational! Opening browser -> {url}")
        print("Login: admin / admin123  |  Press CTRL+C in this window to stop all servers.")
        webbrowser.open(url)

        while all(p.poll() is None for p in procs):
            time.sleep(1.5)
    except KeyboardInterrupt:
        print("\nShutting down AI Agent Testing Platform services...")
    finally:
        for p in procs:
            if p.poll() is None:
                p.terminate()
        for p in procs:
            try:
                p.wait(timeout=4)
            except Exception:
                p.kill()


if __name__ == "__main__":
    main()
