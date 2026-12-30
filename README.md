<div align="center">

# Clarity

A minimal, lightweight Windows desktop translation and OCR utility built with **Tauri v2**, **Rust**, **React**, and **TypeScript**.

English | [简体中文](README.zh-CN.md)

</div>

## Features

- **Global Selection & Input Translation**: Select text in any app and press a customizable shortcut (default `Alt+D`) to translate immediately. Original clipboard contents are backed up and restored automatically.
- **Screenshot OCR Translation**: Press `Alt+S` to capture any screen region. Uses native offline **Windows.Media.Ocr** by default, with optional vision-model re-recognition for complex layouts or stylized text.
- **Multi-Engine Translation**:
  - Built-in free web engines: **Bing** (direct domestic `cn.bing.com` with international fallback) and **Google** (with multi-part-of-speech senses for words).
  - OpenAI-compatible LLMs with streaming output: **DeepSeek**, **OpenAI**, **Gemini**, **Ollama (local)**, plus a **Custom Provider** slot (e.g., OpenRouter or any compatible proxy).
- **Dictionary & TTS**: Combines **Youdao** concise Chinese definitions with **Free Dictionary** phonetics, audio, English definitions, and examples for English words, plus built-in speech synthesis.
- **Local History**: Stores translation history locally in SQLite with search, source filtering, copy, delete, and clear-all support.
- **System Integration & Appearance**:
  - Secure API key storage in **Windows Credential Manager** via `keyring` (never written to plaintext config files).
  - Customizable global shortcuts (with conflict check and disable option).
  - Light / dark / follow-system themes, switchable **English / 简体中文** UI, optional translucent Windows **Mica** panel (solid opaque by default), close-to-tray or exit-on-close behavior, custom rounded tray menu, update check, single-instance protection, and 4 selectable Clarity icon styles synced across the window and system tray.

## Installation

Download the latest Windows installer (`.exe` recommended) from [Releases](https://github.com/welt-B/clarity/releases).

> **Note**: Installers are currently unsigned. If Windows SmartScreen displays "Windows protected your PC", click **More info → Run anyway** to continue.

## Default Shortcuts

| Action | Default Shortcut |
| :--- | :--- |
| Selection Translate | `Alt+D` |
| Input Translate | `Alt+T` |
| Screenshot OCR | `Alt+S` |

All shortcuts can be customized or disabled in **Settings → Shortcuts**.

## Development

### Prerequisites

- **Node.js** 18+
- **Rust** (`rustup` / `cargo`)
- **Visual Studio 2022 C++ Build Tools** (Desktop development with C++)
- **WebView2 Runtime** (pre-installed on Windows 10/11)

### Commands

```bash
npm install
npm run tauri dev
```

Build production installer:

```bash
npm run tauri build
```

## License

Licensed under the [GNU General Public License v3.0](LICENSE).
