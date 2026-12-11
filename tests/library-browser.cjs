/** Integration check against the local preview. Run with Node.js 22 and Chromium. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { resolve, dirname, join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

const preview = process.env.QUANG_AM_PREVIEW || 'http://localhost:8002/quang-am/';
const chromium = process.env.QUANG_AM_CHROMIUM || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const workspace = resolve(__dirname, '..');
const profile = fs.mkdtempSync(join(workspace, '.quang-am-local-library-test-'));
const chrome = spawn(chromium, [
  '--headless', '--disable-gpu', '--no-first-run', '--disable-sync',
  '--remote-debugging-pipe', '--user-data-dir=' + profile, 'about:blank'
], { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let serial = 0;
let buffer = '';
const pending = new Map();
const errors = [];
const requests = [];
chrome.stdio[4].setEncoding('utf8').on('data', chunk => {
  buffer += chunk;
  let end;
  while ((end = buffer.indexOf('\0')) >= 0) {
    const message = JSON.parse(buffer.slice(0, end));
    buffer = buffer.slice(end + 1);
    pending.get(message.id)?.(message);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
    if (message.method === 'Network.requestWillBeSent') requests.push(message.params.request.url);
  }
});
function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const id = ++serial;
    const timeout = setTimeout(() => reject(Error('Timeout ' + method)), 12000);
    pending.set(id, message => {
      clearTimeout(timeout);
      pending.delete(id);
      if (message.error) reject(Error(JSON.stringify(message.error)));
      else resolve(message.result);
    });
    chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
}

function makePdf(scan) {
  const content = scan ? 'q 200 0 0 150 42 300 cm /Im0 Do Q' :
    'BT /F1 16 Tf 42 750 Td (Chapter 7: Window) Tj 0 -28 Td (An original test story beside the window.) Tj ET';
  const sampleImage = '0080FF80FF0080FF00>';
  const resource = scan ? '<< /XObject << /Im0 5 0 R >> >>' : '<< /Font << /F1 5 0 R >> >>';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources ' + resource + ' /Contents 4 0 R >>',
    '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream',
    scan ? '<< /Type /XObject /Subtype /Image /Width 3 /Height 3 /ColorSpace /DeviceGray /BitsPerComponent 8 ' +
      '/Filter /ASCIIHexDecode /Length ' + sampleImage.length + ' >>\nstream\n' + sampleImage + '\nendstream' :
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'
  ];
  let body = '%PDF-1.4\n';
  const offsets = ['0000000000 65535 f '];
  for (const object of objects) {
    offsets.push(String(body.length).padStart(10,'0') + ' 00000 n ');
    body += (offsets.length - 1) + ' 0 obj\n' + object + '\nendobj\n';
  }
  return body + 'xref\n0 ' + offsets.length + '\n' + offsets.join('\n') +
    '\ntrailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + body.length + '\n%%EOF\n';
}

(async () => {
  const { targetInfos } = await send('Target.getTargets');
  let targetId = targetInfos.find(t => t.type === 'page').targetId;
  const attach = async id => (await send('Target.attachToTarget', { targetId: id, flatten: true })).sessionId;
  let sessionId = await attach(targetId);
  const page = (method, params) => send(method, params, sessionId);
  const js = async expression => {
    const response = await page('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (response.exceptionDetails) throw Error(response.exceptionDetails.exception?.description);
    return response.result.value;
  };
  async function waitFor(expression, description) {
    for (let attempt = 0; attempt < 120; attempt++) {
      try { if (await js(expression)) return; } catch {}
      await delay(100);
    }
    const debug = await js('document.body?.innerText.slice(-1600)').catch(() => '');
    throw Error('Timed out: ' + description + '\n' + debug);
  }
  await page('Page.enable');
  await page('Runtime.enable');
  await page('Network.enable');
  await send('Browser.setDownloadBehavior', { behavior:'allow', downloadPath:profile });
  await page('Page.navigate', { url: preview });
  await waitFor('document.getElementById("read-now")','online source mode');
  const legacyProgress = {
    'qa-reader.v1.chapter':'687', 'qa-reader.v1.max':'702', 'qa-reader.v1.source':'thuvien',
    'qa-reader.v2.previous':'686', 'qa-reader.v1.tienhieplau.chapter':'1360',
    'qa-reader.v2.recent':JSON.stringify([{ chapter:687, source:'thuvien', at:Date.now() }])
  };
  await js(`Object.entries(${JSON.stringify(legacyProgress)}).forEach(([key,value])=>localStorage.setItem(key,value))`);
  await page('Page.navigate', { url: preview + 'library.html' });
  await waitFor('navigator.serviceWorker.controller', 'Service Worker');
  assert.equal(await js('navigator.serviceWorker.getRegistration().then(r=>r.scope)'),preview);
  const manifest = await page('Page.getAppManifest');
  assert.equal(manifest.url,preview+'manifest.webmanifest');
  assert.deepEqual(manifest.errors,[]);
  for (const width of [390,768,1280]) {
    await page('Emulation.setDeviceMetricsOverride', { width, height:850, deviceScaleFactor:1, mobile:width < 600 });
    await waitFor('innerWidth==='+width,'viewport');
    assert.equal(await js('document.documentElement.scrollWidth'), await js('document.documentElement.clientWidth'));
  }
  await js(`(async()=>{
    const {zipSync,strToU8}=await import('./vendor/fflate.mjs');
    const pack=(items)=>zipSync(Object.fromEntries(Object.entries(items).map(([key,value])=>[key,strToU8(value)])));
    const docx=pack({'word/document.xml':'<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>Chương 3: Trăng mới</w:t></w:r></w:p><w:p><w:r><w:t>Văn bản DOCX tiếng Việt.</w:t></w:r></w:p></w:body></w:document>'});
    const epub=pack({'META-INF/container.xml':'<container><rootfiles><rootfile full-path="OPS/content.opf"/></rootfiles></container>',
    'OPS/content.opf':'<package><metadata><title>Tủ sách kiểm thử</title></metadata><manifest><item id="a" href="first.xhtml"/><item id="b" href="two.xhtml"/></manifest><spine><itemref idref="b"/><itemref idref="a"/></spine></package>',
    'OPS/first.xhtml':'<h1>Chương 3: Trăng mới</h1><p>Phiên bản EPUB khác nội dung.</p><script>window.documentExecuted=true</script><img src="https://example.invalid/private-test" onerror="window.documentExecuted=true">',
    'OPS/two.xhtml':'<h1>Chương 5: Trăng mới</h1><p>Hai chương có chung tiêu đề.</p>'});
    const txt='Chương 1: Đêm trắng\\n'+Array.from({length:100},(_,i)=>'Đoạn '+i+' — Một trang truyện thử nghiệm dài để kiểm thử đoạn văn, dấu trang và khôi phục chính xác.').join('\\n\\n');
    const extras=['Chương 3: Tựa khác\\nVăn bản DOCX tiếng Việt.', ${JSON.stringify(makePdf(false))}, ${JSON.stringify(makePdf(true))}];
    const fixtures=[[txt,'truyen.txt'],[docx,'bai.docx'],[epub,'tap.epub'],[extras[0],'trung.txt'],[extras[1],'text.pdf'],[extras[2],'scan.pdf']];
    const files=new DataTransfer();
    for(const [data,name] of fixtures)files.items.add(new File([data],name));
    const input=document.getElementById('document-files');
    input.files=files.files;input.dispatchEvent(new Event('change'));
  })()`);
  await waitFor('!document.getElementById("confirm-import").disabled','document preview');
  const message = await js('document.getElementById("import-message").textContent');
  assert.match(message, /1 mục trùng/);
  assert.match(message, /Chưa có chương 2, 4, 6/);
  assert.match(message, /Cùng số chương, khác nội dung: 3/);
  assert.match(await js('document.getElementById("import-items").textContent'), /bản scan/);
  assert.equal(await js('document.querySelectorAll(".book-card").length'), 0);
  await js('document.getElementById("confirm-import").click()');
  await waitFor('document.querySelectorAll(".book-card").length===1','new book');
  assert.match(await js('document.querySelector(".book-card").textContent'), /5 mục đọc/);
  await js('document.querySelector(".book-card button").click()');
  await waitFor('document.getElementById("reading-title").textContent.includes("Đêm trắng") && document.getElementById("reading-progress").textContent.startsWith("Mục")','open first chapter');
  for (const width of [390,768,1280]) {
    await page('Emulation.setDeviceMetricsOverride', { width, height:850, deviceScaleFactor:1, mobile:width < 600 });
    await waitFor('innerWidth==='+width,'reader viewport');
    assert.equal(await js('document.querySelector(".reader-toolbar").scrollWidth'), await js('document.querySelector(".reader-toolbar").clientWidth'));
  }
  await js('document.getElementById("toggle-fullscreen").click()');
  await waitFor('document.getElementById("toggle-fullscreen").getAttribute("aria-pressed")==="true"','focus or fullscreen');
  await js('document.getElementById("toggle-fullscreen").click()');
  await waitFor('document.getElementById("toggle-fullscreen").getAttribute("aria-pressed")==="false"','exit focus or fullscreen');
  await js('document.getElementById("reader-scroll").scrollTop=1550');
  await delay(500);
  const scrollBefore=await js('document.getElementById("reader-scroll").scrollTop');
  assert.ok(scrollBefore>1000);
  const reopened = await send('Target.createTarget', { url: 'about:blank' });
  assert.equal((await send('Target.closeTarget', { targetId })).success, true);
  targetId = reopened.targetId;
  sessionId = await attach(targetId);
  await page('Page.enable');
  await page('Runtime.enable');
  await page('Network.enable');
  await page('Emulation.setDeviceMetricsOverride', { width:1280, height:850, deviceScaleFactor:1, mobile:false });
  await page('Page.navigate', { url: preview + 'library.html' });
  await waitFor('document.querySelector(".book-card button")','reopened library');
  await js('document.querySelector(".book-card button").click()');
  await waitFor('document.getElementById("reader-scroll").scrollTop>1000','restored reading location');
  assert.ok(Math.abs(await js('document.getElementById("reader-scroll").scrollTop')-scrollBefore)<3);
  await js('document.getElementById("toggle-toc").click();document.getElementById("chapter-search").value="phien ban epub";document.getElementById("chapter-search").dispatchEvent(new Event("input"))');
  await waitFor('document.querySelectorAll("#reader-toc button").length===1','search by text without accents');
  await js('document.querySelector("#reader-toc button").click()');
  await waitFor('document.getElementById("reading-text").textContent.includes("Phiên bản EPUB")','open search result');
  assert.equal(await js('Boolean(window.documentExecuted)'),false);
  assert.equal(requests.some(url=>url.includes('example.invalid')),false);
  await js(`(()=>{
    const get=id=>document.getElementById(id);
    get('reader-theme').value='dark';get('reader-theme').dispatchEvent(new Event('change'));
    get('close-reader').click();
    const files=new DataTransfer();
    files.items.add(new File(['Chương 2: Ngọn gió\\nĐoạn truyện bổ sung tự tạo.'],'bo-sung.txt'));
    const input=get('document-files');input.files=files.files;input.dispatchEvent(new Event('change'));
  })()`);
  await waitFor('!document.getElementById("confirm-import").disabled','supplement preview');
  await js('const target=document.getElementById("target-book");target.selectedIndex=1;target.dispatchEvent(new Event("change"));document.getElementById("confirm-import").click()');
  await waitFor('document.querySelector(".book-card")?.textContent.includes("7 tài liệu")','supplement to existing book');
  assert.equal(await js('document.querySelectorAll(".book-card").length'),1);
  await js(`(async()=>{
    const stale=await caches.open('quang-am-github-pre-upgrade-test');
    await stale.put('./library.html',new Response('Previous version'));
    const registration=await navigator.serviceWorker.getRegistration();
    await registration.unregister();
  })()`);
  await page('Page.reload');
  await waitFor('caches.keys().then(keys=>navigator.serviceWorker.controller && !keys.includes("quang-am-github-pre-upgrade-test"))','updated offline cache');
  await waitFor('document.querySelector(".book-card")?.textContent.includes("7 tài liệu")','books survived offline cache update');
  assert.deepEqual(await js(`Object.fromEntries(${JSON.stringify(Object.keys(legacyProgress))}.map(key=>[key,localStorage.getItem(key)]))`),legacyProgress);
  await js('document.getElementById("export-library").click()');
  const downloaded = await (async()=>{
    for(let attempt=0;attempt<80;attempt++){
      const name=fs.readdirSync(profile).find(name=>/^quang-am-thu-vien-.*\.zip$/.test(name));
      if(name)return fs.readFileSync(join(profile,name));
      await delay(100);
    }
    throw Error('Backup file was not produced');
  })();
  const another = new URL(preview);
  another.hostname = another.hostname === 'localhost' ? '127.0.0.1' : 'localhost';
  await page('Page.navigate', { url: new URL('library.html',another).href });
  await waitFor('navigator.serviceWorker.controller && !document.querySelector(".book-card")','separate origin');
  await js(`(()=>{
    const files=new DataTransfer();files.items.add(new File(['not a backup'],'damaged.zip'));
    const input=document.getElementById('backup-library');input.files=files.files;input.dispatchEvent(new Event('change'));
  })()`);
  await waitFor('document.getElementById("import-message").textContent.includes("bị hỏng")','corrupted backup rejected');
  assert.equal(await js('document.getElementById("confirm-import").disabled'),true);
  await js('document.getElementById("cancel-import").click()');
  await js(`(()=>{
    const bytes=Uint8Array.from(atob('${downloaded.toString('base64')}'),letter=>letter.charCodeAt(0));
    const files=new DataTransfer();files.items.add(new File([bytes],'backup.zip'));
    const input=document.getElementById('backup-library');input.files=files.files;input.dispatchEvent(new Event('change'));
  })()`);
  await waitFor('!document.getElementById("confirm-import").disabled','backup validation');
  await js('document.getElementById("confirm-import").click()');
  await waitFor('document.querySelector(".book-card button")','restored library');
  await page('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await page('Page.reload');
  await waitFor('!navigator.onLine && document.querySelector(".book-card button")','offline shell and library');
  await js('document.querySelector(".book-card button").click();document.getElementById("toggle-toc").click()');
  await waitFor('[...document.querySelectorAll("#reader-toc button")].some(node=>node.textContent.includes("scan.pdf"))','offline PDF reference');
  assert.equal(await js('document.getElementById("reader-dialog").dataset.theme'),'dark');
  await js('[...document.querySelectorAll("#reader-toc button")].find(node=>node.textContent.includes("scan.pdf")).click()');
  await waitFor('document.getElementById("reading-progress").textContent==="Trang 1/1"','original scan renders offline');
  assert.ok(await js('document.querySelector("#pdf-paper canvas").width>0'));
  await page('Page.navigate', { url: another.href });
  await waitFor('document.getElementById("read-now")?.href.includes("truyenhay.app")','legacy mode offline shell');
  assert.equal(errors.length,0,JSON.stringify(errors));
  console.log('Chromium PASS: four formats, duplicates/gaps/conflicts, safe EPUB, location restored after closing the tab, supplements, backup, and offline reading.');
})().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{
  chrome.kill();
  await delay(300);
  if(dirname(resolve(profile))===workspace) fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:100});
});
