import { langchainSessionStore } from '@/lib/langchainSessionStore';
import { jsPDF } from 'jspdf';
import { NextRequest, NextResponse } from 'next/server';
import PptxGenJS from 'pptxgenjs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { sessionId, format = 'ppt' } = body;
    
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
    
    const presentation = session.presentation;
    const styleGuideText = session.styleGuide || '';
    
    // Helper function to truncate text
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
      
      const hexMatches = styleText.match(/#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})\b/g);
      if (hexMatches && hexMatches.length > 0) {
        colors.primary = hexMatches[0].replace('#', '');
        if (hexMatches.length > 1) colors.accent = hexMatches[1].replace('#', '');
        if (hexMatches.length > 2) colors.background = hexMatches[2].replace('#', '');
      }
      
      const colorKeywords: Record<string, string> = {
        'blue': '2E5090', 'navy': '1B2F5A', 'red': 'C41E3A',
        'green': '2E7D32', 'orange': 'F57C00', 'purple': '7B1FA2',
        'teal': '00897B', 'grey': '757575', 'gray': '757575',
        'black': '000000', 'white': 'FFFFFF'
      };
      
      const lowerStyle = styleText.toLowerCase();
      for (const [colorName, colorHex] of Object.entries(colorKeywords)) {
        if (lowerStyle.includes(colorName)) {
          colors.primary = colorHex;
          break;
        }
      }
      
      return colors;
    };
    
    const themeColors = extractColors(styleGuideText);
    
    let fileBuffer: Buffer;
    let filename: string;
    
    if (format === 'pdf') {
      const doc = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4'
      });
      
      const pageWidth = doc.internal.pageSize.getWidth();
      const pageHeight = doc.internal.pageSize.getHeight();
      const margin = 15;
      const contentWidth = pageWidth - (margin * 2);
      
      let isFirstPage = true;
      
      for (const slide of presentation.slides as any[]) {
        if (!isFirstPage) doc.addPage();
        isFirstPage = false;
        
        let yPosition = margin + 10;
        
        if (slide.type === 'title') {
          doc.setFontSize(32);
          doc.setFont('helvetica', 'bold');
          doc.text(slide.title || presentation.title || 'Presentation', pageWidth / 2, pageHeight / 2 - 10, { align: 'center' });
          
          if (slide.subtitle || presentation.subtitle) {
            doc.setFontSize(16);
            doc.setFont('helvetica', 'normal');
            doc.text(slide.subtitle || presentation.subtitle || '', pageWidth / 2, pageHeight / 2 + 10, { align: 'center' });
          }
        } else if (slide.type === 'section') {
          doc.setFontSize(28);
          doc.setFont('helvetica', 'bold');
          doc.text(slide.title || 'Section', pageWidth / 2, pageHeight / 2, { align: 'center' });
        } else if (slide.type === 'bullet') {
          doc.setFontSize(24);
          doc.setFont('helvetica', 'bold');
          doc.text(slide.title || 'Key Points', margin, yPosition);
          yPosition += 15;
          
          const bullets = slide.bullets || [];
          for (const bullet of bullets) {
            if (yPosition > pageHeight - margin - 30) break;
            
            const bulletPoint = typeof bullet === 'string' ? bullet : bullet.point;
            const bulletDesc = typeof bullet === 'object' && bullet.description ? bullet.description : '';
            
            doc.setFontSize(14);
            doc.setFont('helvetica', 'bold');
            const pointLines = doc.splitTextToSize(`• ${bulletPoint}`, contentWidth - 10);
            doc.text(pointLines, margin + 5, yPosition);
            yPosition += (pointLines.length * 7) + 2;
            
            if (bulletDesc) {
              doc.setFontSize(11);
              doc.setFont('helvetica', 'normal');
              const descLines = doc.splitTextToSize(bulletDesc, contentWidth - 20);
              doc.text(descLines, margin + 15, yPosition);
              yPosition += (descLines.length * 6) + 4;
            }
          }
        } else if (slide.type === 'text') {
          doc.setFontSize(24);
          doc.setFont('helvetica', 'bold');
          doc.text(slide.title || 'Details', margin, yPosition);
          yPosition += 15;
          
          doc.setFontSize(12);
          doc.setFont('helvetica', 'normal');
          const contentText = typeof slide.content === 'string' ? slide.content : (slide.content || []).join('\n\n');
          const lines = doc.splitTextToSize(contentText, contentWidth);
          doc.text(lines, margin, yPosition);
        } else if (slide.type === 'conclusion') {
          doc.setFontSize(28);
          doc.setFont('helvetica', 'bold');
          doc.text(slide.title || 'Conclusion', margin, yPosition);
          yPosition += 15;
          
          if (slide.bullets) {
            for (const bullet of slide.bullets) {
              if (yPosition > pageHeight - margin - 30) break;
              
              const bulletPoint = typeof bullet === 'string' ? bullet : bullet.point;
              const bulletDesc = typeof bullet === 'object' && bullet.description ? bullet.description : '';
              
              doc.setFontSize(14);
              doc.setFont('helvetica', 'bold');
              const pointLines = doc.splitTextToSize(`• ${bulletPoint}`, contentWidth - 10);
              doc.text(pointLines, margin + 5, yPosition);
              yPosition += (pointLines.length * 7) + 2;
              
              if (bulletDesc) {
                doc.setFontSize(11);
                doc.setFont('helvetica', 'normal');
                const descLines = doc.splitTextToSize(bulletDesc, contentWidth - 20);
                doc.text(descLines, margin + 15, yPosition);
                yPosition += (descLines.length * 6) + 4;
              }
            }
          }
        }
      }
      
      fileBuffer = Buffer.from(doc.output('arraybuffer'));
      filename = `presentation-refined-${Date.now()}.pdf`;
    } else {
      // PPT generation
      const pptx = new PptxGenJS();
      pptx.layout = 'LAYOUT_WIDE';
      
      for (const slide of presentation.slides as any[]) {
        const pptSlide = pptx.addSlide();
        
        if (slide.type === 'title') {
          pptSlide.background = { color: themeColors.background };
          pptSlide.addText(slide.title || presentation.title || 'Presentation', {
            x: 0.5, y: 1.5, w: 9, h: 1.5,
            fontSize: 44, bold: true, align: 'center', color: themeColors.primary,
          });
          if (slide.subtitle || presentation.subtitle) {
            pptSlide.addText(slide.subtitle || presentation.subtitle || '', {
              x: 0.5, y: 3.5, w: 9, h: 0.8,
              fontSize: 24, align: 'center', color: themeColors.secondary,
            });
          }
        } else if (slide.type === 'section') {
          pptSlide.background = { color: themeColors.accent };
          pptSlide.addText(slide.title || 'Section', {
            x: 1, y: 2, w: 8, h: 1.2,
            fontSize: 40, bold: true, align: 'center', color: 'FFFFFF',
          });
        } else if (slide.type === 'bullet') {
          pptSlide.background = { color: themeColors.background };
          pptSlide.addText(slide.title || 'Key Points', {
            x: 0.5, y: 0.5, w: 9, h: 0.7,
            fontSize: 32, bold: true, color: themeColors.primary,
          });
          
          let yPos = 1.5;
          for (const bullet of (slide.bullets || []).slice(0, 5)) {
            if (yPos > 5) break;
            
            const bulletPoint = typeof bullet === 'string' ? bullet : bullet.point;
            const bulletDesc = typeof bullet === 'object' && bullet.description ? bullet.description : '';
            
            pptSlide.addText(truncateText(String(bulletPoint), 80), {
              x: 0.7, y: yPos, w: 8.6, h: 0.4,
              fontSize: 18, bold: true, bullet: { type: 'number' }, color: themeColors.text,
            });
            yPos += 0.4;
            
            if (bulletDesc) {
              pptSlide.addText(truncateText(String(bulletDesc), 150), {
                x: 1.2, y: yPos, w: 8.1, h: 0.5,
                fontSize: 14, color: themeColors.secondary, valign: 'top',
              });
              yPos += 0.6;
            } else {
              yPos += 0.2;
            }
          }
        } else if (slide.type === 'text') {
          pptSlide.background = { color: themeColors.background };
          pptSlide.addText(slide.title || 'Details', {
            x: 0.5, y: 0.5, w: 9, h: 0.7,
            fontSize: 32, bold: true, color: themeColors.primary,
          });
          const contentText = typeof slide.content === 'string' ? slide.content : (slide.content || []).join('\n\n');
          pptSlide.addText(truncateText(contentText, 800), {
            x: 0.7, y: 1.5, w: 8.6, h: 4,
            fontSize: 16, valign: 'top', color: themeColors.text,
          });
        } else if (slide.type === 'conclusion') {
          pptSlide.background = { color: themeColors.background };
          pptSlide.addText(slide.title || 'Conclusion', {
            x: 0.5, y: 0.5, w: 9, h: 0.7,
            fontSize: 36, bold: true, color: themeColors.primary,
          });
          
          let yPos = 1.5;
          for (const bullet of (slide.bullets || []).slice(0, 4)) {
            if (yPos > 5) break;
            
            const bulletPoint = typeof bullet === 'string' ? bullet : bullet.point;
            const bulletDesc = typeof bullet === 'object' && bullet.description ? bullet.description : '';
            
            pptSlide.addText(truncateText(String(bulletPoint), 70), {
              x: 0.7, y: yPos, w: 8.6, h: 0.35,
              fontSize: 16, bold: true, bullet: true, color: themeColors.text,
            });
            yPos += 0.35;
            
            if (bulletDesc) {
              pptSlide.addText(truncateText(String(bulletDesc), 120), {
                x: 1.2, y: yPos, w: 8.1, h: 0.4,
                fontSize: 13, color: themeColors.secondary,
              });
              yPos += 0.5;
            } else {
              yPos += 0.15;
            }
          }
        }
      }
      
      fileBuffer = (await pptx.write({ outputType: 'nodebuffer' })) as Buffer;
      filename = `presentation-refined-${Date.now()}.pptx`;
    }
    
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
    console.error('Error regenerating presentation:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to regenerate presentation' },
      { status: 500 }
    );
  }
}
