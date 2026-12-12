# 弦刃 · String Blade

[中文](#中文) | [English](#english)

![String Blade title screen](docs/images/title.png)

在线试玩 / Play: [stringblade.netlify.app](https://stringblade.netlify.app)

## 中文

**弦刃**是一个手绘风的吉他和弦动作小游戏。墨团怪带着和弦牌子走过来，弹出牌子上的和弦，就能一刀斩开它。

### 玩法

- **闯关**：5 关（竹林、渡口、山寺、夜市、城楼），每关用到的和弦越来越多，最后一关 9 个和弦全上。
- **双和弦怪**：有的怪牌子上有两个和弦，要按顺序弹完。
- **Boss 节奏战**：斩完一关的怪，Boss 出场，按节拍沿着虚线放出和弦，在和弦落进圆圈时弹出来。卡准拍子是“完美”，伤害翻倍。
- **第 6 关「回家」：张力与解决**（面向已经会乐理的玩家，开局就能玩）：
  - 用到七和弦 Dm7、G7、Cmaj7、Am7、Fmaj7。Dm7 和 G7 会在**张力条**里蓄力（G7 蓄得更多），弹出主和弦 Cmaj7 就把张力一次性释放成清场大招。
  - 连着弹 **Dm7 → G7 → Cmaj7**（ii–V–I）伤害翻倍；张力满了还不解决会“绷断”，扣血。
  - Boss 是**呼应式**的：它弹出前半句（比如 Dm7 → G7），你补上能让它收住的和弦；它偶尔会走**欺骗终止**（G7 → Am7），按套路弹 Cmaj7 反而错。
  - 弹对后要跟着**扫弦节奏**（经典民谣型 ↓ ↓↑ ↑↓↑）：键盘空格/↓ = 下扫、↑ = 上扫；麦克风和 MIDI 只判节奏，不判方向。一小节全中有额外伤害。
  - 有节拍器、鼓、低音伴奏，和弦声部按指法图合成。
- **慢速模式**：怪走得慢、Boss 拍子更宽松，适合刚学和弦的人。
- 每关按剩余血量给 1–3 颗星，进度存在浏览器里。

### 三种输入

- **真吉他**：打开麦克风直接弹。识别不准的和弦，可以在“和弦练习与校准”页里对着那个和弦校准一次。
- **MIDI 键盘**：按下和弦的三个音（任意八度、任意转位）就算。
- **键盘 / 屏幕按钮**：数字键 1–9 依次对应 C、G、Am、Em、D、Dm、E、A、F。

### 技术

- Vite + TypeScript，不依赖游戏引擎，打包后约 42 KB（gzip 16 KB）加一个裁剪过的字体。
- 画面全部在 Canvas 上实时“手绘”：每条线画两遍并带随机抖动，每秒换几次抖动，像手绘动画一样微微晃动（`src/draw/sketch.ts`）。
- 和弦识别（`src/input/mic.ts`，七和弦部分还在调试，只在当前关卡的和弦里选，避免 Cmaj7 / C 这类互相混淆）：FFT 能量折算到 12 个音级，和三和弦模板比对，再和玩家的校准结果混合，多帧投票去抖，并检测扫弦起音来判断“弹了一下”。
- 音效全部合成：和弦用 Karplus-Strong 拨弦算法，斩击和受伤用噪声和振荡器（`src/audio/sound.ts`）。
- 界面中英双语，第一次打开按浏览器语言选择。
- 字体是霞鹜文楷（SIL OFL），只裁出游戏里用到的字；改了界面文字后运行 `scripts/subset-font.py` 重新裁剪。

### 本地运行

```bash
npm install
npm run dev
```

麦克风需要 HTTPS 或 `localhost` 才能用。

## English

**String Blade** is a hand-drawn guitar chord action game. Ink monsters walk in carrying a chord tag — play that chord to slash them.

### How it plays

- **Five stages** (Bamboo Grove, Ferry Crossing, Mountain Temple, Night Market, City Tower), each adding chords until all nine are in play.
- **Twin-chord monsters** carry two chords that must be played in order.
- **Boss rhythm duel**: clear the stage and the boss throws chords on the beat along a dashed lane; play each as it lands in the circle. Hitting the beat exactly is a Perfect and does double damage.
- **Stage 6 "Coming Home": tension and release** (for players who know some theory, open from the start):
  - Seventh chords Dm7, G7, Cmaj7, Am7, Fmaj7. Dm7 and G7 store **tension** (G7 more); playing the tonic Cmaj7 releases it all as one screen-clearing blast.
  - Chain **Dm7 → G7 → Cmaj7** (ii–V–I) for double damage; let the meter fill without resolving and it snaps and costs a heart.
  - The boss fights by **call and response**: it plays the first half of a phrase (say Dm7 → G7) and you play the chord that finishes it. It sometimes plays a **deceptive cadence** (G7 → Am7), where the textbook Cmaj7 is wrong.
  - Strum along with the **rhythm lane** (folk pattern D DU UDU): Space/↓ = down, ↑ = up on the keyboard; mic and MIDI only judge timing. Hit every strum in a bar for bonus damage.
  - A metronome, drums and bass back you up.
- **Slow mode** for beginners: slower monsters and a wider timing window.
- Stars (1–3) per stage depend on hearts left; progress is saved in the browser.

### Inputs

- **Real guitar** through the microphone, with per-chord calibration on the practice page.
- **MIDI keyboard**: hold the chord's three notes, any octave or inversion.
- **Keyboard / on-screen pads**: keys 1–9 map to C, G, Am, Em, D, Dm, E, A, F.

### Under the hood

- Vite + TypeScript with no game engine; about 42 KB of JavaScript (16 KB gzipped) plus a subset font.
- Everything is sketched live on a canvas: each stroke is drawn twice with seeded jitter that re-rolls a few times a second, like boiling hand-drawn animation (`src/draw/sketch.ts`).
- Chord detection (`src/input/mic.ts`) folds FFT energy into 12 pitch classes, scores triad templates blended with the player's calibration, votes over recent frames and detects strum attacks.
- All sound is synthesised: Karplus-Strong plucked strings for chords, noise and oscillators for hits (`src/audio/sound.ts`).
- Chinese and English UI, picked from the browser language on first visit.
- Font: LXGW WenKai (SIL OFL), subset to the characters the game uses; rerun `scripts/subset-font.py` after changing on-screen text.

### Run locally

```bash
npm install
npm run dev
```

Browsers only allow the microphone over HTTPS or on `localhost`.

## License

Code: MIT (see `LICENSE`). Font: SIL Open Font License (see `src/assets/OFL-LXGWWenKai.txt`).
