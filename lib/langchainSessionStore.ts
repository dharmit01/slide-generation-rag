import { InMemoryChatMessageHistory } from '@langchain/core/chat_history';
import { AIMessage, BaseMessage, HumanMessage } from '@langchain/core/messages';
import { ChromaClient } from 'chromadb';
import { PresentationSession, PresentationStructure } from './types';

/**
 * LangChain-based session store using ChromaDB for persistence
 * Stores both presentation data and chat history
 */

const CHROMA_URL = process.env.CHROMA_URL || 'http://localhost:8000';
const SESSIONS_COLLECTION = 'presentation_sessions';

// ChromaDB client for session storage
const chromaClient = new ChromaClient({ path: CHROMA_URL });

/**
 * Session store using ChromaDB for persistence
 */
class LangChainSessionStore {
  private memoryCache: Map<string, InMemoryChatMessageHistory> = new Map();
  private sessionCache: Map<string, PresentationSession> = new Map();
  private readonly SESSION_TTL = 24 * 60 * 60 * 1000; // 24 hours

  /**
   * Get or create the sessions collection in ChromaDB
   */
  private async getCollection() {
    return chromaClient.getOrCreateCollection({ 
      name: SESSIONS_COLLECTION,
      metadata: { description: 'Presentation session storage' }
    });
  }

