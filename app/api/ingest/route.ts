import { ingestFile } from '@/lib/langchainService';
import { extractTextFromFile, generateId } from '@/lib/utils';
import { NextRequest, NextResponse } from 'next/server';

// Next.js 14 App Router config
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const files = formData.getAll('files') as File[];
    
    if (!files || files.length === 0) {
      return NextResponse.json(
        { error: 'No files provided' },
        { status: 400 }
      );
    }

    const documentIds: string[] = [];
    let totalChunks = 0;

    // Process each file using LangChain
    for (const file of files) {
      try {
        // Read file content
        const buffer = Buffer.from(await file.arrayBuffer());
        const fileType = file.type || file.name.split('.').pop() || 'txt';
        
        // Extract text from file
        console.log(`Processing file: ${file.name} (${fileType})`);
        const text = await extractTextFromFile(buffer, fileType);
        
        // Use LangChain to ingest (handles chunking and embedding)
        const result = await ingestFile(text, file.name, fileType);
        
        documentIds.push(generateId());
        totalChunks += result.chunks;
        
        console.log(`Ingested ${file.name}: ${result.chunks} chunks`);
      } catch (fileError: any) {
        console.error(`Error processing file ${file.name}:`, fileError.message);
        // Continue with other files
      }
    }
    
    if (documentIds.length === 0) {
      return NextResponse.json(
        { error: 'Failed to process any files' },
        { status: 500 }
      );
    }
    
    console.log(`Successfully ingested ${files.length} files with ${totalChunks} total chunks`);
    
    return NextResponse.json({
      success: true,
      documentIds,
      filesProcessed: files.length,
      totalChunks,
      message: `Successfully processed ${files.length} file(s) with ${totalChunks} chunk(s)`,
    });
    
  } catch (error: any) {
    console.error('Error ingesting documents:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to ingest documents' },
      { status: 500 }
    );
  }
}
