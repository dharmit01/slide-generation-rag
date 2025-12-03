import axios from 'axios';

const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || 'http://localhost:11434';

export class OllamaClient {
  private baseURL: string;

  constructor(baseURL?: string) {
    this.baseURL = baseURL || OLLAMA_BASE_URL;
  }

  /**
   * Generate embeddings using Ollama
   */
  async generateEmbedding(text: string, model: string = 'nomic-embed-text'): Promise<number[]> {
    try {
      const response = await axios.post(`${this.baseURL}/api/embeddings`, {
        model,
        prompt: text,
      });

      return response.data.embedding;
    } catch (error: any) {
      console.error('Error generating embedding:', error.message);
      throw new Error(`Failed to generate embedding: ${error.message}`);
    }
  }

  /**
   * Generate text using Ollama
   */
  async generate(prompt: string, model: string = 'qwen2.5-coder:7b'): Promise<string> {
    try {
      const response = await axios.post(`${this.baseURL}/api/generate`, {
        model,
        prompt,
        stream: false,
      });

      return response.data.response;
    } catch (error: any) {
      console.error('Error generating text:', error.message);
      throw new Error(`Failed to generate text: ${error.message}`);
    }
  }

  /**
   * Check if Ollama is available
   */
  async healthCheck(): Promise<boolean> {
    try {
      await axios.get(`${this.baseURL}/api/tags`);
      return true;
    } catch (error) {
      return false;
    }
  }

  /**
   * List available models
   */
  async listModels(): Promise<string[]> {
    try {
      const response = await axios.get(`${this.baseURL}/api/tags`);
      return response.data.models?.map((m: any) => m.name) || [];
    } catch (error: any) {
      console.error('Error listing models:', error.message);
      throw new Error(`Failed to list models: ${error.message}`);
    }
  }
}

export const ollamaClient = new OllamaClient();
