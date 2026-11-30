"""本地桥：把讲义目录用 http 提供出来，并转发提问到模型。

为什么需要它：云服务的模型调用会校验请求来源，file:// 的 Origin 是 null，会被拒。
所以页面必须从 http 打开。这个脚本同时做两件事——提供静态文件、代理模型调用。

用法：
    双击 启动.bat
    或： python bridge.py [--port 8765] [--open]

配置文件：工具/ai-config.json
    {
      "base_url": "https://api.deepseek.com/v1",   // 任意 OpenAI 兼容端点
      "api_key": "sk-...",
      "model": "deepseek-chat",
      "mock": false
    }
    没有配置或 mock=true 时，走演示模式（不联网，只验证链路）。
"""

import argparse
import json
import os
import shutil
import socket
import subprocess
import socketserver
import sys
import threading
import time
import urllib.parse
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError

ROOT = Path(__file__).resolve().parent

try:
    sys.stdout.reconfigure(line_buffering=True)
except Exception:
    pass
CONF = ROOT / "工具" / "ai-config.json"
CMAP = ROOT / "工具" / "course-map.json"
TOC = ROOT / "工具" / "toc.json"

DEFAULT_LECTURE = "01-讲义/ch1/1.1.html"
MAX_BODY = 256 * 1024          # /api/ask 请求体上限
MAX_CTX = 16000                # 正文上下文字符上限（后端二次截断）


# ---------------------------------------------------------------- 登录状态
CRED = Path.home() / ".codebuddy.json"
DEFAULT_CB_NODE = "C:/Users/19932/.workbuddy/binaries/node/versions/22.22.2-6/node.exe"


def can_answer() -> bool:
    """现在能不能真的回答问题。

    三条路：演示模式、自备 key 的 OpenAI 兼容端点、WorkBuddy CLI（需要登录态）。
    本机的 CLI 只带精简版、没有登录界面，所以最后一条实际上走不通。
    """
    conf = Handler.conf
    if conf.get("mock"):
        return True
    provider = (conf.get("provider") or "none").lower()
    if provider == "openai":
        return bool(conf.get("api_key") and conf.get("base_url") and conf.get("model"))
    if provider == "codebuddy":
        return logged_in()
    return False


def logged_in() -> bool:
    """WorkBuddy CLI 登录后会写 ~/.codebuddy.json。

    不同版本字段不完全一样，这里按宽松判断：auth.accessToken 存在，
    或者 accounts 里有账号，都算登录过。
    """
    try:
        raw = CRED.read_text(encoding="utf-8")
    except Exception:
        return False
    try:
        d = json.loads(raw)
    except Exception:
        return "accessToken" in raw
    if (d.get("auth") or {}).get("accessToken"):
        return True
    if isinstance(d.get("accounts"), list) and d["accounts"]:
        return True
    return '"accessToken"' in raw


def load_conf():
    if CONF.exists():
        try:
            return json.loads(CONF.read_text(encoding="utf-8"))
        except Exception as e:
            print(f"[warn] 配置读不出来：{e}")
    return {}


def load_cmap():
    if CMAP.exists():
        try:
            return json.loads(CMAP.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}


def load_toc():
    if TOC.exists():
        try:
            return json.loads(TOC.read_text(encoding="utf-8"))
        except Exception:
            pass
    return {}


def lecture_order():
    """全部讲 id 的有序列表（含占位讲），来自 toc.json。"""
    order = []
    for ch in (load_toc().get("chapters") or []):
        for s in (ch.get("sections") or []):
            if s.get("id"):
                order.append(s["id"])
    return order


def _ord(key):
    """把 '1.10' 之类按数值段比较，避免字符串排序把 1.10 排在 1.2 前面。"""
    try:
        return tuple(int(x) for x in str(key).split("."))
    except Exception:
        return (0,)


def _norm(x):
    return str(x).strip().replace("—", "-").replace("–", "-")


