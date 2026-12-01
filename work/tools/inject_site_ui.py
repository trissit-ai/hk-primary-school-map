#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
幂等注入 site-ui.js（繁简切换 + 课文子页 K歌/朗读）到 23 个页面。

背景：本仓库的 tool09 页面没有 build 脚本；PROJECT_CONTEXT.md 第六节记载
其余工具页有 tpl + build_*.py，重跑会覆盖成品页里的手工注入。
本脚本留作可复现入口：以后 rebuild 后重跑一次即可恢复注入，不会重复添加。

用法：
    python3 work/tools/inject_site_ui.py            # 执行注入（幂等）
    python3 work/tools/inject_site_ui.py --check   # 只检查，不写文件
"""
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
TOOL09 = ROOT / "tool09"

MARK = 'data-hkui="1"'
SCRIPT_RE = re.compile(r'<script[^>]*data-hkui="1"[^>]*></script>\s*', re.I)
LINES_RE = re.compile(r'const\s+TIMELINE\s*=\s*\[(.*?)\n\];', re.S)
TEXT_RE = re.compile(r'text:\s*"([^"]*)"')


def targets():
    out = [ROOT / "index.html", TOOL09 / "index.html"]
    out += sorted(TOOL09.glob("[0-9][0-9]_*/index.html"))
    return [p for p in out if p.is_file()]


def rel_src(path):
    depth = len(path.relative_to(ROOT).parts) - 1
    return "../" * depth + "site-ui.js"


def process(path, check_only):
    original = path.read_text(encoding="utf-8")
    src = rel_src(path)
    expected = '<script src="' + src + '" ' + MARK + '></script>'
    is_player = "const TIMELINE" in original and 'id="audio"' in original

    if check_only:
        ok = expected in original
        if is_player:
            ok = ok and 'id="hkLessonLines"' in original and 'data-hkui-player' in original
        return "OK" if ok else "MISSING"

    # 1) 清掉旧标记脚本（含路径写错的），按当前相对路径重新插入
    html = SCRIPT_RE.sub("", original)
    html = html.replace(expected + "\n", "").replace(expected, "")

    # 2) 01 成品页：课文正文 JSON 兜底 + body 标记（移动端 toast 定位用）
    extra = ""
    if is_player and 'id="hkLessonLines"' not in html:
        m = LINES_RE.search(html)
        lines = TEXT_RE.findall(m.group(1)) if m else []
        if lines:
            payload = json.dumps(lines, ensure_ascii=False)
            if "</script" not in payload.lower():
                extra = ('<script type="application/json" id="hkLessonLines">'
                         + payload + '</script>\n')
    if is_player and "data-hkui-player" not in html:
        html = html.replace("<body>", "<body data-hkui-player>", 1)

    # 3) 插到 </body> 前（主脚本之后，确保 TIMELINE 已定义）
    if "</body>" not in html:
        return "ERROR 无 </body>"
    html = html.replace("</body>", extra + expected + "\n</body>", 1)

    if html == original:
        return "UNCHANGED"
    path.write_text(html, encoding="utf-8")
    return "INJECTED"


def main():
    check = "--check" in sys.argv
    files = targets()
    print("目标页面数：%d" % len(files))
    changed = 0
    for p in files:
        r = process(p, check)
        print("%-34s %s" % (p.relative_to(ROOT), r))
        if r == "INJECTED":
            changed += 1
        elif r.startswith("ERROR") or r == "MISSING":
            print("  !! 需要检查：" + str(p))
    print("---")
    print("CHECK ONLY" if check else "已注入/更新 %d 个文件" % changed)


if __name__ == "__main__":
    main()
