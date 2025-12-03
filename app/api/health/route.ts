import { healthCheck } from '@/lib/langchainService';
import { NextRequest, NextResponse } from 'next/server';

export async function GET(req: NextRequest) {
  try {
    // Use LangChain health check
    const health = await healthCheck();
    
    const ollamaHealthy = health.ollama.status === 'connected';
    const chromaHealthy = health.chromadb.status === 'connected';
    
    const status = ollamaHealthy && chromaHealthy ? 'healthy' : 'unhealthy';
    
    return NextResponse.json({
      status,
      services: {
        ollama: {
          status: health.ollama.status,
          models: [health.ollama.model],
        },
        chromadb: {
          status: health.chromadb.status,
          documentCount: health.chromadb.documentCount,
        },
      },
      timestamp: new Date().toISOString(),
    });
    
  } catch (error: any) {
    console.error('Health check error:', error);
    return NextResponse.json(
      {
        status: 'unhealthy',
        error: error.message,
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
