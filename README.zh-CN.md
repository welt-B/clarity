<div align="center">

# Clarity

一个极简、轻量的 Windows 桌面翻译与 OCR 工具，基于 **Tauri v2**、**Rust**、**React** 与 **TypeScript** 构建。

[English](README.md) | 简体中文

</div>

## 功能特性

- **全局划词与输入翻译**：在任意应用中选中文本，按下自定义快捷键（默认 `Alt+D`）即可弹出翻译窗口；自动备份并在取词后恢复原有剪贴板内容。
- **截图 OCR 翻译**：按下 `Alt+S` 框选屏幕任意区域，默认使用 **Windows 系统自带 OCR** 离线识别；遇到复杂排版或艺术字时，可在弹窗内一键切换视觉模型重新识别。
- **多引擎并发与流式输出**：
  - 内置免费翻译源：**Bing**（优先直连国内版 `cn.bing.com`，失败自动尝试国际版）与 **Google**（单词自动展示多词性释义）。
  - OpenAI 兼容大模型（流式输出）：**DeepSeek**、**OpenAI**、**Gemini**、**Ollama（本地）**，并提供 **自定义模型** 配置项（支持 OpenRouter 等第三方兼容接口）。
- **词典卡片与语音朗读**：查询英文单词时自动结合 **有道词典简明中文释义** 与 **Free Dictionary**（音标、音频、英英释义与例句），支持一键朗读发音。
- **本地历史记录**：基于 SQLite 本地自动保存翻译记录，支持关键词搜索、来源筛选（划词 / 输入 / 截图 OCR）、单条复制/删除与一键清空。
- **系统集成与外观**：
  - API Key 通过 `keyring` 安全写入 **Windows 凭据管理器**，不以明文落盘配置文件。
  - 支持自由录制、冲突检测及**单独禁用**全局快捷键。
  - 支持浅色 / 深色 / 跟随系统主题、**简体中文 / English** 界面语言切换、可选 Windows **Mica** 透明面板（默认纯色背景）、自定义圆角系统托盘菜单、检查更新、关闭按钮行为切换（最小化到托盘 / 直接退出）、单实例防多开。
  - 内置 4 款自选 Clarity 图标风格（清透字标 / 商务专业 / 棱镜炫酷 / 萌系二次元），实时同步至窗口、任务栏与系统托盘。

## 默认快捷键

| 功能 | 默认快捷键 |
| :--- | :--- |
| 全局划词翻译 | `Alt+D` |
| 输入翻译（唤醒空窗） | `Alt+T` |
| 截图 OCR 翻译 | `Alt+S` |

所有快捷键均可前往 **设置 → 自定义快捷键** 修改或关闭。

## 下载与安装

前往 [Releases](https://github.com/welt-B/clarity/releases) 页面下载最新版 Windows 安装包（推荐 `.exe`）。

> **提示**：安装包暂未进行付费代码签名，若首次运行时 Windows SmartScreen 弹出「已保护你的电脑」，点击 **「更多信息 → 仍要运行」** 即可正常安装。

## 本地开发

### 环境要求

- **Node.js** 18+
- **Rust**（`rustup` / `cargo`）
- **Visual Studio 2022 C++ Build Tools**（使用 C++ 的桌面开发）
- **WebView2 Runtime**（Windows 10/11 默认已内置）

### 常用命令

```bash
npm install
npm run tauri dev
```

打包 Release 安装包：

```bash
npm run tauri build
```

## 开源协议

本项目基于 [GNU General Public License v3.0](LICENSE) 开源。
