"""Stream normalized observations from a private recording. No extraction or archive code execution."""
import base64
import datetime as dt
import json
import re
import statistics
import sys
import xml.etree.ElementTree as ET
import zipfile

def utc(text):
    return dt.datetime.fromisoformat(text.replace('Z','+00:00')).timestamp() if text else None

def emit(*args):
    print(json.dumps(args,separators=(',',':')))

def lines(name):
    with archive.open(name) as stream:
        for line in stream:
            yield json.loads(line)

def messages(name):
    with archive.open(name+'.tsv') as stream:
        for line in stream:
            when,_,body=line.split(b'\t')
            received=int(when)/1000+offset
            if not start<=received<end:
                continue
            xml=base64.b64decode(body)
            if not xml.strip():
                continue
            root=ET.fromstring(xml)
            for node in root.iter():
                node.tag=node.tag.split('}')[-1]
                node.attrib={k.split('}')[-1]:v for k,v in node.attrib.items()}
            yield received,root

def direction(origin,dest):
    if dest in ('AUS','KAUS'):
        return 'A'
    if origin in ('AUS','KAUS'):
        return 'D'
    return None

with zipfile.ZipFile(sys.argv[1]) as archive:
    clocks=sorted((r['at']-r['sent'],r['entered']-(r['at']+r['sent'])/2)
                  for r in lines('clock.jsonl') if r.get('entered'))
    offset=statistics.median(x for _,x in clocks[:len(clocks)//2])/1000
    window=json.loads(archive.read('window.json'))
    start,end=[window[k]/1000+offset for k in ('start','end')]
    emit('window',start,end)
    for r in lines('fia.jsonl'):
        for p in r.get('ac',[]):
            if p.get('category') in ('C1','C2','C3') or any(p.get(k) is None for k in ('lat','lon','hex','seen_pos','alt_baro')):
                continue
            emit('fia',r['at']/1000+offset,p['hex'],p.get('flight'),r['now']-p['seen_pos'],
                 p['lat'],p['lon'],p['alt_baro'],p.get('gs'),p.get('track'),p.get('true_heading'),p.get('baro_rate'),None,p.get('t'))
    latest={}
    for at,root in messages('STDDS'):
        for item in root.findall('record'):
            tr=item.find('track')
            if tr is None:
                continue
            key=tr.findtext('trackNum')
            stamp=utc(tr.findtext('mrtTime'))
            if not key or not stamp or any(not tr.findtext(k) for k in ('lat','lon','reportedAltitude')):
                continue
            name=item.findtext('flightPlan/acid')
            d=direction(item.findtext('enhancedData/departureAirport'),item.findtext('enhancedData/destinationAirport'))
            if stamp<=latest.get(key,0):
                continue
            latest[key]=stamp
            emit('tais',at,key,name,stamp,float(tr.findtext('lat')),float(tr.findtext('lon')),float(tr.findtext('reportedAltitude')),None,None,None,None,d)
    for at,root in messages('TFDM'):
        for f in root.findall('flight'):
            fi=f.find('flightIdentification')
            if fi is None or not fi.get('aircraftIdentification'):
                continue
            dep,arr=f.find('departure'),f.find('arrival')
            d=direction(dep.get('departurePointText') if dep is not None else None,
                        arr.get('destinationPointText') if arr is not None else None)
            if not d:
                continue
            sub=arr if d=='A' else dep
            times=[utc(sub.findtext(path)) for path in ('runwayArrivalTime/estimated/time','offBlockTime/initial','runwayDepartureTime/estimated/time')]
            rw=sub.find('runwayAssigned')
            state=f.find('.//tfdmFlightState')
            other=dep if d=='A' else arr
            city=other.get('departurePointText' if d=='A' else 'destinationPointText') if other is not None else None
            emit('tfdm',at,fi.findtext('tfdmId'),fi.get('aircraftIdentification'),d,times,
                 rw.get('runwayDesignator') if rw is not None else None,state.get('value') if state is not None else None,rw is not None,city)
    for r in lines('board.jsonl'):
        if r.get('code')==200 and re.fullmatch(r'\d+-(arrivals|departures)-\d+',r['id']):
            emit('board',r['at']/1000+offset,'arrivals' in r['id'],archive.read(r['id']+'.xml').decode())
