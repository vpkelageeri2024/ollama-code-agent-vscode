import * as vscode from 'vscode';
import { OllamaClient } from './ollamaClient';
import { ChatViewProvider } from './chatViewProvider';
import { AgentCommands } from './agentCommands';

let ollamaClient: OllamaClient;
let chatViewProvider: ChatViewProvider;
let agentCommands: AgentCommands;

export function activate(context: vscode.ExtensionContext) {
    console.log('Ollama Code Agent is now active!');

    // Initialize Ollama client
    ollamaClient = new OllamaClient();

    // Initialize chat panel provider
    chatViewProvider = new ChatViewProvider(context.extensionUri, ollamaClient);
    context.subscriptions.push(
        vscode.window.registerWebviewViewProvider('ollamaAgent.chatView', chatViewProvider)
    );

    // Initialize agent commands
    agentCommands = new AgentCommands(ollamaClient, chatViewProvider);

    // Register all commands
    const commands: [string, (...args: any[]) => any][] = [
        ['ollamaAgent.openChat', () => {
            vscode.commands.executeCommand('workbench.view.extension.ollama-agent');
        }],
        ['ollamaAgent.explainCode', () => agentCommands.explainCode()],
        ['ollamaAgent.generateCode', () => agentCommands.generateCode()],
        ['ollamaAgent.refactorCode', () => agentCommands.refactorCode()],
        ['ollamaAgent.findBugs', () => agentCommands.findBugs()],
        ['ollamaAgent.writeTests', () => agentCommands.writeTests()],
        ['ollamaAgent.addDocstring', () => agentCommands.addDocstring()],
        ['ollamaAgent.inlineComplete', () => agentCommands.inlineComplete()],
    ];

    for (const [id, handler] of commands) {
        context.subscriptions.push(vscode.commands.registerCommand(id, handler));
    }

    // Check Ollama connection on activation
    ollamaClient.checkConnection().then(connected => {
        if (connected) {
            vscode.window.setStatusBarMessage('$(hubot) Ollama connected', 3000);
        } else {
            vscode.window.showWarningMessage(
                'Ollama server not reachable. Make sure Ollama is running at the configured URL.',
                'Open Settings'
            ).then(choice => {
                if (choice === 'Open Settings') {
                    vscode.commands.executeCommand('workbench.action.openSettings', 'ollamaAgent');
                }
            });
        }
    });

    // Status bar item
    const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    statusBar.text = '$(hubot) Ollama';
    statusBar.tooltip = 'Ollama Code Agent — Click to open chat';
    statusBar.command = 'ollamaAgent.openChat';
    statusBar.show();
    context.subscriptions.push(statusBar);
}

export function deactivate() {
    console.log('Ollama Code Agent deactivated.');
}
