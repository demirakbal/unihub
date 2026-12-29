const {execFile}=require('node:child_process'),{promisify}=require('node:util'),os=require('node:os'),path=require('node:path');
const run=promisify(execFile),python=path.join(os.homedir(),'.cache/codex-runtimes/codex-primary-runtime/dependencies/python/bin/python3');
exports.createPDF=async()=>{
 const script=`import io,base64
from reportlab.pdfgen import canvas
buffer=io.BytesIO()
c=canvas.Canvas(buffer)
c.drawString(72,740,'Independent source: vectors.')
c.drawString(72,710,'A vector has magnitude and direction.')
c.showPage()
c.drawString(72,740,'Diagram verification: triangle ABC')
c.line(80,300,200,300)
c.line(200,300,200,460)
c.line(200,460,80,300)
c.drawString(90,280,'base 3')
c.drawString(210,370,'height 4')
c.drawString(100,500,'The hypotenuse is 5.')
c.save()
print(base64.b64encode(buffer.getvalue()).decode())`;
 const result=await run(python,['-I','-c',script],{timeout:10000,maxBuffer:100000});return Buffer.from(result.stdout.trim(),'base64');
};
