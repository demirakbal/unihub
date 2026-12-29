"""Fixed document renderer. Model content is data, never executable code."""
import sys, json, io, base64, pathlib, html, csv
file = json.load(sys.stdin)
content = file['content']
ext = pathlib.Path(file['name']).suffix.lower()
output = io.BytesIO()
if ext == '.pdf':
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont
    styles = getSampleStyleSheet()
    font = pathlib.Path('/System/Library/Fonts/Supplemental/Arial Unicode.ttf')
    if font.exists():
        pdfmetrics.registerFont(TTFont('DocumentUnicode', str(font)))
        for style in styles.byName.values(): style.fontName = 'DocumentUnicode'
    story = []
    for line in content.splitlines():
        style = styles['Heading1'] if line.startswith('# ') else styles['Heading2'] if line.startswith('## ') else styles['BodyText']
        text = line.lstrip('#').strip() if line.startswith('#') else line
        story.append(Paragraph(html.escape(text) or ' ', style))
        story.append(Spacer(1, 5))
    SimpleDocTemplate(output).build(story)
    mime = 'application/pdf'
elif ext == '.pptx':
    from pptx import Presentation
    from pptx.util import Inches, Pt
    deck = Presentation(); deck.slide_width = Inches(13.333); deck.slide_height = Inches(7.5)
    # Slides are separated by a line containing ---; use Markdown headings for titles.
    for section in content.split('\n---\n')[:40]:
        lines = section.strip().splitlines() or [file['name']]
        title, body = lines[0].lstrip('# ').strip(), '\n'.join(lines[1:]).strip()
        # Split long sections instead of overflowing the slide.
        chunks = [body[i:i+1000] for i in range(0, len(body), 1000)] or ['']
        for index, chunk in enumerate(chunks):
            slide = deck.slides.add_slide(deck.slide_layouts[1])
            slide.shapes.title.text = title + (' (continued)' if index else '')
            frame = slide.placeholders[1].text_frame; frame.word_wrap = True; frame.text = chunk
            for paragraph in frame.paragraphs: paragraph.font.size = Pt(20)
    deck.save(output)
    mime = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
elif ext == '.docx':
    from docx import Document
    document = Document()
    for line in content.splitlines():
        if line.startswith('# '): document.add_heading(line[2:], level=1)
        elif line.startswith('## '): document.add_heading(line[3:], level=2)
        else: document.add_paragraph(line)
    document.save(output)
    mime = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
elif ext == '.xlsx':
    from openpyxl import Workbook
    workbook = Workbook(); sheet = workbook.active
    for row in csv.reader(io.StringIO(content)):
        # Preserve model text as values, never spreadsheet formulas.
        for cell in row:
            if len(cell) > 32767: raise ValueError('Spreadsheet cell is too long')
        sheet.append(row)
        for cell in sheet[sheet.max_row]: cell.data_type = 's'
    workbook.save(output)
    mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
else: raise ValueError('Unsupported document format')
if output.tell() > 8 * 1024 * 1024: raise ValueError('File too large')
print(json.dumps({'mime': mime, 'data': base64.b64encode(output.getvalue()).decode()}))
