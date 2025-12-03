# Technical Architecture Overview

This document provides an in-depth overview of the RAG (Retrieval-Augmented Generation) pipeline, vector database integration, LangChain framework usage, and all technical features of the application.

## Table of Contents

1. [RAG Pipeline Architecture](#rag-pipeline-architecture)
2. [Vector Database (ChromaDB)](#vector-database-chromadb)
3. [LangChain Integration](#langchain-integration)
4. [Document Processing](#document-processing)
5. [Presentation Generation](#presentation-generation)
6. [Session Management](#session-management)
7. [API Architecture](#api-architecture)

---

## RAG Pipeline Architecture

### Overview

RAG (Retrieval-Augmented Generation) combines the power of retrieval systems with generative AI. Instead of relying solely on the LLM's training data, RAG retrieves relevant context from a knowledge base before generating responses.

```
┌─────────────────────────────────────────────────────────────────┐
│                        RAG Pipeline Flow                         │
└─────────────────────────────────────────────────────────────────┘

  User Query                                           Final Answer
      │                                                     ▲
      ▼                                                     │
┌───────────┐    ┌───────────────┐    ┌─────────────┐    ┌─────────┐
│ Embedding │───▶│ Vector Search │───▶│  Context    │───▶│  LLM    │
│ Generation│    │  (ChromaDB)   │    │ Augmentation│    │ (Ollama)│
└───────────┘    └───────────────┘    └─────────────┘    └─────────┘
      │                │                    │               │
      │           Top-K Similar        Retrieved        Generated
      │            Documents           Context          Response
      ▼                ▼                   ▼               ▼
  [Query Vector]  [Doc Vectors]     [Prompt + Context]  [Answer]
```

### Pipeline Steps

#### 1. Document Ingestion
```typescript
// Flow: Upload → Extract Text → Chunk → Embed → Store
async function ingestFile(content: string, filename: string, fileType: string) {
  // 1. Split into chunks using LangChain's RecursiveCharacterTextSplitter
  const chunks = await textSplitter.splitText(content);
  
  // 2. Generate embeddings using OllamaEmbeddings
  const embeddingVectors = await embeddings.embedDocuments(chunks);
  
  // 3. Store in ChromaDB with metadata
  await collection.add({
    ids: generateIds(chunks),
    embeddings: embeddingVectors,
    documents: chunks,
    metadatas: generateMetadata(filename, fileType),
  });
}
```

#### 2. Query Processing
```typescript
// Flow: Query → Embed → Search → Retrieve → Generate
async function queryWithRAG(query: string, topK: number = 5) {
  // 1. Embed the query
  const queryEmbedding = await embeddings.embedQuery(query);
  
  // 2. Search ChromaDB for similar documents
  const results = await collection.query({
    queryEmbeddings: [queryEmbedding],
    nResults: topK,
  });
  
  // 3. Build context from retrieved documents
  const context = results.documents.join('\n\n---\n\n');
  
  // 4. Generate answer using LangChain chain
  const answer = await ragChain.invoke({ context, question: query });
  
  return { answer, sources: results };
}
```

### Chunking Strategy

We use `RecursiveCharacterTextSplitter` with the following configuration:

| Parameter | Value | Rationale |
|-----------|-------|-----------|
| `chunkSize` | 500 | Optimal for embedding models |
| `chunkOverlap` | 50 | Preserves context between chunks |
| `separators` | `['\n\n', '\n', '. ', ' ', '']` | Respects document structure |

```typescript
const textSplitter = new RecursiveCharacterTextSplitter({
  chunkSize: 500,
  chunkOverlap: 50,
  separators: ['\n\n', '\n', '. ', ' ', ''],
});
```

---

## Vector Database (ChromaDB)

### Architecture

ChromaDB is an open-source embedding database optimized for AI applications. It stores document embeddings and enables fast similarity search.

```
┌─────────────────────────────────────────────────────────────┐
│                     ChromaDB Architecture                   │
├─────────────────────────────────────────────────────────────┤
│                                                             │
│  ┌─────────────────┐    ┌─────────────────────────────┐     │
│  │   Collection:   │    │   Collection:               │     │
│  │  rag_documents  │    │  presentation_sessions      │     │
│  ├─────────────────┤    ├─────────────────────────────┤     │
│  │ • IDs           │    │ • Session IDs               │     │
│  │ • Embeddings    │    │ • Session Data (JSON)       │     │
│  │ • Documents     │    │ • Metadata (timestamps)     │     │
│  │ • Metadata      │    │                             │     │
│  └─────────────────┘    └─────────────────────────────┘     │
│                                                             │
│  ┌─────────────────────────────────────────────────────┐    │
│  │              HNSW Index (Similarity Search)         │    │
│  │  - Approximate Nearest Neighbors                    │    │
│  │  - Cosine/Euclidean Distance                        │    │
│  └─────────────────────────────────────────────────────┘    │
│                                                             │
└─────────────────────────────────────────────────────────────┘
```

### Collections

#### 1. `rag_documents` - Knowledge Base
Stores document chunks and their embeddings.

```typescript
// Document structure
{
  id: "doc_1234567890_0",
  embedding: [0.123, -0.456, ...],  // 768-dimensional vector
  document: "Chunk of text content...",
  metadata: {
    filename: "report.pdf",
    fileType: "application/pdf",
    uploadedAt: "2024-01-15T10:30:00Z"
  }
}
```

#### 2. `presentation_sessions` - Session Storage
Stores presentation sessions for persistence.

```typescript
// Session structure (stored as JSON in document field)
{
  id: "pres_1234567890_abc123",
  document: JSON.stringify({
    presentation: { title, slides: [...] },
    chatHistory: [{ role, content, timestamp }],
    originalQuery: "Create a presentation about...",
    styleGuide: "Use blue colors...",
    createdAt: "2024-01-15T10:30:00Z",
    updatedAt: "2024-01-15T11:00:00Z"
  }),
  metadata: {
    type: "session",
    createdAt: "2024-01-15T10:30:00Z"
  }
}
```

### Similarity Search

ChromaDB uses HNSW (Hierarchical Navigable Small World) algorithm for approximate nearest neighbor search:

```typescript
// Query execution
const results = await collection.query({
  queryEmbeddings: [queryVector],  // Query embedding
  nResults: 5,                     // Top-K results
  // Optional filters:
  // where: { filename: "specific.pdf" },
  // whereDocument: { $contains: "keyword" }
});

// Results structure
{
  ids: [["doc_1", "doc_2", ...]],
  documents: [["chunk1", "chunk2", ...]],
  metadatas: [[{ filename: "..." }, ...]],
  distances: [[0.12, 0.23, ...]]  // Lower = more similar
}
```

### Docker Configuration

```yaml
# docker-compose.yml
services:
  chromadb:
    image: chromadb/chroma:latest
    ports:
      - "8000:8000"
    volumes:
      - chroma-data:/chroma/chroma  # Persistent storage
    environment:
      - ALLOW_RESET=true
      - ANONYMIZED_TELEMETRY=false

volumes:
  chroma-data:  # Named volume for persistence
```

---

## LangChain Integration

### Overview

LangChain provides abstractions for building LLM-powered applications. This project uses LangChain for:

1. **Embeddings** - `OllamaEmbeddings`
2. **LLM** - `ChatOllama`
3. **Text Splitting** - `RecursiveCharacterTextSplitter`
4. **Chains** - `RunnableSequence`
5. **Prompts** - `ChatPromptTemplate`
6. **Memory** - `InMemoryChatMessageHistory`

### Component Architecture

```
┌────────────────────────────────────────────────────────────────────┐
│                    LangChain Components                            │
├────────────────────────────────────────────────────────────────────┤
│                                                                    │
│  ┌───────────────────┐    ┌───────────────────────────────────┐    │
│  │  OllamaEmbeddings │    │  ChatOllama                       │    │
│  │  ─────────────────│    │  ──────────────────────────────── │    │
│  │  Model: nomic-    │    │  Model: llama3.1:8b-instruct-q8_0 │    │
│  │  embed-text       │    │  Temperature: 0.7                 │    │
│  │  Dim: 768         │    │  Streaming: supported             │    │
│  └───────────────────┘    └───────────────────────────────────┘    │
│                                                                    │
│  ┌──────────────────┐    ┌──────────────────────────────────┐      │
│  │ TextSplitter     │    │  ChatPromptTemplate              │      │
│  │ ─────────────────│    │  ─────────────────────────────── │      │
│  │ Recursive        │    │  SystemMessage + HumanMessage    │      │
│  │ chunkSize: 500   │    │  Variable interpolation          │      │
│  │ overlap: 50      │    │  Role-based formatting           │      │
│  └──────────────────┘    └──────────────────────────────────┘      │
│                                                                    │
│  ┌──────────────────────────────────────────────────────────┐      │
│  │  RunnableSequence (Chain)                                │      │
│  │  ─────────────────────────────────────────────────────── │      │
│  │  Prompt → LLM → OutputParser                             │      │    
│  │  Composable, type-safe, async                            │      │
│  └──────────────────────────────────────────────────────────┘      │
│                                                                    │
└────────────────────────────────────────────────────────────────────┘
```

### Embedding Generation

```typescript
import { OllamaEmbeddings } from '@langchain/community/embeddings/ollama';

const embeddings = new OllamaEmbeddings({
  baseUrl: 'http://localhost:11434',
  model: 'nomic-embed-text',
});

// Generate embeddings
const docEmbeddings = await embeddings.embedDocuments(['text1', 'text2']);
const queryEmbedding = await embeddings.embedQuery('search query');
```

### LLM Chains

```typescript
import { ChatOllama } from '@langchain/community/chat_models/ollama';
import { ChatPromptTemplate } from '@langchain/core/prompts';
import { RunnableSequence } from '@langchain/core/runnables';
import { StringOutputParser } from '@langchain/core/output_parsers';

// Define prompt
const prompt = ChatPromptTemplate.fromMessages([
  ['system', 'You are a helpful assistant. Use the context to answer.'],
  ['human', 'Context: {context}\n\nQuestion: {question}'],
]);

// Create chain
const chain = RunnableSequence.from([
  prompt,
  new ChatOllama({ model: 'qwen2.5-coder:7b' }),
  new StringOutputParser(),
]);

// Execute
const answer = await chain.invoke({
  context: 'Retrieved document content...',
  question: 'What is the main topic?',
});
```

### Memory Management

```typescript
import { InMemoryChatMessageHistory } from '@langchain/core/chat_history';
import { HumanMessage, AIMessage } from '@langchain/core/messages';

// Create memory for a session
const memory = new InMemoryChatMessageHistory();

// Add messages
await memory.addMessage(new HumanMessage('User input'));
await memory.addMessage(new AIMessage('Assistant response'));

// Retrieve history
const messages = await memory.getMessages();
```

---

## Document Processing

### Supported Formats

| Format | MIME Type | Extraction Method |
|--------|-----------|-------------------|
| PDF | `application/pdf` | `pdf-parse` library |
| DOCX | `application/vnd.openxmlformats-officedocument.wordprocessingml.document` | `mammoth` library |
| TXT | `text/plain` | Direct text reading |

### Processing Pipeline

```
┌──────────┐    ┌──────────┐    ┌──────────┐    ┌──────────┐
│  Upload  │───▶│  Extract │───▶│  Clean   │───▶│  Chunk   │
│  File    │    │  Text    │    │  Text    │    │  Text    │
└──────────┘    └──────────┘    └──────────┘    └──────────┘
                                                     │
                                                     ▼
┌──────────┐    ┌──────────┐    ┌──────────────────────────┐
│  Store   │◀───│  Embed   │◀───│  Generate Metadata       │
│ ChromaDB │    │  Chunks  │    │  (filename, type, date)  │
└──────────┘    └──────────┘    └──────────────────────────┘
```

### Text Extraction

```typescript
export async function extractTextFromFile(
  buffer: Buffer,
  fileType: string
): Promise<string> {
  // PDF extraction
  if (fileType.includes('pdf')) {
    const pdfData = await pdfParse(buffer);
    return pdfData.text;
  }
  
  // DOCX extraction
  if (fileType.includes('wordprocessingml') || fileType.includes('docx')) {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }
  
  // Plain text
  return buffer.toString('utf-8');
}
```

### Text Cleaning

```typescript
export function cleanText(text: string): string {
  return text
    .replace(/\s+/g, ' ')           // Normalize whitespace
    .replace(/[^\x20-\x7E\n]/g, '') // Remove non-printable chars
    .trim();
}
```

---

## Presentation Generation

### Generation Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                 Presentation Generation Pipeline                │
└─────────────────────────────────────────────────────────────────┘

  User Query + Style Guide
         │
         ▼
  ┌──────────────┐
  │ RAG Retrieval │ ──── Fetch relevant docs from ChromaDB
  └──────────────┘
         │
         ▼
  ┌──────────────┐
  │ LLM Generate │ ──── Generate structured JSON presentation
  └──────────────┘
         │
         ▼
  ┌──────────────┐
  │ Parse JSON   │ ──── Extract slides, bullets, content
  └──────────────┘
         │
         ├─────────────────┐
         ▼                 ▼
  ┌──────────────┐  ┌──────────────┐
  │  PDF Render  │  │  PPT Render  │
  │  (jsPDF)     │  │  (pptxgenjs) │
  └──────────────┘  └──────────────┘
         │                 │
         ▼                 ▼
    [PDF File]        [PPTX File]
```

### Structured Output Format

The LLM generates presentations in a structured JSON format:

```typescript
interface PresentationStructure {
  title: string;
  subtitle?: string;
  slides: SlideContent[];
}

interface SlideContent {
  type: 'title' | 'section' | 'bullet' | 'text' | 'conclusion';
  title: string;
  subtitle?: string;
  content?: string;
  bullets?: BulletItem[];
}

interface BulletItem {
  point: string;      // Main bullet point (max 15 words)
  description: string; // Supporting detail (1-2 sentences)
}
```

### Style Guide Integration

Style guides can include:
- **Color themes** (extracted via regex: `#[0-9A-Fa-f]{6}`)
- **Font preferences**
- **Layout guidelines**
- **Branding requirements**

```typescript
// Color extraction from style guide
function extractThemeColors(styleGuide: string) {
  const hexColors = styleGuide.match(/#[0-9A-Fa-f]{6}/g) || [];
  const colorNames = {
    'blue': '#1e40af', 'navy': '#1e3a5f',
    'red': '#dc2626', 'green': '#16a34a',
    // ... more colors
  };
  // Return primary, secondary, accent colors
}
```

### PDF Generation (jsPDF)

```typescript
const doc = new jsPDF({
  orientation: 'landscape',
  unit: 'mm',
  format: 'a4'  // 297mm x 210mm
});

// Slide types
switch (slide.type) {
  case 'title':
    // Centered title with large font
    doc.setFontSize(32);
    doc.text(slide.title, pageWidth / 2, pageHeight / 2, { align: 'center' });
    break;
    
  case 'bullet':
    // Title + bullet points with descriptions
    doc.setFontSize(24);
    doc.text(slide.title, margin, yPosition);
    for (const bullet of slide.bullets) {
      doc.text(`• ${bullet.point}`, margin + 5, yPosition);
      doc.text(bullet.description, margin + 10, yPosition + lineHeight);
    }
    break;
}
```

### PowerPoint Generation (pptxgenjs)

```typescript
const pptx = new PptxGenJS();
pptx.layout = 'LAYOUT_WIDE';  // 13.33" x 7.5"

// Add slide with theme colors
const slide = pptx.addSlide();
slide.background = { color: themeColors.primary };

// Add text with formatting
slide.addText(title, {
  x: 0.5, y: 0.5, w: '90%',
  fontSize: 32,
  color: themeColors.text,
  bold: true
});

// Add bullets with descriptions
slide.addText(
  bullets.map(b => ({
    text: b.point,
    options: { bullet: true, fontSize: 18 }
  })),
  { x: 0.5, y: 1.5, w: '90%' }
);
```

---

## Session Management

### Architecture

Sessions enable iterative presentation refinement through chat. They persist across server restarts using ChromaDB.

```
┌─────────────────────────────────────────────────────────────────┐
│                    Session Management Flow                      │
└─────────────────────────────────────────────────────────────────┘

  Generate Presentation
         │
         ▼
  ┌──────────────────┐
  │ Create Session   │ ──── Store in ChromaDB + Memory Cache
  │ (24h TTL)        │
  └──────────────────┘
         │
         ▼
  ┌──────────────────┐
  │ Chat Refinement  │ ◀──── User: "Add more detail to slide 3"
  │                  │
  │ • Load Session   │
  │ • Add to Memory  │
  │ • LLM Refine     │
  │ • Update Session │
  └──────────────────┘
         │
         ▼
  ┌──────────────────┐
  │ Regenerate Doc   │ ──── Download updated PDF/PPT
  └──────────────────┘
```

### LangChain Memory Integration

```typescript
class LangChainSessionStore {
  private memoryCache: Map<string, InMemoryChatMessageHistory>;
  private sessionCache: Map<string, PresentationSession>;
  
  async createSession(presentation, query, styleGuide) {
    const sessionId = generateId();
    
    // Create LangChain memory
    const memory = new InMemoryChatMessageHistory();
    this.memoryCache.set(sessionId, memory);
    
    // Persist to ChromaDB
    await this.persistSession(sessionId, session);
    
    return sessionId;
  }
  
  async addChatMessage(sessionId, role, content) {
    const memory = this.memoryCache.get(sessionId);
    
    // Add to LangChain memory
    if (role === 'user') {
      await memory.addMessage(new HumanMessage(content));
    } else {
      await memory.addMessage(new AIMessage(content));
    }
    
    // Persist updated session
    await this.persistSession(sessionId, session);
  }
}
```

### Session Persistence

Sessions are stored in ChromaDB's `presentation_sessions` collection:

```typescript
// Persist session to ChromaDB
async persistSession(sessionId: string, session: PresentationSession) {
  const collection = await this.getCollection();
  const sessionData = JSON.stringify(session);
  
  await collection.upsert({
    ids: [sessionId],
    documents: [sessionData],
    metadatas: [{
      type: 'session',
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    }],
  });
}

// Load session from ChromaDB
async loadSession(sessionId: string) {
  const collection = await this.getCollection();
  const result = await collection.get({ ids: [sessionId] });
  
  if (result.documents[0]) {
    const session = JSON.parse(result.documents[0]);
    
    // Restore LangChain memory
    const memory = new InMemoryChatMessageHistory();
    for (const msg of session.chatHistory) {
      await memory.addMessage(
        msg.role === 'user' 
          ? new HumanMessage(msg.content)
          : new AIMessage(msg.content)
      );
    }
    
    return session;
  }
}
```

---

## API Architecture

### Request/Response Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                      API Request Flow                           │
└─────────────────────────────────────────────────────────────────┘

  Client Request
       │
       ▼
  ┌──────────────────┐
  │ Next.js API Route│
  │ (app/api/*)      │
  └──────────────────┘
       │
       ├──────────────────────────────────────┐
       ▼                                      ▼
  ┌──────────────────┐              ┌──────────────────┐
  │ LangChain Service│              │ Session Store    │
  │ (langchainService)              │ (langchainSession│
  │                  │              │  Store)          │
  └──────────────────┘              └──────────────────┘
       │                                      │
       ├──────────────────────────────────────┤
       ▼                                      ▼
  ┌──────────────────┐              ┌──────────────────┐
  │ Ollama           │              │ ChromaDB         │
  │ (LLM/Embeddings) │              │ (Vector Store)   │
  └──────────────────┘              └──────────────────┘
```

### Endpoint Details

#### POST `/api/ingest`
Upload and process documents.

```typescript
// Request: multipart/form-data
FormData {
  files: File[]  // Multiple files supported
}

// Response
{
  success: true,
  documentIds: ["doc_123", "doc_456"],
  filesProcessed: 2,
  totalChunks: 45,
  message: "Successfully processed 2 file(s) with 45 chunk(s)"
}
```

#### POST `/api/query`
Query the knowledge base.

```typescript
// Request
{
  query: "What are the main features?",
  topK: 5  // Number of documents to retrieve
}

// Response
{
  answer: "Based on the documents, the main features are...",
  sources: [
    {
      content: "Document chunk text...",
      metadata: { filename: "doc.pdf", ... },
      score: 0.89
    }
  ],
  query: "What are the main features?"
}
```

#### POST `/api/generate-document`
Generate PDF or PowerPoint presentation.

```typescript
// Request: multipart/form-data
FormData {
  query: "Create a presentation about AI",
  format: "pdf" | "ppt",
  topK: 10,
  styleGuideFile?: File  // Optional style guide
}

// Response
// Binary file (application/pdf or application/vnd.openxmlformats...)
// Header: X-Session-Id: pres_1234567890_abc123
```

#### POST `/api/presentation-chat`
Refine presentation via chat.

```typescript
// Request
{
  sessionId: "pres_1234567890_abc123",
  message: "Add more detail to slide 3"
}

// Response
{
  success: true,
  sessionId: "pres_1234567890_abc123",
  presentation: { title: "...", slides: [...] },
  changes: "Added more details to slide 3 about...",
  chatHistory: [...]
}
```

---

## Performance Considerations

### Embedding Optimization
- Batch embedding generation for multiple documents
- Cache frequently accessed embeddings
- Use appropriate chunk sizes (500 tokens optimal)

### Vector Search Optimization
- ChromaDB uses HNSW for fast approximate search
- Tune `topK` based on use case (5-10 typical)
- Consider metadata filtering for large collections

### LLM Response Optimization
- Use structured prompts for consistent JSON output
- Implement retry logic for parsing failures
- Cache common query patterns

---

## Security Considerations

1. **Input Validation** - Sanitize file uploads and user queries
2. **Rate Limiting** - Implement for production deployments
3. **Data Isolation** - Separate collections per tenant if needed
4. **Environment Variables** - Never commit secrets to version control

---

## Future Enhancements

- [ ] Streaming responses for real-time generation
- [ ] Multi-modal support (images in documents)
- [ ] Fine-tuned embedding models
- [ ] Distributed vector search
- [ ] User authentication and access control
- [ ] Analytics and usage tracking
