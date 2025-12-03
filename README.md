# RAG Pipeline Assistant

A full-stack RAG (Retrieval-Augmented Generation) application built with Next.js, LangChain, Ollama, and ChromaDB. Upload documents, ask questions, and generate professional presentations (PDF/PPT) from your knowledge base.

![Next.js](https://img.shields.io/badge/Next.js-14.2-black?logo=next.js)
![LangChain](https://img.shields.io/badge/LangChain-0.3-green?logo=langchain)
![Ollama](https://img.shields.io/badge/Ollama-Local%20LLM-blue)
![ChromaDB](https://img.shields.io/badge/ChromaDB-Vector%20DB-orange)
![TypeScript](https://img.shields.io/badge/TypeScript-5.0-blue?logo=typescript)

## Features

- 📄 **Multi-format Document Ingestion** - Upload PDF, DOCX, and TXT files
- 🔍 **Semantic Search** - Query your documents using natural language
- 🤖 **AI-Powered Answers** - Get contextual answers from your knowledge base
- 📊 **Presentation Generation** - Create PDF and PowerPoint presentations
- 💬 **Chat-based Refinement** - Iteratively improve presentations via chat
- 🎨 **Style Guide Support** - Apply custom branding and formatting
- 💾 **Persistent Storage** - Sessions and knowledge base survive restarts

## Tech Stack

| Component | Technology |
|-----------|------------|
| Frontend | Next.js 14 (App Router), React 18, Tailwind CSS |
| Backend | Next.js API Routes, TypeScript |
| LLM Framework | LangChain |
| Language Model | Ollama (qwen2.5-coder:7b) |
| Embeddings | Ollama (nomic-embed-text) |
| Vector Database | ChromaDB |
| Document Generation | jsPDF, pptxgenjs |
| Containerization | Docker Compose |

## Prerequisites

- **Node.js** 18+ 
- **Docker** and Docker Compose
- **Ollama** installed locally ([Install Ollama](https://ollama.ai))

## Quick Start

### 1. Clone and Install Dependencies

```bash
git clone <repository-url>
cd librechat
npm install
```

### 2. Pull Required Ollama Models

```bash
# Pull the language model
ollama pull qwen2.5-coder:7b

# Pull the embedding model
ollama pull nomic-embed-text
```

### 3. Start ChromaDB

```bash
docker-compose up -d
```

This starts ChromaDB on `http://localhost:8000`.

### 4. Configure Environment

Create a `.env.local` file:

```env
# Ollama Configuration
OLLAMA_BASE_URL=http://localhost:11434
OLLAMA_GENERATION_MODEL=qwen2.5-coder:7b
OLLAMA_EMBEDDING_MODEL=nomic-embed-text

# ChromaDB Configuration
CHROMA_URL=http://localhost:8000
CHROMA_COLLECTION_NAME=rag_documents
```

### 5. Start the Application

```bash
# Development mode
npm run dev

# Production build
npm run build
npm start
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Usage

### Uploading Documents

1. Click the **Upload** button in the header
2. Select one or more files (PDF, DOCX, TXT)
3. Wait for processing confirmation
4. Documents are chunked, embedded, and stored in ChromaDB

### Asking Questions

1. Type your question in the chat input
2. The system retrieves relevant document chunks
3. The LLM generates a contextual answer
4. Source documents are shown below the answer

### Generating Presentations

1. Click **Generate Document**
2. Enter your presentation topic
3. Optionally upload a style guide
4. Choose format (PDF or PPT)
5. Click Generate

### Refining Presentations

After generating a presentation, a chat panel appears:
- Ask to "add more detail to slide 3"
- Request to "make the conclusion more impactful"
- Say "add a slide about benefits"
- Download refined versions anytime

## Project Structure

```
librechat/
├── app/
│   ├── api/
│   │   ├── ingest/           # Document upload & processing
│   │   ├── query/            # RAG query endpoint
│   │   ├── generate-document/# PDF/PPT generation
│   │   ├── presentation-chat/# Chat refinement
│   │   ├── presentation-regenerate/
│   │   ├── health/           # Health check
│   │   └── embed/            # Embedding endpoint
│   ├── page.tsx              # Main UI
│   ├── layout.tsx
│   └── globals.css
├── lib/
│   ├── langchainService.ts   # LangChain integration
│   ├── langchainSessionStore.ts # Session management
│   ├── presentationStore.ts  # File-based session backup
│   ├── ollama.ts             # Ollama client
│   ├── vectorStore.ts        # ChromaDB wrapper
│   ├── utils.ts              # Utilities
│   └── types.ts              # TypeScript types
├── docker-compose.yml        # ChromaDB container
├── package.json
└── README.md
```

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/health` | GET | Service health check |
| `/api/ingest` | POST | Upload and process documents |
| `/api/query` | POST | Query the knowledge base |
| `/api/generate-document` | POST | Generate PDF/PPT |
| `/api/presentation-chat` | POST/GET/DELETE | Manage presentation sessions |
| `/api/presentation-regenerate` | POST | Regenerate from session |
| `/api/embed` | POST | Generate embeddings |

## Docker Compose Services

```yaml
services:
  chromadb:
    image: chromadb/chroma:latest
    ports:
      - "8000:8000"
    volumes:
      - chroma-data:/chroma/chroma
```

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Ollama server URL |
| `OLLAMA_GENERATION_MODEL` | `qwen2.5-coder:7b` | LLM for generation |
| `OLLAMA_EMBEDDING_MODEL` | `nomic-embed-text` | Model for embeddings |
| `CHROMA_URL` | `http://localhost:8000` | ChromaDB server URL |
| `CHROMA_COLLECTION_NAME` | `rag_documents` | Vector collection name |

## Troubleshooting

### Ollama Connection Issues
```bash
# Verify Ollama is running
curl http://localhost:11434/api/tags

# Check if models are available
ollama list
```

### ChromaDB Issues
```bash
# Check container status
docker-compose ps

# View logs
docker-compose logs chromadb

# Restart ChromaDB
docker-compose restart chromadb
```

### Clear Knowledge Base
```bash
# Remove ChromaDB data
docker-compose down -v
docker-compose up -d
```

## Development

```bash
# Run in development mode with hot reload
npm run dev

# Type checking
npm run lint

# Build for production
npm run build
```

## License

MIT License - See [LICENSE](LICENSE) for details.

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Submit a pull request

---

Built with ❤️ using Next.js, LangChain, Ollama, and ChromaDB
