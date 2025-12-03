import { generatePresentation, getVectorStore } from '@/lib/langchainService';
import { langchainSessionStore } from '@/lib/langchainSessionStore';
import { extractTextFromFile } from '@/lib/utils';
import { jsPDF } from 'jspdf';
import { NextRequest, NextResponse } from 'next/server';
import PptxGenJS from 'pptxgenjs';

export async function POST(req: NextRequest) {
  try {
    const formData = await req.formData();
    const query = formData.get('query') as string;
    const format = (formData.get('format') as 'pdf' | 'ppt') || 'pdf';
    const topK = parseInt(formData.get('topK') as string) || 10;
    const styleGuideFile = formData.get('styleGuideFile') as File | null;
    const existingSessionId = formData.get('sessionId') as string | null;
    
    if (!query) {
      return NextResponse.json(
        { error: 'No query provided' },
        { status: 400 }
      );
    }

    if (format !== 'pdf' && format !== 'ppt') {
      return NextResponse.json(
        { error: 'Invalid format. Must be "pdf" or "ppt"' },
        { status: 400 }
      );
    }

    console.log(`Generating ${format.toUpperCase()} document for query: ${query}`);
    
    // Extract style guide text from file if provided
    let styleGuideText = '';
    if (styleGuideFile) {
      console.log(`Processing style guide file: ${styleGuideFile.name}`);
      try {
        // Convert File to Buffer and extract file type
        const buffer = Buffer.from(await styleGuideFile.arrayBuffer());
        const fileType = styleGuideFile.type || styleGuideFile.name.split('.').pop() || 'txt';
        
        // Extract text from the style guide file
        styleGuideText = await extractTextFromFile(buffer, fileType);
        console.log(`Style guide extracted: ${styleGuideText.substring(0, 100)}...`);
      } catch (error) {
        console.error('Error extracting style guide:', error);
        return NextResponse.json(
          { error: 'Failed to process style guide file' },
          { status: 400 }
        );
      }
    }
    
    // Use LangChain to search vector store for relevant content
    const vectorStore = await getVectorStore();
    const results = await vectorStore.similaritySearchWithScore(query, topK);
    
    if (results.length === 0) {
      return NextResponse.json({
        error: 'No relevant documents found in the knowledge base',
      }, { status: 404 });
    }
    
    // Prepare context from all documents
    const overallContext = results
      .map(([doc]) => doc.pageContent)
      .join('\n\n');
    
    // Use LangChain to generate structured presentation
    console.log('Generating structured content with LangChain...');
    const presentation = await generatePresentation(query, overallContext, styleGuideText);
    console.log('LLM Response in JSON structure', presentation);
    
    // Ensure minimum 5 slides
    if (!presentation.slides || presentation.slides.length < 5) {
      // Add default slides if needed
      const defaultSlides = [
        { type: 'title', title: query, subtitle: 'Generated Presentation' },
        { type: 'section', title: 'Overview', content: 'Key findings and insights' },
        { type: 'conclusion', title: 'Summary', bullets: ['Key points covered'] }
      ];
      presentation.slides = [...(presentation.slides || []), ...defaultSlides].slice(0, 5);
    }
    
    // Create a session for this presentation using LangChain session store
    const sessionId = await langchainSessionStore.createSession(presentation, query, styleGuideText);
    console.log(`Created LangChain presentation session: ${sessionId}`);
    
    // Generate document based on format
    let fileBuffer: Buffer;
    let filename: string;
    
    if (format === 'pdf') {
      // Create landscape A4 document for presentation deck format
      const doc = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4'
      });
      
      // A4 landscape dimensions: 297mm x 210mm
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 15;
      const contentWidth = pageWidth - (margin * 2);
      const contentHeight = pageHeight - (margin * 2);
      
      // Helper function to wrap text and handle overflow
      const addTextWithWrapping = (text: string, x: number, y: number, maxWidth: number, fontSize: number, options: any = {}) => {
        doc.setFontSize(fontSize);
        if (options.bold) doc.setFont('helvetica', 'bold');
        else doc.setFont('helvetica', 'normal');
        
        const lines = doc.splitTextToSize(text, maxWidth);
        const lineHeight = fontSize * 0.5;
        
        // Check if content fits on current page
        if (y + (lines.length * lineHeight) > pageHeight - margin) {
          // Content would overflow, truncate or add note
          const maxLines = Math.floor((pageHeight - margin - y) / lineHeight) - 1;
          const visibleLines = lines.slice(0, maxLines);
          doc.text(visibleLines, x, y);
          if (lines.length > maxLines) {
            doc.setFontSize(8);
            doc.setFont('helvetica', 'italic');
            doc.text('...', x + maxWidth - 10, y + (maxLines * lineHeight));
          }
          return y + (maxLines * lineHeight);
        }
        
        doc.text(lines, x, y, options);
        return y + (lines.length * lineHeight);
      };
      
      let isFirstPage = true;
      
      // Generate slides from structured content
      for (const slide of presentation.slides) {
        if (!isFirstPage) {
          doc.addPage();
        }
        isFirstPage = false;
        
        let yPosition = margin + 10;
        
        if (slide.type === 'title') {
          // Title slide - centered
          doc.setFontSize(32);
          doc.setFont('helvetica', 'bold');
          doc.text(slide.title || presentation.title || 'Presentation', pageWidth / 2, pageHeight / 2 - 10, { align: 'center' });
          
          if (slide.subtitle || presentation.subtitle) {
            doc.setFontSize(16);
            doc.setFont('helvetica', 'normal');
            doc.text(slide.subtitle || presentation.subtitle || '', pageWidth / 2, pageHeight / 2 + 10, { align: 'center' });
          }
        } else if (slide.type === 'section') {
          // Section header slide
          doc.setFontSize(28);
          doc.setFont('helvetica', 'bold');
          doc.text(slide.title || 'Section', pageWidth / 2, pageHeight / 2, { align: 'center' });
          
          if (slide.content) {
            doc.setFontSize(14);
            doc.setFont('helvetica', 'normal');
            const contentText = typeof slide.content === 'string' ? slide.content : slide.content.join(' ');
            yPosition = addTextWithWrapping(contentText, pageWidth / 2 - contentWidth / 4, pageHeight / 2 + 15, contentWidth / 2, 14, { align: 'center' });
          }
        } else if (slide.type === 'bullet') {
          // Bullet point slide
          doc.setFontSize(24);
          doc.setFont('helvetica', 'bold');
          doc.text(slide.title || 'Key Points', margin, yPosition);
          yPosition += 15;
          
          const bullets = slide.bullets || [];
          for (const bullet of bullets) {
            if (yPosition > pageHeight - margin - 30) break; // Prevent overflow
            
            // Handle both new format (object with point/description) and old format (string)
            const bulletPoint = typeof bullet === 'string' ? bullet : bullet.point;
            const bulletDesc = typeof bullet === 'object' && bullet.description ? bullet.description : '';
            
            // Bullet point - bold
            doc.setFontSize(14);
            doc.setFont('helvetica', 'bold');
            const pointText = `• ${bulletPoint}`;
            const pointLines = doc.splitTextToSize(pointText, contentWidth - 10);
            doc.text(pointLines, margin + 5, yPosition);
            yPosition += (pointLines.length * 7) + 2;
            
            // Description - normal font, slightly smaller, indented
            if (bulletDesc) {
              doc.setFontSize(11);
              doc.setFont('helvetica', 'normal');
              const descLines = doc.splitTextToSize(bulletDesc, contentWidth - 20);
              doc.text(descLines, margin + 15, yPosition);
              yPosition += (descLines.length * 6) + 4;
            } else {
              yPosition += 2;
            }
          }
        } else if (slide.type === 'text') {
          // Text content slide
          doc.setFontSize(24);
          doc.setFont('helvetica', 'bold');
          doc.text(slide.title || 'Details', margin, yPosition);
          yPosition += 15;
          
          doc.setFontSize(12);
          doc.setFont('helvetica', 'normal');
          
          const contentText = typeof slide.content === 'string' ? slide.content : slide.content.join('\n\n');
          yPosition = addTextWithWrapping(contentText, margin, yPosition, contentWidth, 12);
        } else if (slide.type === 'conclusion') {
          // Conclusion slide
          doc.setFontSize(28);
          doc.setFont('helvetica', 'bold');
          doc.text(slide.title || 'Conclusion', margin, yPosition);
          yPosition += 15;
          
          if (slide.content) {
            doc.setFontSize(14);
            doc.setFont('helvetica', 'normal');
            const contentText = typeof slide.content === 'string' ? slide.content : slide.content.join(' ');
            yPosition = addTextWithWrapping(contentText, margin, yPosition, contentWidth, 14);
            yPosition += 10;
          }
          
          if (slide.bullets && slide.bullets.length > 0) {
            for (const bullet of slide.bullets) {
              if (yPosition > pageHeight - margin - 30) break;
              
              // Handle both new format (object) and old format (string)
              const bulletPoint = typeof bullet === 'string' ? bullet : bullet.point;
              const bulletDesc = typeof bullet === 'object' && bullet.description ? bullet.description : '';
              
              // Bullet point - bold
              doc.setFontSize(14);
              doc.setFont('helvetica', 'bold');
              const pointText = `• ${bulletPoint}`;
              const pointLines = doc.splitTextToSize(pointText, contentWidth - 10);
              doc.text(pointLines, margin + 5, yPosition);
              yPosition += (pointLines.length * 7) + 2;
              
              // Description - normal, indented
              if (bulletDesc) {
                doc.setFontSize(11);
                doc.setFont('helvetica', 'normal');
                const descLines = doc.splitTextToSize(bulletDesc, contentWidth - 20);
                doc.text(descLines, margin + 15, yPosition);
                yPosition += (descLines.length * 6) + 4;
              } else {
                yPosition += 2;
              }
            }
          }
        }
      }
      
      fileBuffer = Buffer.from(doc.output('arraybuffer'));
      filename = `presentation-${Date.now()}.pdf`;
    } else {
      // PPT generation
      const pptx = new PptxGenJS();
      pptx.layout = 'LAYOUT_WIDE';
      
      // Helper function to truncate text if too long
      const truncateText = (text: string, maxLength: number): string => {
        if (text.length <= maxLength) return text;
        return text.substring(0, maxLength - 3) + '...';
      };
      
      // Extract color preferences from style guide
      const extractColors = (styleText: string) => {
        const colors = {
          primary: '2E5090',
          secondary: '666666',
          background: 'FFFFFF',
          accent: '4A90E2',
          text: '363636'
        };
        
        if (!styleText) return colors;
        
        const lowerStyle = styleText.toLowerCase();
        
        // Look for hex color codes (#RRGGBB or #RGB)
        const hexMatches = styleText.match(/#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})\b/g);
        if (hexMatches && hexMatches.length > 0) {
          // Use first color as primary
          colors.primary = hexMatches[0].replace('#', '');
          if (hexMatches.length > 1) {
            colors.accent = hexMatches[1].replace('#', '');
          }
          if (hexMatches.length > 2) {
            colors.background = hexMatches[2].replace('#', '');
          }
        }
        
        // Look for color names
        const colorKeywords: Record<string, string> = {
          'blue': '2E5090',
          'navy': '1B2F5A',
          'red': 'C41E3A',
          'green': '2E7D32',
          'orange': 'F57C00',
          'purple': '7B1FA2',
          'teal': '00897B',
          'grey': '757575',
          'gray': '757575',
          'black': '000000',
          'white': 'FFFFFF'
        };
        
        for (const [colorName, colorHex] of Object.entries(colorKeywords)) {
          if (lowerStyle.includes(colorName)) {
            colors.primary = colorHex;
            break;
          }
        }
        
        return colors;
      };
      
      const themeColors = extractColors(styleGuideText);
      
      // Generate slides from structured content
      for (const slide of presentation.slides) {
        const pptSlide = pptx.addSlide();
        
        if (slide.type === 'title') {
          // Title slide - centered with theme background
          pptSlide.background = { color: themeColors.background };
          
          pptSlide.addText(slide.title || presentation.title || 'Presentation', {
            x: 0.5,
            y: 1.5,
            w: 9,
            h: 1.5,
            fontSize: 44,
            bold: true,
            align: 'center',
            color: themeColors.primary,
          });
          
          if (slide.subtitle || presentation.subtitle) {
            pptSlide.addText(slide.subtitle || presentation.subtitle || '', {
              x: 0.5,
              y: 3.5,
              w: 9,
              h: 0.8,
              fontSize: 24,
              align: 'center',
              color: themeColors.secondary,
            });
          }
        } else if (slide.type === 'section') {
          // Section header slide - centered with theme background
          pptSlide.background = { color: themeColors.accent };
          
          pptSlide.addText(slide.title || 'Section', {
            x: 1,
            y: 2,
            w: 8,
            h: 1.2,
            fontSize: 40,
            bold: true,
            align: 'center',
            color: 'FFFFFF',
          });
          
          if (slide.content) {
            const contentText = typeof slide.content === 'string' ? slide.content : slide.content.join(' ');
            pptSlide.addText(truncateText(contentText, 200), {
              x: 1.5,
              y: 3.5,
              w: 7,
              h: 1,
              fontSize: 18,
              align: 'center',
              color: 'FFFFFF',
            });
          }
        } else if (slide.type === 'bullet') {
          // Bullet point slide with theme background
          pptSlide.background = { color: themeColors.background };
          
          pptSlide.addText(slide.title || 'Key Points', {
            x: 0.5,
            y: 0.5,
            w: 9,
            h: 0.7,
            fontSize: 32,
            bold: true,
            color: themeColors.primary,
          });
          
          // Handle bullets with descriptions (new format) or simple strings (old format)
          const rawBullets = slide.bullets || [];
          const bulletsArray = Array.isArray(rawBullets) ? rawBullets : [rawBullets];
          
          let yPos = 1.5;
          for (const bullet of bulletsArray.slice(0, 5)) {
            if (yPos > 5) break; // Prevent overflow
            
            // Handle both formats: object {point, description} or string
            const bulletPoint = typeof bullet === 'string' ? bullet : bullet.point;
            const bulletDesc = typeof bullet === 'object' && bullet.description ? bullet.description : '';
            
            // Add bullet point (bold, larger)
            pptSlide.addText(truncateText(String(bulletPoint), 80), {
              x: 0.7,
              y: yPos,
              w: 8.6,
              h: 0.4,
              fontSize: 18,
              bold: true,
              bullet: { type: 'number' },
              color: themeColors.text,
            });
            yPos += 0.4;
            
            // Add description (normal, smaller, indented)
            if (bulletDesc) {
              pptSlide.addText(truncateText(String(bulletDesc), 150), {
                x: 1.2,
                y: yPos,
                w: 8.1,
                h: 0.5,
                fontSize: 14,
                color: themeColors.secondary,
                valign: 'top',
              });
              yPos += 0.6;
            } else {
              yPos += 0.2;
            }
          }
        } else if (slide.type === 'text') {
          // Text content slide with theme background
          pptSlide.background = { color: themeColors.background };
          
          pptSlide.addText(slide.title || 'Details', {
            x: 0.5,
            y: 0.5,
            w: 9,
            h: 0.7,
            fontSize: 32,
            bold: true,
            color: themeColors.primary,
          });
          
          const contentText = typeof slide.content === 'string' ? slide.content : slide.content.join('\n\n');
          pptSlide.addText(truncateText(contentText, 800), {
            x: 0.7,
            y: 1.5,
            w: 8.6,
            h: 4,
            fontSize: 16,
            valign: 'top',
            color: themeColors.text,
          });
        } else if (slide.type === 'conclusion') {
          // Conclusion slide with theme background
          pptSlide.background = { color: themeColors.background };
          
          pptSlide.addText(slide.title || 'Conclusion', {
            x: 0.5,
            y: 0.5,
            w: 9,
            h: 0.7,
            fontSize: 36,
            bold: true,
            color: themeColors.primary,
          });
          
          let yPos = 1.5;
          
          if (slide.content) {
            const contentText = typeof slide.content === 'string' ? slide.content : slide.content.join(' ');
            pptSlide.addText(truncateText(contentText, 300), {
              x: 0.7,
              y: yPos,
              w: 8.6,
              h: 1,
              fontSize: 18,
              color: themeColors.text,
            });
            yPos += 1.3;
          }
          
          if (slide.bullets && slide.bullets.length > 0) {
            const rawBullets = Array.isArray(slide.bullets) ? slide.bullets : [slide.bullets];
            
            for (const bullet of rawBullets.slice(0, 4)) {
              if (yPos > 5) break;
              
              // Handle both formats
              const bulletPoint = typeof bullet === 'string' ? bullet : bullet.point;
              const bulletDesc = typeof bullet === 'object' && bullet.description ? bullet.description : '';
              
              // Bullet point
              pptSlide.addText(truncateText(String(bulletPoint), 70), {
                x: 0.7,
                y: yPos,
                w: 8.6,
                h: 0.35,
                fontSize: 16,
                bold: true,
                bullet: true,
                color: themeColors.text,
              });
              yPos += 0.35;
              
              // Description
              if (bulletDesc) {
                pptSlide.addText(truncateText(String(bulletDesc), 120), {
                  x: 1.2,
                  y: yPos,
                  w: 8.1,
                  h: 0.4,
                  fontSize: 13,
                  color: themeColors.secondary,
                });
                yPos += 0.5;
              } else {
                yPos += 0.15;
              }
            }
          }
        }
      }
      
      fileBuffer = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer;
      filename = `presentation-${Date.now()}.pptx`;
    }
    
    // Return the file with session ID in header for chat-based refinement
    return new NextResponse(fileBuffer as any, {
      status: 200,
      headers: {
        'Content-Type': format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Session-Id': sessionId,
        'Access-Control-Expose-Headers': 'X-Session-Id',
      },
    });
    
  } catch (error: any) {
    console.error('Error generating document:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to generate document' },
      { status: 500 }
    );
  }
}
