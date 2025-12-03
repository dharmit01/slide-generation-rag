import { refinePresentation } from '@/lib/langchainService';
import { langchainSessionStore } from '@/lib/langchainSessionStore';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { sessionId, message, action } = body;
    
    if (!sessionId) {
      return NextResponse.json(
        { error: 'Session ID is required' },
        { status: 400 }
      );
    }
    
    const session = await langchainSessionStore.getSession(sessionId);
    if (!session) {
      return NextResponse.json(
        { error: 'Session not found or expired' },
        { status: 404 }
      );
    }
    
    // Handle different actions
    if (action === 'get') {
      // Just return current state
      return NextResponse.json({
        success: true,
        sessionId,
        presentation: session.presentation,
        chatHistory: session.chatHistory,
      });
    }
    
    if (!message) {
      return NextResponse.json(
        { error: 'Message is required for refinement' },
        { status: 400 }
      );
    }
    
    // Add user message to history using LangChain memory
    await langchainSessionStore.addChatMessage(sessionId, 'user', message);
    
    // Use LangChain to refine presentation
    console.log('Refining presentation with LangChain...');
    const result = await refinePresentation(
      session.presentation,
      session.chatHistory,
      message,
      session.styleGuide
    );
    
    // Update the session with new presentation
    await langchainSessionStore.updatePresentation(sessionId, result.presentation);
    
    // Add assistant response to chat history
    const assistantMessage = result.changes || 'Presentation updated based on your feedback.';
    await langchainSessionStore.addChatMessage(sessionId, 'assistant', assistantMessage);
    
    const chatHistory = await langchainSessionStore.getChatHistory(sessionId);
    
    return NextResponse.json({
      success: true,
      sessionId,
      presentation: result.presentation,
      changes: assistantMessage,
      chatHistory,
    });
    
  } catch (error: any) {
    console.error('Error refining presentation:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to refine presentation' },
      { status: 500 }
    );
  }
}

export async function GET(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get('sessionId');
  
  if (!sessionId) {
    return NextResponse.json(
      { error: 'Session ID is required' },
      { status: 400 }
    );
  }
  
  const session = await langchainSessionStore.getSession(sessionId);
  if (!session) {
    return NextResponse.json(
      { error: 'Session not found or expired' },
      { status: 404 }
    );
  }
  
  return NextResponse.json({
    success: true,
    sessionId,
    presentation: session.presentation,
    chatHistory: session.chatHistory,
    originalQuery: session.originalQuery,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
  });
}

export async function DELETE(req: NextRequest) {
  const sessionId = req.nextUrl.searchParams.get('sessionId');
  
  if (!sessionId) {
    return NextResponse.json(
      { error: 'Session ID is required' },
      { status: 400 }
    );
  }
  
  const deleted = await langchainSessionStore.deleteSession(sessionId);
  
  return NextResponse.json({
    success: deleted,
    message: deleted ? 'Session deleted' : 'Session not found',
  });
}
