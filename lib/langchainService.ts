import { ChatOllama } from '@langchain/community/chat_models/ollama';
import { OllamaEmbeddings } from '@langchain/community/embeddings/ollama';
import { StringOutputParser } from '@langchain/core/output_parsers';
import { ChatPromptTemplate, HumanMessagePromptTemplate, SystemMessagePromptTemplate } from '@langchain/core/prompts';
import { RunnableSequence } from '@langchain/core/runnables';
import { RecursiveCharacterTextSplitter } from '@langchain/textsplitters';
import { ChromaClient } from 'chromadb';

// Initialize embeddings
const embeddings = new OllamaEmbeddings({
  baseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
  model: process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text',
});

// Initialize LLM
const llm = new ChatOllama({
  baseUrl: process.env.OLLAMA_BASE_URL || 'http://localhost:11434',
  model: process.env.OLLAMA_GENERATION_MODEL || 'qwen2.5-coder:7b',
  temperature: 0.7,
});

// Text splitter for chunking documents
const textSplitter = new RecursiveCharacterTextSplitter({
  chunkSize: 500,
  chunkOverlap: 50,
  separators: ['\n\n', '\n', '. ', ' ', ''],
});

// ChromaDB collection name
const COLLECTION_NAME = process.env.CHROMA_COLLECTION_NAME || 'rag_documents';
const CHROMA_URL = process.env.CHROMA_URL || 'http://localhost:8000';

// ChromaDB client
const chromaClient = new ChromaClient({ path: CHROMA_URL });

/**
 * Get or create ChromaDB collection
 */
async function getCollection() {
  // Remove the collection cache to always get fresh data
  return chromaClient.getOrCreateCollection({ name: COLLECTION_NAME });
}

/**
 * Get vector store info for querying (exported for use in other routes)
 */
export async function getVectorStore() {
  const collection = await getCollection();
  return {
    async similaritySearchWithScore(query: string, k: number): Promise<Array<[{ pageContent: string; metadata: any }, number]>> {
      const queryEmbedding = await embeddings.embedQuery(query);
      const results = await collection.query({
        queryEmbeddings: [queryEmbedding],
        nResults: k,
      });
      
      const docs = results.documents?.[0] || [];
      const metadatas = results.metadatas?.[0] || [];
      const distances = results.distances?.[0] || [];
      
      return docs.map((doc, idx) => [
        { pageContent: doc || '', metadata: metadatas[idx] || {} },
        distances[idx] || 0,
      ] as [{ pageContent: string; metadata: any }, number]);
    },
  };
}

/**
 * Add documents to the vector store using ChromaDB directly with LangChain embeddings
 */
export async function addDocuments(
  texts: string[],
  metadatas: Record<string, any>[]
): Promise<string[]> {
  const collection = await getCollection();
  
  // Split texts into chunks
  const allChunks: string[] = [];
  const allMetadatas: Record<string, any>[] = [];
  
  for (let i = 0; i < texts.length; i++) {
    const chunks = await textSplitter.splitText(texts[i]);
    for (const chunk of chunks) {
      allChunks.push(chunk);
      allMetadatas.push(metadatas[i] || {});
    }
  }
  
  // Generate embeddings using LangChain's OllamaEmbeddings
  const embeddingVectors = await embeddings.embedDocuments(allChunks);
  
  // Generate IDs
  const ids = allChunks.map((_, idx) => `doc_${Date.now()}_${idx}`);
  
  // Add to ChromaDB
  await collection.add({
    ids,
    embeddings: embeddingVectors,
    documents: allChunks,
    metadatas: allMetadatas,
  });
  
  console.log(`Added ${ids.length} chunks to vector store`);
  return ids;
}

/**
 * Ingest a file into the vector store
 */
export async function ingestFile(
  content: string,
  filename: string,
  fileType: string
): Promise<{ chunks: number; ids: string[] }> {
  const metadata = {
    filename,
    fileType,
    uploadedAt: new Date().toISOString(),
  };
  
  const ids = await addDocuments([content], [metadata]);
  
  return { chunks: ids.length, ids };
}

/**
 * Query the vector store and generate an answer using RAG
 */
export async function queryWithRAG(
  query: string,
  topK: number = 5
): Promise<{
  answer: string;
  sources: Array<{ content: string; metadata: any; score: number }>;
}> {
  try {
    const collection = await getCollection();
    
    // Generate embedding for query using LangChain's embeddings
    const queryEmbedding = await embeddings.embedQuery(query);
    
    // Query ChromaDB directly
    const results = await collection.query({
      queryEmbeddings: [queryEmbedding],
      nResults: topK,
    });
    
    const docs = results.documents?.[0] || [];
    const metadatas = results.metadatas?.[0] || [];
    const distances = results.distances?.[0] || [];
    
    if (docs.length === 0) {
      return {
        answer: 'No relevant documents found in the knowledge base.',
        sources: [],
      };
    }
    
    // Format context from retrieved documents
    const context = docs
      .filter((doc): doc is string => doc !== null)
      .join('\n\n---\n\n');
    
    // Create RAG chain using LangChain
    const ragPrompt = ChatPromptTemplate.fromMessages([
      SystemMessagePromptTemplate.fromTemplate(
        `You are a helpful assistant that answers questions based on the provided context.
        Use only the information from the context to answer. If you cannot find the answer in the context,
        say so clearly. Do not make up information.`
      ),
      HumanMessagePromptTemplate.fromTemplate(
        `Context:
{context}

Question: {question}

Answer:`
      ),
    ]);
    
    const chain = RunnableSequence.from([
      ragPrompt,
      llm,
      new StringOutputParser(),
    ]);
    
    const answer = await chain.invoke({
      context,
      question: query,
    });
    
    return {
      answer,
      sources: docs.map((doc, idx) => ({
        content: doc || '',
        metadata: metadatas[idx] || {},
        score: 1 - (distances[idx] || 0),
      })),
    };
  } catch (error: any) {
    console.error('RAG query error:', error);
    // If vector store is empty or error, return helpful message
    if (error.message?.includes('no documents') || error.message?.includes('empty')) {
      return {
        answer: 'No documents found in the knowledge base. Please upload some documents first.',
        sources: [],
      };
    }
    throw error;
  }
}

