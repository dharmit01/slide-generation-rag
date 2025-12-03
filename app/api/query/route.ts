import { queryWithRAG } from '@/lib/langchainService';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { query, topK = 5 } = body;
    
    if (!query) {
      return NextResponse.json(
        { error: 'No query provided' },
        { status: 400 }
      );
    }

    console.log(`Processing query: ${query}`);
    
    // Use LangChain for RAG query
    const result = await queryWithRAG(query, topK);
    
    return NextResponse.json({
      answer: result.answer,
      sources: result.sources,
      query,
    });
    
  } catch (error: any) {
    console.error('Error processing query:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to process query' },
      { status: 500 }
    );
  }
}
