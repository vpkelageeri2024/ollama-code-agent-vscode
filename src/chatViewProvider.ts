import * as vscode from 'vscode';
import { OllamaClient } from './ollamaClient';

export class ChatViewProvider implements vscode.WebviewViewProvider {
    private _view?: vscode.WebviewView;
    private _conversationHistory: { role: string; content: string }[] = [];

    constructor(
        private readonly _extensionUri: vscode.Uri,
        private readonly ollamaClient: OllamaClient
    ) {}

    resolveWebviewView(
        webviewView: vscode.WebviewView,
        context: vscode.WebviewViewResolveContext,
        _token: vscode.CancellationToken
    ) {
        this._view = webviewView;

        webviewView.webview.options = {
            enableScripts: true,
            localResourceRoots: [this._extensionUri],
        };

        webviewView.webview.html = this._getHtmlForWebview();

        webviewView.webview.onDidReceiveMessage(async (data) => {
            switch (data.type) {
                case 'userMessage':
                    await this.handleUserMessage(data.message);
                    break;
                case 'clearChat':
                    this._conversationHistory = [];
                    break;
                case 'selectModel':
                    await this.handleModelSelect();
                    break;
            }
        });
    }

    async sendAgentMessage(title: string, prompt: string) {
        if (!this._view) { return; }

        // Show user's action in chat
        this._view.webview.postMessage({
            type: 'addMessage',
            role: 'user',
            content: `**[${title}]** (from editor selection)`
        });

        // Stream the response
        await this.streamResponse(prompt);
    }

    private async handleUserMessage(message: string) {
        if (!this._view) { return; }

        // Build conversation context
        this._conversationHistory.push({ role: 'user', content: message });

        // Include active editor context
        const editor = vscode.window.activeTextEditor;
        let contextInfo = '';
        if (editor) {
            const language = editor.document.languageId;
            const fileName = editor.document.fileName.split('/').pop();
            const selectedText = editor.document.getText(editor.selection);

            if (selectedText) {
                contextInfo = `\n\nThe user has this code selected in ${fileName} (${language}):\n\`\`\`${language}\n${selectedText}\n\`\`\``;
            } else {
                // Send nearby code as context
                const cursorLine = editor.selection.active.line;
                const startLine = Math.max(0, cursorLine - 15);
                const endLine = Math.min(editor.document.lineCount - 1, cursorLine + 15);
                const nearbyCode = editor.document.getText(
                    new vscode.Range(startLine, 0, endLine, editor.document.lineAt(endLine).text.length)
                );
                contextInfo = `\n\nThe user is working in ${fileName} (${language}). Nearby code:\n\`\`\`${language}\n${nearbyCode}\n\`\`\``;
            }
        }

        const conversationPrompt = this._conversationHistory
            .map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
            .join('\n\n');

        const fullPrompt = conversationPrompt + contextInfo;

        const systemPrompt = `You are Ollama Code Agent, a powerful AI coding assistant running locally via Ollama. You help with:
- Writing, explaining, and debugging code
- Answering programming questions
- Suggesting best practices and design patterns
- Refactoring and optimizing code

You have access to the user's current file context. Be concise but thorough. Format code in markdown code blocks with language identifiers. If the user asks about their code, reference specific lines or patterns you see.`;

        await this.streamResponse(fullPrompt, systemPrompt);
    }

    private async streamResponse(prompt: string, systemPrompt?: string) {
        if (!this._view) { return; }

        this._view.webview.postMessage({ type: 'startStream' });

        try {
            const config = vscode.workspace.getConfiguration('ollamaAgent');
            const useStream = config.get<boolean>('streamResponses', true);

            if (useStream) {
                let fullResponse = '';
                for await (const chunk of this.ollamaClient.generateStream(prompt, systemPrompt)) {
                    fullResponse += chunk;
                    this._view.webview.postMessage({
                        type: 'streamChunk',
                        content: chunk
                    });
                }
                this._conversationHistory.push({ role: 'assistant', content: fullResponse });
            } else {
                const response = await this.ollamaClient.generate(prompt, systemPrompt);
                this._view.webview.postMessage({
                    type: 'streamChunk',
                    content: response
                });
                this._conversationHistory.push({ role: 'assistant', content: response });
            }
        } catch (e: any) {
            this._view.webview.postMessage({
                type: 'streamChunk',
                content: `\n\n❌ **Error:** ${e.message}\n\nMake sure Ollama is running (\`ollama serve\`) and the model is pulled (\`ollama pull codellama\`).`
            });
        }

        this._view.webview.postMessage({ type: 'endStream' });
    }