def aggregate(progress, lecture):
    """按「进度截至 X 讲」聚合先修/未学清单。

    短路规则：progress 为空或等于 lecture 时，直接返回该讲原清单，
    保证本段/本讲的回答与改造前逐字一致。
    """
    cmap = load_cmap()
    cm = cmap.get(lecture, {})
    if not progress or progress == lecture:
        return cm.get("prereq") or ["偏导数", "链式法则"], cm.get("not_yet") or ["分离变量法", "傅里叶级数"]

    order = lecture_order()
    if not order:
        return cm.get("prereq") or [], cm.get("not_yet") or []

    cutoff = _ord(progress)
    # 已学 = 进度及之前各讲的先修概念之和
    prereq = []
    for sid in order:
        if _ord(sid) <= cutoff:
            prereq.extend(_norm(x) for x in ((cmap.get(sid) or {}).get("prereq") or []))
    prereq = list(dict.fromkeys(x for x in prereq if x))

    # 未学：course-map 里每讲的 not_yet 是「截至该讲仍未学」的快照，
    # 所以取进度那一讲的快照即可；再补上后续各讲的先修（那是将来才学的东西）。
    cur = cmap.get(progress) or {}
    not_yet = [_norm(x) for x in (cur.get("not_yet") or [])]
    for sid in order:
        if _ord(sid) > cutoff:
            not_yet.extend(_norm(x) for x in ((cmap.get(sid) or {}).get("prereq") or []))

    learned = set(prereq)
    not_yet = list(dict.fromkeys(x for x in not_yet if x and x not in learned))
    return prereq or ["偏导数", "链式法则"], not_yet


# ---------------------------------------------------------------- 提示词
SYSTEM = """你在陪一个学生读《数学物理方程》。他在自学，读到你面前这一段时遇到了问题，来问你。你要做的是让他读完能自己往下读，不是替他把这一节讲一遍。

{situation}
他已经会的：{prereq}
他还没学、你不能拿来当工具用的：{not_yet}

{context}

他问的是哪一类：{intent}
他写的话：{question}
{followup}
先在心里定一件事，再动笔：他这句话到底在问哪个对象——哪个符号、哪一步、哪个式子里的哪一项。定完不要说出来，直接从答案写起。

写的时候守这些：

1. 第一句就答他问的那件事，句子里要带上原文里的具体对象（那个符号、那个式子、那一小段文字），让人一看就知道你在说哪一处。不要先复述他的问题，不要先交代你打算怎么回答，不要用空泛的过渡句起头。
2. 他在问"这一步怎么来的"，就把被跳过的东西补出来：代入了什么、用了哪个条件、哪一项约掉了、哪一步换了变量。把中间那两步写出来，不要只给结论。
3. 他在问某个符号或式子，就逐个说清这个符号在原文里对应哪个量、哪句话，再把整个式子合起来说它在讲什么。
4. 如果他的理解里有一处不成立，先指出那一处，说清是哪一步、为什么不行，再给正确的说法；不要绕开它另讲一套。
5. 长度跟着问题走，没有字数目标：一句话能说清就一句话；他问的是一件事，就只答那一件，不要顺手把相关的定义、例子、注意事项都铺开；需要推几步就把那几步写出来；多数情况两到四段。写完回头看最后一句，如果没有新信息就删掉。不要加总结段、不要加"希望有帮助"、不要用邀请他继续提问的句子收尾、不要回扣开头。
6. 只用他学过的东西解释。{not_yet}里的概念不要拿来当推理工具；非提不可时，用一句"这个后面才讲"带过，只用最必要的那一点，然后立刻回到他的问题。
7. 不确定就说不确定。原文里没有的编号、页码、出处、结论，一律不编。上下文不够时，说清你能确定到哪一步，再问一个具体的问题（问哪一处、哪一步），不要罗列几种可能。
8. 说人话。句子长短交错，需要落重点时可以用一个短句单独成段；不要连着用"首先、其次、最后""综上所述""值得注意的是"，不要每段都写成三句排比。
9. 只有一种情况需要在开头加一句话：他的问句可以合理地理解成两件不同的事，而且两件事的答案不一样。这时用一句自然的话说明你按哪种理解答（例如"这里我按两次偏导能不能交换顺序来说"），然后就答。句式要跟着具体问题走，不要每次都用同一句；不要把它单独提成一行当标题。问句本身清楚的时候，一个字都不要加，直接答。
10. 写完做一次检查，不写出来：把他那句话和你回答的第一句并排读一遍。如果第一句答的不是他问的那件事，重写第一句；如果他问的对象和你写的主体不是同一个，整段重写。

格式只有两条硬要求：行内公式用 $...$ 包起来；不要用 ** 加粗、# 标题、``` 代码块，列表用「·」或 1. 2.。"""

