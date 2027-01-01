// All public views open the same form on demand. No upload or spam check
// code runs in the viewer itself. The Pages mirror uses the Worker form.
(() => {
  let panel, frame, origin, trigger, busy=false, result, notice, dismissal;
  function dismissSuccess() {
    clearTimeout(dismissal);
    dismissal=setTimeout(()=>{
      if (result!=='sent') return;
      if (panel.open) panel.close();
      else {
        frame.remove();
        result=null;
        status();
      }
    },2000);
  }
  function show(from) {
    trigger=from;
    trigger.setAttribute('aria-expanded','true');
    notice.hidden=true;
    panel.showModal();
    if (result==='sent') dismissSuccess();
  }
  function status() {
    if (panel.open) return;
    notice.hidden=!busy && !result;
    notice.textContent=busy?'Sending photos…':result==='sent'?'Submission received ✓':'Check your submission';
  }
  document.addEventListener('click',event=>{
    const link=event.target.closest('[data-evidence]');
    if (!link || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (busy || result==='error') return show(link);
    clearTimeout(dismissal);
    if (frame?.isConnected) frame.remove();
    result=null;
    const url=new URL(link.href);
    if (location.protocol==='file:') {
      const hash=url.hash;
      url.href='https://openausairport.com/evidence/';
      url.hash=hash;
    }
    origin=url.origin;
    url.searchParams.set('panel','1');
    if (!panel) {
      panel=document.createElement('dialog');
      panel.id='photo-dialog';
      panel.setAttribute('aria-label','Help build Open AUS');
      panel.innerHTML='<button type="button" aria-label="Close photo panel">×</button>';
      panel.firstChild.onclick=()=>panel.close();
      panel.onclick=e=>{ if (e.target===panel) panel.close(); };
      panel.onclose=()=>{
        clearTimeout(dismissal);
        trigger.removeAttribute('aria-expanded');
        if (!busy) {
          frame.remove();
          result=null;
        }
        status();
      };
      notice=document.createElement('button');
      notice.id='photo-status';
      notice.setAttribute('aria-live','polite');
      notice.onclick=()=>show(trigger);
      document.body.append(panel,notice);
    }
    frame=document.createElement('iframe');
    frame.title='Share airport photos';
    frame.src=url.href;
    panel.style.setProperty('--photo-height','340px');
    panel.classList.toggle('at-tools',!!link.closest('.ui-tools,.walk-options'));
    panel.append(frame);
    show(link);
  });
  window.addEventListener('message',event=>{
    if (!frame?.isConnected || event.source!==frame.contentWindow || event.origin!==origin) return;
    const data=event.data;
    if (data?.type!=='aus-photo') return;
    if (Number.isFinite(data.height)) panel.style.setProperty('--photo-height',Math.ceil(data.height)+'px');
    if (data.state==='close') panel.close();
    if (['sending','sent','error'].includes(data.state)) {
      busy=data.state==='sending';
      result=busy?null:data.state;
      status();
      if (result==='sent') dismissSuccess();
    }
  });
})();
