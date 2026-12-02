# NCE 4 听写

新概念英语第四册的听写和中译英练习，界面沿用「Inburgering Lezen」荷兰语 app 的设计。

## 打开

双击 `打开 NCE4 听写.command`，浏览器会打开 http://localhost:3010 。用完关掉那个终端窗口即可。

也可以在终端里运行：

```bash
python3 serve.py
```

想在同一个 Wi‑Fi 下用手机打开，就运行 `python3 serve.py --lan`，然后在手机上访问 `http://<这台 Mac 的局域网 IP>:3010`。

> 必须用 `serve.py`，不能用 `python3 -m http.server`。后者不支持 Range 请求，音频无法跳到某一句。

## 每一课怎么练

1. **整篇播放**：连续播放整课，原文会跟着高亮当前句。可以切换英文、中英对照、盲听三种显示。
   听完会弹出面板，直接选下一步。
2. **听写**：长句默认「逐段播放」，播一段停一段，写完按 `Tab` 播下一段；也可以切到「整句播放」。
   `Tab` 随时暂停 / 继续（从停下的地方接着播），`Shift+Tab` 退 2 秒，「从头」重播整句，`Alt+1…9` 播第几段。
   写完按 Enter 对答案，逐词标出写错、漏掉、多写的词。
3. **中译英**：卡片式，左右滑动（或 ←/→、顶部数字条）自由选句。看中文写英文，按 Enter 批改，
   会显示逐词对比、原文并播放原声；再按 Enter「重写一遍」，原文隐藏，凭记忆再写，每次得分都会记下来。

听写或中译英没有全对的句子会自动进入**错句本**，复习做对后会自动移出。
学习记录保存在浏览器的 localStorage 里，可以在设置里导出。

## 数据是怎么来的

课文、参考译文、生词、注释和音频（英音、美音）都来自 nce.mymdm.top/nce4 。

| 步骤 | 脚本 | 产出 |
|---|---|---|
| 抓取 48 课网页 → 文本 | `scripts/parse_pages.py` | `raw/lessons_raw.json` |
| 切句，中英按长度对齐 | `scripts/build_lessons.py` | `raw/lessons_text.json` |
| 用本机 whisper.cpp 生成单词时间戳 | `scripts/transcribe.sh` | `raw/whisper/` |
| 时间戳对齐课文，并按停顿校准句子和分段边界 | `scripts/build_timing.py` | `data/lessons.json` |

重新生成数据：

```bash
python3 -I scripts/parse_pages.py . && python3 -I scripts/build_lessons.py . && python3 -I scripts/build_timing.py .
```

美音第 26 课在网站上缺失，这一课会自动改用英音。

课文和音频有版权，这个 app 只适合个人学习，请不要公开部署。