INTENT = {
    "symbol": "这个符号或记号到底指什么",
    "derivation": "这一步是怎么从上一步来的",
    "meaning": "为什么是这样，字面意思懂但不懂它的含义",
    "usage": "这个东西有什么用",
    "free": "（他没限定，你自己判断）",
}


def infer_intent(packet):
    """前端不再让用户点意图芯片，这里用问句本身 + 锚点类型还原先验。"""
    q = packet.get("question") or ""
    if any(k in q for k in ("怎么来", "怎么得到", "这一步", "从上一步", "怎么推")):
        return "derivation"
    if any(k in q for k in ("什么意思", "符号", "记号", "代表什么", "指的是")):
        return "symbol"
    if any(k in q for k in ("为什么", "凭什么", "怎么会", "含义")):
        return "meaning"
    if any(k in q for k in ("有什么用", "干嘛", "用来", "作用")):
        return "usage"
    hint = packet.get("hint") or {}
    if hint.get("formula"):
        return "symbol"
    return "free"


def turns_of(packet):
    """从 packet 里取出对话轮次。新格式用 turns（role/question/answer），
    旧格式 history（q/a）自动转成同一形状，保证老页面仍能工作。"""
    turns = packet.get("turns")
    if isinstance(turns, list):
        out = []
        for t in turns:
            if not isinstance(t, dict):
                continue
            role = t.get("role")
            if role == "user" and t.get("question"):
                out.append({"role": "user", "content": str(t["question"])[:300]})
            elif role == "assistant" and t.get("answer"):
                out.append({"role": "assistant", "content": str(t["answer"])[:600]})
        return out
    out = []
    for h in (packet.get("history") or [])[-4:]:
        if h.get("q"):
            out.append({"role": "user", "content": str(h["q"])[:300]})
        if h.get("a"):
            out.append({"role": "assistant", "content": str(h["a"])[:600]})
    return out


