# Aqua Ring · 水中套圈圈

双击 `AquaRing.exe` 即可在 64 位 Windows 上玩。程序使用系统的 Microsoft Edge WebView2 运行时。画面、物理引擎和音效均可离线使用。

## 玩法

第一次喷水时开始计时。把 10 个圈全部套到两根杆上并保持 0.4 秒就过关，两边数量不限。屏幕左侧显示当前套中的圈数，右侧显示用时。彩圈可以被水流冲脱，计数会跟着变化。

| 操作 | 按键 |
| --- | --- |
| 左侧喷水 | F |
| 右侧喷水 | J |
| 暂停或继续 | 空格 |
| 重新开始 | R |
| 开关音效 | M |

可以同时按 F 和 J，也可以用鼠标或触屏按机身上的按钮。短按给一个脉冲，长按持续喷水。松开后仍有短暂余流。试着左右交替轻按，圈升到杆尖上方时松手，等它落下。沉底的圈可以借助下一次喷水沿斜面回到喷口。

切换到其他窗口时会自动暂停。音效偏好和最佳用时保存在此应用的本地 WebView2 存储中。

## 从源码构建

在 Windows 上准备好 Rust 的 MSVC 工具链、Visual Studio C++ 构建工具、Windows SDK 和 WebView2 运行时。在本目录用 PowerShell 执行以下命令。

```powershell
cargo test --locked --release --manifest-path src-tauri/Cargo.toml
cargo run --locked --release --manifest-path src-tauri/Cargo.toml
```

可执行文件生成在 `src-tauri/target/release/aqua-ring.exe`。首次构建需要获取 Cargo 依赖。前端文件已经备齐，无需 Node.js、前端开发服务器或 Tauri CLI。请通过桌面应用启动，直接打开 HTML 无法连接 Rust 物理引擎。

## 实现与素材

- `src-tauri/src/tank.rs` 使用 Rapier 3D，以 120 Hz 固定步长计算运动。每个彩圈由 20 段胶囊体组成，保留中间的孔。套中判定依据杆轴与彩圈平面交点、圈孔半径和杆高。彩圈由碰撞支撑，没有吸附或自动归位。
- 水流采用简化的三维速度场，模拟喷流扩散、表面回流、底部回吸和泵压衰减。在每个圈缘的六个位置计算相对水速、阻力和力矩，并加入重力、浮力与翻转阻尼。彩圈之间会发生刚体碰撞。水流对彩圈单向施力，未计算彩圈反过来改变整个水体的效果。
- `ui/scene.js` 使用 Three.js 和自定义着色器渲染彩圈、胶质反光、接触阴影和水面折射。气泡是显示效果，不参与碰撞。WebGL 2 不可用时，`ui/project.js` 将同一组物理姿态投影到 Canvas 2D，光照和折射会简化。
- `ui/play.js` 处理按键、指针、计分和 Tauri 通信。`ui/sound.js` 通过 Web Audio 合成喷水声与提示音。
- Three.js 0.180.0 及其 MIT 许可证放在 `ui/vendor/`。海底背景的生成记录见 [ART.md](ART.md)。
