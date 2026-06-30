import * as vscode from 'vscode';
import * as http from 'http';
import * as https from 'https';

export interface OllamaResponse {
    model: string;
    response: string;
    done: boolean;
}

export interface OllamaModel {
    name: string;
    size: number;
    modified_at: string;
}

export class OllamaClient {
    private getConfig() {
        const config = vscode.workspace.getConfiguration('ollamaAgent');
        return {
            serverUrl: config.get<string>('serverUrl', 'http://localhost:11434'),
            model: config.get<string>('model', 'codellama'),
            maxTokens: config.get<number>('maxTokens', 4096),
            temperature: config.get<number>('temperature', 0.2),
            stream: config.get<boolean>('streamResponses', true),
            contextLines: config.get<number>('contextLines', 50),
        };
    }

    async checkConnection(): Promise<boolean> {
        try {
            const config = this.getConfig();
            const response = await this.httpGet(`${config.serverUrl}/api/tags`);
            return response !== null;
        } catch {
            return false;
        }
    }

    async listModels(): Promise<OllamaModel[]> {
        try {
            const config = this.getConfig();
            const response = await this.httpGet(`${config.serverUrl}/api/tags`);
            if (response) {
                const data = JSON.parse(response);
                return data.models || [];
            }
        } catch (e) {
            console.error('Failed to list models:', e);
        }
        return [];
    }

    async generate(prompt: string, systemPrompt?: string): Promise<string> {
        const config = this.getConfig();
        const body = JSON.stringify({
            model: config.model,
            prompt: prompt,
            system: systemPrompt || 'You are an expert coding assistant. Provide clear, concise, and correct code. Always respond with well-formatted code when appropriate.',
            stream: false,
            options: {
                temperature: config.temperature,
                num_predict: config.maxTokens,
            }
        });

        const response = await this.httpPost(`${config.serverUrl}/api/generate`, body);
        if (response) {
            const data = JSON.parse(response);
            return data.response || '';
        }
        throw new Error('No response from Ollama server');
    }

    async *generateStream(prompt: string, systemPrompt?: string): AsyncGenerator<string> {
        const config = this.getConfig();
        const body = JSON.stringify({
            model: config.model,
            prompt: prompt,
            system: systemPrompt || 'You are an expert coding assistant. Provide clear, concise, and correct code. Always respond with well-formatted code when appropriate.',
            stream: true,
            options: {
                temperature: config.temperature,
                num_predict: config.maxTokens,
            }
        });

        const url = new URL(`${config.serverUrl}/api/generate`);
        const isHttps = url.protocol === 'https:';
        const lib = isHttps ? https : http;

        const options: http.RequestOptions = {
            hostname: url.hostname,
            port: url.port || (isHttps ? 443 : 80),
            path: url.pathname,
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Content-Length': Buffer.byteLength(body),
            },
        };

        yield* await new Promise<AsyncGenerator<string>>((resolve, reject) => {
            const chunks: string[] = [];
            let streamStarted = false;

            const req = lib.request(options, (res) => {
                let buffer = '';

                const generator = (async function* () {
                    // We'll use a queue-based approach
                    const queue: string[] = [];
                    let done = false;
                    let resolveWait: (() => void) | null = null;

                    res.on('data', (chunk: Buffer) => {
                        buffer += chunk.toString();
                        const lines = buffer.split('\n');
                        buffer = lines.pop() || '';

                        for (const line of lines) {
                            if (line.trim()) {
                                try {
                                    const parsed: OllamaResponse = JSON.parse(line);
                                    if (parsed.response) {
                                        queue.push(parsed.response);
                                        if (resolveWait) {
                                            resolveWait();
                                            resolveWait = null;
                                        }
                                    }
                                    if (parsed.done) {
                                        done = true;
                                        if (resolveWait) {
                                            resolveWait();
                                            resolveWait = null;
                                        }
                                    }
                                } catch (e) {
                                    // Skip malformed JSON
                                }
                            }
                        }
                    });

                    res.on('end', () => {
                        done = true;
                        if (resolveWait) {
                            resolveWait();
                            resolveWait = null;
                        }
                    });

                    res.on('error', () => {
                        done = true;
                        if (resolveWait) {
                            resolveWait();
                            resolveWait = null;
                        }
                    });

                    while (!done || queue.length > 0) {
                        if (queue.length > 0) {
                            yield queue.shift()!;
                        } else if (!done) {
                            await new Promise<void>((r) => { resolveWait = r; });
                        }
                    }
                })();

                resolve(generator);
            });

            req.on('error', (e) => {
                reject(e);
            });

            req.write(body);
            req.end();
        });
    }

    private httpGet(url: string): Promise<string | null> {
        return new Promise((resolve, reject) => {
            const parsedUrl = new URL(url);
            const isHttps = parsedUrl.protocol === 'https:';
            const lib = isHttps ? https : http;

            lib.get(url, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => resolve(data));
                res.on('error', () => resolve(null));
            }).on('error', () => resolve(null));
        });
    }

    private httpPost(url: string, body: string): Promise<string | null> {
        return new Promise((resolve, reject) => {
            const parsedUrl = new URL(url);
            const isHttps = parsedUrl.protocol === 'https:';
            const lib = isHttps ? https : http;

            const options: http.RequestOptions = {
                hostname: parsedUrl.hostname,
                port: parsedUrl.port || (isHttps ? 443 : 80),
                path: parsedUrl.pathname,
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(body),
                },
            };

            const req = lib.request(options, (res) => {
                let data = '';
                res.on('data', chunk => data += chunk);
                res.on('end', () => resolve(data));
                res.on('error', () => resolve(null));
            });

            req.on('error', () => resolve(null));
            req.write(body);
            req.end();
        });
    }
}
