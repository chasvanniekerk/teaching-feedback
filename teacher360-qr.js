/* Respondent-only QR sharing. Generated locally; no tracking or remote QR service. */
(() => {
  'use strict';
  const lang = document.documentElement.lang;
  const words = ({
    nl: ['Deel de vragenlijst', 'Scan om feedback te geven', 'Volledig scherm', 'Download QR-code', 'Sluiten', 'QR-code voor de vragenlijst', 'De QR-code kon niet worden geladen. Gebruik de vragenlijstlink.'],
    es: ['Comparte la encuesta', 'Escanea para dar tu opinión', 'Pantalla completa', 'Descargar código QR', 'Cerrar', 'Código QR de la encuesta', 'No se pudo cargar el código QR. Utiliza el enlace de la encuesta.']
  })[lang] || ['Share the survey', 'Scan to give feedback', 'Full screen', 'Download QR code', 'Close', 'Survey QR code', 'The QR code could not be loaded. Use the survey link.'];
  let dialog;
  function respondentURL(value) {
    const url = new URL(value, location.href);
    if (url.origin !== location.origin || !/^\/survey(?:-nl|-es)?\.html$/.test(url.pathname) || !/^[A-F0-9]{8}$/.test(url.searchParams.get('s') || '')) throw new Error('Invalid respondent link');
    url.search = '?s=' + url.searchParams.get('s');
    url.hash = '';
    return url;
  }
  function draw(url, size) {
    const qr = qrcode(0, 'M');
    qr.addData(url.href); qr.make();
    const count = qr.getModuleCount(), scale = Math.max(1, Math.floor(size / (count + 8)));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = (count + 8) * scale;
    canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', words[5]);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.fillStyle = '#000';
    for (let y = 0; y < count; y++) for (let x = 0; x < count; x++) if (qr.isDark(y, x)) ctx.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
    return canvas;
  }
  function mount(value, host) {
    if (!host || host.dataset.qrReady) return;
    try {
      const url = respondentURL(value);
      const title = document.createElement('h2'); title.textContent = words[0];
      const caption = document.createElement('p'); caption.textContent = words[1];
      const canvas = draw(url, 280);
      const controls = document.createElement('div');
      const show = document.createElement('button'); show.type = 'button'; show.textContent = words[2];
      const download = document.createElement('button'); download.type = 'button'; download.textContent = words[3];
      download.onclick = () => { const a = document.createElement('a'); a.href = draw(url, 1200).toDataURL('image/png'); a.download = 'Teacher360-' + url.searchParams.get('s') + '-QR.png'; a.click(); };
      show.onclick = async () => {
        if (!dialog) { dialog = document.createElement('dialog'); dialog.className = 'teacher360-qr-dialog'; document.body.append(dialog); }
        dialog.replaceChildren();
        const heading = document.createElement('h1'); heading.textContent = words[1];
        const link = document.createElement('a'); link.href = url.href; link.textContent = url.href;
        const close = document.createElement('button'); close.type = 'button'; close.textContent = words[4];
        const finish = () => { if (document.fullscreenElement === dialog) document.exitFullscreen().catch(() => {}); };
        dialog.onclose = () => { finish(); show.focus(); };
        close.onclick = () => dialog.close();
        dialog.append(heading, draw(url, 1000), link, close); dialog.showModal();
        try { if (dialog.requestFullscreen) await dialog.requestFullscreen(); } catch (_) { /* Large modal remains available. */ }
      };
      controls.append(show, download); host.append(title, caption, canvas, controls); host.dataset.qrReady = 'true';
    } catch (_) { host.textContent = words[6]; }
  }
  window.Teacher360QR = { mount };
})();
