"""Read official package metadata only; never download or execute packages."""
import html,json,re,urllib.request,urllib.parse

PREFIX='mingw-w64-x86_64-'
def metadata(name):
 url='https://packages.msys2.org/packages/'+name
 with urllib.request.urlopen(url,timeout=20) as response:
  if response.geturl()!=url: raise ValueError('Unexpected metadata redirect')
  raw=response.read(2_000_001)
  if len(raw)>2_000_000: raise ValueError('Metadata byte cap')
 text=raw.decode('utf8');fields={}
 for key,value in re.findall(r'<dt[^>]*>(.*?)</dt>\s*<dd[^>]*>(.*?)</dd>',text,re.S):
  key=re.sub('<[^>]*>','',key).strip().rstrip(':')
  fields[key]=value
 def plain(key):return html.unescape(re.sub('<[^>]*>','',fields[key])).strip()
 filename=plain('File');digest=plain('SHA256')
 if not re.fullmatch(r'https://mirror\.msys2\.org/mingw/mingw64/'+re.escape(name)+r'-[A-Za-z0-9.+_-]+\.pkg\.tar\.(?:zst|xz)',urllib.parse.unquote(filename)):raise ValueError('Unexpected package URL: '+name+' '+filename)
 if not re.fullmatch('[a-f0-9]{64}',digest):raise ValueError('Missing package SHA256')
 dependencies=re.findall(r'/packages/('+PREFIX+r'[A-Za-z0-9+_.-]+)',fields.get('Dependencies',''))
 return {'name':name,'version':plain('Version'),'metadataUrl':url,'url':filename,'sha256':digest,'compressedSizeDeclared':plain('Package Size'),'extractedSizeDeclared':plain('Installed Size'),'dependencies':dependencies}

if __name__=='__main__':
 pending=[PREFIX+'bcftools'];items={}
 while pending:
  name=pending.pop(0)
  if name in items:continue
  if len(items)>=40:raise ValueError('Closure exceeds metadata request cap')
  item=metadata(name);items[name]=item;pending.extend(item['dependencies'])
 print(json.dumps({'scope':'Metadata plan only; rounded official sizes, no artifact acquired or executed.','packages':list(items.values())},indent=2))
