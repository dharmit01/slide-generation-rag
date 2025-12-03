import * as fs from 'fs';
import * as path from 'path';
import { PresentationSession, PresentationStructure } from './types';

const SESSIONS_FILE = path.join(process.cwd(), '.sessions.json');

/**
 * Persistent store for presentation sessions using file storage
 * Sessions survive server restarts
 */
class PresentationStore {
  private sessions: Map<string, PresentationSession> = new Map();
  
  // Session expiry time (24 hours for better persistence)
  private readonly SESSION_TTL = 24 * 60 * 60 * 1000;
  
  constructor() {
    // Load sessions from file on startup
    this.loadFromFile();
    
    // Clean up expired sessions periodically
    setInterval(() => this.cleanupExpiredSessions(), 5 * 60 * 1000);
  }
  
  /**
   * Load sessions from persistent file
   */
  private loadFromFile(): void {
    try {
      if (fs.existsSync(SESSIONS_FILE)) {
        const data = fs.readFileSync(SESSIONS_FILE, 'utf-8');
        const sessionsArray = JSON.parse(data) as PresentationSession[];
        this.sessions = new Map(sessionsArray.map(s => [s.id, s]));
        console.log(`Loaded ${this.sessions.size} sessions from file`);
      }
    } catch (error) {
      console.error('Error loading sessions from file:', error);
      this.sessions = new Map();
    }
  }
  
  /**
   * Save sessions to persistent file
   */
  private saveToFile(): void {
    try {
      const sessionsArray = Array.from(this.sessions.values());
      fs.writeFileSync(SESSIONS_FILE, JSON.stringify(sessionsArray, null, 2));
    } catch (error) {
      console.error('Error saving sessions to file:', error);
    }
  }
  
  /**
   * Create a new presentation session
   */
  createSession(
    presentation: PresentationStructure,
    originalQuery: string,
    styleGuide?: string
  ): string {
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
    
    this.sessions.set(sessionId, session);
    this.saveToFile(); // Persist to file
    console.log(`Created presentation session: ${sessionId}`);
    
    return sessionId;
  }
  
  /**
   * Get a session by ID
   */
  getSession(sessionId: string): PresentationSession | null {
    const session = this.sessions.get(sessionId);
    if (!session) return null;
    
    // Check if session is expired
    const createdTime = new Date(session.createdAt).getTime();
    if (Date.now() - createdTime > this.SESSION_TTL) {
      this.sessions.delete(sessionId);
      this.saveToFile();
      return null;
    }
    
    return session;
  }
  
  /**
   * Update presentation in a session
   */
  updatePresentation(sessionId: string, presentation: PresentationStructure): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    
    session.presentation = presentation;
    session.updatedAt = new Date().toISOString();
    this.sessions.set(sessionId, session);
    this.saveToFile(); // Persist to file
    
    return true;
  }
  
  /**
   * Add a chat message to the session
   */
  addChatMessage(sessionId: string, role: 'user' | 'assistant', content: string): boolean {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    
    session.chatHistory.push({
      role,
      content,
      timestamp: new Date().toISOString(),
    });
    session.updatedAt = new Date().toISOString();
    this.sessions.set(sessionId, session);
    this.saveToFile(); // Persist to file
    
    return true;
  }
  
  /**
   * Get chat history for a session
   */
  getChatHistory(sessionId: string): Array<{ role: 'user' | 'assistant'; content: string; timestamp: string }> {
    const session = this.sessions.get(sessionId);
    return session?.chatHistory || [];
  }
  
  /**
   * Delete a session
   */
  deleteSession(sessionId: string): boolean {
    const result = this.sessions.delete(sessionId);
    if (result) this.saveToFile(); // Persist to file
    return result;
  }
  
  /**
   * List all active sessions
   */
  listSessions(): string[] {
    return Array.from(this.sessions.keys());
  }
  
  /**
   * Clean up expired sessions
   */
  private cleanupExpiredSessions(): void {
    const now = Date.now();
    let cleaned = false;
    for (const [sessionId, session] of this.sessions.entries()) {
      const createdTime = new Date(session.createdAt).getTime();
      if (now - createdTime > this.SESSION_TTL) {
        this.sessions.delete(sessionId);
        console.log(`Cleaned up expired session: ${sessionId}`);
        cleaned = true;
      }
    }
    if (cleaned) this.saveToFile(); // Persist changes
  }
}

// Export singleton instance
export const presentationStore = new PresentationStore();
