import * as vscode from 'vscode';
import { OllamaClient } from './ollamaClient';
import { ChatViewProvider } from './chatViewProvider';

export class AgentCommands {
    constructor(
        private ollamaClient: OllamaClient,
        private chatView: ChatViewProvider
    ) {}

    private getSelectedCodeWithContext(): { code: string; language: string; fileName: string; fullContext: string } | null {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showWarningMessage('No active editor found.');
            return null;
        }

        const selection = editor.selection;
        const code = editor.document.getText(selection);
        if (!code.trim()) {
            vscode.window.showWarningMessage('Please select some code first.');
            return null;
        }

        const config = vscode.workspace.getConfiguration('ollamaAgent');
        const contextLines = config.get<number>('contextLines', 50);

        const startLine = Math.max(0, selection.start.line - contextLines);
        const endLine = Math.min(editor.document.lineCount - 1, selection.end.line + contextLines);
        const contextRange = new vscode.Range(startLine, 0, endLine, editor.document.lineAt(endLine).text.length);
        const fullContext = editor.document.getText(contextRange);

        return {
            code,
            language: editor.document.languageId,
            fileName: editor.document.fileName.split('/').pop() || 'unknown',
            fullContext
        };
    }

    async explainCode() {
        const selected = this.getSelectedCodeWithContext();
        if (!selected) { return; }

        const prompt = `Explain the following ${selected.language} code from file "${selected.fileName}" in detail. Describe what each part does, any patterns used, and potential edge cases.

\`\`\`${selected.language}
${selected.code}
\`\`\`

Context (surrounding code):
\`\`\`${selected.language}
${selected.fullContext}
\`\`\``;

        await this.runInChat('Explain Code', prompt);
    }

    async generateCode() {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showWarningMessage('No active editor found.');
            return;
        }

        // Get the current line as the "instruction"
        const line = editor.document.lineAt(editor.selection.active.line);
        const instruction = line.text.trim();

        if (!instruction) {
            vscode.window.showWarningMessage('Place your cursor on a comment describing what code to generate.');
            return;
        }

        const language = editor.document.languageId;
        const config = vscode.workspace.getConfiguration('ollamaAgent');
        const contextLines = config.get<number>('contextLines', 50);

        const startLine = Math.max(0, editor.selection.active.line - contextLines);
        const endLine = Math.min(editor.document.lineCount - 1, editor.selection.active.line + contextLines);
        const contextRange = new vscode.Range(startLine, 0, endLine, editor.document.lineAt(endLine).text.length);
        const context = editor.document.getText(contextRange);

        const prompt = `Generate ${language} code based on this instruction: "${instruction}"

The code should fit naturally into this context:
\`\`\`${language}
${context}
\`\`\`

Return ONLY the generated code, no explanations. Do not include the original instruction comment.`;

        const systemPrompt = 'You are a code generation engine. Output only valid, production-ready code. No markdown fences, no explanations — just raw code.';

        try {
            await vscode.window.withProgress(
                { location: vscode.ProgressLocation.Notification, title: 'Ollama: Generating code...' },
                async () => {
                    const result = await this.ollamaClient.generate(prompt, systemPrompt);
                    const cleanCode = result.replace(/^```[\w]*\n?/gm, '').replace(/```$/gm, '').trim();

                    await editor.edit(editBuilder => {
                        const insertPos = line.range.end;
                        editBuilder.insert(insertPos, '\n' + cleanCode);
                    });

                    vscode.window.showInformationMessage('Code generated and inserted!');
                }
            );
        } catch (e: any) {
            vscode.window.showErrorMessage(`Ollama error: ${e.message}`);
        }
    }

    async refactorCode() {
        const selected = this.getSelectedCodeWithContext();
        if (!selected) { return; }

        const prompt = `Refactor the following ${selected.language} code to improve readability, performance, and best practices. Explain what you changed and why.

\`\`\`${selected.language}
${selected.code}
\`\`\`

Context:
\`\`\`${selected.language}
${selected.fullContext}
\`\`\`

Return the refactored code inside a code block, followed by a brief explanation of the changes.`;

        await this.runInChat('Refactor Code', prompt);
    }

    async findBugs() {
        const selected = this.getSelectedCodeWithContext();
        if (!selected) { return; }

        const prompt = `Analyze the following ${selected.language} code for bugs, security vulnerabilities, edge cases, and potential issues. List each issue with severity (🔴 Critical, 🟡 Warning, 🔵 Info) and suggest fixes.

\`\`\`${selected.language}
${selected.code}
\`\`\`

Context:
\`\`\`${selected.language}
${selected.fullContext}
\`\`\``;

        await this.runInChat('Find Bugs', prompt);
    }

    async writeTests() {
        const selected = this.getSelectedCodeWithContext();
        if (!selected) { return; }

        const prompt = `Write comprehensive unit tests for the following ${selected.language} code. Include edge cases, boundary conditions, and error scenarios. Use the most appropriate testing framework for ${selected.language}.

\`\`\`${selected.language}
${selected.code}
\`\`\`

Context:
\`\`\`${selected.language}
${selected.fullContext}
\`\`\`

Return only the test code in a code block.`;

        await this.runInChat('Write Tests', prompt);
    }

    async addDocstring() {
        const selected = this.getSelectedCodeWithContext();
        if (!selected) { return; }

        const systemPrompt = 'You are a documentation expert. Output only the documented version of the code with proper docstrings/comments added. No extra explanations.';
        const prompt = `Add comprehensive documentation (docstrings, JSDoc, or language-appropriate comments) to the following ${selected.language} code. Document parameters, return values, exceptions, and usage examples.

\`\`\`${selected.language}
${selected.code}
\`\`\`

Return ONLY the fully documented code.`;

        try {
            const editor = vscode.window.activeTextEditor!;
            await vscode.window.withProgress(
                { location: vscode.ProgressLocation.Notification, title: 'Ollama: Adding documentation...' },
                async () => {
                    const result = await this.ollamaClient.generate(prompt, systemPrompt);
                    const cleanCode = result.replace(/^```[\w]*\n?/gm, '').replace(/```$/gm, '').trim();

                    await editor.edit(editBuilder => {
                        editBuilder.replace(editor.selection, cleanCode);
                    });

                    vscode.window.showInformationMessage('Documentation added!');
                }
            );
        } catch (e: any) {
            vscode.window.showErrorMessage(`Ollama error: ${e.message}`);
        }
    }

    async inlineComplete() {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showWarningMessage('No active editor found.');
            return;
        }

        const position = editor.selection.active;
        const language = editor.document.languageId;

        // Get text before cursor as context
        const startLine = Math.max(0, position.line - 30);
        const beforeRange = new vscode.Range(startLine, 0, position.line, position.character);
        const beforeText = editor.document.getText(beforeRange);

        // Get text after cursor for additional context
        const endLine = Math.min(editor.document.lineCount - 1, position.line + 10);
        const afterRange = new vscode.Range(position.line, position.character, endLine, editor.document.lineAt(endLine).text.length);
        const afterText = editor.document.getText(afterRange);

        const systemPrompt = 'You are an inline code completion engine. Complete the code naturally where the cursor is. Output ONLY the completion text, no explanations, no markdown, no code fences.';
        const prompt = `Complete the ${language} code at the cursor position (marked by <CURSOR>). Output only the completion, nothing else.

${beforeText}<CURSOR>${afterText}`;

        try {
            await vscode.window.withProgress(
                { location: vscode.ProgressLocation.Notification, title: 'Ollama: Completing...' },
                async () => {
                    const result = await this.ollamaClient.generate(prompt, systemPrompt);
                    const cleanCode = result.replace(/^```[\w]*\n?/gm, '').replace(/```$/gm, '').trim();

                    await editor.edit(editBuilder => {
                        editBuilder.insert(position, cleanCode);
                    });
                }
            );
        } catch (e: any) {
            vscode.window.showErrorMessage(`Ollama error: ${e.message}`);
        }
    }

    private async runInChat(title: string, prompt: string) {
        // Focus the chat panel
        vscode.commands.executeCommand('workbench.view.extension.ollama-agent');

        // Send the prompt to the chat view
        this.chatView.sendAgentMessage(title, prompt);
    }
}