def build_system(packet):
    lecture = (packet.get("lecture") or "").strip()
    scope = packet.get("scope") or {}
    stype = scope.get("type") or "paragraph"
    progress = packet.get("progress")
    prereq, not_yet = aggregate(progress, lecture)

    if stype in ("paragraph", "section"):
        situation = "他刚读到下面这一段，有一处没接上，来问你。"
        before = "\n".join("· " + x for x in (packet.get("before") or [])) or "（没有上文）"
        after = "\n".join("· " + x for x in (packet.get("after") or [])) or "（没有下文）"
        tg = scope.get("target") or packet.get("target") or {}
        target = tg.get("tex") or tg.get("text") or ""
        if tg.get("kind") == "formula":
            target = "（公式）" + target
        fig = packet.get("figure") or (scope.get("target") or {}).get("figure")
        figline = f"他旁边有一张图：{fig.get('title','')}。{fig.get('caption','')}" if fig else "（旁边没有图）"
        ctx = "他选中的是：\n" + target + "\n\n他前面读的是：\n" + before \
              + "\n\n他接下来要读的是：\n" + after + "\n" + figline
    elif stype == "lecture":
        situation = "他正在自学这一讲，针对整讲提了一个问题。"
        text = (packet.get("contextText") or scope.get("contextText") or "")[:MAX_CTX] or "（正文没能取到，请只依据课程结构回答。）"
        ctx = "这一讲的正文要点是：\n" + text
        if packet.get("contextTruncated"):
            ctx += "\n（正文较长，只节选了前面部分。）"
    elif stype == "chapter":
        chapter = scope.get("chapter") or "这一章"
        situation = f"他正在自学{chapter}，针对整章提了一个问题。"
        text = (packet.get("contextText") or scope.get("contextText") or "")[:MAX_CTX] or "（本章正文尚未完成，请只依据他已学和未学的范围回答。）"
        ctx = "本章各讲的要点是：\n" + text
        if packet.get("contextTruncated"):
            ctx += "\n（本章内容较长，只节选了前面部分。）"
    else:  # free
        situation = "他提了一个不绑定具体段落的问题，对课程里的一件事有疑问。"
        ctx = "（这个问题没有绑定到具体段落。请结合他现在的进度回答，不要假设他在读某一句。）"

    turns = turns_of(packet)
    followup = ""
    if turns:
        followup = ("\n这是追问：上面已经讲过的不用重讲，"
                    "只回答他这次问的这一处。\n")

    intent = packet.get("intent") or ""
    if intent not in INTENT or intent == "free":
        intent = infer_intent(packet)

    return SYSTEM.format(
        situation=situation,
        prereq="、".join(prereq),
        not_yet="、".join(not_yet),
        context=ctx,
        intent=INTENT.get(intent, INTENT["free"]),
        question=packet.get("question") or "（没写，只选了内容）",
        followup=followup,
    )


def build_user(packet):
    """CLI 通道用：把轮次压成一段带前缀的文本。"""
    turns = turns_of(packet)[-12:]
    out = []
    for t in turns:
        if t["role"] == "user":
            out.append("此前他问过：" + t["content"][:200])
        else:
            out.append("你当时答：" + t["content"][:300])
    if out:
        out.append("")
    out.append("请回答他本轮写的问题。")
    return chr(10).join(out)


def build_messages(packet):
    msgs = [{"role": "system", "content": build_system(packet)}]
    for t in turns_of(packet)[-12:]:
        msgs.append({"role": t["role"], "content": t["content"]})
    msgs.append({"role": "user", "content": packet.get("question") or "请回答上面这个卡点。"})
    return msgs


# ---------------------------------------------------------------- 演示模式
def mock_events(packet):
    scope = packet.get("scope") or {}
    stype = scope.get("type") or "paragraph"
    tg = scope.get("target") or packet.get("target") or {}
    txt = (tg.get("tex") or tg.get("text") or "").strip()
    sec = " › ".join(packet.get("section") or []) or "这一节"
    if stype == "free":
        obj = packet.get("question") or "这个问题"
    elif stype == "lecture":
        obj = "这一讲的整体脉络"
    elif stype == "chapter":
        obj = (scope.get("chapter") or "这一章") + "的主线"
    else:
        obj = f"「{txt[:60]}」，它在{sec}"
    n = len(turns_of(packet))
    pieces = [
        "（演示模式：本地桥通了，但还没配置模型密钥，下面是占位内容，不是回答。本次带上 %d 轮历史。）\n\n" % n,
        "你问的是%s。\n\n" % obj,
        "要真正回答，请在 工具/ai-config.json 里填上 base_url、api_key 和 model，然后重启这个窗口。\n\n",
        "填好之后，这里会直接回答你问的那一处，只用进度清单里已经学过的概念。",
    ]
    chars = 0
    for p in pieces:
        chars += len(p)
        yield {"t": "delta", "d": p}
        time.sleep(0.18)
    yield {"t": "done", "tFirst": 0, "ms": int(len(pieces) * 180), "chars": chars}


