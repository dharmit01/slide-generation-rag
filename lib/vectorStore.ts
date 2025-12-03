import { ChromaClient, Collection } from 'chromadb';

const CHROMA_URL = process.env.CHROMA_URL || 'http://localhost:8000';
const COLLECTION_NAME = process.env.CHROMA_COLLECTION_NAME || 'rag_documents';

export class VectorStore {
  private client: ChromaClient;
  private collectionName: string;
  private collectionCache: Collection | null = null;

  constructor() {
    this.client = new ChromaClient({ path: CHROMA_URL });
    this.collectionName = COLLECTION_NAME;
  }

  /**
   * Get or create collection
   */
  private async ensureCollection(): Promise<Collection> {
    if (this.collectionCache) {
      return this.collectionCache;
    }

    try {
      this.collectionCache = await this.client.getOrCreateCollection({
        name: this.collectionName,
        metadata: { 'hnsw:space': 'cosine' },
      });
      return this.collectionCache;
    } catch (error: any) {
      console.error('Error ensuring collection:', error.message);
      throw new Error(`Failed to ensure collection: ${error.message}`);
    }
  }

  /**
   * Add documents to the vector store
   */
  async addDocuments(
    ids: string[],
    embeddings: number[][],
    documents: string[],
    metadatas: any[]
  ): Promise<void> {
    try {
      const collection = await this.ensureCollection();
      
      await collection.add({
        ids,
        embeddings,
        documents,
        metadatas,
      });
    } catch (error: any) {
      console.error('Error adding documents:', error.message);
      throw new Error(`Failed to add documents: ${error.message}`);
    }
  }

  /**
   * Query the vector store
   */
  async query(
    queryEmbedding: number[],
    topK: number = 5
  ): Promise<{
    ids: string[][];
    distances: number[][];
    documents: (string | null)[][];
    metadatas: any[][];
  }> {
    try {
      const collection = await this.ensureCollection();
      
      const results = await collection.query({
        queryEmbeddings: [queryEmbedding],
        nResults: topK,
      });

      return {
        ids: results.ids || [[]],
        distances: (results.distances || [[]]).map(arr => arr.map(d => d ?? 0)),
        documents: results.documents || [[]],
        metadatas: results.metadatas || [[]],
      };
    } catch (error: any) {
      console.error('Error querying vector store:', error.message);
      throw new Error(`Failed to query vector store: ${error.message}`);
    }
  }

  /**
   * Delete documents by ID
   */
  async deleteDocuments(ids: string[]): Promise<void> {
    try {
      const collection = await this.ensureCollection();
      await collection.delete({ ids });
    } catch (error: any) {
      console.error('Error deleting documents:', error.message);
      throw new Error(`Failed to delete documents: ${error.message}`);
    }
  }

  /**
   * Get collection count
   */
  async count(): Promise<number> {
    try {
      const collection = await this.ensureCollection();
      return await collection.count();
    } catch (error: any) {
      // Collection might not exist yet, return 0
      return 0;
    }
  }

  /**
   * Health check
   */
  async healthCheck(): Promise<boolean> {
    try {
      await this.client.heartbeat();
      return true;
    } catch (error) {
      return false;
    }
  }
}

export const vectorStore = new VectorStore();
