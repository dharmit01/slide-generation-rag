'use client';

import { AlertCircle, CheckCircle2, FileDown, FileText, Loader2, MessageSquare, RefreshCw, Send, Upload, X } from 'lucide-react';
import { ChangeEvent, FormEvent, useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  sources?: Array<{
    content: string;
    metadata: any;
    score: number;
  }>;
}

interface PresentationChatMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

interface HealthStatus {
  status: string;
  services: {
    ollama: { status: string; models: string[] };
    chromadb: { status: string; documentCount: number };
  };
}

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string>('');
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [generateFormat, setGenerateFormat] = useState<'pdf' | 'ppt'>('pdf');
  const [generateQuery, setGenerateQuery] = useState('');
  const [styleGuideFile, setStyleGuideFile] = useState<File | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  
  // Presentation chat state
  const [presentationSessionId, setPresentationSessionId] = useState<string | null>(null);
  const [showPresentationChat, setShowPresentationChat] = useState(false);
  const [presentationChatMessages, setPresentationChatMessages] = useState<PresentationChatMessage[]>([]);
  const [presentationChatInput, setPresentationChatInput] = useState('');
  const [isRefining, setIsRefining] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const styleGuideInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const presentationChatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    checkHealth();
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };
  
  const scrollPresentationChatToBottom = () => {
    presentationChatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const checkHealth = async () => {
    try {
      const response = await fetch('/api/health');
      const data = await response.json();
      setHealth(data);
    } catch (error) {
      console.error('Health check failed:', error);
    }
  };

  const handleFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setIsUploading(true);
    setUploadStatus(`Uploading and processing ${files.length} document(s)...`);

    try {
      const formData = new FormData();
      // Append all files with the same key 'files'
      Array.from(files).forEach((file) => {
        formData.append('files', file);
      });

      const response = await fetch('/api/ingest', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Upload failed');
      }

      const result = await response.json();
      setUploadStatus(`✓ ${result.message}`);
      
      // Refresh health status
      await checkHealth();
      
      setTimeout(() => setUploadStatus(''), 5000);
    } catch (error: any) {
      setUploadStatus(`✗ Error: ${error.message}`);
      setTimeout(() => setUploadStatus(''), 5000);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage: ChatMessage = {
      role: 'user',
      content: input,
    };

    setMessages((prev) => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      const response = await fetch('/api/query', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ query: input, topK: 5 }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Query failed');
      }

      const result = await response.json();

      const assistantMessage: ChatMessage = {
        role: 'assistant',
        content: result.answer,
        sources: result.sources,
      };

      setMessages((prev) => [...prev, assistantMessage]);
    } catch (error: any) {
      const errorMessage: ChatMessage = {
        role: 'assistant',
        content: `Error: ${error.message}`,
      };
      setMessages((prev) => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleGenerateDocument = async () => {
    if (!generateQuery.trim() || isGenerating) return;

    setIsGenerating(true);

    try {
      const formData = new FormData();
      formData.append('query', generateQuery);
      formData.append('format', generateFormat);
      formData.append('topK', '10');
      
      if (styleGuideFile) {
        formData.append('styleGuideFile', styleGuideFile);
      }

      const response = await fetch('/api/generate-document', {
        method: 'POST',
        body: formData,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Document generation failed');
      }

      // Get session ID from response header
      const sessionId = response.headers.get('X-Session-Id');
      if (sessionId) {
        setPresentationSessionId(sessionId);
        setPresentationChatMessages([{
          role: 'assistant',
          content: `Presentation generated successfully! You can now refine it by chatting with me. Try asking things like:\n- "Add more detail to slide 3"\n- "Make the conclusion more impactful"\n- "Add a slide about benefits"\n- "Change the title to something more catchy"`,
          timestamp: new Date().toISOString(),
        }]);
      }

      // Download the file
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `document-${Date.now()}.${generateFormat === 'pdf' ? 'pdf' : 'pptx'}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);

      setShowGenerateModal(false);
      setGenerateQuery('');
      setGenerateFormat('pdf');
      setStyleGuideFile(null);
      if (styleGuideInputRef.current) {
        styleGuideInputRef.current.value = '';
      }
      
      // Show presentation chat panel if session was created
      if (sessionId) {
        setShowPresentationChat(true);
      }
    } catch (error: any) {
      alert(`Error: ${error.message}`);
    } finally {
      setIsGenerating(false);
    }
  };
  
  // Handle presentation chat refinement
  const handlePresentationChat = async (e: FormEvent) => {
    e.preventDefault();
    if (!presentationChatInput.trim() || !presentationSessionId || isRefining) return;
    
    const userMessage = presentationChatInput.trim();
    setPresentationChatInput('');
    setIsRefining(true);
    
    // Add user message immediately
    setPresentationChatMessages(prev => [...prev, {
      role: 'user',
      content: userMessage,
      timestamp: new Date().toISOString(),
    }]);
    
    try {
      const response = await fetch('/api/presentation-chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: presentationSessionId,
          message: userMessage,
        }),
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to refine presentation');
      }
      
      const result = await response.json();
      
      // Add assistant response
      setPresentationChatMessages(prev => [...prev, {
        role: 'assistant',
        content: result.changes || 'Presentation updated!',
        timestamp: new Date().toISOString(),
      }]);
      
      setTimeout(scrollPresentationChatToBottom, 100);
    } catch (error: any) {
      setPresentationChatMessages(prev => [...prev, {
        role: 'assistant',
        content: `Error: ${error.message}`,
        timestamp: new Date().toISOString(),
      }]);
    } finally {
      setIsRefining(false);
    }
  };
  
  // Download refined presentation
  const handleDownloadRefined = async (format: 'pdf' | 'ppt') => {
    if (!presentationSessionId) return;
    
    setIsRefining(true);
    try {
      const response = await fetch('/api/presentation-regenerate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sessionId: presentationSessionId,
          format,
        }),
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to regenerate presentation');
      }
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `presentation-refined-${Date.now()}.${format === 'pdf' ? 'pdf' : 'pptx'}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error: any) {
      alert(`Error: ${error.message}`);
    } finally {
      setIsRefining(false);
    }
  };
  
  // Close presentation chat
  const closePresentationChat = () => {
    setShowPresentationChat(false);
    setPresentationSessionId(null);
    setPresentationChatMessages([]);
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100 dark:from-gray-900 dark:to-gray-800">
      {/* Header */}
      <header className="bg-white dark:bg-gray-800 shadow-sm border-b border-gray-200 dark:border-gray-700">
        <div className="max-w-6xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                RAG Pipeline Assistant
              </h1>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                Upload documents and ask questions
              </p>
            </div>
            
            {/* Status Indicator */}
            {health && (
              <div className="flex items-center gap-4 text-sm">
                <div className="flex items-center gap-2">
                  {health.status === 'healthy' ? (
                    <CheckCircle2 className="w-4 h-4 text-green-500" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-red-500" />
                  )}
                  <span className="text-gray-600 dark:text-gray-300">
                    {health.services.chromadb.documentCount} documents
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 py-6">
        {/* Upload Section */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md p-6 mb-6">
          <div className="flex items-center gap-4">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileUpload}
              accept=".txt,.pdf,.docx"
              className="hidden"
              disabled={isUploading}
              multiple
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
            >
              {isUploading ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Upload className="w-5 h-5" />
              )}
              {isUploading ? 'Uploading...' : 'Upload Documents'}
            </button>
            
            <button
              onClick={() => setShowGenerateModal(true)}
              disabled={!health}
              className="flex items-center gap-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
              title={(health?.services?.chromadb?.documentCount ?? 0) > 0 ? `${health?.services?.chromadb?.documentCount ?? 0} documents available` : 'No documents uploaded yet'}
            >
              <FileDown className="w-5 h-5" />
              Generate Document
            </button>
            
            {uploadStatus && (
              <span className="text-sm text-gray-600 dark:text-gray-300">
                {uploadStatus}
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-2">
            Supported formats: PDF, TXT, DOCX (Multiple files supported)
          </p>
        </div>

        {/* Generate Document Modal */}
        {showGenerateModal && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
            <div className="bg-white dark:bg-gray-800 rounded-lg p-6 w-full max-w-lg">
              <h2 className="text-xl font-bold mb-4 text-gray-900 dark:text-white">
                Generate Document
              </h2>
              
              <div className="space-y-4">
                <div>
                  <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">
                    Topic/Query
                  </label>
                  <textarea
                    value={generateQuery}
                    onChange={(e) => setGenerateQuery(e.target.value)}
                    placeholder="e.g., Summarize all uploaded documents about machine learning"
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white"
                    rows={3}
                  />
                </div>
                
                <div>
                  <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">
                    Style Guide (Optional)
                  </label>
                  <input
                    ref={styleGuideInputRef}
                    type="file"
                    accept=".txt,.pdf,.docx"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setStyleGuideFile(file);
                      }
                    }}
                    className="w-full px-3 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-sm file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 dark:file:bg-gray-600 dark:file:text-gray-200"
                  />
                  {styleGuideFile && (
                    <p className="text-sm text-green-600 dark:text-green-400 mt-2">
                      ✓ {styleGuideFile.name}
                    </p>
                  )}
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    Upload a document with formatting guidelines, tone preferences, and structure requirements
                  </p>
                </div>
                
                <div>
                  <label className="block text-sm font-medium mb-2 text-gray-700 dark:text-gray-300">
                    Format
                  </label>
                  <div className="flex gap-4">
                    <label className="flex items-center">
                      <input
                        type="radio"
                        value="pdf"
                        checked={generateFormat === 'pdf'}
                        onChange={(e) => setGenerateFormat(e.target.value as 'pdf' | 'ppt')}
                        className="mr-2"
                      />
                      <span className="text-gray-700 dark:text-gray-300">PDF (Landscape)</span>
                    </label>
                    <label className="flex items-center">
                      <input
                        type="radio"
                        value="ppt"
                        checked={generateFormat === 'ppt'}
                        onChange={(e) => setGenerateFormat(e.target.value as 'pdf' | 'ppt')}
                        className="mr-2"
                      />
                      <span className="text-gray-700 dark:text-gray-300">PowerPoint</span>
                    </label>
                  </div>
                </div>
              </div>
              
              <div className="flex gap-3 mt-6">
                <button
                  onClick={() => {
                    setShowGenerateModal(false);
                    setGenerateQuery('');
                    setGenerateFormat('pdf');
                    setStyleGuideFile(null);
                    if (styleGuideInputRef.current) {
                      styleGuideInputRef.current.value = '';
                    }
                  }}
                  disabled={isGenerating}
                  className="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700 disabled:opacity-50 text-gray-700 dark:text-gray-300"
                >
                  Cancel
                </button>
                <button
                  onClick={handleGenerateDocument}
                  disabled={isGenerating || !generateQuery.trim()}
                  className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Generating...
                    </>
                  ) : (
                    'Generate'
                  )}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Chat Interface */}
        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-md flex flex-col" style={{ height: 'calc(100vh - 320px)' }}>
          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-6 space-y-4">
            {messages.length === 0 ? (
              <div className="text-center text-gray-500 dark:text-gray-400 mt-8">
                <FileText className="w-16 h-16 mx-auto mb-4 opacity-50" />
                <p className="text-lg">No messages yet</p>
                <p className="text-sm">Upload a document and start asking questions!</p>
              </div>
            ) : (
              messages.map((message, index) => (
                <div
                  key={index}
                  className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-3xl rounded-lg p-4 ${
                      message.role === 'user'
                        ? 'bg-blue-600 text-white'
                        : 'bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-white'
                    }`}
                  >
                    <div className="prose dark:prose-invert max-w-none">
                      {message.role === 'assistant' ? (
                        <ReactMarkdown>{message.content}</ReactMarkdown>
                      ) : (
                        <p>{message.content}</p>
                      )}
                    </div>
                    
                    {message.sources && message.sources.length > 0 && (
                      <div className="mt-4 pt-4 border-t border-gray-300 dark:border-gray-600">
                        <p className="text-xs font-semibold mb-2">Sources:</p>
                        {message.sources.map((source, idx) => (
                          <div key={idx} className="text-xs mb-2 p-2 bg-white dark:bg-gray-800 rounded">
                            <p className="font-semibold">{source.metadata.filename}</p>
                            <p className="text-gray-600 dark:text-gray-400 line-clamp-2">
                              {source.content.substring(0, 150)}...
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))
            )}
            {isLoading && (
              <div className="flex justify-start">
                <div className="bg-gray-100 dark:bg-gray-700 rounded-lg p-4">
                  <Loader2 className="w-5 h-5 animate-spin text-gray-500" />
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input Form */}
          <form onSubmit={handleSubmit} className="border-t border-gray-200 dark:border-gray-700 p-4">
            <div className="flex gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask a question about your documents..."
                className="flex-1 px-4 py-2 border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white"
                disabled={isLoading}
              />
              <button
                type="submit"
                disabled={isLoading || !input.trim()}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed transition-colors"
              >
                <Send className="w-5 h-5" />
              </button>
            </div>
          </form>
        </div>
      </div>
      
      {/* Presentation Refinement Chat Panel */}
      {showPresentationChat && (
        <div className="fixed right-4 bottom-4 w-96 h-[500px] bg-white dark:bg-gray-800 rounded-lg shadow-2xl border border-gray-200 dark:border-gray-700 flex flex-col z-50">
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-gray-200 dark:border-gray-700 bg-blue-600 text-white rounded-t-lg">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-5 h-5" />
              <span className="font-semibold">Refine Presentation</span>
            </div>
            <button
              onClick={closePresentationChat}
              className="p-1 hover:bg-blue-700 rounded"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          
          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {presentationChatMessages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-lg p-3 text-sm ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white'
                      : 'bg-gray-100 dark:bg-gray-700 text-gray-900 dark:text-white'
                  }`}
                >
                  <ReactMarkdown className="prose dark:prose-invert prose-sm max-w-none">
                    {msg.content}
                  </ReactMarkdown>
                </div>
              </div>
            ))}
            {isRefining && (
              <div className="flex justify-start">
                <div className="bg-gray-100 dark:bg-gray-700 rounded-lg p-3">
                  <Loader2 className="w-4 h-4 animate-spin text-gray-500" />
                </div>
              </div>
            )}
            <div ref={presentationChatEndRef} />
          </div>
          
          {/* Download Buttons */}
          <div className="px-4 py-2 border-t border-gray-200 dark:border-gray-700 flex gap-2">
            <button
              onClick={() => handleDownloadRefined('ppt')}
              disabled={isRefining}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-green-600 text-white text-sm rounded-lg hover:bg-green-700 disabled:bg-gray-400 disabled:cursor-not-allowed"
            >
              <RefreshCw className={`w-4 h-4 ${isRefining ? 'animate-spin' : ''}`} />
              Download PPT
            </button>
            <button
              onClick={() => handleDownloadRefined('pdf')}
              disabled={isRefining}
              className="flex-1 flex items-center justify-center gap-2 px-3 py-2 bg-red-600 text-white text-sm rounded-lg hover:bg-red-700 disabled:bg-gray-400 disabled:cursor-not-allowed"
            >
              <RefreshCw className={`w-4 h-4 ${isRefining ? 'animate-spin' : ''}`} />
              Download PDF
            </button>
          </div>
          
          {/* Input */}
          <form onSubmit={handlePresentationChat} className="p-4 border-t border-gray-200 dark:border-gray-700">
            <div className="flex gap-2">
              <input
                type="text"
                value={presentationChatInput}
                onChange={(e) => setPresentationChatInput(e.target.value)}
                placeholder="How would you like to refine the presentation?"
                className="flex-1 px-3 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-700 dark:text-white"
                disabled={isRefining}
              />
              <button
                type="submit"
                disabled={isRefining || !presentationChatInput.trim()}
                className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>
          </form>
        </div>
      )}
      
      {/* Floating button to reopen chat if closed but session exists */}
      {!showPresentationChat && presentationSessionId && (
        <button
          onClick={() => setShowPresentationChat(true)}
          className="fixed right-4 bottom-4 p-4 bg-blue-600 text-white rounded-full shadow-lg hover:bg-blue-700 transition-colors z-50"
        >
          <MessageSquare className="w-6 h-6" />
        </button>
      )}
    </div>
  );
}
