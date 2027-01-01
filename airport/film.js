/* The 30-second guide to following a flight. ui.js mounts it with the interface.

   Nothing loads until someone asks for it. The guide is then fetched whole and played from memory, because the host
   answers a request for part of a file with all of it, and Safari will not play a video served that way.

     ?film=1   open the guide, for checking */
(function () {
  const AUS = (window.AUS = window.AUS || {});
  const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.500 6.500l11 11M17.500 6.500l-11 11"/></svg>';
  const WORDS = '30-second silent guide to following taxi, takeoff and landing in the recorded replay.';

  AUS.film = function ({ root, controls, requestDraw }) {
    root.insertAdjacentHTML('beforeend', `
      <dialog class="ui-film" aria-label="How to follow a flight">
        <div class="film-preview">Follow a flight <button type="button" aria-live="polite">Return to airport</button></div>
        <video controls muted playsinline aria-label="${WORDS}"></video>
        <p role="status"></p>
        <button class="play" type="button" hidden>Play guide</button>
        <button class="ui-x" aria-label="Close the guide">${CLOSE}</button>
      </dialog>`);
    const box = root.querySelector('.ui-film'), video = box.querySelector('video'), note = box.querySelector('p'), start = box.querySelector('.play');
    let url = '', loading = null, rotating = false;

    // A successful HTTP response can still contain unplayable content.
    // Drop the failed blob so opening the player again retries the download.
    function failed() {
      start.hidden = true;
      if (url) {
        URL.revokeObjectURL(url);
        url = '';
        video.removeAttribute('src');
        video.load();
      }
      if (box.open) note.textContent = 'The guide could not load. Close this and try again.';
    }
    video.addEventListener('error', failed);

    async function fetchFilm(path,signal) {
      const r = await fetch(path, { signal });
      if (!r.ok || !r.body) throw Error('The guide did not load');
      const size = Number(r.headers.get('content-length')) || 0, parts = [], reader = r.body.getReader();
      for (let got = 0; ;) {
        const { done, value } = await reader.read();
        if (done) break;
        parts.push(value); got += value.length;
        if (size) note.textContent = 'Loading ' + Math.min(100, Math.round(got / size * 100)) + '%';
      }
      return URL.createObjectURL(new Blob(parts, { type: 'video/mp4' }));
    }
    async function open() {
      if (box.open) return;
      box.showModal();
      // Keep the live clock running during the optional startup film.
      rotating = controls.autoRotate;
      controls.autoRotate = false;
      const mine = loading = new AbortController();
      try {
        if (!url) {
          note.textContent = 'Loading';
          const downloaded=await fetchFilm('film/follow.mp4',mine.signal);
          if(mine.signal.aborted){ URL.revokeObjectURL(downloaded); return; }
          url=downloaded;
        }
        if (!box.open || mine.signal.aborted) return;
        note.textContent = '';
        if (!video.src) video.src = url;
        video.currentTime = 0;
        await video.play().catch((e) => { if (!mine.signal.aborted && box.open && url && e.name === 'NotAllowedError') { start.hidden = false; start.focus(); } });
      } catch {
        if (!mine.signal.aborted) failed();
      }
    }
    box.addEventListener('close', () => {
      loading?.abort();
      video.pause();
      start.hidden = true;
      note.textContent = '';
      if (rotating) {
        controls.autoRotate = true;
        requestDraw();
      }
    });
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    box.addEventListener('keydown', (e) => e.stopPropagation());   // the airport's own keys stay out of it
    start.onclick = () => video.play().catch(failed);
    video.addEventListener('play', () => { start.hidden = true; });
    box.querySelector('.ui-x').onclick = () => box.close();
    box.querySelector('.film-preview button').onclick = () => box.close();
    if (new URLSearchParams(location.search).get('film') === '1') open();
    return { open };
  };
})();
