"""问 AI 冒烟测试：不开模型、不花钱，验证面板/多轮/历史/删除。

用一个临时静态服务器把页面跑在 http 下（file:// 下提问是降级态），
再用 Playwright 拦截 /api/ping 与 /api/ask，返回固定的 NDJSON。

用法：
    python 工具/check_ask.py
    python 工具/check_ask.py 01-讲义/ch1/1.1.html
"""

import json
import pathlib
import sys
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEFAULT = "01-讲义/ch1/1.1.html"

NDJSON = "\n".join(json.dumps(x, ensure_ascii=False) for x in [
    {"t": "meta", "model": "fake-model", "scope": "section"},
    # 分片正好切在旧前缀中间：流式期间既不能闪出半截，也不能把正文吃掉
    {"t": "delta", "d": "你卡"},
    {"t": "delta", "d": "在：这是一个测试卡点。\n\n"},
    {"t": "delta", "d": "正文里有 $x^2$，用来验证运行时排版。\n\n第二段不该被吞。"},
    {"t": "done", "tFirst": 10, "ms": 20, "chars": 80},
]) + "\n"

# 第二轮用一份正常回答，确认前缀剥离不会误伤普通开头
NDJSON2 = "\n".join(json.dumps(x, ensure_ascii=False) for x in [
    {"t": "meta", "model": "fake-model", "scope": "section"},
    {"t": "delta", "d": "这里先看时间那一项，"},
    {"t": "delta", "d": "它只是把加速度换了个写法。"},
    {"t": "done", "tFirst": 10, "ms": 20, "chars": 30},
]) + "\n"


class Quiet(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=str(ROOT), **kw)

    def log_message(self, *a):
        pass


