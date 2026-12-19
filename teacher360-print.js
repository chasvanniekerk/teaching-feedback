/* Render print-only copies at a predictable size. No requests, storage or data changes. */
(() => {
  'use strict';
  const chartIds = ['a', 'b', 'timingChart'];
  const clone = value => JSON.parse(JSON.stringify(value));
  const wrapLabel = label => {
    const lines = [];
    for (const word of String(label).split(/\s+/)) {
      if (!lines.length || (lines[lines.length - 1] + ' ' + word).length > 24) lines.push(word);
      else lines[lines.length - 1] += ' ' + word;
    }
    return lines;
  };

  function clearPrintCopies() {
    document.querySelectorAll('.teacher360-print-chart').forEach(canvas => canvas.remove());
    document.querySelectorAll('.teacher360-print-source').forEach(canvas => canvas.classList.remove('teacher360-print-source'));
    document.querySelector('.teacher360-timing-chart')?.classList.remove('teacher360-no-timing');
  }

  function preparePrint() {
    clearPrintCopies();
    if (typeof Chart === 'undefined' || typeof Chart.getChart !== 'function') return;
    for (const id of chartIds) {
      const source = document.getElementById(id);
      if (!source) continue;
      const original = Chart.getChart(source);
      if (!original) {
        if (id === 'timingChart') source.parentElement.classList.add('teacher360-no-timing');
        continue;
      }
      // Use the same values and series colours as the interactive chart. Wrap
      // full radar labels instead of truncating them, and include every series.
      const radar = original.config.type === 'radar';
      const data = clone(original.data);
      const options = clone(original.config.options);
      if (radar) {
        data.labels = data.labels.map(wrapLabel);
        for (const dataset of data.datasets) {
          dataset.borderWidth = 1.25;
          dataset.pointRadius = 1.75;
          dataset.pointBorderWidth = 0.75;
        }
        options.scales.r.pointLabels.font.size = 12;
        options.scales.r.pointLabels.color = '#18212b';
        options.scales.r.ticks.color = '#46515c';
        options.layout = { padding: 8 };
        options.plugins.legend.labels = { ...options.plugins.legend.labels, font: { size: 12 }, color: '#18212b' };
      }
      options.responsive = false;
      options.maintainAspectRatio = false;
      options.animation = false;
      options.devicePixelRatio = radar ? 3 : 2;

      const offscreen = document.createElement('canvas');
      offscreen.width = 720;
      offscreen.height = radar ? 446 : 185;
      let rendered;
      try {
        rendered = new Chart(offscreen, { type: original.config.type, data, options });
        const copy = document.createElement('canvas');
        copy.width = offscreen.width;
        copy.height = offscreen.height;
        copy.className = 'teacher360-print-chart';
        copy.getContext('2d').drawImage(offscreen, 0, 0);
        source.after(copy);
        source.classList.add('teacher360-print-source');
      } catch (error) {
        // Keep the original chart available if a print copy cannot be made.
        console.warn('Teacher360 print chart unavailable', id, error);
      } finally {
        rendered?.destroy();
      }
    }
  }

  window.addEventListener('beforeprint', preparePrint);
  window.addEventListener('afterprint', clearPrintCopies);
})();