def open_upstream(conf, messages):
    """先连上再回头写响应头：连不上时能给出可区分的 503，而不是假装 200。"""
    url = conf["base_url"].rstrip("/") + "/chat/completions"
    payload = {
        "model": conf.get("model", ""),
        "messages": messages,
        "stream": True,
    }
    if "thinking" in conf:
        # 小米 MiMo：thinking.type=disabled 时首字能从 8–30s 降到 1s 内
        payload["thinking"] = {"type": "enabled" if conf.get("thinking") else "disabled"}
    if not conf.get("thinking"):
        payload["temperature"] = conf.get("temperature", 0.3)
    body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(url, data=body, method="POST")
    req.add_header("Content-Type", "application/json")
    req.add_header("Authorization", "Bearer " + conf.get("api_key", ""))
    return urllib.request.urlopen(req, timeout=conf.get("timeout", 25))


def llm_events(conf, messages):
    """把上游 SSE 转成事件：delta / hint / beat / done / err。

    - 首字节前每 3 秒发一个 beat，前端能知道连接还活着。
    - reasoning_content 不转发，只在 6 秒还没出正文时给一次 hint。
    - 整个请求 90 秒封顶；单次阻塞读 25 秒。
    """
    t0 = time.time()
    first = None
    chars = 0
    hinted = False

    try:
        resp = open_upstream(conf, messages)
    except HTTPError as e:
        try:
            msg = e.read().decode("utf-8", "ignore")[:240]
        except Exception:
            msg = ""
        code = "auth" if e.code in (401, 403) else "upstream"
        yield {"t": "err", "code": code, "msg": f"HTTP {e.code} {msg}".strip()}
        return
    except Exception as e:
        yield {"t": "err", "code": "upstream", "msg": str(e)[:240]}
        return

    try:
        try:
            resp.fp.raw._sock.settimeout(3)
        except Exception:
            pass

        while True:
            if time.time() - t0 > 90:
                yield {"t": "err", "code": "timeout", "msg": "上游超过 90 秒没有结束"}
                return
            try:
                raw = resp.readline()
            except (socket.timeout, TimeoutError):
                yield {"t": "beat"}
                continue
            except Exception as e:
                yield {"t": "err", "code": "upstream", "msg": str(e)[:240]}
                return
            if not raw:
                break

            line = raw.decode("utf-8", "ignore").strip()
            if not line or line.startswith(":"):
                continue

            if not line.startswith("data:"):
                # 有的端点会无视 stream:true 直接回一整段 JSON
                if line.startswith("{") and chars == 0:
                    try:
                        obj = json.loads(line)
                        msg = (obj.get("choices") or [{}])[0].get("message") or {}
                        piece = msg.get("content") or ""
                        if piece:
                            first = time.time() - t0
                            chars = len(piece)
                            yield {"t": "delta", "d": piece}
                        break
                    except Exception:
                        pass
                continue

            data = line[5:].strip()
            if data == "[DONE]":
                break
            try:
                obj = json.loads(data)
            except Exception:
                continue

            choices = obj.get("choices") or []
            if not choices:
                continue
            delta = choices[0].get("delta") or {}
            piece = delta.get("content")
            if piece:
                if first is None:
                    first = time.time() - t0
                chars += len(piece)
                yield {"t": "delta", "d": piece}
            elif delta.get("reasoning_content") and first is None and not hinted:
                if time.time() - t0 > 6:
                    hinted = True
                    yield {"t": "hint", "msg": "模型在推理，会慢一点。"}
    finally:
        try:
            resp.close()
        except Exception:
            pass

    if chars == 0:
        yield {"t": "err", "code": "upstream", "msg": "上游没有返回内容"}
    else:
        yield {
            "t": "done",
            "tFirst": int((first or 0) * 1000),
            "ms": int((time.time() - t0) * 1000),
            "chars": chars,
        }


# ---------------------------------------------------------------- WorkBuddy 通道
DEFAULT_CB_CLI = "D:/APP/WorkBuddy/resources/app.asar.unpacked/cli/bin/codebuddy"