    private async handleModelSelect() {
        const models = await this.ollamaClient.listModels();
        if (models.length === 0) {
            vscode.window.showWarningMessage('No models found. Pull a model first: ollama pull codellama');
            return;
        }

        const items = models.map(m => ({
            label: m.name,
            description: `${(m.size / 1e9).toFixed(1)} GB`
        }));

        const selected = await vscode.window.showQuickPick(items, {
            placeHolder: 'Select an Ollama model'
        });

        if (selected) {
            const config = vscode.workspace.getConfiguration('ollamaAgent');
            await config.update('model', selected.label, vscode.ConfigurationTarget.Global);
            vscode.window.showInformationMessage(`Switched to model: ${selected.label}`);
            if (this._view) {
                this._view.webview.postMessage({
                    type: 'modelChanged',
                    model: selected.label
                });
            }
        }
    }

    private _getHtmlForWebview(): string {
        return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Ollama Code Agent</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }

        body {
            font-family: var(--vscode-font-family);
            font-size: var(--vscode-font-size);
            color: var(--vscode-foreground);
            background: var(--vscode-sideBar-background);
            display: flex;
            flex-direction: column;
            height: 100vh;
            overflow: hidden;
        }

        .header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 8px 12px;
            border-bottom: 1px solid var(--vscode-panel-border);
            background: var(--vscode-sideBarSectionHeader-background);
        }

        .header-title {
            font-weight: 600;
            font-size: 12px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            opacity: 0.8;
        }

        .header-actions {
            display: flex;
            gap: 4px;
        }

        .header-btn {
            background: none;
            border: none;
            color: var(--vscode-foreground);
            cursor: pointer;
            padding: 2px 6px;
            border-radius: 4px;
            font-size: 12px;
            opacity: 0.7;
        }

        .header-btn:hover {
            opacity: 1;
            background: var(--vscode-toolbar-hoverBackground);
        }

        .chat-container {
            flex: 1;
            overflow-y: auto;
            padding: 12px;
            display: flex;
            flex-direction: column;
            gap: 12px;
        }

        .message {
            max-width: 100%;
            padding: 10px 14px;
            border-radius: 10px;
            line-height: 1.5;
            font-size: 13px;
            word-wrap: break-word;
            animation: fadeIn 0.2s ease;
        }

        @keyframes fadeIn {
            from { opacity: 0; transform: translateY(4px); }
            to { opacity: 1; transform: translateY(0); }
        }

        .message.user {
            background: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            align-self: flex-end;
            border-bottom-right-radius: 4px;
        }

        .message.assistant {
            background: var(--vscode-editor-background);
            border: 1px solid var(--vscode-panel-border);
            align-self: flex-start;
            border-bottom-left-radius: 4px;
        }

        .message pre {
            background: var(--vscode-textCodeBlock-background);
            padding: 10px;
            border-radius: 6px;
            overflow-x: auto;
            margin: 8px 0;
            font-family: var(--vscode-editor-font-family);
            font-size: 12px;
            line-height: 1.4;
            border: 1px solid var(--vscode-panel-border);
        }

        .message code {
            background: var(--vscode-textCodeBlock-background);
            padding: 2px 5px;
            border-radius: 3px;
            font-family: var(--vscode-editor-font-family);
            font-size: 12px;
        }

        .message pre code {
            background: none;
            padding: 0;
        }

        .message strong {
            color: var(--vscode-textLink-foreground);
        }

        .typing-indicator {
            display: none;
            align-self: flex-start;
            padding: 10px 14px;
            background: var(--vscode-editor-background);
            border: 1px solid var(--vscode-panel-border);
            border-radius: 10px;
        }

        .typing-indicator.active {
            display: flex;
            gap: 4px;
            align-items: center;
        }

        .typing-dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: var(--vscode-foreground);
            opacity: 0.4;
            animation: typingBounce 1.4s infinite;
        }

        .typing-dot:nth-child(2) { animation-delay: 0.2s; }
        .typing-dot:nth-child(3) { animation-delay: 0.4s; }

        @keyframes typingBounce {
            0%, 60%, 100% { transform: translateY(0); opacity: 0.4; }
            30% { transform: translateY(-6px); opacity: 1; }
        }

        .input-container {
            display: flex;
            gap: 6px;
            padding: 10px 12px;
            border-top: 1px solid var(--vscode-panel-border);
            background: var(--vscode-sideBarSectionHeader-background);
        }

        .input-container textarea {
            flex: 1;
            background: var(--vscode-input-background);
            color: var(--vscode-input-foreground);
            border: 1px solid var(--vscode-input-border);
            border-radius: 6px;
            padding: 8px 10px;
            font-family: var(--vscode-font-family);
            font-size: 13px;
            resize: none;
            min-height: 36px;
            max-height: 120px;
            outline: none;
        }

        .input-container textarea:focus {
            border-color: var(--vscode-focusBorder);
        }

        .send-btn {
            background: var(--vscode-button-background);
            color: var(--vscode-button-foreground);
            border: none;
            border-radius: 6px;
            padding: 0 14px;
            cursor: pointer;
            font-size: 14px;
            font-weight: 600;
            transition: opacity 0.15s;
        }

        .send-btn:hover {
            opacity: 0.85;
        }

        .send-btn:disabled {
            opacity: 0.4;
            cursor: not-allowed;
        }

        .welcome {
            text-align: center;
            padding: 30px 20px;
            opacity: 0.6;
        }

        .welcome h3 {
            margin-bottom: 8px;
            font-size: 15px;
        }

        .welcome p {
            font-size: 12px;
            line-height: 1.6;
        }
    </style>
