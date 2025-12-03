export interface Document {
  id: string;
  content: string;
  metadata: {
    filename: string;
    uploadedAt: string;
    fileType: string;
    chunkIndex?: number;
  };
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  sources?: string[];
}

export interface QueryRequest {
  query: string;
  topK?: number;
}

export interface QueryResponse {
  answer: string;
  sources: Array<{
    content: string;
    metadata: any;
    score: number;
  }>;
}

export interface UploadResponse {
  success: boolean;
  documentId: string;
  chunks: number;
  message: string;
  documentIds?: string[];
  totalChunks?: number;
  filesProcessed?: number;
}

export interface GenerateDocumentRequest {
  query: string;
  format: 'pdf' | 'ppt';
  topK?: number;
  styleGuide?: string;
}

export interface GenerateDocumentResponse {
  success: boolean;
  fileUrl: string;
  format: string;
  message: string;
}

export interface SlideContent {
  type: 'title' | 'bullet' | 'text' | 'section' | 'conclusion';
  title: string;
  subtitle?: string;
  content?: string[] | string;
  bullets?: Array<string | { point: string; description?: string }>;
  notes?: string;
}

export interface PresentationStructure {
  title: string;
  subtitle?: string;
  slides: SlideContent[];
}

export interface PresentationSession {
  id: string;
  presentation: PresentationStructure;
  chatHistory: Array<{
    role: 'user' | 'assistant';
    content: string;
    timestamp: string;
  }>;
  originalQuery: string;
  styleGuide?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmbeddingRequest {
  text: string;
  model?: string;
}

export interface EmbeddingResponse {
  embedding: number[];
}