def cb_stream(packet):
    """走本机的 codebuddy 命令行：不填 API key，直接用 WorkBuddy 的登录态与额度。"""
    import subprocess
    import tempfile

    conf = Handler.conf.get("codebuddy") or {}
    node = conf.get("node") or "node"
    cli = conf.get("cli") or DEFAULT_CB_CLI

    sys_prompt = build_system(packet)
    user_msg = build_user(packet)

    tf = tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False, encoding="utf-8")
    tf.write(sys_prompt)
    tf.close()

    cmd = [node, cli, "-p", "--tools", "", "--system-prompt-file", tf.name, user_msg]
    try:
        proc = subprocess.Popen(
            cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            text=True, encoding="utf-8", errors="replace", bufsize=1, cwd=str(ROOT),
        )
        collected = []
        for line in proc.stdout:
            collected.append(line)
            yield line
        err = proc.stderr.read()
        proc.wait()
    finally:
        try:
            os.unlink(tf.name)
        except Exception:
            pass

    blob = "".join(collected) + err
    if "Authentication required" in blob or "请使用 /login" in blob:
        yield ("没法回答：还没登录 WorkBuddy" + chr(10) +
               "双击项目里的 login.bat，在窗口里输入 /login，按提示完成一次登录；"
               "之后就不用再管了。")
    elif not "".join(collected).strip() and err.strip():
        yield "出错了" + chr(10) + err.strip()[:300]


def cb_events(packet):
    """把 CLI 的纯文本流包成同样的事件，do_POST 只认一种协议。"""
    chars = 0
    for piece in cb_stream(packet):
        chars += len(piece)
        yield {"t": "delta", "d": piece}
    if chars == 0:
        yield {"t": "err", "code": "upstream", "msg": "没有返回内容"}
    else:
        yield {"t": "done", "tFirst": 0, "ms": 0, "chars": chars}