def main():
    rel = sys.argv[1] if len(sys.argv) > 1 else DEFAULT
    if not (ROOT / rel).exists():
        print("找不到", rel)
        return 1

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Quiet)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{port}/" + rel.replace("\\", "/")

    bodies = []
    errors = []
    problems = []

    def ok(cond, msg):
        if not cond:
            problems.append(msg)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 1360, "height": 1000})
        page.on("pageerror", lambda e: errors.append(str(e)[:200]))

        page.route("**/api/ping", lambda r: r.fulfill(
            status=200, content_type="application/json",
            body=json.dumps({"ok": True, "answer": True, "model": "fake-model"})))

        def ask(route):
            bodies.append(json.loads(route.request.post_data or "{}"))
            body = NDJSON if len(bodies) == 1 else NDJSON2
            route.fulfill(status=200, content_type="application/x-ndjson", body=body)

        page.route("**/api/ask", ask)

        page.goto(url, wait_until="load")
        page.wait_for_timeout(700)

        # ---- 唯一入口：右下角胶囊 ----
        ok(page.eval_on_selector_all(".qk-g,.sp-ask", "e => e.length") == 0, "旧入口还在")
        ok(page.eval_on_selector_all(".qk-capsule", "e => e.length") == 1, "胶囊不是唯一入口")
        ok(page.eval_on_selector(".qk-capsule", "e => getComputedStyle(e).display") != "none",
           "胶囊不可见")

        # ---- 正文和公式不许有 hover 状态变化 ----
        def hover_state():
            return page.evaluate("""() => {
              const p = document.querySelectorAll('main p')[2];
              const t = document.querySelector('main span.tex');
              if (!p || !t) return '';
              const ps = getComputedStyle(p), ts = getComputedStyle(t);
              return [p.className, ps.boxShadow, ps.backgroundColor, ps.color, ps.cursor,
                      t.className, ts.boxShadow, ts.backgroundColor, ts.outlineWidth].join('|');
            }""")

        h0 = hover_state()
        page.locator("main p").nth(2).hover()
        page.wait_for_timeout(250)
        ok(hover_state() == h0, "悬停段落会改变外观")
        page.locator("main span.tex").first.hover()
        page.wait_for_timeout(250)
        ok(hover_state() == h0, "悬停公式会改变外观")

        # ---- 待选态 ----
        page.click(".qk-capsule")
        page.wait_for_timeout(350)
        ok(page.eval_on_selector_all(".qk-panel", "e => e.length") == 1, "点胶囊没打开面板")
        ok(page.eval_on_selector("body", "e => e.classList.contains('qk-pending')"), "没进待选态")
        ok(page.eval_on_selector("body", "e => e.classList.contains('qk-pick')"), "没进选段模式")
        ok(page.eval_on_selector(".qk-compose", "e => getComputedStyle(e).display") == "none",
           "待选态不该显示输入框")
        ok(page.eval_on_selector(".qk-pickhint", "e => e.offsetHeight") > 0, "没有选段提示")
        ok(page.eval_on_selector(".qk-crumb", "e => e.innerText").strip() == "新对话", "待选态标题不对")

        # Esc 取消：不留会话、不写存储
        page.keyboard.press("Escape")
        page.wait_for_timeout(300)
        ok(page.eval_on_selector_all(".qk-panel", "e => e.length") == 0, "Esc 没关掉待选面板")
        ok(not page.eval_on_selector("body", "e => e.classList.contains('qk-pick')"), "Esc 后还在选段模式")
        ok(page.evaluate("localStorage.getItem('mpde.sessions.v2')") is None, "取消后写了会话")

        # ---- 点正文入框 ----
        longest = page.evaluate(
            "() => { const ps=[...document.querySelectorAll('main p')];"
            " let bi=0, bl=0; ps.forEach((p,i)=>{ const l=(p.innerText||'').length;"
            " if (l>bl) { bl=l; bi=i; } }); return bi; }")
        page.click(".qk-capsule")
        page.wait_for_timeout(300)
        page.locator("main p").nth(longest).click()
        page.wait_for_timeout(500)
        ok(not page.eval_on_selector("body", "e => e.classList.contains('qk-pending')"), "选完没退出待选")
        ok(page.eval_on_selector(".qk-anchor", "e => e.innerText.trim().length") > 0, "引文没进对话")
        ok(page.eval_on_selector(".qk-compose", "e => getComputedStyle(e).display") != "none",
           "选完没有输入框")
        ok(page.evaluate("document.activeElement.classList.contains('qk-input')"), "输入框没聚焦")
        anchor_txt = page.eval_on_selector(".qk-anchor", "e => e.innerText")
        block_txt = page.locator("main p").nth(longest).inner_text()
        ok(len(anchor_txt) <= len(block_txt), "引文比整段还长")
        if len(block_txt) > 120:
            ok(len(anchor_txt) < len(block_txt), "长段落没有按句切分：" + anchor_txt[:24])

        # ---- 双击选词不能被面板抢走 ----
        page.click(".qk-x")
        page.wait_for_timeout(250)
        page.locator("main p").nth(1).dblclick()
        page.wait_for_timeout(700)
        ok(page.eval_on_selector_all(".qk-panel", "e => e.length") == 0, "双击选词被面板抢了")
        page.evaluate("window.getSelection().removeAllRanges()")

        # ---- 阅读态点文字即问 ----
        page.locator("main p").nth(1).click()
        page.wait_for_timeout(700)
        ok(page.eval_on_selector_all(".qk-panel", "e => e.length") == 1, "点文字没打开面板")
        ok(page.eval_on_selector(".qk-anchor", "e => e.innerText.trim().length") > 0,
           "点文字没把原文带进来")
        page.click(".qk-x")
        page.wait_for_timeout(250)

        # ---- 阅读态点公式，仍然可以直接开 ----
        # 要点一个够长的公式：UI 有意忽略太短的碎块（data-tex 少于 4 个字符不劫持），
        # 比如正文里行内的单个 $x$。
        page.evaluate("""() => {
          const els=[...document.querySelectorAll('span.tex')];
          const t=els.find(e => (e.getAttribute('data-tex')||'').trim().length >= 4);
          if (t) t.click();
        }""")
        page.wait_for_timeout(700)

        ok(page.eval_on_selector_all(".qk-panel", "e => e.length") == 1, "面板没打开")
        ok(page.eval_on_selector_all(".qk-scope,.qk-chips,.qk-fab,.qk-list", "e => e.length") == 0,
           "还留着范围/意图/浮标/旧清单")
        ok(page.eval_on_selector(".qk-send", "e => e.innerText") == "↑", "发送键不是 ↑")
        ok(page.eval_on_selector_all(".qk-anchor mjx-container", "e => e.length") > 0, "公式引文没排版")

        q1 = "这里为什么等于 0？"
        page.fill(".qk-input", q1)
        page.press(".qk-input", "Enter")
        page.wait_for_function(
            "() => { const b=document.querySelector('.qk-turn.a .body');"
            " return b && b.innerText.indexOf('正文里有') >= 0; }", timeout=10000)
        page.wait_for_timeout(300)

        ok(page.eval_on_selector_all(".qk-empty", "e => e.length") == 0, "发送后空态还在")
        answer = page.eval_on_selector(".qk-turn.a .body", "e => e.innerText")
        ok(answer.startswith("这是一个测试卡点。"), "旧前缀没剥干净：" + answer[:20])
        ok("你卡在" not in answer, "回答里还残留旧前缀")
        ok("第二段不该被吞" in answer, "多段回答被吞了")
        ok(page.eval_on_selector_all(".qk-turn.a .lead", "e => e.length") == 0, "还在用 lead 分行")
        ok(page.eval_on_selector_all(".qk-turn", "e => e.length") == 2, "第一轮不是一问一答")
        ok(page.eval_on_selector_all(".qk-panel mjx-container", "e => e.length") > 0,
           "回答里的公式没排版")

        q2 = "那 Δ 是什么？"
        page.fill(".qk-input", q2)
        page.press(".qk-input", "Enter")
        page.wait_for_timeout(900)
        ok(page.eval_on_selector_all(".qk-turn", "e => e.length") == 4, "第二轮没有追加")
        ok(any(x.get("question") == q2 for x in bodies), "第二轮没有发出去")
        if len(bodies) >= 2:
            ok(all((t.get("question") or "") != q2 for t in bodies[1].get("turns") or []),
               "第二轮把当前问句重复塞进了历史")
            ok(any((t.get("question") or "") == q1 for t in bodies[1].get("turns") or []),
               "第二轮没带上一轮历史")
        if page.eval_on_selector_all(".qk-turn.a .body", "els => els.length") >= 2:
            second = page.eval_on_selector_all(".qk-turn.a .body", "els => els[1].innerText")
            ok(second.startswith("这里先看时间那一项"), "正常回答的开头被误删：" + second[:20])

        page.click(".qk-x")
        page.wait_for_timeout(300)
        page.click(".sp-menu")
        page.wait_for_timeout(300)
        page.click(".sp-tab[data-t=chat]")
        page.wait_for_timeout(300)
        ok(page.eval_on_selector_all(".chat-item", "e => e.length") == 1, "历史里没有这条对话")
        ok(page.eval_on_selector(".sp-tab[data-t=chat] b", "e => e.innerText") == "1",
           "对话计数不对")

        page.click(".chat-item")
        page.wait_for_timeout(400)
        ok(page.eval_on_selector_all(".qk-panel", "e => e.length") == 1, "历史点开没有面板")
        ok(page.eval_on_selector_all(".qk-turn", "e => e.length") == 4, "历史会话轮次不完整")

        page.click(".qk-x")
        page.wait_for_timeout(200)
        page.click(".sp-menu")
        page.wait_for_timeout(300)
        page.click(".sp-tab[data-t=chat]")
        page.wait_for_timeout(300)
        page.hover(".chat-item")
        page.click(".chat-del")
        page.wait_for_timeout(200)
        ok(page.eval_on_selector_all(".chat-confirm", "e => e.length") == 1, "删除没有行内确认")
        page.click(".chat-yes")
        page.wait_for_timeout(300)
        ok(page.eval_on_selector_all(".chat-item", "e => e.length") == 0, "删除后还在")
        ok(page.eval_on_selector_all(".chat-empty", "e => e.length") == 1, "删除后没有空态")

        page.keyboard.press("Escape")
        page.wait_for_timeout(250)
        ok(page.eval_on_selector_all(".sp-wrap.on", "e => e.length") == 0, "Esc 关不掉抽屉")

        browser.close()

    httpd.shutdown()
    if errors:
        problems.append("JS 报错: " + errors[0])
    if problems:
        print("!! 问AI 冒烟失败")
        for p in problems:
            print("   - " + p)
        return 1
    print("OK 问AI 冒烟：面板 / 多轮 / 历史 / 删除 / 无冗余控件")
    return 0


if __name__ == "__main__":
    sys.exit(main())
