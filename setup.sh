#!/bin/bash

# Setup script for RAG Pipeline Assignment

echo "🚀 Setting up RAG Pipeline..."
echo ""

# Check if Ollama is installed
echo "📦 Checking Ollama installation..."
if ! command -v ollama &> /dev/null; then
    echo "❌ Ollama is not installed. Please install it from: https://ollama.ai"
    exit 1
fi
echo "✅ Ollama is installed"

# Check if Ollama is running
echo ""
echo "🔍 Checking if Ollama is running..."
if ! curl -s http://localhost:11434/api/tags > /dev/null; then
    echo "⚠️  Ollama is not running. Starting Ollama..."
    ollama serve &
    sleep 3
fi
echo "✅ Ollama is running"

# Check and pull required models
echo ""
echo "📥 Checking required Ollama models..."

if ! ollama list | grep -q "qwen2.5-coder:7b"; then
    echo "⚠️  qwen2.5-coder:7b not found. Pulling model..."
    ollama pull qwen2.5-coder:7b
else
    echo "✅ qwen2.5-coder:7b is available"
fi

if ! ollama list | grep -q "nomic-embed-text"; then
    echo "⚠️  nomic-embed-text not found. Pulling model..."
    ollama pull nomic-embed-text
else
    echo "✅ nomic-embed-text is available"
fi

# Check if Docker is installed
echo ""
echo "🐳 Checking Docker installation..."
if ! command -v docker &> /dev/null; then
    echo "❌ Docker is not installed. Please install it from: https://docker.com"
    exit 1
fi
echo "✅ Docker is installed"

# Start ChromaDB
echo ""
echo "🗄️  Starting ChromaDB..."
docker-compose up -d chromadb

# Wait for ChromaDB to be ready
echo "⏳ Waiting for ChromaDB to be ready..."
sleep 5

# Check if ChromaDB is running
if curl -s http://localhost:8000/api/v1/heartbeat > /dev/null; then
    echo "✅ ChromaDB is running"
else
    echo "⚠️  ChromaDB may not be ready yet. Please check: docker-compose logs chromadb"
fi

# Check if node_modules exists
echo ""
echo "📦 Checking Node.js dependencies..."
if [ ! -d "node_modules" ]; then
    echo "⚠️  Installing dependencies..."
    npm install
else
    echo "✅ Dependencies are installed"
fi

echo ""
echo "✅ Setup complete!"
echo ""
echo "🎉 You can now start the development server:"
echo "   npm run dev"
echo ""
echo "📖 Then open http://localhost:3000 in your browser"
echo ""