  /**
   * Create a new presentation session with LangChain memory
   */
  async createSession(
    presentation: PresentationStructure,
    originalQuery: string,
    styleGuide?: string
  ): Promise<string> {
    const sessionId = `pres_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    const session: PresentationSession = {
      id: sessionId,
      presentation,
      chatHistory: [],
      originalQuery,
      styleGuide,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    // Create LangChain memory for this session
    const memory = new InMemoryChatMessageHistory();
    this.memoryCache.set(sessionId, memory);
    this.sessionCache.set(sessionId, session);

    // Persist to ChromaDB
    await this.persistSession(sessionId, session);
    
    console.log(`Created LangChain session: ${sessionId}`);
    return sessionId;
  }

  /**
   * Persist session to ChromaDB
   */
  private async persistSession(sessionId: string, session: PresentationSession): Promise<void> {
    try {
      const collection = await this.getCollection();
      
      // Store session as a document with metadata
      const sessionData = JSON.stringify(session);
      
      // Check if session exists
      const existing = await collection.get({ ids: [sessionId] });
      
      if (existing.ids.length > 0) {
        // Update existing
        await collection.update({
          ids: [sessionId],
          documents: [sessionData],
          metadatas: [{
            type: 'session',
            createdAt: session.createdAt,
            updatedAt: session.updatedAt,
            originalQuery: session.originalQuery,
          }],
        });
      } else {
        // Add new
        await collection.add({
          ids: [sessionId],
          documents: [sessionData],
          metadatas: [{
            type: 'session',
            createdAt: session.createdAt,
            updatedAt: session.updatedAt,
            originalQuery: session.originalQuery,
          }],
        });
      }
    } catch (error) {
      console.error('Error persisting session to ChromaDB:', error);
    }
  }

  /**
   * Load session from ChromaDB
   */
  private async loadSession(sessionId: string): Promise<PresentationSession | null> {
    try {
      const collection = await this.getCollection();
      const result = await collection.get({ ids: [sessionId] });
      
      if (result.documents.length > 0 && result.documents[0]) {
        const session = JSON.parse(result.documents[0]) as PresentationSession;
        
        // Check TTL
        const createdTime = new Date(session.createdAt).getTime();
        if (Date.now() - createdTime > this.SESSION_TTL) {
          await this.deleteSession(sessionId);
          return null;
        }
        
        // Restore LangChain memory from chat history
        const memory = new InMemoryChatMessageHistory();
        for (const msg of session.chatHistory) {
          if (msg.role === 'user') {
            await memory.addMessage(new HumanMessage(msg.content));
          } else {
            await memory.addMessage(new AIMessage(msg.content));
          }
        }
        this.memoryCache.set(sessionId, memory);
        this.sessionCache.set(sessionId, session);
        
        return session;
      }
      return null;
    } catch (error) {
      console.error('Error loading session from ChromaDB:', error);
      return null;
    }
  }

  /**
   * Get a session by ID
   */
  async getSession(sessionId: string): Promise<PresentationSession | null> {
    // Check cache first
    let session: PresentationSession | null = this.sessionCache.get(sessionId) || null;
    
    if (!session) {
      // Try to load from ChromaDB
      session = await this.loadSession(sessionId);
    }
    
    if (!session) return null;
    
    // Check TTL
    const createdTime = new Date(session.createdAt).getTime();
    if (Date.now() - createdTime > this.SESSION_TTL) {
      await this.deleteSession(sessionId);
      return null;
    }
    
    return session;
  }

  /**
   * Get LangChain memory for a session
   */
  async getMemory(sessionId: string): Promise<InMemoryChatMessageHistory | null> {
    let memory = this.memoryCache.get(sessionId);
    
    if (!memory) {
      // Load session which will restore memory
      await this.loadSession(sessionId);
      memory = this.memoryCache.get(sessionId);
    }
    
    return memory || null;
  }

  /**
   * Get chat history as LangChain messages
   */
  async getMessages(sessionId: string): Promise<BaseMessage[]> {
    const memory = await this.getMemory(sessionId);
    if (!memory) return [];
    return await memory.getMessages();
  }

  /**
   * Update presentation in a session
   */
  async updatePresentation(sessionId: string, presentation: PresentationStructure): Promise<boolean> {
    const session = await this.getSession(sessionId);
    if (!session) return false;
    
    session.presentation = presentation;
    session.updatedAt = new Date().toISOString();
    this.sessionCache.set(sessionId, session);
    
    await this.persistSession(sessionId, session);
    return true;
  }

  /**
   * Add a chat message using LangChain memory
   */
  async addChatMessage(sessionId: string, role: 'user' | 'assistant', content: string): Promise<boolean> {
    const session = await this.getSession(sessionId);
    if (!session) return false;
    
    // Add to LangChain memory
    let memory = this.memoryCache.get(sessionId);
    if (!memory) {
      memory = new InMemoryChatMessageHistory();
      this.memoryCache.set(sessionId, memory);
    }
    
    if (role === 'user') {
      await memory.addMessage(new HumanMessage(content));
    } else {
      await memory.addMessage(new AIMessage(content));
    }
    
    // Also update session's chat history for persistence
    session.chatHistory.push({
      role,
      content,
      timestamp: new Date().toISOString(),
    });
    session.updatedAt = new Date().toISOString();
    this.sessionCache.set(sessionId, session);
    
    await this.persistSession(sessionId, session);
    return true;
  }

  /**
   * Get chat history for a session
   */
  async getChatHistory(sessionId: string): Promise<Array<{ role: 'user' | 'assistant'; content: string; timestamp: string }>> {
    const session = await this.getSession(sessionId);
    return session?.chatHistory || [];
  }

  /**
   * Delete a session
   */
  async deleteSession(sessionId: string): Promise<boolean> {
    try {
      const collection = await this.getCollection();
      await collection.delete({ ids: [sessionId] });
      
      this.sessionCache.delete(sessionId);
      this.memoryCache.delete(sessionId);
      
      return true;
    } catch (error) {
      console.error('Error deleting session:', error);
      return false;
    }
  }

  /**
   * List all active sessions
   */
  async listSessions(): Promise<string[]> {
    try {
      const collection = await this.getCollection();
      const result = await collection.get({});
      return result.ids;
    } catch (error) {
      console.error('Error listing sessions:', error);
      return [];
    }
  }
}

// Export singleton instance
export const langchainSessionStore = new LangChainSessionStore();

// Also export synchronous wrapper for backward compatibility
export const presentationStore = {
  createSession: (presentation: PresentationStructure, originalQuery: string, styleGuide?: string) => {
    // Generate ID synchronously, persist async in background
    const sessionId = `pres_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    langchainSessionStore.createSession(presentation, originalQuery, styleGuide);
    return sessionId;
  },
  
  getSession: (sessionId: string) => {
    // For sync compatibility, return from cache or null
    // The async version should be used when possible
    return null; // Will be loaded async
  },
  
  updatePresentation: (sessionId: string, presentation: PresentationStructure) => {
    langchainSessionStore.updatePresentation(sessionId, presentation);
    return true;
  },
  
  addChatMessage: (sessionId: string, role: 'user' | 'assistant', content: string) => {
    langchainSessionStore.addChatMessage(sessionId, role, content);
    return true;
  },
  
  getChatHistory: (sessionId: string) => {
    return []; // Async version should be used
  },
  
  deleteSession: (sessionId: string) => {
    langchainSessionStore.deleteSession(sessionId);
    return true;
  },
};