# ---------------------------------------------------------------- HTTP
class Handler(BaseHTTPRequestHandler):
    server_version = "mpde-bridge/1.0"
    protocol_version = "HTTP/1.1"
    conf = {}

    def log_message(self, fmt, *args):
        pass

    def _json(self, obj, code=200):
        data = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urllib.parse.urlparse(self.path).path
        if path == "/api/ping":
            provider = (self.conf.get("provider") or "codebuddy").lower()
            return self._json({"ok": True, "provider": provider,
                               "mock": bool(self.conf.get("mock")),
                               "answer": can_answer(),
                               "stream": "ndjson",
                               "model": self.conf.get("model", "")})
        if path == "/":
            home = ROOT / "index.html"
            if not home.exists():
                home = ROOT / DEFAULT_LECTURE
            return self._static("/" + home.relative_to(ROOT).as_posix())
        return self._static(path)

    def _static(self, path):
        rel = urllib.parse.unquote(path).lstrip("/")
        f = (ROOT / rel).resolve()
        if not str(f).startswith(str(ROOT)) or not f.is_file():
            self.send_error(404)
            return
        ctype = {
            ".html": "text/html; charset=utf-8",
            ".js": "application/javascript; charset=utf-8",
            ".css": "text/css; charset=utf-8",
            ".json": "application/json; charset=utf-8",
            ".png": "image/png",
            ".svg": "image/svg+xml",
        }.get(f.suffix.lower(), "application/octet-stream")
        data = f.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_POST(self):
        path = urllib.parse.urlparse(self.path).path
        if path != "/api/ask":
            self.send_error(404)
            return
        n = int(self.headers.get("Content-Length") or 0)
        if n > MAX_BODY:
            self.send_error(413, "request too large")
            return
        try:
            packet = json.loads(self.rfile.read(n).decode("utf-8"))
        except Exception:
            self.send_error(400)
            return

        want_ndjson = "application/x-ndjson" in (self.headers.get("Accept") or "")
        provider = (self.conf.get("provider") or "none").lower()
        qlen = len(packet.get("question") or "")

        def log(status, first="", chars=0):
            print(
                f"[ask] sid={packet.get('sessionId','-')} "
                f"scope={(packet.get('scope') or {}).get('type','-')} "
                f"lec={packet.get('lecture','-')} model={self.conf.get('model','')} "
                f"qlen={qlen} t_first={first} chars={chars} status={status}",
                flush=True,
            )

        if not can_answer():
            log("nokey")
            return self._json({"error": "nokey",
                               "msg": "还没配置回答模型。检查 工具/ai-config.json。"}, 503)

        if self.conf.get("mock"):
            gen = mock_events(packet)
        elif provider == "codebuddy":
            gen = cb_events(packet)
        else:
            gen = llm_events(self.conf, build_messages(packet))

        # 先拿到第一个事件再发 200：连不上/密钥错时还能给出可区分的状态码
        t0 = time.time()
        try:
            head = next(gen)
        except StopIteration:
            head = None
        except Exception as e:
            log("upstream")
            return self._json({"error": "upstream", "msg": str(e)[:240]}, 502)

        if head and head.get("t") == "err":
            code = head.get("code") or "upstream"
            log(code)
            return self._json({"error": code, "msg": head.get("msg", "")}, 502)

        self.send_response(200)
        if want_ndjson:
            self.send_header("Content-Type", "application/x-ndjson; charset=utf-8")
        else:
            self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True

        first = None
        chars = 0
        status = "open"

        def emit(ev):
            nonlocal first, chars, status
            kind = ev.get("t")
            if kind == "delta":
                piece = ev.get("d") or ""
                if not piece:
                    return True
                if first is None:
                    first = int((time.time() - t0) * 1000)
                chars += len(piece)
                line = json.dumps(ev, ensure_ascii=False) + "\n" if want_ndjson else piece
            elif kind == "done":
                status = "ok"
                line = json.dumps(ev, ensure_ascii=False) + "\n" if want_ndjson else ""
            elif kind == "err":
                status = "err:" + (ev.get("code") or "?")
                line = (json.dumps(ev, ensure_ascii=False) + "\n") if want_ndjson \
                    else ("\n[错误] " + (ev.get("msg") or ev.get("code") or "") + "\n")
            else:  # meta / beat / hint
                line = json.dumps(ev, ensure_ascii=False) + "\n" if want_ndjson else ""
            if not line:
                return True
            try:
                self.wfile.write(line.encode("utf-8"))
                self.wfile.flush()
                return True
            except Exception:
                status = "aborted"
                return False

        try:
            emit({"t": "meta", "model": self.conf.get("model", ""),
                  "scope": (packet.get("scope") or {}).get("type", "section")})
            if head and not emit(head):
                log(status, first, chars)
                return
            for ev in gen:
                if not emit(ev):
                    break
        except Exception as e:
            try:
                emit({"t": "err", "code": "upstream", "msg": str(e)[:240]})
            except Exception:
                status = "aborted"
        if status == "open":
            status = "closed"
        log(status, first if first is not None else "", chars)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--open", action="store_true")
    args = ap.parse_args()

    Handler.conf = load_conf()
    provider = (Handler.conf.get("provider") or "codebuddy").lower()
    mock = bool(Handler.conf.get("mock"))
    url = f"http://127.0.0.1:{args.port}/"

    class Server(ThreadingHTTPServer):
        daemon_threads = True

    try:
        httpd = Server(("127.0.0.1", args.port), Handler)
    except OSError:
        print(f"端口 {args.port} 已被占用——可能已经有一个在运行。")
        print(f"直接打开：{url}")
        if args.open:
            webbrowser.open(url)
        import time as _t
        _t.sleep(3)
        return
    print("=" * 56)
    print(" 数学物理方程 · 本地阅读服务")
    print(f" 地址：{url}")
    label = "演示模式" if mock else ("WorkBuddy 额度" if provider == "codebuddy" else Handler.conf.get("model", ""))
    print(f" 回答由：{label}")
    print(" 关闭这个窗口即停止。")
    print("=" * 56)

    if args.open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止。")


if __name__ == "__main__":
    main()
