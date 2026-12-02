// @file_name = MS_Teams_Download_Viewed_Image.js
// @author = Kardo Rostam
// @version = 1.0_2026-12-02
// @created = 2026-12-02 16:08

// Saves the image open in the MS Teams image viewer (Teams in the
// browser), where the image is a blob and right-click saving does not work.
// The file is named after the image, with the date and time it was posted
// in front: 2026-12-02_14-23_picture.jpg. Not a userscript: paste it into
// the console when needed.
//
// How to use:
//   1. Open the image in the Teams viewer and leave it on screen.
//   2. Press F12, open the Console tab, paste this and press Enter.
//      (Firefox may first ask you to type "allow pasting".)
//   3. The console shows the file name and the image size; check that the
//      size is the one you expected.
//   4. For the next image, move to it in the viewer and run it again.
//
// Which image: the largest one visible on screen. The name and the posted
// time come from the viewer's header ("picture.jpg | Today 2:23 PM").
// Today, yesterday, weekdays and dates are understood, in English and
// Swedish; when the time cannot be read, the file keeps its own name and
// the console says so.
//
// It only reads the image the page has already loaded; it changes nothing.

(() => {
  const img = [...document.images]
    .filter(i => i.complete && i.naturalWidth && i.getBoundingClientRect().width)
    .sort((a, b) => {
      const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
      return rb.width * rb.height - ra.width * ra.height;
    })[0];
  if (!img) return console.warn('No image found on screen');

  // The header: the file name, then the posted time.
  const header = document.body.innerText.match(/([\w().\- ]+\.(?:jpe?g|png|gif|webp))([^]{0,80})/i);
  const name = header ? header[1].trim() : 'teams-image.jpg';
  const when = header ? header[2].replace(/[\n|]+/g, ' ') : '';

  const posted = (() => {
    const now = new Date();
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let found = false;
    const time = when.match(/(\d{1,2})[:.](\d{2})\s*([AP]M)?/i);
    const rest = time ? when.replace(time[0], ' ') : when;
    const weekdays = [
      ['sunday', 'söndag'], ['monday', 'måndag'], ['tuesday', 'tisdag'], ['wednesday', 'onsdag'],
      ['thursday', 'torsdag'], ['friday', 'fredag'], ['saturday', 'lördag']
    ];
    const months = ['jan', 'feb', 'mar', 'apr', 'ma', 'jun', 'jul', 'aug', 'sep', 'o', 'nov', 'dec'];
    const monthIndex = word => {
      const w = word.toLowerCase();
      if (/^(may|maj)/.test(w)) return 4;
      if (/^(oct|okt)/.test(w)) return 9;
      return months.findIndex((m, i) => i !== 4 && i !== 9 && w.startsWith(m));
    };
    // Month before day in this browser's dates (11/27) or after (27/11).
    const monthFirst = new Intl.DateTimeFormat().formatToParts(new Date(2000, 10, 22))
      .findIndex(p => p.type === 'month') < new Intl.DateTimeFormat().formatToParts(new Date(2000, 10, 22))
      .findIndex(p => p.type === 'day');
    const setDate = (y, m, d) => {
      if (!y) {
        y = now.getFullYear();
        if (new Date(y, m, d) > now) y -= 1;
      }
      day.setFullYear(y < 100 ? 2000 + y : y, m, d);
      found = true;
    };

    let m;
    if (/\b(today|idag)\b/i.test(rest)) {
      found = true;
    } else if (/\b(yesterday|igår)/i.test(rest)) {
      day.setDate(day.getDate() - 1);
      found = true;
    } else if ((m = rest.match(/(\d{4})-(\d{1,2})-(\d{1,2})/))) {
      setDate(+m[1], m[2] - 1, +m[3]);
    } else if ((m = rest.match(/(\d{1,2})[\/.](\d{1,2})(?:[\/.](\d{2,4}))?/))) {
      const a = +m[1], b = +m[2], y = m[3] ? +m[3] : 0;
      // A number above 12 can only be the day.
      (b > 12 || (monthFirst && a <= 12)) ? setDate(y, a - 1, b) : setDate(y, b - 1, a);
    } else if ((m = rest.match(/([A-Za-zåäö]{3,})\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?/)) && monthIndex(m[1]) !== -1) {
      setDate(m[3] ? +m[3] : 0, monthIndex(m[1]), +m[2]);
    } else if ((m = rest.match(/(\d{1,2})\s+([A-Za-zåäö]{3,})\.?(?:\s+(\d{4}))?/)) && monthIndex(m[2]) !== -1) {
      setDate(m[3] ? +m[3] : 0, monthIndex(m[2]), +m[1]);
    } else {
      const index = weekdays.findIndex(names => names.some(n => new RegExp('\\b' + n, 'i').test(rest)));
      if (index !== -1) {
        day.setDate(day.getDate() - ((day.getDay() - index + 7) % 7 || 7));
        found = true;
      } else if (time) {
        found = true; // only a time: posted today
      }
    }
    if (!found || !time) return null;

    let hours = +time[1] % (time[3] ? 12 : 24);
    if (time[3] && /pm/i.test(time[3])) hours += 12;
    const pad = n => String(n).padStart(2, '0');
    return day.getFullYear() + '-' + pad(day.getMonth() + 1) + '-' + pad(day.getDate()) +
      '_' + pad(hours) + '-' + time[2];
  })();

  if (!posted) console.warn('Could not read the posted time from "' + when.trim() + '", keeping the file name only');
  const fileName = posted ? posted + '_' + name : name;

  fetch(img.currentSrc || img.src)
    .then(r => r.blob())
    .then(b => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      console.log('Downloaded', fileName, img.naturalWidth + 'x' + img.naturalHeight);
    });
})();