</head>
<body>
    <div class="header">
        <span class="header-title">🤖 Ollama Agent</span>
        <div class="header-actions">
            <button class="header-btn" onclick="selectModel()" title="Switch Model">⚙️</button>
            <button class="header-btn" onclick="clearChat()" title="Clear Chat">🗑️</button>
        </div>
    </div>

    <div class="chat-container" id="chatContainer">
        <div class="welcome" id="welcome">
            <h3>Ollama Code Agent</h3>
            <p>Ask anything about your code.<br>
            Select code → right-click for agent actions.<br>
            <strong>Ctrl+Shift+O</strong> to open chat.<br>
            <strong>Ctrl+Shift+.</strong> for inline completion.</p>
        </div>
    </div>

    <div class="typing-indicator" id="typingIndicator">
        <div class="typing-dot"></div>
        <div class="typing-dot"></div>
        <div class="typing-dot"></div>
    </div>

    <div class="input-container">
        <textarea id="userInput" placeholder="Ask about your code..." rows="1"
                  onkeydown="handleKeyDown(event)"></textarea>
        <button class="send-btn" id="sendBtn" onclick="sendMessage()">→</button>
    </div>

    <script>
        const vscode = acquireVsCodeApi();
        const chatContainer = document.getElementById('chatContainer');
        const userInput = document.getElementById('userInput');
        const sendBtn = document.getElementById('sendBtn');
        const typingIndicator = document.getElementById('typingIndicator');
        const welcome = document.getElementById('welcome');

        let currentStreamDiv = null;
        let isStreaming = false;

        function handleKeyDown(e) {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                sendMessage();
            }
            // Auto-resize textarea
            setTimeout(() => {
                e.target.style.height = 'auto';
                e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px';
            }, 0);
        }

        function sendMessage() {
            const message = userInput.value.trim();
            if (!message || isStreaming) return;

            welcome.style.display = 'none';
            addMessage('user', message);

            vscode.postMessage({ type: 'userMessage', message });
            userInput.value = '';
            userInput.style.height = 'auto';
        }

        function addMessage(role, content) {
            const div = document.createElement('div');
            div.className = 'message ' + role;
            div.innerHTML = formatMarkdown(content);
            chatContainer.appendChild(div);
            scrollToBottom();
        }

        function selectModel() {
            vscode.postMessage({ type: 'selectModel' });
        }

        function clearChat() {
            chatContainer.innerHTML = '';
            welcome.style.display = 'block';
            chatContainer.appendChild(welcome);
            vscode.postMessage({ type: 'clearChat' });
        }

        function formatMarkdown(text) {
            // Code blocks
            text = text.replace(/\`\`\`(\\w*?)\\n([\\s\\S]*?)\`\`\`/g, '<pre><code class="language-$1">$2</code></pre>');
            // Inline code
            text = text.replace(/\`([^\`]+)\`/g, '<code>$1</code>');
            // Bold
            text = text.replace(/\\*\\*(.+?)\\*\\*/g, '<strong>$1</strong>');
            // Line breaks
            text = text.replace(/\\n/g, '<br>');
            return text;
        }

        function scrollToBottom() {
            chatContainer.scrollTop = chatContainer.scrollHeight;
        }

        window.addEventListener('message', event => {
            const data = event.data;

            switch (data.type) {
                case 'addMessage':
                    welcome.style.display = 'none';
                    addMessage(data.role, data.content);
                    break;

                case 'startStream':
                    isStreaming = true;
                    sendBtn.disabled = true;
                    typingIndicator.classList.add('active');
                    currentStreamDiv = document.createElement('div');
                    currentStreamDiv.className = 'message assistant';
                    currentStreamDiv.textContent = '';
                    chatContainer.appendChild(currentStreamDiv);
                    welcome.style.display = 'none';
                    scrollToBottom();
                    break;

                case 'streamChunk':
                    if (currentStreamDiv) {
                        currentStreamDiv.textContent += data.content;
                        currentStreamDiv.innerHTML = formatMarkdown(currentStreamDiv.textContent);
                        scrollToBottom();
                    }
                    break;

                case 'endStream':
                    isStreaming = false;
                    sendBtn.disabled = false;
                    typingIndicator.classList.remove('active');
                    currentStreamDiv = null;
                    scrollToBottom();
                    break;

                case 'modelChanged':
                    addMessage('assistant', '🔄 Switched to model: **' + data.model + '**');
                    break;
            }
        });

        userInput.focus();
    </script>
</body>
</html>`;
    }
}
