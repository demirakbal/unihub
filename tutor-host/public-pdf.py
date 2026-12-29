"""Bounded public PDF text extraction. No external files or embedded actions run."""
import base64, io, json, sys
from pypdf import PdfReader
try:
    request=json.load(sys.stdin)
    data=base64.b64decode(request['data'],validate=True)
    if len(data)>10*1024*1024 or not data.startswith(b'%PDF-'): raise ValueError('Invalid PDF or larger than 10 MB.')
    pdf=PdfReader(io.BytesIO(data))
    if pdf.is_encrypted: raise ValueError('Encrypted PDFs cannot be read.')
    count=len(pdf.pages)
    if count>2000: raise ValueError('PDF exceeds 2000 pages.')
    start=request.get('page',1)
    if type(start) is not int or not 1<=start<=count: raise ValueError('Choose a PDF page from 1 to '+str(count)+'.')
    pages=[];remaining=24000
    for i in range(start-1,min(count,start+4)):
        if remaining<=0: break
        text=pdf.pages[i].extract_text() or ''
        pages.append({'page':i+1,'text':text[:remaining],'truncated':len(text)>remaining})
        remaining-=len(pages[-1]['text'])
    print(json.dumps({'pageCount':count,'pages':pages,'note':'Extracted PDF text only; diagrams, scanned pages and equations may require the saved original visual page.'}))
except Exception as error:
    print(json.dumps({'error':str(error)[:500]}))
