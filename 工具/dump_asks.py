#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""把「问一问」的会话记录从浏览器 localStorage 里取出来。

记录的真正存放处不是项目文件，而是浏览器为 http://127.0.0.1:8765 保存的
localStorage。Chromium 系（Edge / Chrome）把它写成 LevelDB：

    <User Data>/<Profile>/Local Storage/leveldb/*.ldb
    <User Data>/<Profile>/Local Storage/leveldb/*.log

键名是  _http://127.0.0.1:8765\\x00\\x01mpde.sessions.v2
值的第一字节是编码标记：0 = UTF-16LE，1 = Latin-1，后面才是 JSON。

这个脚本只读：先把文件复制到临时目录，再解析，不改浏览器数据。
不依赖第三方库（Snappy 解压是手写的）。

用法：
    python 工具/dump_asks.py
    python 工具/dump_asks.py --leveldb "C:/.../leveldb" --out-json docs/调研-提问记录.json
"""

from __future__ import print_function

import argparse
import glob
import json
import os
import shutil
import struct
import sys
import tempfile
import time
from collections import defaultdict

DEFAULT_LEVELDB = os.path.join(
    os.environ.get("LOCALAPPDATA", os.path.expanduser("~")),
    "Microsoft", "Edge", "User Data", "Profile 1", "Local Storage", "leveldb",
)

KEYS = (b"mpde.sessions.v2", b"mpde.sessions.v1")


# --------------------------------------------------------------------------
# Snappy（block 格式，够 LevelDB 用）
# --------------------------------------------------------------------------

def _uvarint(buf, i):
    result = 0
    shift = 0
    while True:
        c = buf[i]
        i += 1
        result |= (c & 0x7F) << shift
        shift += 7
        if not c & 0x80:
            return result, i
        if shift > 70:
            raise ValueError("varint too long")


def snappy_decompress(buf):
    expected, i = _uvarint(buf, 0)
    out = bytearray()
    n = len(buf)
    while i < n:
        tag = buf[i]
        i += 1
        kind = tag & 3
        if kind == 0:                       # literal
            length = tag >> 2
            if length < 60:
                length += 1
            else:
                extra = length - 59
                length = int.from_bytes(buf[i:i + extra], "little") + 1
                i += extra
            out += buf[i:i + length]
            i += length
        else:
            if kind == 1:                   # copy, 1-byte offset
                length = ((tag >> 2) & 7) + 4
                offset = ((tag >> 5) << 8) | buf[i]
                i += 1
            elif kind == 2:                 # copy, 2-byte offset
                length = (tag >> 2) + 1
                offset = int.from_bytes(buf[i:i + 2], "little")
                i += 2
            else:                           # copy, 4-byte offset
                length = (tag >> 2) + 1
                offset = int.from_bytes(buf[i:i + 4], "little")
                i += 4
            if offset <= 0 or offset > len(out):
                raise ValueError("bad snappy offset")
            for _ in range(length):
                out.append(out[-offset])
    if expected != len(out):
        raise ValueError("snappy length mismatch")
    return bytes(out)


# --------------------------------------------------------------------------
# LevelDB：SSTable 与写日志
# --------------------------------------------------------------------------

def _block(data, offset, size):
    raw = data[offset:offset + size]
    if offset + size >= len(data):
        return raw
    kind = data[offset + size]
    if kind == 1:
        return snappy_decompress(raw)
    if kind == 2:
        import zlib
        return zlib.decompress(raw)
    return raw


def _block_entries(blk):
    if len(blk) < 4:
        return
    num_restarts = struct.unpack("<I", blk[-4:])[0]
    end = len(blk) - 4 * (num_restarts + 1)
    i = 0
    key = b""
    while i < end:
        shared, i = _uvarint(blk, i)
        non_shared, i = _uvarint(blk, i)
        value_len, i = _uvarint(blk, i)
        key = key[:shared] + blk[i:i + non_shared]
        i += non_shared
        yield key, blk[i:i + value_len]
        i += value_len


def read_sstable(path):
    """返回 [(internal_key, value), ...]"""
    with open(path, "rb") as f:
        data = f.read()
    if len(data) < 48:
        return []
    footer = data[-48:]
    # metaindex handle 跳过
    _, p = _uvarint(footer, 0)
    _, p = _uvarint(footer, p)
    index_off, p = _uvarint(footer, p)
    index_size, p = _uvarint(footer, p)
    out = []
    for _k, handle in _block_entries(_block(data, index_off, index_size)):
        off, q = _uvarint(handle, 0)
        size, q = _uvarint(handle, q)
        out.extend(_block_entries(_block(data, off, size)))
    return out


LOG_BLOCK = 32768
_FULL, _FIRST, _MIDDLE, _LAST = 1, 2, 3, 4


def read_log(path):
    """解析 LevelDB 写日志，返回 [(seq, user_key, value)]；删除记为 value=None。"""
    with open(path, "rb") as f:
        data = f.read()
    records = []
    pending = b""
    for block_start in range(0, len(data), LOG_BLOCK):
        block = data[block_start:block_start + LOG_BLOCK]
        p = 0
        while p + 7 <= len(block):
            length = int.from_bytes(block[p + 4:p + 6], "little")
            rtype = block[p + 6]
            chunk = block[p + 7:p + 7 + length]
            p += 7 + length
            if length == 0 and rtype == 0:
                break
            if rtype == _FULL:
                records.append(chunk)
                pending = b""
            elif rtype == _FIRST:
                pending = chunk
            elif rtype == _MIDDLE:
                pending += chunk
            elif rtype == _LAST:
                pending += chunk
                records.append(pending)
                pending = b""
    out = []
    for batch in records:
        if len(batch) < 12:
            continue
        seq = struct.unpack("<Q", batch[:8])[0]
        count = struct.unpack("<I", batch[8:12])[0]
        p = 12
        for _ in range(count):
            if p >= len(batch):
                break
            tag = batch[p]
            p += 1
            klen, p = _uvarint(batch, p)
            key = batch[p:p + klen]
            p += klen
            if tag == 1:
                vlen, p = _uvarint(batch, p)
                value = batch[p:p + vlen]
                p += vlen
            else:
                value = None
            out.append((seq, key, value))
            seq += 1
    return out


def collect(leveldb_dir):
    """返回 {user_key: (seq, value)}，同一个键取 sequence 最大的那次写。"""
    best = {}
    files = sorted(glob.glob(os.path.join(leveldb_dir, "*.ldb")))
    for path in files:
        try:
            for internal_key, value in read_sstable(path):
                user_key = internal_key[:-8]
                seq = struct.unpack("<Q", internal_key[-8:])[0] >> 8
                if user_key in best and best[user_key][0] >= seq:
                    continue
                best[user_key] = (seq, value)
        except Exception as exc:            # 单个文件坏掉不影响其他快照
            print("  ! 跳过 %s：%s" % (os.path.basename(path), exc), file=sys.stderr)
    for path in sorted(glob.glob(os.path.join(leveldb_dir, "*.log"))):
        try:
            for seq, key, value in read_log(path):
                if value is None:
                    continue
                if key in best and best[key][0] >= seq:
                    continue
                best[key] = (seq, value)
        except Exception as exc:
            print("  ! 跳过 %s：%s" % (os.path.basename(path), exc), file=sys.stderr)
    return best


# --------------------------------------------------------------------------
# 解码与会话归一化
# --------------------------------------------------------------------------

def decode_value(raw):
    if not raw:
        return ""
    tag, body = raw[0], raw[1:]
    if tag == 0:
        return body.decode("utf-16-le", "replace")
    if tag == 1:
        return body.decode("latin-1")
    return raw.decode("utf-8", "replace")


def ms(ts):
    try:
        return int(ts)
    except Exception:
        return 0


def fmt_time(ts):
    if not ts:
        return ""
    return time.strftime("%m-%d %H:%M", time.localtime(ts / 1000.0))


def norm_v2(s):
    a = s.get("anchor") or {}
    turns = []
    for t in s.get("turns") or []:
        role = t.get("role")
        if role == "user":
            turns.append({"role": "user", "text": t.get("q") or "", "ts": ms(t.get("ts"))})
        elif role == "ai":
            turns.append({"role": "ai", "text": t.get("a") or "", "ts": ms(t.get("ts")),
                          "meta": t.get("meta") or {}})
    return {
        "source": "v2",
        "id": s.get("id") or "",
        "lecture": s.get("progress") or a.get("lec") or "",
        "title": s.get("title") or "",
        "created": ms((s.get("ts") or {}).get("created")),
        "updated": ms((s.get("ts") or {}).get("updated")),
        "anchor": {
            "blockId": a.get("blockId") or "",
            "kind": a.get("kind") or "",
            "quote": a.get("quote") or "",
            "quoteText": a.get("quoteText") or "",
            "before": a.get("before") or [],
            "after": a.get("after") or [],
            "path": a.get("path") or [],
        },
        "turns": turns,
    }


def norm_v1(s):
    sc = s.get("scope") or {}
    tg = sc.get("target") or {}
    turns = []
    for t in s.get("turns") or []:
        role = t.get("role")
        if role == "user":
            turns.append({"role": "user", "text": t.get("question") or "", "ts": ms(t.get("ts"))})
        elif role in ("assistant", "ai"):
            turns.append({"role": "ai", "text": t.get("answer") or "", "ts": ms(t.get("ts"))})
    return {
        "source": "v1",
        "id": s.get("id") or "",
        "lecture": s.get("progress") or sc.get("lecture") or "",
        "title": s.get("title") or "",
        "created": ms(s.get("createdTs")),
        "updated": ms(s.get("updatedTs")),
        "anchor": {
            "blockId": sc.get("anchorId") or "",
            "kind": tg.get("kind") or "",
            "quote": tg.get("tex") or "",
            "quoteText": tg.get("text") or "",
            "before": sc.get("before") or [],
            "after": sc.get("after") or [],
            "path": sc.get("section") or [],
        },
        "turns": turns,
    }


def flags(session):
    out = []
    q = [t["text"] for t in session["turns"] if t["role"] == "user"]
    a = [t["text"] for t in session["turns"] if t["role"] == "ai"]
    if session["anchor"]["quoteText"] and len(session["anchor"]["quoteText"]) < 6 and not session["anchor"]["quote"]:
        out.append("碎锚点")
    if any(not x.strip() for x in a):
        out.append("空回答")
    if any(("我重说" in x) or ("我说错了" in x) for x in a):
        out.append("回答自纠")
    if len(q) >= 3:
        out.append("多轮追问")
    return out


def merge(v2_list, v1_list):
    merged = {}
    for s in v2_list:
        merged[s["id"]] = s
    v1_only = 0
    for s in v1_list:
        if s["id"] not in merged:
            merged[s["id"]] = s
            v1_only += 1
    out = sorted(merged.values(), key=lambda x: x["created"] or 0)
    return out, v1_only


# --------------------------------------------------------------------------
# 输出
# --------------------------------------------------------------------------

def merge_existing(sessions, path):
    """把旧快照里已被 localStorage 挤掉的会话补回来。

    ask-ai.js 的 MAX_SESS = 30，新的会话会把最早的挤出去；只读当前键会丢历史。
    旧 JSON 里已有的会话按 id 去重，当前版本优先（turns 可能更多）。
    """
    if not path or not os.path.exists(path):
        return sessions, 0
    with open(path, encoding="utf-8") as f:
        old = json.load(f)
    have = {s["id"] for s in sessions}
    added = 0
    for s in old.get("sessions") or []:
        if s.get("id") and s["id"] not in have:
            sessions.append(s)
            have.add(s["id"])
            added += 1
    sessions.sort(key=lambda x: x.get("created") or 0)
    return sessions, added


def write_json(path, payload):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)


def clip(text, n=260):
    text = " ".join((text or "").split())
    return text if len(text) <= n else text[:n] + "…"


def write_md(path, payload):
    sessions = payload["sessions"]
    by_lec = defaultdict(list)
    for s in sessions:
        by_lec[s["lecture"] or "?"].append(s)
    lines = []
    lines.append("# 提问记录（从浏览器 localStorage 导出）\n")
    lines.append("> 由 `工具/dump_asks.py` 生成，快照时间 %s。原站 `http://127.0.0.1:8765`，"
                 "键 `mpde.sessions.v2` / `v1`。\n" % payload["exported_at"])
    lines.append("| 讲 | 会话 | 提问轮次 | 多轮会话 |")
    lines.append("| --- | ---: | ---: | ---: |")
    for lec in sorted(by_lec):
        group = by_lec[lec]
        turns = sum(1 for s in group for t in s["turns"] if t["role"] == "user")
        multi = sum(1 for s in group if sum(1 for t in s["turns"] if t["role"] == "user") > 1)
        lines.append("| %s | %d | %d | %d |" % (lec, len(group), turns, multi))
    lines.append("")
    for lec in sorted(by_lec):
        lines.append("## %s\n" % lec)
        for s in by_lec[lec]:
            a = s["anchor"]
            lines.append("### %s　%s　`%s`" % (fmt_time(s["created"]), s["title"] or "（无标题）", s["id"]))
            lines.append("")
            lines.append("- 锚点：%s / %s / %s" % (a["kind"] or "?", a["blockId"] or "?", clip(a["quoteText"], 90)))
            f = flags(s)
            if f:
                lines.append("- 标记：%s" % "、".join(f))
            if a["quoteText"] and len(a["quoteText"]) < 6:
                lines.append("- 注意：锚点只有几个字（%s），上下文不足以定位" % a["quoteText"])
            lines.append("")
            n = 0
            for t in s["turns"]:
                if t["role"] == "user":
                    n += 1
                    lines.append("**Q%d**　%s" % (n, t["text"].strip() or "（空）"))
                    lines.append("")
                else:
                    lines.append("A%d（%d 字）：%s" % (n, len(t["text"] or ""), clip(t["text"], 240)))
                    lines.append("")
            lines.append("---\n")
    with open(path, "w", encoding="utf-8") as f:
        f.write("\n".join(lines))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--leveldb", default=DEFAULT_LEVELDB)
    ap.add_argument("--out-json", default=os.path.join("docs", "调研-提问记录.json"))
    ap.add_argument("--out-md", default=os.path.join("docs", "调研-提问记录.md"))
    ap.add_argument("--no-copy", action="store_true", help="直接在原目录读（默认先复制到临时目录）")
    ap.add_argument("--merge", default="", help="旧快照 JSON；把已被 MAX_SESS 挤掉的会话补回来")
    args = ap.parse_args()

    if not os.path.isdir(args.leveldb):
        print("找不到 localStorage 目录：%s" % args.leveldb, file=sys.stderr)
        return 2

    workdir = args.leveldb
    tmp = None
    if not args.no_copy:
        tmp = tempfile.mkdtemp(prefix="mpde-asks-")
        for pattern in ("*.ldb", "*.log", "CURRENT", "MANIFEST-*"):
            for path in glob.glob(os.path.join(args.leveldb, pattern)):
                try:
                    shutil.copy2(path, tmp)
                except Exception:
                    pass
        workdir = tmp

    try:
        best = collect(workdir)
    finally:
        if tmp:
            shutil.rmtree(tmp, ignore_errors=True)

    raw_v2 = raw_v1 = None
    for key, (_seq, value) in best.items():
        for tag in KEYS:
            if tag in key:
                if tag == KEYS[0]:
                    raw_v2 = value
                else:
                    raw_v1 = value
    if raw_v2 is None and raw_v1 is None:
        print("没有找到 mpde.sessions 键。浏览器可能换了配置目录，或用的是别的浏览器。", file=sys.stderr)
        return 3

    v2 = json.loads(decode_value(raw_v2)) if raw_v2 else []
    v1 = json.loads(decode_value(raw_v1)) if raw_v1 else []
    v2n = [norm_v2(s) for s in v2]
    v1n = [norm_v1(s) for s in v1]
    sessions, v1_only = merge(v2n, v1n)
    sessions, merged_added = merge_existing(sessions, args.merge)

    payload = {
        "exported_at": time.strftime("%Y-%m-%d %H:%M:%S"),
        "source": os.path.abspath(args.leveldb),
        "merged_from": os.path.abspath(args.merge) if args.merge else "",
        "keys": {"v2": len(v2n), "v1": len(v1n)},
        "counts": {
            "sessions": len(sessions),
            "turns": sum(1 for s in sessions for t in s["turns"] if t["role"] == "user"),
            "v1_only_sessions": v1_only,
            "merged_added": merged_added,
        },
        "sessions": sessions,
    }

    os.makedirs(os.path.dirname(args.out_json) or ".", exist_ok=True)
    write_json(args.out_json, payload)
    write_md(args.out_md, payload)

    print("会话 %d（其中 v1 独有 %d，旧快照补回 %d），用户提问 %d 轮"
          % (payload["counts"]["sessions"], v1_only, merged_added, payload["counts"]["turns"]))
    for lec in sorted({s["lecture"] for s in sessions}):
        group = [s for s in sessions if s["lecture"] == lec]
        turns = sum(1 for s in group for t in s["turns"] if t["role"] == "user")
        print("  %s: %d 会话 / %d 轮" % (lec, len(group), turns))
    print("写出：%s" % args.out_json)
    print("写出：%s" % args.out_md)
    return 0


if __name__ == "__main__":
    sys.exit(main())
