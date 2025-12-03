import { ollamaClient } from '@/lib/ollama';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { text, model } = body;
    
    if (!text) {
      return NextResponse.json(
        { error: 'No text provided' },
        { status: 400 }
      );
    }

    const embedding = await ollamaClient.generateEmbedding(
      text,
      model || process.env.OLLAMA_EMBEDDING_MODEL || 'nomic-embed-text'
    );
    
    return NextResponse.json({
      embedding,
      dimensions: embedding.length,
    });
    
  } catch (error: any) {
    console.error('Error generating embedding:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to generate embedding' },
      { status: 500 }
    );
  }
}