/**
 * Generate structured presentation content
 */
export async function generatePresentation(
  query: string,
  context: string,
  styleGuide: string = ''
): Promise<any> {
  const styleInstructions = styleGuide
    ? `\n\nSTYLE GUIDE - Follow these guidelines strictly:\n${styleGuide}\n`
    : '';

  const presentationPrompt = ChatPromptTemplate.fromMessages([
    SystemMessagePromptTemplate.fromTemplate(
      `You are a professional presentation writer. Create structured presentations with at least 5 slides.
      ${styleInstructions}
      
      CRITICAL INSTRUCTIONS:
      1. Respond ONLY with valid JSON - no additional text
      2. Do NOT mention source filenames or where data came from
      3. Use ONLY the provided context
      4. Create at least 5 slides
      5. For bullet slides: Each bullet MUST have both "point" (max 15 words) and "description" (1-2 sentences)
      6. Keep text blocks under 100 words each`
    ),
    HumanMessagePromptTemplate.fromTemplate(
      `Based on the following information, create a presentation about: "{query}"

Context:
{context}

Respond with ONLY this JSON structure:
{{
  "title": "Main Presentation Title",
  "subtitle": "Brief subtitle",
  "slides": [
    {{ "type": "title", "title": "Title", "subtitle": "Subtitle" }},
    {{ "type": "section", "title": "Section", "content": "Description" }},
    {{ "type": "bullet", "title": "Title", "bullets": [{{ "point": "Point", "description": "Details" }}] }},
    {{ "type": "text", "title": "Title", "content": "Paragraph" }},
    {{ "type": "conclusion", "title": "Conclusion", "bullets": [{{ "point": "Takeaway", "description": "Why it matters" }}] }}
  ]
}}`
    ),
  ]);

  const chain = RunnableSequence.from([
    presentationPrompt,
    llm,
    new StringOutputParser(),
  ]);

  const response = await chain.invoke({
    query,
    context,
  });

  // Extract JSON from response
  const jsonMatch = response.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('LLM did not return valid JSON');
  }

  return JSON.parse(jsonMatch[0]);
}

/**
 * Refine presentation based on user feedback
 */
export async function refinePresentation(
  currentPresentation: any,
  chatHistory: Array<{ role: string; content: string }>,
  userMessage: string,
  styleGuide: string = ''
): Promise<{ presentation: any; changes: string }> {
  const styleInstructions = styleGuide
    ? `\n\nSTYLE GUIDE:\n${styleGuide}\n`
    : '';

  const chatContext = chatHistory
    .map(msg => `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}`)
    .join('\n');

  const refinePrompt = ChatPromptTemplate.fromMessages([
    SystemMessagePromptTemplate.fromTemplate(
      `You are a professional presentation editor. Refine presentations based on user feedback.
      ${styleInstructions}
      
      INSTRUCTIONS:
      1. Make targeted changes based on user feedback
      2. Preserve overall structure unless asked to change it
      3. Keep the same JSON format
      4. Maintain minimum 5 slides`
    ),
    HumanMessagePromptTemplate.fromTemplate(
      `CURRENT PRESENTATION:
{currentPresentation}

CONVERSATION HISTORY:
{chatContext}

USER'S REQUEST:
{userMessage}

Respond with ONLY JSON:
{{
  "presentation": {{ ... updated presentation ... }},
  "changes": "Brief description of what was changed"
}}`
    ),
  ]);

  const chain = RunnableSequence.from([
    refinePrompt,
    llm,
    new StringOutputParser(),
  ]);

  const response = await chain.invoke({
    currentPresentation: JSON.stringify(currentPresentation, null, 2),
    chatContext,
    userMessage,
  });

  const jsonMatch = response.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    throw new Error('LLM did not return valid JSON');
  }

  return JSON.parse(jsonMatch[0]);
}

/**
 * Get document count from vector store
 */
export async function getDocumentCount(): Promise<number> {
  try {
    const collection = await getCollection();
    return await collection.count();
  } catch {
    return 0;
  }
}

/**
 * Health check for LangChain services
 */
export async function healthCheck(): Promise<{
  ollama: { status: string; model: string };
  chromadb: { status: string; documentCount: number };
}> {
  let ollamaStatus = { status: 'error', model: '' };
  let chromaStatus = { status: 'error', documentCount: 0 };

  // Check Ollama
  try {
    const testEmbedding = await embeddings.embedQuery('test');
    if (testEmbedding.length > 0) {
      ollamaStatus = {
        status: 'connected',
        model: process.env.OLLAMA_GENERATION_MODEL || 'qwen2.5-coder:7b',
      };
    }
  } catch (error) {
    console.error('Ollama health check failed:', error);
  }

  // Check ChromaDB
  try {
    const collection = await getCollection();
    const count = await collection.count();
    chromaStatus = { status: 'connected', documentCount: count };
  } catch (error) {
    console.error('ChromaDB health check failed:', error);
  }

  return { ollama: ollamaStatus, chromadb: chromaStatus };
}

export { embeddings, llm, textSplitter };
