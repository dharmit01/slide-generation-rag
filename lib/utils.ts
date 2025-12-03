/**
 * Split text into chunks for embedding
 */
export function chunkText(text: string, chunkSize: number = 500, overlap: number = 50): string[] {
  const chunks: string[] = [];
  const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
  
  let currentChunk = '';
  
  for (const sentence of sentences) {
    if ((currentChunk + sentence).length > chunkSize && currentChunk.length > 0) {
      chunks.push(currentChunk.trim());
      // Keep last part for overlap
      const words = currentChunk.split(' ');
      currentChunk = words.slice(-Math.floor(overlap / 5)).join(' ') + ' ' + sentence;
    } else {
      currentChunk += sentence;
    }
  }
  
  if (currentChunk.trim().length > 0) {
    chunks.push(currentChunk.trim());
  }
  
  return chunks.filter(chunk => chunk.length > 0);
}

/**
 * Clean and normalize text
 */
export function cleanText(text: string): string {
  return text
    .replace(/\s+/g, ' ') // Replace multiple spaces with single space
    .replace(/\n+/g, '\n') // Replace multiple newlines with single newline
    .trim();
}

/**
 * Extract text from different file types
 */
export async function extractTextFromFile(file: Buffer, fileType: string): Promise<string> {
  try {
    switch (fileType.toLowerCase()) {
      case 'txt':
      case 'text/plain':
        return file.toString('utf-8');
      
      case 'pdf':
      case 'application/pdf':
        const pdfParse = (await import('pdf-parse')).default;
        const pdfData = await pdfParse(file);
        return pdfData.text;
      
      case 'docx':
      case 'application/vnd.openxmlformats-officedocument.wordprocessingml.document':
        const mammoth = await import('mammoth');
        const result = await mammoth.extractRawText({ buffer: file });
        return result.value;
      
      default:
        // Try to read as text
        return file.toString('utf-8');
    }
  } catch (error: any) {
    console.error('Error extracting text:', error.message);
    throw new Error(`Failed to extract text from file: ${error.message}`);
  }
}

/**
 * Generate unique ID
 */
export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Format timestamp
 */
export function formatTimestamp(date: Date = new Date()): string {
  return date.toISOString();
}
