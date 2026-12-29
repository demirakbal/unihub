"""Real native protocol/process lifecycle; never reads or modifies course storage."""
import json
from pathlib import Path
import select
import socket
import struct
import subprocess
import time

HOST=Path(__file__).resolve().parent.parent/'tutor-host/host.py'
ORIGIN='chrome-extension://YOUR_EXTENSION_ID/'
def occupied():
    with socket.socket() as sock:
        sock.settimeout(.2)
        return sock.connect_ex(('127.0.0.1',11435))==0

def request(process,action,number):
    data=json.dumps({'action':action,'id':number}).encode()
    process.stdin.write(struct.pack('=I',len(data))+data);process.stdin.flush()
    assert select.select([process.stdout],[],[],75)[0], 'Native host response timed out'
    header=process.stdout.read(4);assert len(header)==4, 'Native host closed unexpectedly'
    reply=json.loads(process.stdout.read(struct.unpack('=I',header)[0]));assert reply['id']==number
    return reply

def wait_stopped():
    for _ in range(60):
        if not occupied():return
        time.sleep(.1)
    raise AssertionError('Tutor still listening after stop/disconnect')

assert not occupied(), 'Port is already in use; no existing service was changed'
p=subprocess.Popen([str(HOST),ORIGIN],stdin=subprocess.PIPE,stdout=subprocess.PIPE)
try:
    assert request(p,'status',1)['state']=='stopped'
    assert not occupied(), 'Status must not start the tutor'
    assert request(p,'start',2)['state']=='running'
    assert occupied()
    assert request(p,'start',3)['state']=='running', 'Repeated start must be harmless'
    assert request(p,'stop',4)['state']=='stopped'
    wait_stopped()
    assert request(p,'stop',5)['state']=='stopped'
    assert request(p,'start',6)['state']=='running'
    p.stdin.close();p.wait(timeout=20);wait_stopped()
finally:
    if p.poll() is None:p.terminate();p.wait(timeout=20)
bad=subprocess.run([str(HOST),'chrome-extension://untrusted/'],input=b'',capture_output=True)
assert bad.returncode!=0 and not bad.stdout
print('PASS: status does not start model; start readiness; repeated start; stop; repeated stop; restart; browser disconnect cleanup; origin restriction.')
