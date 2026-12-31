"""Time the local CLI against a newly created synthetic library. No HTTP traffic."""
from __future__ import annotations

import json
import os
from pathlib import Path
import sqlite3
from statistics import median
import subprocess
import tempfile
from time import perf_counter

ROOT = Path(__file__).resolve().parent.parent
CLI = ROOT / "target" / "release" / ("glosscase-cli.exe" if os.name == "nt" else "glosscase-cli")


def create_rows():
    for i in range(50_000):
        link = f"https://example.org/item/{i}"
        yield (
            link, link, f"开源项目里的智能体协作与质量检查 · {i}", "补充一段用来衡量检索体积的摘要。" * 5,
            f"Sample {i % 37}", "工程实践" if i % 4 == 1 else "", "article" if i % 7 else "paper",
            1732001000 + i, 1732001000 + i, 1732001000 + i,
        )


def main():
    if not CLI.exists():
        raise SystemExit("Build glosscase-cli in release mode first.")
    (ROOT / ".build").mkdir(exist_ok=True)
    folder = Path(tempfile.mkdtemp(prefix="bulk-", dir=ROOT / ".build"))
    print(f"Isolated GLOSSCASE_DATA_DIR={folder}", flush=True)
    with subprocess.Popen(
        [str(CLI), "rpc"], env={**os.environ, "GLOSSCASE_DATA_DIR": str(folder)},
        stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, encoding="utf-8",
    ) as child:
        def rpc(op, **args):
            start = perf_counter()
            child.stdin.write(json.dumps(dict(op=op, args=args)) + "\n")
            child.stdin.flush()
            result = json.loads(child.stdout.readline())
            if "error" in result:
                raise RuntimeError(result["error"])
            return result["data"], (perf_counter() - start) * 1000

        rpc("add", entries=[], seed=True)
        conn = sqlite3.connect(folder / "glosscase.sqlite3")
        try:
            with conn:
                conn.execute("INSERT INTO folders(name,created) VALUES ('工程实践',1)")
                conn.executemany(
                    "INSERT INTO items(canonical,url,title,summary,site,folder,kind,created,saved,updated) "
                    "VALUES (?,?,?,?,?,?,?,?,?,?)", create_rows(),
                )
        finally:
            conn.close()
        for title, op, args in [
            ("overview", "boot", {}),
            ("queue", "list", {"view": "queue"}),
            ("search-match", "list", {"view": "search", "search": "质量检查 · 49999"}),
            ("search-empty", "list", {"view": "search", "search": "协作 49999"}),
            ("get", "get", {"id": 50_000}),
        ]:
            trials = [rpc(op, **args) for _ in range(5)]
            result = trials[-1][0]
            print(f"{title}: {median(t for _, t in trials):.1f} ms")
            if title == "queue":
                assert result["total"] == 50_000 and len(result["items"]) == 50
            if title == "search-match":
                assert result["total"] == 1 and result["items"][0]["id"] == 50_000
            if title == "search-empty":
                assert result["total"] == 0
        # Re-label only the synthetic fixture to time the on-demand shelf
        # independently of the existing queue and search baseline.
        conn = sqlite3.connect(folder / "glosscase.sqlite3")
        try:
            with conn:
                conn.executemany("INSERT INTO folders(name) VALUES (?)",
                                 [(f"资料 {i}",) for i in range(100)])
                conn.execute("UPDATE items SET folder='资料 ' || (id % 100)")
        finally:
            conn.close()
        for op in ("boot", "folder-previews"):
            trials = [rpc(op) for _ in range(5)]
            data = trials[-1][0]
            print(f"100 folders {op}: {median(t for _, t in trials):.1f} ms")
            if op == "boot":
                assert sum(f["count"] for f in data["folders"]) == 50_000
            else:
                assert len(data) == 100
                assert {v["id"] for v in data} == set(range(49_901, 50_001))
                assert all("body" not in v and "notes" not in v for v in data)
                print("Preview metadata bytes", len(json.dumps(data,ensure_ascii=False).encode("utf-8")))
        child.stdin.close()
        if child.wait(timeout=5):
            raise RuntimeError("Unexpected CLI exit")


if __name__ == "__main__":
    main()
