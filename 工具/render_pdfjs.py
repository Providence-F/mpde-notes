"""用 pdf.js + playwright 把 PDF 的指定页渲染成 PNG。

为什么需要它：workbuddy-pdf 的 -f png 在部分页会段错误（1.1 缺 5 页，1.2 缺 12 页），
且与 dpi 无关，是内容相关的崩溃。这里用浏览器里的 pdf.js 作备用渲染器。

用法：
    python 工具/render_pdfjs.py ch1-1.2 15 27 31 32 --dpi 200

注意：必须用 Python 3.12 的绝对路径运行（PATH 上的 python 是另一个环境）。
"""

import argparse
import functools
import http.server
import socketserver
import sys
import threading
import urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf_id", help="例如 ch1-1.2，对应 src/ascii/<id>.pdf")
    ap.add_argument("pages", nargs="+", type=int, help="页码，从 1 开始")
    ap.add_argument("--dpi", type=float, default=200)
    args = ap.parse_args()

    pdf_path = ROOT / "src" / "ascii" / f"{args.pdf_id}.pdf"
    if not pdf_path.exists():
        # src/ascii 是派生目录（不入库）。缺了就从 src/raw 复制一份再继续。
        print("src/ascii 缺这一份，先从 src/raw 复制……")
        import subprocess
        subprocess.run([sys.executable, str(ROOT / "工具" / "prepare_src.py")], check=False)
    if not pdf_path.exists():
        print(f"找不到 {pdf_path}")
        return 1

    out_dir = ROOT / "03-图" / "pages" / args.pdf_id
    out_dir.mkdir(parents=True, exist_ok=True)

    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *a, **k: None
    httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

    viewer = "/" + urllib.parse.quote("工具/viewer.html")
    pdf_url = "/" + urllib.parse.quote(f"src/ascii/{args.pdf_id}.pdf")

    from playwright.sync_api import sync_playwright

    ok, fail = 0, 0
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page(viewport={"width": 1800, "height": 1000})
        for n in args.pages:
            url = f"http://127.0.0.1:{port}{viewer}?f={pdf_url}&p={n}&dpi={args.dpi}"
            page.goto(url, wait_until="load")
            try:
                page.wait_for_function("window.__done !== undefined", timeout=60000)
            except Exception:
                print(f"  p{n} 超时")
                fail += 1
                continue
            state = page.evaluate("window.__done")
            if state != "ok":
                print(f"  p{n} 失败：{page.evaluate('window.__err')}")
                fail += 1
                continue
            el = page.query_selector("#c")
            target = out_dir / f"page-{n:04d}.png"
            el.screenshot(path=str(target))
            ok += 1
        browser.close()

    httpd.shutdown()
    print(f"{args.pdf_id}: 成功 {ok} 页，失败 {fail} 页 -> {out_dir}")
    return 0 if fail == 0 else 2


if __name__ == "__main__":
    sys.exit(main())
