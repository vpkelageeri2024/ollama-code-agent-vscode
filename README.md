# Ollama Code Agent — VS Code Extension

> 🤖 A powerful AI coding assistant for Visual Studio Code, powered by **Ollama** local LLMs. Everything runs privately on your machine — no cloud, no API keys, no data ever leaves your computer.

![VS Code](https://img.shields.io/badge/VS%20Code-Extension-blue?logo=visual-studio-code)
![Ollama](https://img.shields.io/badge/Powered%20by-Ollama-orange)
![License](https://img.shields.io/badge/License-MIT-green)

---

## ✨ Features

| Feature | Description |
|---------|-------------|
| 💬 **Chat Panel** | Full conversational AI in the sidebar — ask anything about your code |
| 🖊️ **Explain Code** | Select code → get a detailed explanation |
| ⚡ **Generate Code** | Write a comment → generate the implementation |
| 🔧 **Refactor Code** | Improve readability, performance, and best practices |
| 🐛 **Find Bugs** | Detect bugs, security issues, and edge cases |
| 🧪 **Write Tests** | Auto-generate unit tests with edge cases |
| 📝 **Add Documentation** | Add docstrings/JSDoc to your code |
| ✍️ **Inline Completion** | `Ctrl+Shift+.` — AI completes your code at the cursor |
| 🔀 **Model Switching** | Quickly switch between any Ollama model |
| 📡 **Streaming** | Real-time token-by-token streaming responses |

## 🚀 Quick Start

### 1. Install Ollama

```bash
# macOS / Linux
curl -fsSL https://ollama.com/install.sh | sh

# Windows — download from https://ollama.com/download
```

### 2. Pull a Model

```bash
# Recommended for coding
ollama pull codellama

# Other great options:
ollama pull deepseek-coder
ollama pull qwen2.5-coder
ollama pull llama3
```

### 3. Install the Extension

1. Clone this repo
2. Run `npm install` and `npm run compile`
3. Press `F5` in VS Code to launch in debug mode
4. Or package it: `npx vsce package` and install the `.vsix` file

## 🎯 Usage

### Chat Panel
- Click the 🤖 icon in the Activity Bar (sidebar)
- Or press `Ctrl+Shift+O` (`Cmd+Shift+O` on Mac)
- Type your question and press Enter

### Code Actions (Right-Click Menu)
1. Select some code in the editor
2. Right-click → look for the **Ollama** section
3. Choose: Explain, Refactor, Find Bugs, Write Tests, or Add Docs

### Inline Completion
1. Place your cursor where you want code generated
2. Press `Ctrl+Shift+.` (`Cmd+Shift+.` on Mac)
3. The AI will complete the code at your cursor

### Generate Code from Comment
1. Write a comment describing what you want (e.g., `// Sort array using quicksort`)
2. Place your cursor on that line
3. Run command: `Ollama: Generate Code from Comment`

## ⚙️ Configuration

Open VS Code Settings (`Ctrl+,`) and search for "Ollama":

| Setting | Default | Description |
|---------|---------|-------------|
| `ollamaAgent.serverUrl` | `http://localhost:11434` | Ollama server URL |
| `ollamaAgent.model` | `codellama` | Default model |
| `ollamaAgent.maxTokens` | `4096` | Max response tokens |
| `ollamaAgent.temperature` | `0.2` | Creativity (0.0–1.0) |
| `ollamaAgent.streamResponses` | `true` | Stream tokens in real-time |
| `ollamaAgent.contextLines` | `50` | Surrounding context lines |

## 🔐 Privacy

This extension is **100% local and private**:
- All LLM processing happens on your machine via Ollama
- No data is sent to any external server
- No API keys needed
- No telemetry or tracking

## 📜 License

MIT License — see [LICENSE](LICENSE) for details.
