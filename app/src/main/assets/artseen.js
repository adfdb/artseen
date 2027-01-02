'use strict';
const byId = id => document.getElementById(id);
// An icon from the set at the top of the page; the button around it carries the name.
const icon = (name, extra = '') => `<svg class="icon${extra ? ' ' + extra : ''}" aria-hidden="true" focusable="false"><use href="#i-${name}"/></svg>`;
const artForm = byId('art-form');
const groupForm = byId('group-form');
const artDialog = byId('art-dialog');
const groupDialog = byId('group-dialog');
const addMenu = byId('add-menu');
const visitPicker = byId('visit-picker');
const splitDialog = byId('split-dialog');
const shareMenu = byId('share-menu');
const field = (form, name) => form.elements.namedItem(name);
const id = () => globalThis.crypto?.randomUUID?.() || `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
// Web addresses in plain text (a description) as links that open outside the app; the rest escaped.
// http(s):// or www. not inside a word or an email address; a pair of brackets can be part of one
// (Wikipedia), a full stop or comma after it is not. Each step takes one character or one bracket
// pair, which never start alike, so a long near-miss cannot make it slow.
const LINK_IN_TEXT = /(?<![\p{L}\p{N}@.\/-])(?:https?:\/\/|www\.)(?:[^\s<>()"“”]|\([^\s<>()"“”]{0,500}\)){1,2048}/giu;
function linkedText(value) {
  const text = String(value ?? '');
  let html = '', from = 0;
  for (const match of text.matchAll(LINK_IN_TEXT)) {
    const address = match[0].replace(/[.,;:!?'’]+$/, ''), href = /^www\./i.test(address) ? `https://${address}` : address;
    if (/^(?:https?:\/\/|www\.)$/i.test(address)) continue;
    html += `${escapeHtml(text.slice(from, match.index))}<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(address)}</a>`;
    from = match.index + address.length;
  }
  return html + escapeHtml(text.slice(from));
}
const textKey = value => String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
const count = (n, singular, plural = singular + 's') => `${n} ${n === 1 ? singular : plural}`;
const groupName = type => type === 'session' ? 'gallery visit' : 'collection';
const byTime = (a, b) => (a.taken || a.added) - (b.taken || b.added);
const shortDate = time => new Date(time).toLocaleDateString(undefined, {day:'numeric',month:'short',year:'numeric'});
// A visit's day ("2025-11-08") as "8 Nov 2025"; noon, so no time zone moves it to another day.
const dayDate = date => /^\d{4}-\d{2}-\d{2}$/.test(date || '') ? shortDate(`${date}T12:00`) : date || '';
const geoLink = place => `geo:${place.lat},${place.lon}?q=${place.lat},${place.lon}`;
const hasPlace = place => Number.isFinite(place?.lat) && Number.isFinite(place?.lon);
const coords = place => `${place.lat.toFixed(5)}, ${place.lon.toFixed(5)}`;
const placeSources = {photo:'from the photo',device:'where you added it',named:'saved place',manual:'set on map'};
const NEARBY_M = 250;
// An artwork in a visit keeps its own map position only if it is further than this from the visit's.
const SAME_PLACE_M = 300;
function ownSpot(spot, sessionId) {
  const visit = groups.find(group => group.id === sessionId && group.type === 'session');
  return hasPlace(spot) && hasPlace(visit?.place) && distance(spot, visit.place) <= SAME_PLACE_M ? undefined : spot;
}
const formatDistance = metres => metres < 1000 ? `${Math.round(metres / 10) * 10} m` : `${(metres / 1000).toFixed(1)} km`;
function distance(a, b) {
  const rad = Math.PI / 180, dLat = (b.lat - a.lat) * rad, dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}
// Place names you have used before (visit places and artwork places), with a map position where known.
function knownPlaces() {
  const named = new Map();
  const add = (name, spot) => {
    const key = textKey(name).trim();
    if (!key) return;
    const had = named.get(key);
    if (!had || (!hasPlace(had) && hasPlace(spot))) named.set(key, hasPlace(spot) ? {name,lat:spot.lat,lon:spot.lon} : {name});
  };
  groups.forEach(group => group.type === 'session' && add(group.venue, group.place));
  works.forEach(work => add(work.place?.name, work.place));
  return [...named.values()].sort((a, b) => a.name.localeCompare(b.name));
}
const knownPlace = name => knownPlaces().find(place => textKey(place.name).trim() === textKey(name).trim());
function nearestPlace(spot) {
  let best;
  for (const place of knownPlaces()) {
    if (!hasPlace(place)) continue;
    const metres = distance(spot, place);
    if (metres <= NEARBY_M && (!best || metres < best.metres)) best = {...place,metres};
  }
  return best;
}
// Up to five earlier names matching what you type, as buttons under the field. Nothing shows
// until you type, so a long list never gets in the way of entering a new name.
const MAX_CHIPS = 5;
function suggestAsYouType(input, box, names) {
  const show = () => {
    const typed = textKey(input.value).trim();
    if (!typed || input.disabled) {
      box.hidden = true;
      return;
    }
    const scored = [];
    for (const name of names()) {
      const key = textKey(name);
      if (key === typed) continue;
      const rank = key.startsWith(typed) ? 0 : key.split(/[\s,.-]+/).some(word => word.startsWith(typed)) ? 1
        : key.includes(typed) ? 2 : -1;
      if (rank >= 0) scored.push({name,rank});
    }
    scored.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
    const chosen = scored.slice(0, MAX_CHIPS);
    box.innerHTML = chosen.map(({name}) => `<button type="button" data-chip="${escapeHtml(name)}">${escapeHtml(name)}</button>`).join('');
    box.hidden = !chosen.length;
  };
  input.addEventListener('input', show);
  input.addEventListener('focus', show);
  input.addEventListener('blur', () => setTimeout(() => {box.hidden = true;}, 200));
  // Keep the keyboard open while a suggestion is tapped.
  box.addEventListener('pointerdown', event => event.preventDefault());
  box.addEventListener('click', event => {
    const name = event.target.closest('[data-chip]')?.dataset.chip;
    if (!name) return;
    input.value = name;
    box.hidden = true;
    input.dispatchEvent(new Event('change'));
  });
}
const placeNames = () => knownPlaces().map(place => place.name);
function fillPlaceList() {
  for (const box of ['artist-chips','place-chips','venue-chips']) byId(box).hidden = true;
}
// Suggests a place name you have used near this position, if the name field is still empty.
function suggestName(input, spot) {
  if (input.value.trim() || !hasPlace(spot)) return;
  const near = nearestPlace(spot);
  if (near) input.value = near.name;
}
// Typing a known place name gives a draft without a map position that place's position.
function adoptNamed(draft, input, render) {
  if (hasPlace(draft.place) || draft.locating) return;
  const known = knownPlace(input.value);
  if (hasPlace(known)) {
    draft.place = {lat:known.lat,lon:known.lon,source:'named'};
    render();
  }
}
// One line of place controls, shared by the artwork and visit forms.
function placeLine(draft, inherited = '') {
  const place = draft.place;
  const text = draft.locating ? 'Finding your location…'
    : hasPlace(place) ? `📍 <a href="${geoLink(place)}">${coords(place)}</a> · ${placeSources[place.source] || ''}`
    : inherited || 'No map position';
  return `<span>${text}</span>
    ${draft.locating ? '' : '<button type="button" data-place="here">Use current location</button>'}
    ${globalThis.L ? '<button type="button" data-place="map">Set on map</button>' : ''}
    ${hasPlace(place) ? '<button type="button" data-place="clear">Remove</button>' : ''}`;
}
async function useHere(draft, asked, isCurrent, render, nameInput) {
  if (draft.locating) return;
  draft.locating = true;
  render();
  const here = await locateDevice();
  draft.locating = false;
  if (!isCurrent()) return;
  if (here && (asked || draft.place === undefined)) {
    draft.place = {...here,source:'device'};
    suggestName(nameInput, draft.place);
  } else if (!here && asked) status('Could not find your location. Check that location is on.');
  render();
}
const strip = place => hasPlace(place)
  ? {lat:place.lat,lon:place.lon,source:place.source,...(place.accuracy && {accuracy:place.accuracy})} : undefined;
// Artist as shown: a name, "Unknown artist", or nothing when not filled in yet.
const artistOf = work => work.artistUnknown ? 'Unknown artist' : work.artist || '';
// Life dates on a label: "b. 1975", "born 1975", "*1975", "(1932–2019)", "1932 - 2019".
// Life dates are full years ("1853–1890", "b. 1975", "1975–"); "1890–95" is when a work was made.
const LIFE_DATES = /\(?\s*(?:b\.|born|geb\.|nar\.|\*)\s*\d{4}\s*\)?|\(?\b1[5-9]\d\d\s*[–—-]\s*(?:(?:1[5-9]|20)\d\d)?(?!\s*\d)\s*\)?/i;
// "Untitled" in a few languages is a title, never a name.
const UNTITLED = /^(?:untitled|bez názvu|ohne titel|sans titre|senza titolo|sin título|zonder titel)$/i;
const NAME_PARTICLES = /^(?:van|von|der|den|de|da|di|du|la|le|del|y|and|&)$/i;
// ---------- Capitals: labels are often set in capitals, and OCR keeps them ----------
// Text with letters but none lowercase, such as "MIRA VALE".
const allCaps = text => /\p{Lu}[^]*\p{Lu}/u.test(text) && !/\p{Ll}/u.test(text);
// Roman numerals from II to XXXIX stay in capitals ("Composition VIII"); I, V and X alone are letters.
const ROMAN = /^(?=[IVX]{2})X{0,3}(?:IX|IV|V?I{0,3})$/;
const upperFirst = text => text.replace(/\p{L}/u, letter => letter.toUpperCase());
// "VINCENT VAN GOGH" → "Vincent van Gogh", "JEAN-MICHEL" → "Jean-Michel", "O'KEEFFE" → "O'Keeffe",
// "MCCARTHY" → "McCarthy", "J.M.W. TURNER" → "J.M.W. Turner".
function nameCase(text) {
  let first = true;
  return text.split(/(\s+)/).map(word => {
    if (!word.trim()) return word;
    const opening = first;
    first = false;
    if (ROMAN.test(word)) return word;
    const lower = word.toLowerCase();
    if (!opening && NAME_PARTICLES.test(lower)) return lower;
    const parts = lower.split(/([-'’.])/);
    return parts.map((part, index) => {
      if (index % 2) return part;
      // After an apostrophe only a one-letter prefix (O', D', L') takes a capital; "ARTIST'S" stays "Artist's".
      if (index && /['’]/.test(parts[index - 1]) && parts[index - 2].replace(/\P{L}/gu, '').length > 1) return part;
      const cased = upperFirst(part);
      return /^Mc\p{L}{2}/u.test(cased) ? 'Mc' + upperFirst(cased.slice(2)) : cased;
    }).join('');
  }).join('');
}
// "THE RED ROOM. STUDY II" → "The red room. Study II".
function sentenceCase(text) {
  return text.toLowerCase()
    .replace(/(^|[.!?]\s+)(\P{L}*)(\p{L})/gu, (match, before, gap, letter) => before + gap + letter.toUpperCase())
    .replace(/(?<!\p{L})[ivx]{2,}(?!\p{L})/gu, word => ROMAN.test(word.toUpperCase()) ? word.toUpperCase() : word);
}
// An artist in capitals takes the spelling already in your archive, or name case.
function fixArtist(name) {
  if (!allCaps(name)) return name;
  const known = knownArtists().find(artist => textKey(artist) === textKey(name) && !allCaps(artist));
  return known || nameCase(name);
}
const fixTitle = title => allCaps(title) ? sentenceCase(title) : title;
// An "Aa" button beside a field in capitals: one tap fixes them, a second tap brings them back.
const caseFixes = [];
function addCaseFix(input, fix, wanted = () => true) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'case-fix';
  const wrap = document.createElement('span');
  wrap.className = 'with-fix';
  input.replaceWith(wrap);
  wrap.append(input, button);
  let original = null;
  const update = () => {
    button.hidden = !wanted() || input.disabled || (original === null && !allCaps(input.value));
    button.textContent = original === null ? 'Aa' : 'AA';
    button.setAttribute('aria-label', original === null ? 'Change capitals to normal case' : 'Undo, back to capitals');
  };
  // Keep the keyboard open while the button is tapped.
  button.addEventListener('pointerdown', event => event.preventDefault());
  button.onclick = () => {
    if (original === null) [original, input.value] = [input.value, fix(input.value)];
    else [input.value, original] = [original, null];
    update();
  };
  for (const type of ['input','change']) input.addEventListener(type, () => {
    original = null;
    update();
  });
  caseFixes.push(() => {
    original = null;
    update();
  });
  update();
}
// After a field is filled in by code (opening a form, reading a label).
const refreshCaseFixes = () => caseFixes.forEach(refresh => refresh());
// Guesses artist and title from label text, with capitals fixed.
function guessLabel(text) {
  const guess = readLabel(text);
  if (guess.artist) guess.artist = fixArtist(guess.artist);
  if (guess.title) guess.title = fixTitle(guess.title);
  return guess;
}
// A year as written stays short: "c. 1890–95", "early 1960s".
const MAX_YEAR_LENGTH = 40;
// When an artwork was made, as labels give it: "1889", "c. 1660", "ca. 1890–95", "1960s", "2019-2021".
const MADE = String.raw`(?:(?:c\.|ca\.|circa|about)\s*)?\b(?:1\d{3}|20\d\d)(?:s\b|\s*[–—/-]\s*(?:\d{4}|\d{2})\b)?`;
const MADE_AT_END = new RegExp(String.raw`,\s*(${MADE})\s*$`, 'i');
// A line that starts with the year: "2024", "2024.", "2024, acrylic on linen", "c. 1660. Oil on panel" (not "1987.12" or "2024 x 30 cm").
const MADE_AT_START = new RegExp(String.raw`^(${MADE})\s*(?:$|[,.;](?:\s|$))`, 'i');
// The first year in it, for sorting: "c. 1660" → 1660, "1960s" → 1960.
const yearNumber = text => Number(/\b(1\d{3}|20\d\d)/.exec(text || '')?.[1]) || null;
// The year as found, tidied: "CA. 1890-95" → "ca. 1890–95". Years after next year are misreadings.
function madeText(found) {
  if (!found || yearNumber(found) > new Date().getFullYear() + 1) return '';
  return found.replace(/\s+/g, ' ').replace(/^(?:c|ca|circa|about)\b/i, word => word.toLowerCase())
    .replace(/(\d)\s*[—/-]\s*(\d)/, '$1–$2');
}
// Year of the artwork on a label: at the end of the title line, or starting the line after it.
// Life dates ("b. 1975", "1853–1890" beside the name) are the artist's, so lines with them are skipped.
// Gives the year and where it is: {year, line, start} (start: at the start of its line, not the end).
// Otherwise, as an educated guess, the first of the first six lines that starts with a year standing
// alone or before punctuation ("2020" above "120 x 100 cm", "2020, mixed technique"), unless it is
// life dates ("1853–1890", "1975–").
const ARTIST_DATES = /\b(?:b\.|born|geb\.|nar\.)|\*\s*\d/i;
function yearFrom(lines, title) {
  const line = lines[title] || '', next = lines[title + 1] || '';
  const end = madeText(MADE_AT_END.exec(line)?.[1]);
  if (end) return {year:end,line:title,start:false};
  const year = line && !ARTIST_DATES.test(next) && madeText(MADE_AT_START.exec(next)?.[1]);
  if (year) return {year,line:title + 1,start:true};
  for (const [index, text] of lines.slice(0, 6).entries()) {
    if (ARTIST_DATES.test(text) || LIFE_DATES.test(text)) continue;
    const guess = madeText(MADE_AT_START.exec(text)?.[1]);
    if (guess) return {year:guess,line:index,start:true};
  }
  return null;
}
// The year and what goes with it at the start of a line: "2024, " in "2024, acrylic on linen".
const MADE_LEAD = new RegExp(String.raw`^(\s*)(${MADE})\s*(?:$|[,.;]\s*)`, 'i');
// Takes the year made out of label text for the Year field: [year, the text without it]. "Soft
// architecture, 2024" loses ", 2024"; "2024, acrylic on linen" becomes "Acrylic on linen"; a line
// with only the year goes. Only the first six lines are read (a label's artist, dates, title, year),
// cut short, as a description may be long. Without a year, or if it cannot be cut out cleanly, [''] or [year, text].
function takeYear(text) {
  const lines = String(text || '').split('\n');
  const filled = lines.map((line, index) => index).filter(index => lines[index].trim()).slice(0, 6);
  const head = filled.map(index => lines[index].trim().slice(0, 200));
  const {titleLine} = readNames(head.join('\n'));
  const found = titleLine === undefined ? null : yearFrom(head, titleLine);
  if (!found) return [''];
  const index = filled[found.line], line = lines[index];
  const lead = found.start && MADE_LEAD.exec(line);
  const cut = found.start
    ? lead && madeText(lead[2]) === found.year && lead[1] + upperFirst(line.slice(lead[0].length))
    : madeText(MADE_AT_END.exec(line)?.[1]) === found.year && line.replace(MADE_AT_END, '');
  if (cut === false || cut === null || cut === undefined) return [found.year, String(text)];
  if (cut.trim()) lines[index] = cut;
  else lines.splice(index, 1);
  return [found.year, lines.join('\n')];
}
// The same in a description, where labels and notes are blocks with an empty line between them:
// the first block that reads as a label with a year.
function takeYearInText(text) {
  const parts = String(text || '').split(/(\n\s*\n)/);
  for (let i = 0; i < parts.length; i += 2) {
    const [year, rest] = takeYear(parts[i]);
    if (!year) continue;
    parts[i] = rest;
    return [year, parts.join('')];
  }
  return [''];
}
// Reads artist, title and year from label text: a name with life dates, or a name on the first line.
function readLabel(text) {
  const guess = readNames(text);
  const lines = String(text || '').split('\n').map(line => line.trim()).filter(Boolean);
  const found = guess.titleLine === undefined ? null : yearFrom(lines, guess.titleLine);
  delete guess.titleLine;
  return found ? {...guess, year:found.year} : guess;
}
function readNames(text) {
  const lines = String(text || '').split('\n').map(line => line.trim()).filter(Boolean);
  const clean = line => line.replace(/\([^)]*\)/g, '').replace(LIFE_DATES, '').replace(/[\s,;:–—-]+$/, '').trim();
  const nameLike = line => {
    const name = clean(line), words = name.split(/\s+/);
    return !!name && !/\d/.test(name) && words.length <= 5 && !UNTITLED.test(name)
      && words.every(word => /^\p{Lu}[\p{L}'’.-]*$/u.test(word) || NAME_PARTICLES.test(word));
  };
  const titleFrom = line => line ? line.replace(MADE_AT_END, '').trim() : '';
  for (let i = 0; i < Math.min(lines.length, 4); i++) {
    if (!LIFE_DATES.test(lines[i])) continue;
    // "Mira Vale" above "Czech, b. 1975": a single word or a list beside the dates is where the
    // artist is from, so the name is the line above.
    const rest = clean(lines[i]);
    const origin = !rest || !/\s/.test(rest) || rest.includes(',');
    if (i > 0 && origin && nameLike(lines[i - 1])) return {artist:clean(lines[i - 1]),title:titleFrom(lines[i + 1]),titleLine:i + 1};
    if (nameLike(lines[i])) return {artist:rest,title:titleFrom(lines[i + 1]),titleLine:i + 1};
  }
  // A year on the second line ("Blue Interval" above "2025") makes the first line the title, not a name.
  if (lines.length > 1 && nameLike(lines[0]) && lines[1].length <= 80 && !MADE_AT_START.test(lines[1])) return {artist:clean(lines[0]),title:titleFrom(lines[1]),titleLine:1};
  return {title:titleFrom(lines[0]),titleLine:0};
}
function knownArtists() {
  const names = new Map();
  works.forEach(work => work.artist && names.set(textKey(work.artist).trim(), work.artist));
  return [...names.values()].sort((a, b) => a.localeCompare(b));
}
const firstLine = text => String(text || '').split('\n').map(line => line.trim()).find(Boolean)?.slice(0,160) || '';
// A pause this long between photos starts a new artwork; quick detail shots stay together.
const GAP_MS = 40 * 1000;
const localDate = time => new Date(time - new Date(time).getTimezoneOffset() * 60000).toISOString().slice(0,10);
const sessionOf = work => groups.find(group => group.type === 'session' && group.id === work.session);
// Where an artwork is: its own place, falling back to its visit's.
function placeOf(work) {
  const session = sessionOf(work);
  const name = work.place?.name || session?.venue || '';
  const spot = hasPlace(work.place) ? work.place : hasPlace(session?.place) ? session.place : undefined;
  return name || spot ? {name,spot} : undefined;
}
// Photos picked from the gallery long after they were taken must not get today's position.
const RECENT_MS = 30 * 60 * 1000;
// Current position from the phone (the app asks for location permission the first time).
function locateDevice() {
  return new Promise(resolve => {
    if (!navigator.geolocation) { resolve(null); return; }
    navigator.geolocation.getCurrentPosition(
      ({coords}) => resolve({lat:Number(coords.latitude.toFixed(6)),lon:Number(coords.longitude.toFixed(6)),
        accuracy:Math.round(coords.accuracy)}),
      () => resolve(null), {enableHighAccuracy:true,timeout:20000,maximumAge:120000});
  });
}
let db, works = [], groups = [], photos = new Map(), view = 'session', scope = '', query = '';
// dropPhotos: photos taken out of the artwork form that you chose to delete (when you save or delete
// the artwork); the artwork's other photos taken out go back to Photos to sort, in a visit.
let dropPhotos = new Set();
let artDraft, groupDraft, photoTarget = 'draft', selected = [], reading = false, writing = false, ocrBusy = false, statusTimer;
let viewing = null, viewList = [], returnTo = '', labelling = null, shownWorks = [];
const urls = new WeakMap();
function photoUrl(blob) {
  if (!urls.has(blob)) urls.set(blob, URL.createObjectURL(blob));
  return urls.get(blob);
}
function releasePhoto(blob) {
  if (urls.has(blob)) URL.revokeObjectURL(urls.get(blob));
  urls.delete(blob);
}
// ---------- Thumbnails: small copies for grids, lists and pins ----------
// Decoding a full camera photo for a small tile is what makes long lists slow, so every stored
// photo gets a small JPEG copy (made once, in the background, and kept with the photo). Until it
// exists the tile shows the full photo and is swapped when the copy is ready.
const THUMB_WIDTH = 560;
const thumbUrgent = [], thumbLater = [], thumbQueued = new Set();
let thumbsRunning = false;
const hasThumb = photo => photo?.thumb instanceof Blob;
function thumbSrc(photo) {
  if (hasThumb(photo)) return `src="${photoUrl(photo.thumb)}"`;
  queueThumb(photo, true);
  return `src="${photoUrl(photo.blob)}" data-thumb="${escapeHtml(photo.id)}"`;
}
function queueThumb(photo, urgent = false) {
  if (!photo || hasThumb(photo) || !photos.has(photo.id)) return;
  if (thumbQueued.has(photo.id)) {
    if (!urgent) return;
    const index = thumbLater.indexOf(photo.id);
    if (index < 0) return;
    thumbLater.splice(index, 1);
  }
  thumbQueued.add(photo.id);
  (urgent ? thumbUrgent : thumbLater).push(photo.id);
  if (!thumbsRunning) setTimeout(runThumbs, 50);
}
async function makeThumb(blob) {
  const bitmap = await createImageBitmap(blob, {resizeWidth:THUMB_WIDTH,resizeQuality:'medium'});
  try {
    if (globalThis.OffscreenCanvas) {
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      canvas.getContext('2d').drawImage(bitmap, 0, 0);
      return await canvas.convertToBlob({type:'image/jpeg',quality:.8});
    }
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0);
    return await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .8));
  } finally {
    bitmap.close();
  }
}
async function runThumbs() {
  if (thumbsRunning) return;
  thumbsRunning = true;
  try {
    while (thumbUrgent.length || thumbLater.length) {
      const key = thumbUrgent.shift() || thumbLater.shift();
      thumbQueued.delete(key);
      const photo = photos.get(key);
      if (!photo || hasThumb(photo)) continue;
      let thumb;
      try {
        thumb = await makeThumb(photo.blob);
      } catch (failure) {
        console.warn('No thumbnail for', key, failure);
        continue;
      }
      if (!thumb || photos.get(key)?.blob !== photo.blob) continue;
      // Read the stored record again, so a change made meanwhile (a new visit, say) is kept.
      await commit(['photos'], tx => {
        const store = tx.objectStore('photos');
        const request = store.get(key);
        request.onsuccess = () => {
          if (request.result) store.put({...request.result,thumb});
        };
      }, false).catch(console.error);
      photo.thumb = thumb;
      const live = photos.get(key);
      if (live) live.thumb = thumb;
      document.querySelectorAll(`img[data-thumb="${CSS.escape(key)}"]`).forEach(img => {
        img.src = photoUrl(thumb);
        img.removeAttribute('data-thumb');
      });
      await new Promise(resolve => setTimeout(resolve, thumbUrgent.length ? 0 : 30));
    }
  } finally {
    thumbsRunning = false;
  }
}
function status(message) {
  clearTimeout(statusTimer);
  const el = byId('notice');
  el.textContent = message;
  el.hidden = false;
  statusTimer = setTimeout(() => { el.hidden = true; }, 3500);
}
function error(el, message = '') {
  el.textContent = message;
  el.hidden = !message;
}
// Version 1 kept photo blobs and separate detail fields on each work.
function upgradeWork(work, photoIds) {
  const details = [work.artist, [work.year,work.medium].filter(Boolean).join(', '), work.venue,
    work.tags && `Tags: ${work.tags}`, work.notes];
  return {id:work.id,sample:!!work.sample,title:work.title || '',description:details.filter(Boolean).join('\n'),
    session:work.session || '',collections:work.collections || [],added:work.added || Date.now(),photos:photoIds};
}
function openDatabase() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('artseen-archive', 3);
    req.onupgradeneeded = event => {
      for (const name of ['works', 'groups', 'settings', 'photos', 'notes', 'noteImages']) {
        if (!req.result.objectStoreNames.contains(name)) req.result.createObjectStore(name, {keyPath:'id'});
      }
      if (event.oldVersion !== 1) return;
      const tx = req.transaction;
      const old = tx.objectStore('works').getAll();
      old.onsuccess = () => old.result.forEach(work => {
        const list = (work.photos || []).map((blob, index) => ({id:`${work.id}-photo-${index}`,blob,kind:'art',
          work:work.id,session:work.session || '',added:(work.added || 0) + index}));
        list.forEach(photo => tx.objectStore('photos').put(photo));
        tx.objectStore('works').put(upgradeWork(work, list.map(photo => photo.id)));
      });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
function read(store, key) {
  return new Promise((resolve, reject) => {
    const table = db.transaction(store).objectStore(store);
    const req = key ? table.get(key) : table.getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}
// Every change to artworks, visits, collections or photos also records when it happened, so the
// backup reminder knows whether anything is missing from the last backup.
const ARCHIVE_STORES = ['works','groups','photos','notes','noteImages'];
// Each artwork, visit, collection and photo saved also gets the time (`changed`), so that a restore
// keeps the newer of two versions. change: true for your changes; 'restore' writes a backup's records
// as they are (their own times) but still counts as a change; false for housekeeping (thumbnails).
const STAMPED = new Set(['works','groups','photos']);
function stamping(tx, time) {
  const wrapped = new Map();
  const bound = (target, key) => typeof target[key] === 'function' ? target[key].bind(target) : target[key];
  const storeOf = name => {
    const store = tx.objectStore(name);
    if (!STAMPED.has(name)) return store;
    if (!wrapped.has(name)) wrapped.set(name, new Proxy(store, {get: (target, key) => key === 'put'
      ? record => {
        if (isRecord(record)) record.changed = time;
        return target.put(record);
      } : bound(target, key)}));
    return wrapped.get(name);
  };
  return new Proxy(tx, {get: (target, key) => key === 'objectStore' ? storeOf : bound(target, key)});
}
function commit(stores, apply, change = true) {
  const changes = !!change && stores.some(store => ARCHIVE_STORES.includes(store));
  const time = Date.now();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(changes && !stores.includes('settings') ? [...stores, 'settings'] : stores, 'readwrite');
    try {
      apply(change === true ? stamping(tx, time) : tx);
      if (changes) tx.objectStore('settings').put({id:'last-change',time});
    } catch (failure) { tx.abort(); reject(failure); return; }
    tx.oncomplete = () => {
      if (changes) lastChange = Math.max(lastChange, time);
      resolve();
    };
    tx.onabort = () => reject(tx.error || new Error('Save interrupted'));
  });
}
function replace(list, item) {
  const index = list.findIndex(entry => entry.id === item.id);
  if (index < 0) list.push(item);
  else list[index] = item;
}
const sampleData = [
  ['Soft architecture','Mira Vale','2024','Acrylic on linen', '#d2ac8e','#922d1d','#b8803a','#472d2b'],
  ['Tidal study','Lena Moravec','2023','Oil on panel','#527573','#aec8b2','#1b3938','#e7d7a4'],
  ['Folded light','Noa Klein','2025','Paper collage','#ded0aa','#b56a32','#242824','#f1e4c4'],
  ['A quieter room','Mira Vale','2022','Oil on canvas','#9c9b8b','#474939','#b5a393','#342e2b'],
  ['A field in late August','Iva Novak','2024','Mixed media','#c7ac65','#535738','#a0643d','#ded1a0'],
  ['Blue interval','Noa Klein','2025','Gouache on paper','#809eab','#244766','#dba583','#e0d9c8']
];
function sampleImage(colors, index) {
  const canvas = document.createElement('canvas');
  canvas.width = 700;
  canvas.height = 550;
  const ctx = canvas.getContext('2d');
  let seed = 937 + index;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  ctx.fillStyle = colors[0];
  ctx.fillRect(0, 0, 700, 550);
  for (let layer = 0; layer < 9; layer++) {
    ctx.fillStyle = colors[layer % 3 + 1];
    ctx.globalAlpha = .68 + random() * .25;
    ctx.beginPath();
    if (index % 3 === 0) {
      const x = random() * 650 - 80, y = random() * 460 - 60;
      ctx.moveTo(x, y + 280);
      ctx.lineTo(x, y + 100);
      ctx.bezierCurveTo(x, y - 70, x + 170, y - 70, x + 170, y + 100);
      ctx.lineTo(x + 170, y + 300);
    } else if (index % 3 === 1) {
      const y = layer * 72 - 40;
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(220, y + random() * 230 - 120, 450, y - random() * 170, 700, y + 70);
      ctx.lineTo(710, y + 160);
      ctx.lineTo(-10, y + 140);
    } else {
      const x = random() * 650 - 80, y = random() * 430 - 65;
      ctx.moveTo(x, y);
      ctx.lineTo(x + 350, y + random() * 95);
      ctx.lineTo(x + 60 + random() * 330, y + 200);
      ctx.lineTo(x - 70, y + 230);
    }
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  const image = ctx.getImageData(0, 0, 700, 550);
  for (let i = 0; i < image.data.length; i += 4) {
    const grain = (random() - .5) * 31 + (i % 28 === 0 ? 6 : 0);
    for (let channel = 0; channel < 3; channel++) image.data[i + channel] += grain;
  }
  ctx.putImageData(image, 0, 0);
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .88));
}
async function seedExamples() {
  if (await read('settings', 'initialized')) return;
  const collection = {id:'sample-collection',type:'collection',name:'Studies in form'};
  const session = {id:'sample-session',type:'session',name:'Afternoon at the gallery',venue:'Studio North',date:'2025-11-08'};
  const entries = await Promise.all(sampleData.map(async ([title,artist,year,medium,...colors], index) => [{
    id:`sample-${index}`,sample:true,title,year,description:`${artist}\n${year}, ${medium}\nFictional example artwork.`,
    session:index < 3 ? session.id : '',collections:index % 2 === 0 ? [collection.id] : [],
    added:100 - index,photos:[`sample-${index}-photo`]
  }, {
    id:`sample-${index}-photo`,kind:'art',work:`sample-${index}`,session:index < 3 ? session.id : '',
    added:100 - index,blob:await sampleImage(colors,index)
  }]));
  await commit(['works','groups','settings','photos'], tx => {
    const settings = tx.objectStore('settings');
    const check = settings.get('initialized');
    check.onsuccess = () => {
      if (check.result) return;
      entries.forEach(([work,photo]) => {
        tx.objectStore('works').put(work);
        tx.objectStore('photos').put(photo);
      });
      [collection,session].forEach(group => tx.objectStore('groups').put(group));
      settings.put({id:'initialized'});
    };
  // Not a change of yours: the examples have no change time, so a backup's version of them wins.
  }, false);
}
// Reads the capture time and GPS position from a JPEG's EXIF block.
function readExif(buffer) {
  const info = {};
  try {
    const view = new DataView(buffer);
    if (view.getUint16(0) !== 0xFFD8) return info;
    let offset = 2;
    while (offset + 10 <= view.byteLength) {
      const marker = view.getUint16(offset);
      if ((marker & 0xFF00) !== 0xFF00 || marker === 0xFFDA) break;
      if (marker === 0xFFE1 && view.getUint32(offset + 4) === 0x45786966) {
        readTiff(view, offset + 10, info);
        break;
      }
      offset += 2 + view.getUint16(offset + 2);
    }
  } catch (failure) {
    console.warn('Unreadable photo metadata', failure);
  }
  return info;
}
function readTiff(view, start, info) {
  const little = view.getUint16(start) === 0x4949;
  const u16 = at => view.getUint16(start + at, little);
  const u32 = at => view.getUint32(start + at, little);
  const entries = at => {
    const list = {};
    for (let i = 0, n = u16(at); i < n; i++) {
      const entry = at + 2 + i * 12;
      list[u16(entry)] = {count:u32(entry + 4),value:entry + 8};
    }
    return list;
  };
  const ascii = entry => {
    const at = entry.count > 4 ? u32(entry.value) : entry.value;
    let text = '';
    for (let i = 0; i < entry.count; i++) text += String.fromCharCode(view.getUint8(start + at + i));
    return text.replace(/\0.*$/s, '');
  };
  const degrees = entry => {
    const at = u32(entry.value);
    let total = 0;
    for (let i = 0; i < 3; i++) {
      const divisor = u32(at + i * 8 + 4);
      if (divisor) total += u32(at + i * 8) / divisor / 60 ** i;
    }
    return total;
  };
  if (u16(2) !== 42) return;
  const root = entries(u32(4));
  const exif = root[0x8769] ? entries(u32(root[0x8769].value)) : {};
  const date = exif[0x9003] || exif[0x9004] || root[0x0132];
  const parts = date && ascii(date).match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)/);
  if (parts) {
    const time = new Date(parts[1], parts[2] - 1, parts[3], parts[4], parts[5], parts[6]).getTime();
    if (time > 0) info.taken = time;
  }
  const gps = root[0x8825] ? entries(u32(root[0x8825].value)) : {};
  if (!gps[2] || !gps[4]) return;
  const lat = degrees(gps[2]) * (gps[1] && ascii(gps[1]) === 'S' ? -1 : 1);
  const lon = degrees(gps[4]) * (gps[3] && ascii(gps[3]) === 'W' ? -1 : 1);
  // Android zeroes the position when it withholds a photo's location.
  if ((lat || lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180) {
    info.lat = Number(lat.toFixed(6));
    info.lon = Number(lon.toFixed(6));
  }
}
// Text recognition runs natively in the Android app (ML Kit) and is unavailable in a desktop browser.
const textJobs = new Map();
globalThis.artseenText = (key, text, failure, layout) => {
  const job = textJobs.get(key);
  textJobs.delete(key);
  if (!job) return;
  if (failure) {
    job.reject(new Error(failure));
    return;
  }
  try {
    if (layout) text = layoutText(JSON.parse(layout));
  } catch (problem) {
    console.error(problem);
  }
  job.resolve(text);
};
// Rebuilds paragraphs from recognised lines and where they sit on the photo. A line was wrapped
// by the printer when the next line's first word would not have fitted after it; then the two
// join with a space (or, after a hyphen, with nothing). A gap, an indent or a change of type size
// starts a new paragraph. Blocks that ML Kit split out of one paragraph join up again, and a
// tilted photo is straightened first.
function layoutText(layout) {
  const median = list => {
    const sorted = list.filter(Number.isFinite).sort((a, b) => a - b);
    return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
  };
  const raw = (layout.blocks || []).map(block => (block.lines || [])
    .filter(line => line.text?.trim() && line.corners?.length === 8));
  const all = raw.flat();
  if (!all.length) return (layout.blocks || []).flatMap(block => (block.lines || []).map(line => line.text?.trim()).filter(Boolean)).join('\n');
  // Straighten: turn everything by the typical slope of the lines.
  const angle = median(all.map(({corners:c}) => Math.atan2(c[3] - c[1], c[2] - c[0])));
  const cos = Math.cos(-angle), sin = Math.sin(-angle);
  const measure = line => {
    const xs = [], ys = [];
    for (let i = 0; i < 8; i += 2) {
      xs.push(line.corners[i] * cos - line.corners[i + 1] * sin);
      ys.push(line.corners[i] * sin + line.corners[i + 1] * cos);
    }
    const text = line.text.trim().replace(/\s+/g, ' ');
    const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
    return {text,left,right,top,bottom,width:right - left,height:bottom - top,char:(right - left) / Math.max(1, text.length)};
  };
  const blocks = raw.filter(lines => lines.length).map(lines => lines.map(measure));
  const lineHeight = median(blocks.flat().map(line => line.height)) || 1;
  // The usual distance from one line to the next; clearly more than that is a gap between paragraphs.
  const pitches = blocks.flatMap(block => block.slice(1).map((line, index) => line.top - block[index].top))
    .filter(pitch => pitch > 0.5 * lineHeight && pitch < 2.2 * lineHeight);
  const pitch = median(pitches) || 1.4 * lineHeight;
  const apartFrom = (prev, line) => line.top - prev.top > 1.3 * pitch * Math.max(1, line.height / lineHeight);
  const similarSize = (a, b) => Math.abs(a.height - b.height) <= 0.35 * Math.max(a.height, b.height);
  // Columns: consecutive blocks stacked closely, overlapping sideways, in the same type size.
  const columns = [];
  for (const block of blocks) {
    const column = columns[columns.length - 1];
    const last = column?.[column.length - 1], first = block[0];
    const overlap = last ? Math.min(last.right, first.right) - Math.max(last.left, first.left) : 0;
    if (last && first.top - last.top < 2.2 * pitch && first.top > last.top
        && overlap > 0.5 * Math.min(last.width, first.width) && similarSize(last, first)) column.push(...block);
    else columns.push([...block]);
  }
  const lowercase = text => /^\p{Ll}/u.test(text);
  // Each column becomes paragraphs: lists of lines, with a flag for a visible gap before them.
  const paragraphs = [];
  let above = null;
  for (const column of columns) {
    const left = Math.min(...column.map(line => line.left));
    const right = Math.max(...column.map(line => line.right));
    const char = median(column.map(line => line.char)) || 1;
    const wide = (right - left) / char >= 24;
    column.forEach((line, index) => {
      const prev = column[index - 1];
      if (!prev) {
        paragraphs.push({lines:[line],gap:!above || apartFrom(above, line)});
        return;
      }
      const gap = apartFrom(prev, line);
      // An indented first line still runs to the right edge; a short centred last line does not.
      const indent = line.left - left > 1.5 * char && prev.left - left < 0.8 * char && right - line.right < 3 * char
        && !lowercase(line.text);
      const nextWord = line.text.split(' ')[0];
      const room = (right - left) - prev.width;
      // Letters differ in width and the boxes are a little uneven, so allow some slack.
      const letter = Math.max(prev.char, line.char, char);
      const fitted = room > (nextWord.length + 1) * letter * 1.15 + 1.5 * letter;
      const header = prev.text.split(' ').length <= 3 && !lowercase(line.text);
      const wrapped = !gap && !indent && !fitted && similarSize(prev, line)
        && (lowercase(line.text) || (wide && !header));
      if (wrapped) paragraphs[paragraphs.length - 1].lines.push(line);
      else paragraphs.push({lines:[line],gap:gap || indent});
    });
    above = column[column.length - 1];
  }
  return paragraphs.map((paragraph, index) => {
    let text = '';
    for (const {text:line} of paragraph.lines) {
      if (!text) text = line;
      else if (/\p{L}-$/u.test(text) && lowercase(line)) text = text.slice(0, -1) + line;
      else text += ' ' + line;
    }
    const prev = paragraphs[index - 1];
    if (!prev) return text;
    // Paragraphs of prose get a blank line between them; a run of short lines (artist, title,
    // medium) stays together unless the label leaves a gap.
    const apart = paragraph.gap || paragraph.lines.length > 1 || prev.lines.length > 1;
    return (apart ? '\n\n' : '\n') + text;
  }).join('');
}
// A JPEG copy, at most size pixels on its longer side, as base64 for the Android app.
async function jpegBase64(blob, size) {
  const bitmap = await createImageBitmap(blob);
  const scale = Math.min(1, size / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', .92).split(',')[1];
}
// Sends a copy of the photo to another app chosen in Android's share sheet: Google Lens for
// Search the web, or WhatsApp, mail and so on for Share. Only happens when you tap the button.
async function sendPhoto(photo, button, search = false) {
  if (!photo || !globalThis.ArtseenNative) return;
  // Share asks first what to say with the photo.
  if (!search) return openSend(photo);
  button.disabled = true;
  try {
    globalThis.ArtseenNative.searchImage(await jpegBase64(photo.blob, 2048));
  } catch (failure) {
    console.error(failure);
    status('Could not prepare the photo.');
  } finally {
    button.disabled = false;
  }
}
const searchWeb = (photo, button) => sendPhoto(photo, button, true);
// ---- Share: the photo goes with a message you can change (the caption to start with) and any of the
// artwork's notes you tick, as plain text. Nothing from the notes goes unless ticked.
const MAX_SHARE_TEXT = 20000, LONG_SHARE_TEXT = 1000;
const sendDialog = byId('send-dialog');
let sending = null;
function openSend(photo) {
  const work = works.find(item => item.id === photo.work);
  const list = work ? [...workNotes(work).map(note => ({note})),
    ...artistNotes(work).map(note => ({note, about:`About ${artistOf(work)}`}))] : [];
  sending = {photo, list};
  byId('send-text').value = shareCaption(photo);
  byId('send-notes').hidden = !list.length;
  byId('send-note-list').innerHTML = list.map(({note, about}, index) => `<label class="check"><input type="checkbox" value="${index}">
    <span>${escapeHtml(noteTitle(note))}<span class="subtle">${[about, shortDate(note.added)].filter(Boolean).map(escapeHtml).join(' · ')}</span></span></label>`).join('');
  showSendLength();
  sendDialog.showModal();
}
function sendText() {
  const picked = [...byId('send-note-list').querySelectorAll('input:checked')].map(box => sending?.list[Number(box.value)]?.note).filter(Boolean);
  return [byId('send-text').value.trim(), ...picked.map(note => plainNote(note.text))].filter(Boolean).join('\n\n');
}
function showSendLength() {
  const length = sendText().length;
  byId('send-length').textContent = length > MAX_SHARE_TEXT
    ? `${length.toLocaleString()} characters: only the first ${MAX_SHARE_TEXT.toLocaleString()} will be sent, and some apps shorten long text under a photo, or leave it out.`
    : length > LONG_SHARE_TEXT ? `${length.toLocaleString()} characters. Some apps shorten long text under a photo, or leave it out.` : '';
}
byId('send-form').addEventListener('input', showSendLength);
byId('send-form').addEventListener('change', showSendLength);
byId('send-form').addEventListener('submit', async event => {
  event.preventDefault();
  const photo = sending?.photo, button = byId('send-go');
  if (!photo || button.disabled) return;
  let text = sendText();
  if (text.length > MAX_SHARE_TEXT) text = `${text.slice(0, MAX_SHARE_TEXT - 1).trimEnd()}…`;
  button.disabled = true;
  try {
    globalThis.ArtseenNative.sharePhoto(await jpegBase64(photo.blob, 3000), text);
    sendDialog.close();
  } catch (failure) {
    console.error(failure);
    status('Could not prepare the photo.');
  } finally {
    button.disabled = false;
  }
});
sendDialog.addEventListener('close', () => { sending = null; });
// A note as plain text for other apps: drawn as in the app (in a document that loads nothing), then read
// back with lists, quotes and links written out; images are left out.
function plainNote(text) {
  const doc = new DOMParser().parseFromString(`<!doctype html><body>${renderMarkdown(text)}</body>`, 'text/html');
  const inline = node => [...node.childNodes].map(child => {
    if (child.nodeType === Node.TEXT_NODE) return child.textContent;
    if (child.nodeType !== Node.ELEMENT_NODE || child.matches('img,.note-photo,.note-missing')) return '';
    if (child.tagName === 'BR') return '\n';
    if (child.tagName === 'A') {
      const label = inline(child).trim(), address = child.getAttribute('href') || '';
      return /^https?:\/\//i.test(address) && address !== label ? `${label} (${address})` : label;
    }
    return inline(child);
  }).join('');
  const blocks = [];
  let quoting = false;
  for (const block of doc.body.children) {
    const tag = block.tagName;
    const quote = tag === 'BLOCKQUOTE';
    let line;
    if (tag === 'UL' || tag === 'OL') {
      let number = Number(block.getAttribute('start')) || 1;
      line = [...block.children].map(item => `${tag === 'UL' ? '•' : `${number++}.`} ${inline(item).trim()}`).join('\n');
    } else if (tag === 'PRE') line = block.textContent.replace(/\n+$/, '');
    else if (tag === 'HR') line = '—';
    else line = inline(block).trim();
    if (quote) line = `> ${line}`;
    // A quote is drawn one line at a time: its lines stay together.
    if (quote && quoting && line) blocks[blocks.length - 1] += `\n${line}`;
    else if (line) blocks.push(line);
    quoting = quote;
  }
  return blocks.join('\n\n');
}
// "Soft architecture, Mira Vale · Kunsthalle Praha, 8 Nov 2025"
function shareCaption(photo) {
  const work = works.find(item => item.id === photo.work);
  if (!work) return '';
  const place = placeOf(work)?.name || sessionOf(work)?.name;
  const time = photo.taken || coverOf(workPhotos(work))?.taken;
  const where = [place, time && shortDate(time)].filter(Boolean).join(', ');
  return [[work.title, work.artistUnknown ? '' : work.artist, work.year].filter(Boolean).join(', '), where].filter(Boolean).join(' · ');
}
async function recognize(blob) {
  const data = await jpegBase64(blob, 2400);
  return new Promise((resolve, reject) => {
    const key = id();
    textJobs.set(key, {resolve,reject});
    globalThis.ArtseenNative.recognizeText(key, data);
  });
}
const workPhotos = work => work.photos.map(key => photos.get(key)).filter(Boolean);
// The space an artwork's photos take (thumbnails, a few kB each, not counted).
const workBytes = work => workPhotos(work).reduce((sum, photo) => sum + (photo.blob?.size || 0), 0);
// The average photo: several small photos stay apart from one large one.
const photoBytes = work => workBytes(work) / (workPhotos(work).length || 1);
const bySize = () => sortBy === 'size' || sortBy === 'photosize';
// "11 MB", or by size per photo "3 × 3.9 MB" (how many, and their average) when there are several.
const perPhoto = list => sortBy === 'photosize' && list.length > 1;
const sizeText = (work, list = workPhotos(work)) => perPhoto(list)
  ? `${list.length} × ${formatBytes(photoBytes(work))}` : formatBytes(workBytes(work));
// The cover is the photo you starred; before you choose, the first photo that is not a label.
const coverOf = list => list.find(photo => photo.cover) || list.find(photo => photo.kind === 'art') || list[0];
const located = list => list.find(photo => photo.kind === 'art' && hasPlace(photo)) || list.find(hasPlace);
function photoPlace(list) {
  const spot = located(list);
  return spot ? {lat:spot.lat,lon:spot.lon,source:'photo'} : undefined;
}
const unsorted = session => [...photos.values()].filter(photo => photo.session === session && !photo.work).sort(byTime);
// Liked is a collection of its own making: the artworks with a heart. It is not stored, cannot be
// renamed or deleted, and shows first under Collections once something is liked.
const LIKED = {id:'liked',type:'collection',name:'Liked',builtin:true};
const groupById = key => key === LIKED.id ? LIKED : groups.find(group => group.id === key);
function inGroup(work, group) {
  if (group === LIKED) return !!work.liked;
  return group.type === 'session' ? work.session === group.id : work.collections.includes(group.id);
}
function matches(work, search) {
  if (!search.trim()) return true;
  const associated = groups.filter(group => inGroup(work,group))
    .flatMap(group => [group.name,group.venue,group.date,dayDate(group.date)]);
  // Note text without image addresses; an image's description stays searchable.
  const notesText = [...workNotes(work), ...artistNotes(work)].map(note => note.text.replace(imagePattern(), '$1'));
  const index = textKey([work.title || 'Untitled',artistOf(work),work.year,work.description,work.place?.name,...associated,...notesText].join(' '));
  return textKey(search).trim().split(/\s+/).every(word => index.includes(word));
}
// Inside the card's button, so a tappable span rather than a button of its own (see the click handler).
const likeHeart = work => `<span class="card-like${work.liked ? ' on' : ''}" data-like-work="${escapeHtml(work.id)}" aria-hidden="true"
  title="${work.liked ? 'Liked · tap to unlike' : 'Like'}">${icon('heart')}</span>`;
function workCard(work) {
  const list = workPhotos(work);
  const photo = coverOf(list);
  const session = view !== 'session' && groups.find(group => group.id === work.session);
  const time = photo?.taken || (work.sample ? 0 : work.added);
  // Inside a visit, the details line also gives the size of the artwork's photos.
  const sizeInInfo = view === 'session' && !!scope && !compact && list.length > 0;
  const info = [session?.name || work.place?.name, time && shortDate(time), sizeInInfo && sizeText(work, list)].filter(Boolean).map(escapeHtml).join(' · ');
  const name = [work.title || 'Untitled', artistOf(work), work.year].filter(Boolean).join(', ');
  const made = [artistOf(work), work.year].filter(Boolean).join(', ');
  const noted = hasNote(work);
  return `<article class="card${marked.has(work.id) ? ' marked' : ''}"><button class="work" data-art="${escapeHtml(work.id)}"
    ${compact ? `aria-label="${escapeHtml(name)}" title="${escapeHtml(name)}"` : ''}
    ${selecting ? `aria-pressed="${marked.has(work.id)}"` : ''}>
    <span class="cover"><span class="tick" aria-hidden="true"></span>${work.liked || noted ? `<span class="cover-marks" aria-hidden="true">${noted ? icon('note') : ''}${work.liked ? icon('heart', 'liked') : ''}</span>` : ''}${photo ? `<img alt="" loading="lazy" ${thumbSrc(photo)}>` : `<span class="subtle">${compact ? escapeHtml(work.title || 'Untitled') : 'No photo'}</span>`}
    ${bySize() && list.length && !sizeInInfo ? `<span class="count">${sizeText(work, list)}${list.length > 1 && !perPhoto(list) ? ` · ${count(list.length,'photo')}` : ''}</span>`
      : list.length > 1 ? `<span class="count">${count(list.length,'photo')}</span>` : ''}</span>
    <strong>${escapeHtml(work.title || 'Untitled')}</strong>
    ${made ? `<span class="artist">${escapeHtml(made)}</span>` : ''}
    <span class="subtle">${info ? `${info} ` : ''}${noted ? `<span class="card-marks"><span class="card-note" title="Has notes">${icon('note')}<span class="sr-only">Has notes</span></span>${likeHeart(work)}</span>` : likeHeart(work)}</span>
    </button></article>`;
}
// ---------- Filters: combine with each other and with search ----------
// The archive keeps its filters while you move around; a visit or collection page has filters of its own,
// cleared when you leave it, as its search is.
const NO_FILTERS = {liked:false,notes:false,loose:false,details:false,noPlace:false,noYear:false,collection:''};
const filters = {...NO_FILTERS}, pageFilters = {...NO_FILTERS};
const shownFilters = () => scope ? pageFilters : filters;
// Sorting and filters sit in a panel under the search field, opened with the sliders button.
let toolsOpen = false;
const FILTERS = [['liked','Liked'],['notes','Has notes'],['loose','Not in a visit'],['details','Needs details'],['noPlace','No location'],['noYear','No year']];
// What a page offers: inside a visit "Not in a visit" would empty it, and the Liked page needs no Liked chip
// nor itself in the collection list.
function offeredFilters(active = groupById(scope)) {
  return FILTERS.filter(([key]) => !(key === 'loose' && active?.type === 'session') && !(key === 'liked' && active === LIKED));
}
function filterCollections(active = groupById(scope)) {
  const collections = groups.filter(group => group.type === 'collection' && group !== active).sort((a, b) => a.name.localeCompare(b.name));
  // Liked comes first, as on the Collections page (it is listed only beside collections of your own).
  if (collections.length && active !== LIKED) collections.unshift(LIKED);
  return collections;
}
// The chosen collection, if this page lists it (one deleted since, or the page's own, does not count).
function chosenCollection(active = groupById(scope)) {
  const key = shownFilters().collection;
  return key && filterCollections(active).some(group => group.id === key) ? key : '';
}
const filtering = () => offeredFilters().some(([key]) => shownFilters()[key]) || !!chosenCollection();
function passesFilters(work) {
  const on = shownFilters(), offered = new Set(offeredFilters().map(([key]) => key));
  const use = key => on[key] && offered.has(key);
  if (use('liked') && !work.liked) return false;
  if (use('notes') && !hasNote(work)) return false;
  if (use('loose') && sessionOf(work)) return false;
  if (use('details') && work.title && (work.artist || work.artistUnknown)) return false;
  if (use('noPlace') && placeOf(work)?.spot) return false;
  if (use('noYear') && work.year) return false;
  const collection = chosenCollection();
  if (collection && !inGroup(work, groupById(collection) || {})) return false;
  return true;
}
function filterBar() {
  const on = shownFilters(), collections = filterCollections(), collection = chosenCollection();
  return `<div class="filters" id="filters" role="group" aria-label="Filters">
    ${offeredFilters().map(([key, label]) => `<button type="button" data-filter="${key}" aria-pressed="${on[key]}">${label}</button>`).join('')}
    ${collections.length ? `<select id="filter-collection" aria-label="Collection"><option value="">Any collection</option>
      ${collections.map(group => `<option value="${escapeHtml(group.id)}" ${collection === group.id ? 'selected' : ''}>${escapeHtml(group.name)}</option>`).join('')}
      </select>` : ''}
    </div>`;
}
// ---------- Selecting several artworks: long-press a card, or tap Select ----------
let selecting = false, pressedLong = false;
const marked = new Set();
const selectBar = byId('select-bar');
function startSelecting(first) {
  selecting = true;
  if (selected.length) {
    selected = [];
    refreshIntake();
  }
  if (first) marked.add(first);
  document.querySelector('.select-toggle')?.setAttribute('aria-pressed', 'true');
  renderWorks();
}
function endSelecting(redraw = true) {
  if (!selecting) return;
  selecting = false;
  marked.clear();
  document.querySelector('.select-toggle')?.setAttribute('aria-pressed', 'false');
  if (redraw) renderWorks();
  else updateSelectBar();
}
function toggleMarked(key) {
  if (marked.has(key)) marked.delete(key);
  else marked.add(key);
  const button = byId('work-grid').querySelector(`[data-art="${CSS.escape(key)}"]`);
  button?.closest('.card').classList.toggle('marked', marked.has(key));
  button?.setAttribute('aria-pressed', marked.has(key));
  updateSelectBar();
}
function updateSelectBar() {
  // Artworks deleted or moved out of view are no longer selected.
  for (const key of marked) if (!works.some(work => work.id === key)) marked.delete(key);
  selectBar.hidden = !selecting;
  document.body.classList.toggle('selecting', selecting);
  if (!selecting) return;
  byId('select-count').textContent = marked.size ? `${marked.size} selected` : 'Tap artworks to select';
  const visible = shownWorks.length > 0 && shownWorks.every(key => marked.has(key));
  selectBar.querySelector('[data-bulk="all"]').textContent = visible ? 'Select none' : 'Select all';
  selectBar.querySelectorAll('[data-bulk]:not([data-bulk="all"]):not([data-bulk="done"])').forEach(button => {button.disabled = !marked.size;});
  selectBar.querySelector('[data-bulk="merge"]').disabled = marked.size < 2;
  selectBar.querySelector('[data-bulk="like"]').textContent = marked.size && markedWorks().every(work => work.liked) ? 'Unlike' : 'Like';
}
const markedWorks = () => works.filter(work => marked.has(work.id));
// Long-press on a card starts selecting with that card.
let pressTimer = null, pressStart = null;
// A photo to sort works the same way: a tap shows it large, a long-press starts selecting photos.
byId('main').addEventListener('pointerdown', event => {
  const key = event.target.closest('.work')?.dataset.art, pick = event.target.closest('[data-pick]')?.dataset.pick;
  if (event.button > 0 || !(key ? !selecting : pick && !selected.length)) return;
  pressStart = {x:event.clientX,y:event.clientY};
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => {
    pressTimer = null;
    // For a photo, which one: the grid is drawn again, so the lifted finger's click may never come,
    // and a quick tap on another photo must still select it.
    pressedLong = key ? true : pick;
    navigator.vibrate?.(30);
    if (key) {
      startSelecting(key);
      status('Selecting: tap more artworks, or Done to stop.');
    } else {
      // One selection at a time: selected artworks and selected photos each have their own bar.
      endSelecting();
      selected = [pick];
      refreshIntake();
      status('Selecting: tap more photos, or × to stop.');
    }
  }, 650);
});
byId('main').addEventListener('pointermove', event => {
  if (pressTimer && Math.hypot(event.clientX - pressStart.x, event.clientY - pressStart.y) > 10) {
    clearTimeout(pressTimer);
    pressTimer = null;
  }
});
for (const type of ['pointerup','pointercancel']) byId('main').addEventListener(type, () => {
  clearTimeout(pressTimer);
  pressTimer = null;
  // A long-press that ends without a click (finger moved) must not swallow the next tap.
  setTimeout(() => {pressedLong = false;}, 400);
});
byId('main').addEventListener('contextmenu', event => {
  if (event.target.closest('.work,[data-pick]')) event.preventDefault();
});
// Asks for a name, with earlier names suggested as you type.
const nameDialog = byId('name-dialog');
let nameResolve = null, nameSource = () => [], nameCaseFix = false;
function askName({title, label, ok, names = () => [], unknown = false, artist = false}) {
  byId('name-heading').textContent = title;
  byId('name-label').textContent = label;
  byId('name-ok').textContent = ok;
  byId('name-unknown').hidden = !unknown;
  byId('name-chips').hidden = true;
  field(byId('name-form'),'name').value = '';
  nameCaseFix = artist;
  refreshCaseFixes();
  nameSource = names;
  nameDialog.showModal();
  return new Promise(resolve => {nameResolve = resolve;});
}
function finishName(value) {
  const resolve = nameResolve;
  nameResolve = null;
  if (nameDialog.open) nameDialog.close();
  resolve?.(value);
}
byId('name-form').addEventListener('submit', event => {
  event.preventDefault();
  const name = field(byId('name-form'),'name').value.trim();
  if (name) finishName({name});
  else field(byId('name-form'),'name').focus();
});
byId('name-unknown').onclick = () => finishName({unknown:true});
nameDialog.addEventListener('close', () => finishName(null));
suggestAsYouType(field(byId('name-form'),'name'), byId('name-chips'), () => nameSource());
// Collection names are yours to write; only artist names get the Aa button there.
addCaseFix(field(byId('name-form'),'name'), fixArtist, () => nameCaseFix);
// Collections, through the same chooser as visits. Resolves with an id, 'new', 'remove' or null.
// For the selection: every collection but the one shown, which gets a Remove button instead.
// For one artwork (the bookmark in its view): every collection, marked where it is in already.
function pickCollection(title, work = null) {
  const current = work ? null : groups.find(group => group.id === scope && group.type === 'collection');
  const choices = groups.filter(group => group.type === 'collection' && group !== current)
    .sort((a, b) => a.name.localeCompare(b.name));
  byId('picker-heading').textContent = title;
  byId('picker-options').innerHTML = choices.map(group => {
    const member = !!work?.collections.includes(group.id);
    return `<button type="button" data-pick-visit="${escapeHtml(group.id)}"${work ? ` aria-pressed="${member}"` : ''}>
      <strong>${escapeHtml(group.name)}</strong><span class="subtle">${member ? 'In this collection · tap to remove'
        : count(works.filter(item => item.collections.includes(group.id)).length,'artwork')}</span></button>`;
  }).join('')
    + `<button type="button" data-pick-visit="new" class="${choices.length ? '' : 'primary'}">${icon('plus')}<span>New collection</span></button>`
    + (current ? `<button type="button" data-pick-visit="remove">Remove from “${escapeHtml(current.name)}”</button>` : '');
  visitPicker.showModal();
  return new Promise(resolve => {pickerResolve = resolve;});
}
async function saveWorks(list) {
  await commit(['works'], tx => list.forEach(work => tx.objectStore('works').put(work)));
  list.forEach(work => replace(works, work));
}
async function bulkVisit() {
  const list = markedWorks();
  const keys = list.map(work => work.id);
  const first = [...list].sort((a, b) => workTime(a) - workTime(b))[0];
  const current = groups.find(group => group.id === scope && group.type === 'session');
  const choice = await pickVisit({title:`Move ${count(keys.length,'artwork')} to which visit?`,exclude:current?.id || '',
    date:localDate(workTime(first)),spot:placeOf(first)?.spot,allowNone:list.some(work => work.session)});
  if (!choice) return;
  if (choice === 'new') {
    endSelecting();
    openGroup(null, {name:`Gallery visit, ${shortDate(workTime(first))}`,date:localDate(workTime(first)),
      place:strip(placeOf(first)?.spot),move:{works:keys}});
    return;
  }
  const visit = groups.find(group => group.id === choice);
  act(async () => {
    await joinVisit(visit ? visit.id : '', keys);
    endSelecting();
    render();
    status(visit ? `Moved ${count(keys.length,'artwork')} to ${visitLabel(visit)}` : `${count(keys.length,'artwork')} no longer in a visit`);
  });
}
// "New collection" in the chooser: asks for a name; a collection of that name already there is used instead.
async function newCollection() {
  const answer = await askName({title:'New collection',label:'Name',ok:'Create and add',
    names:() => groups.filter(group => group.type === 'collection').map(group => group.name)});
  if (!answer) return null;
  return groups.find(group => group.type === 'collection' && textKey(group.name) === textKey(answer.name))
    || {id:id(),type:'collection',name:answer.name,added:Date.now()};
}
async function storeCollection(collection) {
  if (groups.includes(collection)) return;
  await commit(['groups'], tx => tx.objectStore('groups').put(collection));
  groups.push(collection);
}
async function bulkCollection() {
  const list = markedWorks();
  let choice = await pickCollection(`Add ${count(list.length,'artwork')} to which collection?`);
  if (!choice) return;
  let made = null;
  if (choice === 'new') {
    made = await newCollection();
    if (!made) return;
    choice = made.id;
  }
  const remove = choice === 'remove' ? scope : '';
  const collection = groups.find(group => group.id === (remove || choice)) || made;
  const changed = list.map(work => ({...work,collections:remove ? work.collections.filter(key => key !== remove)
    : [...new Set([...work.collections, choice])]}));
  act(async () => {
    if (made) await storeCollection(made);
    await saveWorks(changed);
    endSelecting();
    render();
    status(remove ? `Removed ${count(changed.length,'artwork')} from “${collection.name}”`
      : `Added ${count(changed.length,'artwork')} to “${collection.name}”`);
  });
}
// Likes the selected artworks; when all of them are liked already, unlikes them.
function bulkLike() {
  const list = markedWorks();
  if (!list.length) return;
  const liked = !list.every(work => work.liked);
  const changed = list.map(work => ({...work,liked}));
  act(async () => {
    await saveWorks(changed);
    endSelecting();
    render();
    status(liked ? `Liked ${count(changed.length,'artwork')}` : `${count(changed.length,'artwork')} no longer liked`);
  });
}
async function bulkArtist() {
  const list = markedWorks();
  const answer = await askName({title:`Artist of ${count(list.length,'artwork')}`,label:'Artist',ok:'Set artist',
    names:knownArtists,unknown:true,artist:true});
  if (!answer) return;
  const changed = list.map(work => ({...work,artist:answer.unknown ? '' : answer.name,artistUnknown:!!answer.unknown}));
  act(async () => {
    await saveWorks(changed);
    endSelecting();
    render();
    status(`Artist set for ${count(changed.length,'artwork')}`);
  });
}
// ---- Merge: the selected artworks become one, the one whose details you keep. Its photos come
// first, then the others' in the order they were seen; their notes move with them. Empty fields
// are filled from the others, descriptions are combined and collections joined. Split them… in Edit undoes it.
function pickMerge(list) {
  byId('picker-heading').textContent = `Merge ${count(list.length,'artwork')}: keep whose details?`;
  byId('picker-options').innerHTML = '<p class="subtle sheet-where">All photos and notes go into the one you choose; empty fields are filled from the others. Edit → Split them… takes it apart again.</p>'
    + list.map(work => {
      const pictures = workPhotos(work), cover = coverOf(pictures);
      return `<button type="button" class="visit-choice" data-pick-visit="${escapeHtml(work.id)}">
        ${cover ? `<img alt="" ${thumbSrc(cover)}>` : '<span class="no-cover"></span>'}
        <span><strong>${escapeHtml(work.title || 'Untitled')}</strong></span>
        <span class="subtle">${[artistOf(work), work.year, sessionOf(work)?.name, count(pictures.length,'photo')].filter(Boolean).map(escapeHtml).join(' · ')}</span></button>`;
    }).join('');
  visitPicker.showModal();
  return new Promise(resolve => {pickerResolve = resolve;});
}
function mergedWork(kept, others) {
  const all = [kept, ...others];
  const first = key => all.find(work => work[key])?.[key];
  const merged = {...kept, sample:false};
  for (const key of ['title','year','session']) merged[key] = kept[key] || first(key) || '';
  if (!kept.artist && !kept.artistUnknown) {
    const named = all.find(work => work.artist || work.artistUnknown);
    if (named) Object.assign(merged, {artist:named.artist || '', artistUnknown:!!named.artistUnknown});
  }
  if (!kept.place) merged.place = others.find(work => work.place)?.place ?? kept.place;
  // Descriptions are joined, leaving out lines already there (labels read twice, the same medium).
  const seen = new Set();
  merged.description = all.map(work => (work.description || '').split('\n').filter(line => {
    const key = textKey(line).trim();
    if (key && seen.has(key)) return false;
    seen.add(key);
    return true;
  }).join('\n').trim()).filter(Boolean).join('\n\n');
  merged.collections = [...new Set(all.flatMap(work => work.collections || []))];
  merged.liked = all.some(work => work.liked);
  merged.photos = all.flatMap(work => work.photos);
  return merged;
}
async function bulkMerge() {
  const list = markedWorks().sort((a, b) => workTime(a) - workTime(b));
  if (list.length < 2) return;
  const choice = await pickMerge(list);
  const kept = list.find(work => work.id === choice);
  if (!kept) return;
  const others = list.filter(work => work !== kept);
  const merged = mergedWork(kept, others);
  const keptCover = coverOf(workPhotos(kept));
  const moved = merged.photos.map(key => photos.get(key)).filter(Boolean).map(photo => ({...photo, work:merged.id, session:merged.session,
    // The kept artwork's cover stays the cover; without one, the first other cover does.
    cover:keptCover ? photo === keptCover : photo === coverOf(workPhotos(others.find(work => workPhotos(work).length) || kept))}));
  const movedNotes = notesFor('work', others.map(work => work.id)).map(note => ({...note, ref:merged.id}));
  act(async () => {
    await commit(['works','photos','notes'], tx => {
      tx.objectStore('works').put(merged);
      others.forEach(work => tx.objectStore('works').delete(work.id));
      moved.forEach(photo => tx.objectStore('photos').put(photo));
      movedNotes.forEach(note => tx.objectStore('notes').put(note));
    });
    moved.forEach(photo => photos.set(photo.id, photo));
    movedNotes.forEach(note => replace(notes, note));
    const gone = new Set(others.map(work => work.id));
    works = works.filter(work => !gone.has(work.id));
    replace(works, merged);
    endSelecting();
    render();
    status(`Merged ${count(list.length,'artwork')} into “${merged.title || 'Untitled'}”`);
    openView(merged);
  });
}
// Shares the cover photo of each selected artwork, all in one go.
const SHARE_MAX = 30;
async function bulkShare() {
  const native = globalThis.ArtseenNative;
  if (!native?.addSharePhoto || reading || writing) return;
  const covers = markedWorks().map(work => coverOf(workPhotos(work))).filter(Boolean);
  if (!covers.length) {
    status('The selected artworks have no photos.');
    return;
  }
  if (covers.length > SHARE_MAX && !confirm(`Share the first ${SHARE_MAX} of ${covers.length} photos?`)) return;
  const list = covers.slice(0, SHARE_MAX);
  writing = true;
  try {
    native.clearSharePhotos();
    for (const [index, photo] of list.entries()) {
      if (list.length > 3) progress(`Preparing photos (${index + 1} of ${list.length})…`, index, list.length);
      if (cancelled) throw new Error('cancelled');
      if (!native.addSharePhoto(await jpegBase64(photo.blob, 2048))) throw new Error('Could not write a photo');
    }
    native.sharePhotos(list.length === 1 ? shareCaption(list[0]) : list.map(shareCaption).filter(Boolean).join('\n'));
  } catch (failure) {
    native.clearSharePhotos();
    if (failure.message !== 'cancelled') {
      console.error(failure);
      status('Could not prepare the photos.');
    }
  } finally {
    writing = false;
    cancelled = false;
    if (progressDialog.open) progressDialog.close();
  }
}
function bulkDelete() {
  const list = markedWorks();
  const gone = list.flatMap(work => workPhotos(work));
  if (!confirm(`Delete ${count(list.length,'artwork')}${gone.length ? ` and ${count(gone.length,'photo')}` : ''}? This cannot be undone.`)) return;
  const goneNotes = notesFor('work', list.map(work => work.id));
  act(async () => {
    await commit(['works','photos','notes','noteImages'], tx => {
      list.forEach(work => tx.objectStore('works').delete(work.id));
      gone.forEach(photo => tx.objectStore('photos').delete(photo.id));
      dropNotes(tx, goneNotes);
    });
    forget(gone);
    forgetNotes(goneNotes);
    const keys = new Set(list.map(work => work.id));
    works = works.filter(work => !keys.has(work.id));
    endSelecting();
    render();
    status(`Deleted ${count(list.length,'artwork')}`);
  });
}
selectBar.onclick = event => {
  const bulk = event.target.closest('[data-bulk]')?.dataset.bulk;
  if (!bulk || (reading || writing) && bulk !== 'done') return;
  if (bulk === 'done') endSelecting();
  if (bulk === 'all') {
    const all = shownWorks.every(key => marked.has(key));
    shownWorks.forEach(key => all ? marked.delete(key) : marked.add(key));
    renderWorks();
  }
  if (!marked.size) return;
  if (bulk === 'visit') bulkVisit();
  if (bulk === 'collection') bulkCollection();
  if (bulk === 'artist') bulkArtist();
  if (bulk === 'merge') bulkMerge();
  if (bulk === 'like') bulkLike();
  if (bulk === 'share') bulkShare();
  if (bulk === 'delete') bulkDelete();
};
// ---------- Sorting, with headings where they help ----------
const SORTS = [['added','Date added'],['seen','Date seen'],['artist','Artist'],['title','Title'],['year','Year made'],['size','Size'],['photosize','Size per photo']];
const remembered = key => { try { return localStorage.getItem(key); } catch { return null; } };
let sortBy = remembered('artseen-sort') || 'added';
if (!SORTS.some(([key]) => key === sortBy)) sortBy = 'added';
// Dates start with the newest and names with A; the arrow button turns the order round.
let sortReversed = remembered('artseen-sort-reversed') === '1';
const byDate = sort => sort === 'added' || sort === 'seen' || sort === 'year';
const sortDirection = () => byDate(sortBy) ? (sortReversed ? 'Oldest first' : 'Newest first')
  : bySize() ? (sortReversed ? 'Smallest first' : 'Largest first') : (sortReversed ? 'Z–A' : 'A–Z');
const directionButton = () => `<button type="button" id="sort-direction" data-action="sort-direction"
  aria-label="Order: ${sortDirection()}. Tap to reverse">${icon(sortReversed ? 'up' : 'down')}${sortDirection()}</button>`;
// Compact: small square photos without text, so many more fit on a screen.
let compact = remembered('artseen-compact') === '1';
const layoutButton = () => `<button type="button" id="layout" data-action="layout" aria-pressed="${compact}"
  aria-label="Compact view" title="${compact ? 'Show titles' : 'Compact view: photos only'}" class="icon-btn">${icon(compact ? 'rows' : 'grid')}</button>`;
function toggleLayout() {
  compact = !compact;
  try { localStorage.setItem('artseen-compact', compact ? '1' : '0'); } catch {}
  byId('layout').outerHTML = layoutButton();
  renderWorks();
}
function sortControls() {
  return `<label class="sort-label">Sort by<select id="sort">${SORTS.map(([key, label]) => `<option value="${key}" ${sortBy === key ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
    ${directionButton()}`;
}
function toggleSortDirection() {
  sortReversed = !sortReversed;
  try { localStorage.setItem('artseen-sort-reversed', sortReversed ? '1' : '0'); } catch {}
  byId('sort-direction').outerHTML = directionButton();
  renderWorks();
}
const collator = new Intl.Collator(undefined, {sensitivity:'base',numeric:true});
// Empty names sort after real ones.
const byName = (a, b) => !a === !b ? collator.compare(a, b) : a ? -1 : 1;
const monthOf = time => new Date(time).toLocaleDateString(undefined, {month:'long',year:'numeric'});
// By size: bands, so the large ones stand out.
const SIZE_BANDS = [[20e6,'Over 20 MB'],[10e6,'10–20 MB'],[5e6,'5–10 MB'],[2e6,'2–5 MB'],[1e6,'1–2 MB'],[1,'Under 1 MB']];
const PHOTO_BANDS = [[8e6,'Over 8 MB per photo'],[4e6,'4–8 MB per photo'],[2e6,'2–4 MB per photo'],[1e6,'1–2 MB per photo'],[1,'Under 1 MB per photo']];
function sizeHeading(work) {
  const [bytes, bands] = sortBy === 'photosize' ? [photoBytes(work), PHOTO_BANDS] : [workBytes(work), SIZE_BANDS];
  return bands.find(([least]) => bytes >= least)?.[1] || 'No photos';
}
// By year made: decades ("1960s"; "c. 1660" and "1890–95" by their first year).
const decadeHeading = work => yearNumber(work.year) ? `${Math.floor(yearNumber(work.year) / 10) * 10}s` : 'No year';
function artistHeading(work) {
  if (work.artist) return work.artist;
  return work.artistUnknown ? 'Unknown artist' : 'No artist yet';
}
// An artist's works in the order they were made, those without a year after them.
const byYear = (a, b) => (yearNumber(a.year) ?? Infinity) - (yearNumber(b.year) ?? Infinity) || 0;
// Reversing flips the names (Z–A) or dates, but artworks without a name stay at the end.
function sortWorks(list) {
  const sign = sortReversed ? -1 : 1;
  const name = (a, b) => !a === !b ? sign * collator.compare(a, b) : a ? -1 : 1;
  const sorted = [...list];
  if (sortBy === 'seen') sorted.sort((a, b) => sign * (workTime(b) - workTime(a)));
  else if (sortBy === 'artist') sorted.sort((a, b) => name(a.artist || '', b.artist || '')
    || (a.artistUnknown === b.artistUnknown ? 0 : a.artistUnknown ? -1 : 1)
    || byYear(a, b) || byName(a.title || '', b.title || '') || b.added - a.added);
  else if (sortBy === 'title') sorted.sort((a, b) => name(a.title || '', b.title || '') || b.added - a.added);
  // Newest made first (reversed: oldest); artworks without a year stay at the end either way.
  else if (sortBy === 'year') sorted.sort((a, b) => {
    const [x, y] = [yearNumber(a.year), yearNumber(b.year)];
    return (!x === !y ? sign * ((y || 0) - (x || 0)) : x ? -1 : 1)
      || byName(a.artist || '', b.artist || '') || byName(a.title || '', b.title || '') || b.added - a.added;
  });
  else if (bySize()) {
    const bytes = new Map(list.map(work => [work.id, sortBy === 'size' ? workBytes(work) : photoBytes(work)]));
    sorted.sort((a, b) => sign * (bytes.get(b.id) - bytes.get(a.id)) || b.added - a.added);
  }
  else sorted.sort((a, b) => sign * (b.added - a.added));
  return sorted;
}
// Cards, with a heading whenever the artist (or the month, by date seen) changes.
// The grid is filled a screenful at a time: more cards are added as you scroll towards the end.
const grid = {entries:[],shown:0,last:null};
const gridPage = () => compact ? 120 : 36;
function moreCards() {
  const headingOf = sortBy === 'artist' ? artistHeading
    : sortBy === 'seen' ? work => monthOf(workTime(work)) : sortBy === 'year' ? decadeHeading : bySize() ? sizeHeading : null;
  const next = grid.entries.slice(grid.shown, grid.shown + gridPage());
  const html = next.map(work => {
    const heading = headingOf?.(work);
    const head = heading !== undefined && heading !== null && heading !== grid.last
      ? `<h3 class="grid-head">${escapeHtml(heading)}</h3>` : '';
    grid.last = heading;
    return head + workCard(work);
  }).join('');
  grid.shown += next.length;
  byId('work-grid')?.insertAdjacentHTML('beforeend', html);
  watchGridEnd();
}
let gridWatcher = null;
function watchGridEnd() {
  const box = byId('work-grid');
  gridWatcher?.disconnect();
  if (!box || grid.shown >= grid.entries.length || !box.lastElementChild) return;
  gridWatcher = new IntersectionObserver(seen => {
    if (seen.some(entry => entry.isIntersecting)) moreCards();
  }, {rootMargin:'1200px 0px'});
  gridWatcher.observe(box.lastElementChild);
}
function renderWorks() {
  const active = groupById(scope);
  const inScope = works.filter(work => !active || inGroup(work,active));
  const entries = sortWorks(inScope.filter(work => matches(work,query) && passesFilters(work)));
  byId('result-count').textContent = (entries.length < inScope.length
    ? `${entries.length} of ${count(inScope.length,'artwork')}` : count(entries.length,'artwork'))
    + (bySize() ? ` · ${formatBytes(entries.reduce((sum, work) => sum + workBytes(work), 0))} of photos` : '');
  Object.assign(grid, {entries,shown:0,last:null});
  byId('work-grid').innerHTML = '';
  moreCards();
  byId('work-grid').classList.toggle('selecting', selecting);
  byId('work-grid').classList.toggle('compact', compact);
  updateSelectBar();
  shownWorks = entries.map(work => work.id);
  byId('work-empty').hidden = entries.length > 0;
  byId('result-clear').hidden = !filtering();
  byId('work-empty').textContent = filtering() ? 'No artworks match these filters.'
    : query.trim() ? 'No artworks match your search.'
    : active?.type === 'session' ? emptyText(active) : active === LIKED ? 'Tap the heart beside an artwork’s title to see it here.' : 'Add an artwork to get started.';
}
const emptyText = session => unsorted(session.id).length ? 'Sort the photos under Photos to sort into artworks.'
  : 'Tap ＋ to photograph artworks and their labels, or to choose photos you took here. They wait under Photos to sort, grouped into artworks for you to check.';
// Unsorted photos of a visit, grouped into suggested artworks, in the order they were taken.
function batchesOf(session) {
  const map = new Map();
  for (const photo of unsorted(session)) {
    const key = photo.batch || photo.id;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(photo);
  }
  return [...map.values()];
}
// Gives the fresh photos a group. A new artwork starts after a pause, or when an artwork photo
// follows a label (or a label follows an artwork, if you photograph labels first).
function assignBatches(list, fresh) {
  const labelFirst = list[0]?.kind === 'label';
  let prev, batch, hasArt = false, hasLabel = false;
  for (const photo of list) {
    if (!fresh.has(photo.id)) {
      if ((photo.batch || photo.id) !== batch) [batch, hasArt, hasLabel] = [photo.batch || photo.id, false, false];
    } else {
      const pause = prev && (photo.taken || photo.added) - (prev.taken || prev.added) > GAP_MS;
      const turn = labelFirst ? photo.kind === 'label' && hasArt : photo.kind === 'art' && hasLabel;
      if (!prev || pause || turn) [batch, hasArt, hasLabel] = [id(), false, false];
      photo.batch = batch;
    }
    hasArt ||= photo.kind !== 'label';
    hasLabel ||= photo.kind === 'label';
    prev = photo;
  }
}
async function savePhotos(list) {
  await commit(['photos'], tx => list.forEach(photo => tx.objectStore('photos').put(photo)));
  list.forEach(photo => photos.set(photo.id, photo));
}
// Reads the text of photos you marked as labels, in the background. Photos are never
// marked as labels automatically. Photos marked while reading join the queue.
const toRead = [];
async function readLabelTexts(keys) {
  const fresh = keys.filter(key => photos.get(key)?.kind === 'label' && photos.get(key).text === undefined);
  if (!globalThis.ArtseenNative || !fresh.length) return;
  toRead.push(...fresh);
  if (labelling) {
    labelling.total += fresh.length;
    refreshIntake();
    return;
  }
  labelling = {done:0,total:toRead.length};
  refreshIntake();
  try {
    while (toRead.length) {
      const key = toRead.shift();
      const photo = photos.get(key);
      if (photo && !photo.work && photo.kind === 'label') {
        try {
          const text = (await recognize(photo.blob)).trim();
          const current = photos.get(key);
          if (current && !current.work) await savePhotos([{...current,text}]);
        } catch (failure) {
          console.error(failure);
        }
      }
      labelling.done++;
      refreshIntake();
    }
  } finally {
    toRead.length = 0;
    labelling = null;
    refreshIntake();
  }
}
// Beside the artwork count: how many photos wait to be sorted and how many notes sit further down, as jumps.
function visitJumps(session) {
  const waiting = unsorted(session.id).length, written = notesFor('session', [session.id]).length;
  return [waiting && `<button type="button" class="link" data-jump="intake">${waiting} ${waiting === 1 ? 'photo' : 'photos'} to sort</button>`,
    written && `<button type="button" class="link" data-jump="visit-notes">${count(written,'note')}</button>`].filter(Boolean).join('');
}
function refreshJumps() {
  const session = groups.find(group => group.id === scope && group.type === 'session');
  if (session && byId('visit-jumps')) byId('visit-jumps').innerHTML = visitJumps(session);
}
// End of a visit: photos still to sort, folded away unless you just added some or opened it.
let intakeOpen = false;
function intake(session) {
  const batches = batchesOf(session.id);
  const total = batches.reduce((sum, batch) => sum + batch.length, 0);
  const busy = labelling ? 'disabled' : '';
  const chosen = selected.map(key => photos.get(key)).filter(Boolean);
  const allLabels = chosen.length && chosen.every(photo => photo.kind === 'label');
  if (!total) return '<div id="intake"></div>';
  return `<details class="intake" id="intake" ${intakeOpen || labelling ? 'open' : ''}>
    <summary><h3>Photos to sort · ${total}</h3></summary>
    ${total ? `
    ${labelling ? `<p class="subtle" aria-live="polite">Reading labels ${labelling.done} of ${labelling.total}…</p>`
      : `<p class="subtle">Grouped into ${count(batches.length,'artwork')} by when you took them. Tap a photo to see it large and swipe through them all. Press and hold to select photos, then tap more: make them an artwork or add them to one, move them into a new group, mark the label photos so their text becomes the title, or delete them.</p>`}
    ${chosen.length ? `<div class="row" id="sort-bar" role="toolbar" aria-label="Selected photos">
      <button class="sort-clear" data-action="clear" aria-label="Clear selection, ${chosen.length} selected" title="Clear selection">${icon('close')}<span aria-live="polite">${chosen.length}</span></button>
      <button class="primary" data-action="new-from-selected" ${busy}>New artwork</button>
      <button data-action="add-to-artwork" ${busy}>Add to artwork…</button>
      <button data-action="split" ${busy}>Make new group</button>
      <button data-action="label" ${busy}>${allLabels ? 'Not a label' : 'Mark as label'}</button>
      <button data-action="delete-photos" ${busy}>Delete</button></div>`
      : `<div class="row"><button class="primary" data-action="save-all" ${busy}>Save all as ${count(batches.length,'artwork')}</button></div>`}
    <div class="batches">${batches.map((batch, index) => {
      const label = batch.find(photo => photo.kind === 'label' && photo.text);
      const guess = guessLabel(label?.text);
      const heading = [guess.artist, guess.title].filter(Boolean).join(' · ');
      return `<div class="batch"><div class="batch-head"><strong>${escapeHtml(heading || (batch.some(photo => photo.kind === 'label') ? 'Label' : 'No label'))}</strong>
        ${index ? `<button data-merge="${index}" ${busy} aria-label="Merge with the group above">Merge ↑</button>` : ''}
        <button class="icon-btn" data-make="${index}" ${busy} aria-label="Edit and save as an artwork" title="Edit and save as an artwork">${icon('edit')}</button>
        <button class="icon-btn" data-drop="${index}" ${busy} aria-label="Delete this group's photos" title="Delete these photos">${icon('trash')}</button></div>
        <div class="pool">${batch.map(photo => `<button data-pick="${escapeHtml(photo.id)}" aria-pressed="${selected.includes(photo.id)}"
          aria-label="${photo.kind === 'label' ? 'Label photo' : 'Photo'} ${escapeHtml(shortDate(photo.taken || photo.added))}">
          <img alt="" loading="lazy" ${thumbSrc(photo)}>${photo.kind === 'label' ? '<span class="badge">Label</span>' : ''}</button>`).join('')}</div></div>`;
    }).join('')}</div>` : ''}
    </details>`;
}
// ---------- Map: OpenStreetMap tiles; the archive itself never leaves the phone ----------
const TILES = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const CLUSTER_PX = 46;
let mapView = null, mapLayer = null, mapState = null, mapFocus = null, pickMap = null, picked = null;
function baseMap(el) {
  const map = L.map(el, {zoomSnap:0.5,worldCopyJump:true});
  L.tileLayer(TILES, {maxZoom:19,attribution:ATTRIBUTION}).addTo(map);
  map.attributionControl.setPrefix(false);
  return map;
}
// Visits are one pin each; artworks outside a visit get their own pin.
function mapPoints() {
  const points = [];
  for (const group of groups) {
    if (group.type !== 'session') continue;
    const spot = hasPlace(group.place) ? group.place
      : photoPlace([...photos.values()].filter(photo => photo.session === group.id));
    if (spot) points.push({kind:'visit',lat:spot.lat,lon:spot.lon,group,count:works.filter(work => work.session === group.id).length});
  }
  for (const work of works) {
    if (sessionOf(work)) continue;
    const spot = hasPlace(work.place) ? work.place : work.place === null ? undefined : photoPlace(workPhotos(work));
    if (spot) points.push({kind:'work',lat:spot.lat,lon:spot.lon,work});
  }
  return points;
}
const pinIcon = (html, className, size = 44) => L.divIcon({html:`<span class="pin ${className}">${html}</span>`,
  className:'',iconSize:[size,size],iconAnchor:[size / 2,size / 2],popupAnchor:[0,-size / 2]});
function pointLabel(point) {
  if (point.kind === 'visit') {
    const {group} = point;
    return `<strong>${escapeHtml(group.name)}</strong>
      <span class="subtle">${[group.venue,dayDate(group.date),count(point.count,'artwork')].filter(Boolean).map(escapeHtml).join(' · ')}</span>
      <button type="button" data-map-visit="${escapeHtml(group.id)}">Open visit</button>`;
  }
  return `<button type="button" class="link" data-map-art="${escapeHtml(point.work.id)}">${escapeHtml(point.work.title || 'Untitled')}</button>`;
}
function drawPins() {
  if (!mapView) return;
  mapLayer.clearLayers();
  const clusters = [];
  for (const point of mapPoints()) {
    const px = mapView.latLngToLayerPoint([point.lat,point.lon]);
    const near = clusters.find(cluster => cluster.px.distanceTo(px) < CLUSTER_PX);
    if (near) near.points.push(point);
    else clusters.push({px,points:[point]});
  }
  for (const {points} of clusters) {
    const [first] = points;
    if (points.length === 1 && first.kind === 'work') {
      const cover = coverOf(workPhotos(first.work));
      L.marker([first.lat,first.lon], {icon:pinIcon(cover ? `<img alt="" ${thumbSrc(cover)}>` : '🖼', 'pin-art'),
        title:first.work.title || 'Untitled'}).on('click', () => openView(first.work)).addTo(mapLayer);
    } else if (points.length === 1) {
      L.marker([first.lat,first.lon], {icon:pinIcon(String(first.count), 'pin-visit'),title:first.group.name})
        .bindPopup(pointLabel(first)).addTo(mapLayer);
    } else {
      const bounds = L.latLngBounds(points.map(point => [point.lat,point.lon]));
      const marker = L.marker(bounds.getCenter(), {icon:pinIcon(String(points.length), 'pin-group'),title:count(points.length,'place')}).addTo(mapLayer);
      // Zoom in to separate the pins; when they share a spot, list them instead.
      if (mapView.getZoom() >= 17 || mapView.getBoundsZoom(bounds) <= mapView.getZoom()) {
        marker.bindPopup(points.map(pointLabel).join('<hr>'));
      } else {
        marker.on('click', () => mapView.fitBounds(bounds, {padding:[60,60],maxZoom:18}));
      }
    }
  }
}
function mapPopupClick(event) {
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.mapVisit) navigate('session', button.dataset.mapVisit);
  if (button.dataset.mapArt) openView(works.find(work => work.id === button.dataset.mapArt));
}
// The tab pages need no visible title: the tab bar already says where you are. A heading for screen
// readers stays, with any actions in a slim row. Inside a visit or collection, its name is the heading.
function leadHtml(title, caption, actions, tabPage) {
  if (tabPage) return `<h1 class="sr-only">${title}</h1>${actions ? `<div class="lead compact">${actions}</div>` : ''}`;
  if (tabPage === null) return `<div class="lead group-lead"><div><h1>${title}</h1>${caption ? `<p class="caption">${caption}</p>` : ''}</div>${actions}</div>`;
  return `<div class="lead"><div><h1>${title}</h1>${caption ? `<p class="caption">${caption}</p>` : ''}</div>
    <div class="lead-actions">${actions}</div></div>`;
}
function renderMap() {
  const main = byId('main');
  main.classList.add('tab-page');
  main.innerHTML = `${leadHtml('Map', '', '', true)}<p class="subtle" id="map-note" hidden></p>
    <div id="map" class="map" role="region" aria-label="Map of visits and artworks"></div>`;
  main.setAttribute('aria-busy','false');
  byId('samples').hidden = !works.some(work => work.sample);
  if (!globalThis.L) {
    byId('map').hidden = true;
    error(byId('map-note'), 'The map could not be loaded.');
    return;
  }
  mapView = baseMap(byId('map'));
  mapLayer = L.layerGroup().addTo(mapView);
  mapView.on('zoomend', drawPins);
  mapView.on('popupopen', event => {event.popup.getElement().onclick = mapPopupClick;});
  const points = mapPoints();
  if (mapFocus) mapView.setView([mapFocus.lat,mapFocus.lon], 17);
  else if (mapState) mapView.setView(mapState.center, mapState.zoom);
  else if (points.length) mapView.fitBounds(L.latLngBounds(points.map(point => [point.lat,point.lon])), {padding:[50,50],maxZoom:15});
  else mapView.setView([30,10], 2);
  mapFocus = null;
  if (!points.length) error(byId('map-note'), 'Visits and artworks with a location appear here.');
  drawPins();
}
function closeMapView() {
  if (!mapView) return;
  mapState = {center:mapView.getCenter(),zoom:mapView.getZoom()};
  mapView.remove();
  mapView = mapLayer = null;
}
async function locateOnMap(button) {
  button.disabled = true;
  const here = await locateDevice();
  button.disabled = false;
  if (!mapView) return;
  if (!here) {
    status('Could not find your location. Check that location is on.');
    return;
  }
  mapView.setView([here.lat,here.lon], Math.max(mapView.getZoom(), 15));
  L.marker([here.lat,here.lon], {icon:pinIcon('', 'pin-here', 18),interactive:false,keyboard:false}).addTo(mapView);
}
// Opens a map with a fixed pin in the middle; the map centre becomes the position.
function pickOnMap(start, done) {
  const dialog = byId('map-dialog');
  picked = done;
  pickedName = null;
  byId('pick-search').reset();
  byId('pick-results').hidden = true;
  dialog.showModal();
  if (!pickMap) pickMap = baseMap(byId('pick-map'));
  pickMap.invalidateSize();
  const fallback = mapPoints().at(-1);
  if (hasPlace(start)) pickMap.setView([start.lat,start.lon], 18);
  else if (fallback) pickMap.setView([fallback.lat,fallback.lon], 15);
  else pickMap.setView([30,10], 2);
  if (!hasPlace(start)) {
    const moved = pickMap.getCenter();
    locateDevice().then(here => {
      if (here && dialog.open && pickMap.getCenter().equals(moved)) pickMap.setView([here.lat,here.lon], 17);
    });
  }
}
byId('pick-ok').onclick = () => {
  const centre = pickMap.getCenter().wrap();
  const spot = {lat:Number(centre.lat.toFixed(6)),lon:Number(centre.lng.toFixed(6))};
  const done = picked;
  picked = null;
  byId('map-dialog').close();
  // A search result's name comes along unless the map was moved well away from it.
  const name = pickedName && distance(spot, pickedName) < 100 ? pickedName.name : '';
  done?.(spot, name);
};
// Place search: your own places first, then OpenStreetMap's Nominatim service.
// Nominatim's policy allows searches on request only (no search-as-you-type), at most one per second.
const NOMINATIM = 'https://nominatim.openstreetmap.org/search';
let pickedName = null, lastSearch = 0;
const pickResults = byId('pick-results');
byId('pick-search').onsubmit = async event => {
  event.preventDefault();
  const form = event.target;
  const query = form.elements.q.value.trim();
  if (!query) return;
  const words = textKey(query).split(/[\s,]+/).filter(Boolean);
  const own = knownPlaces().filter(place => hasPlace(place) && words.some(word => textKey(place.name).includes(word)))
    .map(place => ({name:place.name,detail:'Your place',lat:place.lat,lon:place.lon}));
  const button = form.querySelector('button');
  button.disabled = true;
  pickResults.hidden = false;
  pickResults.innerHTML = '<p class="subtle">Searching…</p>';
  let found = [], failed = false;
  try {
    await new Promise(resolve => setTimeout(resolve, Math.max(0, lastSearch + 1100 - Date.now())));
    lastSearch = Date.now();
    const params = new URLSearchParams({q:query,format:'jsonv2',limit:'8','accept-language':navigator.language || 'en'});
    // Prefer results near what the map shows, without excluding others.
    if (pickMap.getZoom() >= 6) params.set('viewbox', pickMap.getBounds().toBBoxString());
    const response = await fetch(`${NOMINATIM}?${params}`);
    if (!response.ok) throw new Error(`Search failed: ${response.status}`);
    found = (await response.json()).map(item => {
      const parts = String(item.display_name || '').split(', ');
      const name = item.name || parts[0] || query;
      return {name,detail:parts.filter(part => part !== name).slice(0,4).join(', '),lat:Number(item.lat),lon:Number(item.lon)};
    }).filter(hasPlace);
  } catch (failure) {
    console.error(failure);
    failed = true;
  } finally {
    button.disabled = false;
  }
  const results = [...own, ...found];
  pickResults.innerHTML = results.length ? results.map((item, index) => `<button type="button" data-result="${index}">
      <span>${escapeHtml(item.name)}</span><span class="subtle">${escapeHtml(item.detail)}</span></button>`).join('')
    : `<p class="subtle">${failed ? 'Search needs an internet connection. You can still move the map by hand.' : 'Nothing found. Try adding the city.'}</p>`;
  pickResults.onclick = click => {
    const item = results[Number(click.target.closest('[data-result]')?.dataset.result)];
    if (!item) return;
    pickedName = item;
    pickMap.setView([item.lat,item.lon], 18);
    pickResults.hidden = true;
  };
};
function refreshIntake() {
  const session = groups.find(group => group.id === scope);
  if (!byId('intake') || !session) return;
  byId('intake').outerHTML = intake(session);
  byId('work-empty').textContent = emptyText(session);
  refreshJumps();
}
function render() {
  closeMapView();
  shownWorks = [];
  document.querySelectorAll('nav button').forEach(button => {
    if (button.dataset.view === view) button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  });
  byId('bar-tools').innerHTML = (view === 'session' || view === 'collection') && !scope ? groupLayoutButton()
    : view === 'map' ? `<button type="button" class="icon-btn" data-action="locate" aria-label="Show my location" title="Show my location">${icon('locate')}</button>` : '';
  if (view === 'map') {
    renderMap();
    return;
  }
  const active = groupById(scope);
  const gallery = view === 'archive' || active;
  const title = active?.name || {archive:'Your archive',collection:'Collections',session:'Gallery visits'}[view];
  // The map link gets a line of its own under the venue and date: on a phone the three do not fit on one.
  const mapLink = active?.type === 'session' && visitSpot(active)
    ? `<button type="button" class="link map-link" data-visit-map="${escapeHtml(active.id)}">${icon('pin')}show on map</button>` : '';
  const placeDate = active?.type === 'session' ? [active.venue,dayDate(active.date)].filter(Boolean).map(escapeHtml).join(' · ') : '';
  const subtitle = [placeDate, mapLink].filter(Boolean).join('<br>');
  const kind = active?.type === 'session' ? 'visit' : 'collection';
  const action = active && !active.builtin ? `<button class="icon-btn" data-action="group" aria-label="Edit ${kind}" title="Edit ${kind}">${icon('edit')}</button>` : '';
  const main = byId('main');
  main.classList.toggle('tab-page', !active);
  main.innerHTML = `${active ? `<div class="page-nav"><button class="back" data-action="back">${icon('back')}All ${view === 'session' ? 'visits' : 'collections'}</button>
    ${active.type === 'session' ? visitStepper(active) : ''}</div>` : ''}
    ${leadHtml(escapeHtml(title), subtitle, action, active ? null : true)}
    ${active ? '' : restoreOffer()}
    ${view === 'archive' && !active ? backupReminder() + suggestionList() : ''}
    ${gallery ? `<div class="tools"><input type="search" id="search" aria-label="Search artworks" placeholder="Search artworks…" value="${escapeHtml(query)}">
      <button type="button" class="icon-btn${filtering() ? ' active' : ''}" id="tools-toggle" data-action="tools" aria-expanded="${toolsOpen}" aria-controls="tool-panel"
        aria-label="Sort and filter" title="Sort and filter">${icon('sliders')}</button>
      ${layoutButton()}<button type="button" class="icon-btn select-toggle" data-action="select" aria-pressed="${selecting}" aria-label="Select artworks" title="Select artworks">${icon('select')}</button></div>
      <div class="tool-panel" id="tool-panel" ${toolsOpen ? '' : 'hidden'}><span class="sorting">${sortControls()}</span>
      ${filterBar()}</div>
      <p class="result-line"><span class="subtle" id="result-count" aria-live="polite"></span>${active?.type === 'session' ? `<span class="jumps" id="visit-jumps">${visitJumps(active)}</span>` : ''}
      <button type="button" class="link" data-filter="clear" id="result-clear" hidden>Clear filters</button></p>
      <div class="grid" id="work-grid"></div><p class="empty" id="work-empty" hidden></p>
      ${active?.type === 'session' ? intake(active) + notesSection({visit:active}) : ''}`
      : groupList()}`;
  main.setAttribute('aria-busy','false');
  if (gallery) renderWorks();
  byId('samples').hidden = !works.some(work => work.sample);
  updateStorageNote();
}
// Inside a visit, the arrows (or a swipe across the page) go to the visit above or below it in the list of visits.
function visitNeighbours(visit) {
  const list = groups.filter(group => group.type === 'session').sort(byListOrder), at = list.indexOf(visit);
  return {list, at, newer:list[at - 1], older:list[at + 1]};
}
function visitStepper(visit) {
  const {list, at, newer, older} = visitNeighbours(visit);
  if (list.length < 2) return '';
  const arrow = (step, other, word) => `<button type="button" class="icon-btn" data-visit-step="${step}" ${other
    ? `aria-label="${word} visit: ${escapeHtml(visitLabel(other))}" title="${escapeHtml(visitLabel(other))}"` : `aria-label="No ${word.toLowerCase()} visit" disabled`}>${icon(step < 0 ? 'prev' : 'next')}</button>`;
  return `<div class="stepper visit-stepper">${arrow(-1, newer, 'Newer')}<span>${at + 1} of ${list.length}</span>${arrow(1, older, 'Older')}</div>`;
}
function stepVisit(step) {
  const visit = openVisit(), around = visit && visitNeighbours(visit);
  const next = around?.list[around.at + step];
  if (!next) return;
  navigate('session', next.id);
  scrollTo(0, 0);
  animateSwipe(byId('main'), step);
}
byId('main').addEventListener('click', event => {
  const step = Number(event.target.closest('[data-visit-step]')?.dataset.visitStep);
  if (step) stepVisit(step);
});
// A swipe anywhere on a visit's page, including the empty space under a short one. Not from the screen's
// edges (Android's back gesture starts there), not in a field, the tab bar, the app menu or an open
// dialog (an artwork), and not while selecting artworks or with text selected.
const SWIPE_EDGE = 32;
let visitTouch = null;
document.addEventListener('touchstart', event => {
  const touch = event.touches[0];
  visitTouch = event.touches.length === 1 && openVisit() && !selecting && !document.querySelector('dialog[open]')
    && touch.clientX > SWIPE_EDGE && touch.clientX < innerWidth - SWIPE_EDGE
    && !event.target.closest?.('input,textarea,select,[contenteditable],dialog,nav,#app-menu,#select-bar,#capture')
    ? {x:touch.clientX,y:touch.clientY,time:Date.now()} : null;
}, {passive:true});
document.addEventListener('touchcancel', () => { visitTouch = null; }, {passive:true});
document.addEventListener('touchend', event => {
  const touch = event.changedTouches[0], start = visitTouch;
  visitTouch = null;
  if (!start || !touch || event.touches.length || selecting || String(getSelection()).trim()) return;
  const step = swipeDirection(touch.clientX - start.x, touch.clientY - start.y, Date.now() - start.time);
  if (step) stepVisit(step);
}, {passive:true});
// Photos a visit or collection can use as its cover: artwork photos first, then photos still to sort.
function coverChoices(group) {
  const members = works.filter(work => inGroup(work,group)).sort((a,b) => b.added - a.added);
  const list = members.flatMap(work => workPhotos(work).filter(photo => photo.kind !== 'label'));
  if (group.type === 'session') list.push(...unsorted(group.id).filter(photo => photo.kind !== 'label'));
  return list;
}
// The chosen cover, or the cover of the most recently added artwork.
function groupCover(group) {
  const chosen = photos.get(group.cover);
  if (chosen && (chosen.session === group.id || works.some(work => work.id === chosen.work && inGroup(work,group)))) return chosen;
  const latest = works.filter(work => inGroup(work,group)).sort((a,b) => b.added - a.added)
    .map(work => coverOf(workPhotos(work))).find(Boolean);
  return latest || (group.type === 'session' ? unsorted(group.id)[0] : undefined);
}
// Visits and collections: large covers, a grid of smaller cards, or a list of rows with small covers.
const GROUP_LAYOUTS = [['cards','Large covers'],['grid','Grid'],['rows','List']];
let groupLayout = remembered('artseen-group-layout') || (remembered('artseen-group-rows') === '1' ? 'rows' : 'cards');
if (!GROUP_LAYOUTS.some(([key]) => key === groupLayout)) groupLayout = 'cards';
// One button in the top bar shows the current layout; each tap moves on to the next.
const groupLayoutButton = () => {
  const index = GROUP_LAYOUTS.findIndex(([key]) => key === groupLayout);
  const [, label] = GROUP_LAYOUTS[index], [, next] = GROUP_LAYOUTS[(index + 1) % GROUP_LAYOUTS.length];
  return `<button type="button" class="icon-btn" data-action="group-layout" aria-label="Layout: ${label}. Tap for ${next}"
    title="${label} · tap for ${next}">${icon(groupLayout)}</button>`;
};
function setGroupLayout(key) {
  groupLayout = key;
  try { localStorage.setItem('artseen-group-layout', key); } catch {}
  render();
}
byId('bar-tools').onclick = event => {
  const locate = event.target.closest('[data-action="locate"]');
  if (locate) locateOnMap(locate);
  if (event.target.closest('[data-action="group-layout"]')) cycleGroupLayout();
};
// The Map tab, zoomed in on the visit's pin.
function showVisitOnMap(id) {
  const spot = visitSpot(groups.find(group => group.id === id) || {});
  if (!spot) return;
  mapFocus = spot;
  navigate('map');
}
function cycleGroupLayout() {
  const index = GROUP_LAYOUTS.findIndex(([key]) => key === groupLayout);
  setGroupLayout(GROUP_LAYOUTS[(index + 1) % GROUP_LAYOUTS.length][0]);
}
// Visits and collections as their page lists them: newest first, then by name.
const byListOrder = (a, b) => b.date?.localeCompare(a.date || '') || a.name.localeCompare(b.name);
function groupList() {
  const members = new Map(), waitingIn = new Map();
  const add = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  for (const work of works) {
    if (work.session) add(members, work.session);
    work.collections.forEach(key => add(members, key));
  }
  for (const photo of photos.values()) if (photo.session && !photo.work) add(waitingIn, photo.session);
  const entries = groups.filter(group => group.type === view).sort(byListOrder);
  const liked = view === 'collection' ? works.filter(work => work.liked).length : 0;
  if (liked) {
    entries.unshift(LIKED);
    members.set(LIKED.id, liked);
  }
  if (!entries.length) return `<p class="empty">No ${groupName(view)}s yet. Tap ＋ and choose New ${groupName(view)}.</p>`;
  return `<div class="grid group-grid${groupLayout === 'rows' ? ' group-rows' : groupLayout === 'grid' ? ' group-tiles' : ''}">${entries.map(group => {
    const waiting = group.type === 'session' ? waitingIn.get(group.id) || 0 : 0;
    const cover = groupCover(group);
    return `<div class="group-card"><button class="group" data-group="${escapeHtml(group.id)}">
    ${cover ? `<span class="cover"><img alt="" loading="lazy" ${thumbSrc(cover)}></span>`
      : group === LIKED ? `<span class="cover liked-cover">${icon('heart')}</span>` : groupLayout !== 'cards' ? '<span class="cover"></span>' : ''}
    <span class="group-text"><strong${group === LIKED ? ` class="liked-name">${icon('heart')}` : '>'}${escapeHtml(group.name)}</strong>
    <span class="subtle">${[group.venue,dayDate(group.date)].filter(Boolean).map(escapeHtml).concat(
      // Inside the card's button, so not a button itself; the visit's page has the same as a real link.
      // The pin wraps together with the count rather than onto a line of its own.
      group.type === 'session' && visitSpot(group)
        ? `<span class="nowrap">${escapeHtml(count(members.get(group.id) || 0,'artwork'))} <span class="group-map" data-visit-map="${escapeHtml(group.id)}" aria-hidden="true" title="Show on map">${icon('pin')}</span></span>`
        : escapeHtml(count(members.get(group.id) || 0,'artwork')),
      waiting ? escapeHtml(`${waiting} to sort`) : []).join(' · ')}</span></span>
    </button>${group.builtin ? '' : `<button class="group-edit" data-edit-group="${escapeHtml(group.id)}" aria-label="Edit or delete ${escapeHtml(group.name)}" title="Edit">${icon('edit')}</button>`}</div>`;
  }).join('')}</div>`;
}
function navigate(nextView, nextScope = '') {
  endSelecting(false);
  mapState = null;
  intakeOpen = false;
  openNotes.clear();
  view = nextView;
  scope = nextScope;
  query = '';
  Object.assign(pageFilters, NO_FILTERS);
  selected = [];
  render();
}
// Android's back gesture leaves a visit or section (back to Visits, the first tab) before it closes the app.
globalThis.artseenBack = () => {
  if (closeAppMenu(true)) return true;
  if (selecting) endSelecting();
  else if (scope) navigate(view);
  else if (view !== 'session') navigate('session');
  else return false;
  return true;
};
// The artwork form can start a visit: it is created when the artwork is saved, named after
// the place (or the date) and placed where the artwork is, so you can begin a visit from its first photo.
const NEW_VISIT = 'new-visit';
const newVisitChosen = () => field(artForm,'session').value === NEW_VISIT;
function newVisitFor(draft, placeName) {
  const times = draft.photos.map(photo => photo.taken).filter(Boolean);
  const time = times.length ? Math.min(...times) : draft.added || Date.now();
  const venue = placeName || (hasPlace(draft.place) && nearestPlace(draft.place)?.name) || '';
  return {id:id(),added:Date.now(),type:'session',name:venue || `Gallery visit, ${shortDate(time)}`,venue,date:localDate(time),
    place:strip(draft.place) || null};
}
// A new artwork added outside a visit goes into the visit of the same day and place, until you
// choose a visit yourself. It is checked again as photos and your location arrive.
let autoMatch = null;
function autoPickVisit() {
  if (!artDraft.autoVisit) return false;
  const times = artDraft.photos.map(photo => photo.taken).filter(Boolean);
  const spot = hasPlace(artDraft.place) ? artDraft.place : photoPlace(artDraft.photos);
  // An artwork without photos may be one you remember from another day, so it is left alone.
  autoMatch = artDraft.photos.length ? sameDayVisit(localDate(times.length ? Math.min(...times) : artDraft.added), spot) : undefined;
  const select = field(artForm,'session');
  const value = autoMatch?.visit.id || '';
  if (select.value === value) return false;
  select.value = value;
  return true;
}
function renderNewVisit() {
  const note = byId('new-visit-note');
  const chosen = groups.find(group => group.id === field(artForm,'session').value);
  note.hidden = !newVisitChosen() && !(artDraft.autoVisit && chosen);
  if (note.hidden) return;
  if (chosen) {
    note.textContent = `Chosen for you: ${visitLabel(chosen)} is ${autoMatch?.near ? 'nearby on the same day' : 'on the same day'}. `
      + 'Pick another visit if this artwork was somewhere else.';
    return;
  }
  const visit = newVisitFor(artDraft, field(artForm,'placeName').value.trim());
  note.textContent = `Saving creates the visit ${visitLabel(visit)}${hasPlace(visit.place) ? ' at this artwork’s map position' : ''}. `
    + 'Artworks you add while it is open, or later that day nearby, join it. Rename it later with Edit.';
}
// Where a photo taken out of the artwork form goes when you save: back to the visit's photos to sort
// (the visit chosen in the form, or else the one it was in), or nowhere (deleted, or never saved).
function sortVisitOf(photo) {
  const saved = photos.get(photo.id);
  if (!saved) return '';
  const chosen = field(artForm,'session').value;
  if (chosen === NEW_VISIT || groups.some(group => group.id === chosen && group.type === 'session')) return chosen;
  return groups.some(group => group.id === saved.session && group.type === 'session') ? saved.session : '';
}
function renderPhotos() {
  autoPickVisit();
  byId('to-visit').hidden = artDraft.photos.length < 2;
  const cover = coverOf(artDraft.photos);
  byId('photo-order-hint').hidden = artDraft.photos.length < 2;
  byId('photos').innerHTML = artDraft.photos.map((photo,index) => `<figure class="${photo.kind === 'label' ? 'label' : 'art'}" data-at="${index}">
    <button type="button" class="photo-preview" data-preview="${index}" aria-label="Enlarge photo ${index + 1}"><img ${thumbSrc(photo)} alt="">
    <span class="photo-bytes">${formatBytes(photo.blob.size)}</span>
    <span class="badges">${photo === cover ? '<span class="badge">Cover</span>' : ''}${photo.kind === 'label' ? '<span class="badge">Label</span>' : ''}${photos.has(photo.id) && photos.get(photo.id).blob !== photo.blob ? '<span class="badge">Edited</span>' : ''}</span></button>
    <div class="photo-tools"><button type="button" data-kind="${index}" aria-pressed="${photo.kind === 'label'}" aria-label="Label photo ${index + 1}" title="Label: its text names the artwork">${icon('tag')}</button>
    <button type="button" data-cover="${index}" aria-pressed="${photo === cover}" aria-label="${photo === cover ? `Photo ${index + 1} is the cover` : `Use photo ${index + 1} as cover`}" title="Cover">${icon('star')}</button>
    <button type="button" data-edit="${index}" aria-label="Edit photo ${index + 1}: crop, rotate, size" title="Edit: crop, rotate, size">${icon('crop')}</button>
    ${sortVisitOf(photo) ? `<button type="button" data-take-out="${index}" aria-haspopup="menu" aria-expanded="false" aria-controls="photo-menu"
        aria-label="Take out photo ${index + 1}: back to Photos to sort, or delete" title="Take out: back to Photos to sort, or delete">${icon('close')}</button>`
      : `<button type="button" class="remove-photo" data-remove="${index}" aria-label="Delete photo ${index + 1}" title="Delete">${icon('trash')}</button>`}</div>
    </figure>`).join('');
  // Every photo taken out of a saved artwork: say what Save and Delete artwork would do.
  const before = works.find(work => work.id === artDraft.id);
  const takenOut = !artDraft.photos.length && before ? workPhotos(before) : [];
  const toSort = takenOut.filter(photo => sortVisitOf(photo) && !dropPhotos.has(photo.id)).length;
  byId('no-photos-left').hidden = !takenOut.length;
  byId('no-photos-left').innerHTML = takenOut.length ? `No photos left. ${toSort
    ? `${toSort === takenOut.length ? (toSort === 1 ? 'It goes' : 'They go') : `${toSort} of them ${toSort === 1 ? 'goes' : 'go'}`} back to Photos to sort when you save or delete. ` : ''}`
    + '<strong>Save artwork</strong> keeps the artwork without photos; '
    + '<button type="button" class="link" data-delete-art>Delete artwork</button> removes it.' : '';
  // An open Delete question follows the photos you take out or put back.
  if (!byId('art-delete-panel').hidden) askDeleteArt(false);
  const session = field(artForm,'session').value;
  const waiting = session ? unsorted(session).filter(photo => !artDraft.photos.some(item => item.id === photo.id)) : [];
  byId('draft-pool').hidden = !waiting.length;
  byId('draft-pool-title').textContent = `Add photos from this visit’s photos to sort (${waiting.length})`;
  byId('draft-pool-photos').innerHTML = waiting.map(photo => `<button type="button" data-add="${escapeHtml(photo.id)}" aria-label="Add photo">
    <img alt="" loading="lazy" ${thumbSrc(photo)}></button>`).join('');
  renderPlace();
}
// artDraft.place: undefined = not known yet, null = removed by you, otherwise {lat,lon,source}.
function renderPlace() {
  // Your location can change which visit matches; that redraws the whole photo area.
  if (autoPickVisit()) {
    renderPhotos();
    return;
  }
  const session = groups.find(group => group.id === field(artForm,'session').value);
  byId('place').innerHTML = placeLine(artDraft, hasPlace(session?.place) ? `📍 Map position from ${escapeHtml(session.name)}` : '');
  renderNewVisit();
}
// Fills a missing map position from the photos, or from the phone when the photos were just taken.
function updatePlace(fresh = false) {
  const session = groups.find(group => group.id === field(artForm,'session').value);
  if (artDraft.place === undefined || artDraft.place?.source === 'photo') artDraft.place = ownSpot(photoPlace(artDraft.photos), session?.id);
  suggestName(field(artForm,'placeName'), artDraft.place);
  if (artDraft.place === undefined && fresh && (!hasPlace(session?.place) || artDraft.autoVisit)) artHere(false);
  else renderPlace();
}
function artHere(asked) {
  const draft = artDraft;
  useHere(draft, asked, () => draft === artDraft && artDialog.open, renderPlace, field(artForm,'placeName'));
}
function openArt(existing, chosen = []) {
  const active = groupById(scope);
  const session = active?.type === 'session' ? active : null;
  // A new artwork added inside a collection joins it; inside Liked, it is liked.
  // Photos chosen for an existing artwork (Add to artwork…) join its own, after them.
  artDraft = existing ? {...existing,photos:[...workPhotos(existing), ...chosen.filter(photo => !existing.photos.includes(photo.id))].map(photo => ({...photo}))} : {
    id:id(),added:Date.now(),collections:active?.type === 'collection' && !active.builtin ? [active.id] : [],...(active === LIKED && {liked:true}),
    session:session?.id || '',photos:chosen.map((photo,index) => ({...photo,kind:photo.kind || 'art'})),
    autoVisit:!session
  };
  // Artworks saved before locations existed take theirs from their photos.
  if (artDraft.place === undefined) artDraft.place = strip(ownSpot(photoPlace(artDraft.photos), artDraft.session));
  else artDraft.place = artDraft.place && strip(artDraft.place);
  artForm.reset();
  yearNote();
  fillPlaceList();
  byId('draft-pool').open = false;
  for (const name of ['title','year','description','artist']) field(artForm,name).value = artDraft[name] || '';
  field(artForm,'artistUnknown').checked = !!artDraft.artistUnknown;
  // An artwork saved before it had a year takes one from its description when it gives one, and the
  // description loses it (kept only if the form is saved). Otherwise from the text read from its
  // label photos, which stays whole even when the description was edited.
  if (!field(artForm,'year').value.trim()) {
    const [year, rest] = takeYearInText(artDraft.description);
    const fromLabel = !year && artDraft.photos.map(photo => photo.kind === 'label' ? takeYear(photo.text)[0] : '').find(Boolean);
    if (year) {
      [field(artForm,'year').value, field(artForm,'description').value] = [year, rest];
      yearNote('description');
    } else if (fromLabel) {
      field(artForm,'year').value = fromLabel;
      yearNote('label photo');
    }
  }
  field(artForm,'artist').disabled = !!artDraft.artistUnknown;

  field(artForm,'placeName').value = existing?.place?.name || '';
  (existing ? artDraft.photos.filter(photo => chosen.some(item => item.id === photo.id)) : artDraft.photos)
    .filter(photo => photo.kind === 'label' && photo.text).forEach(photo => addText(photo.text));
  const sessions = groups.filter(group => group.type === 'session')
    .sort((a,b) => (b.date || '').localeCompare(a.date || '') || a.name.localeCompare(b.name));
  field(artForm,'session').replaceChildren(new Option('No gallery visit',''),new Option('＋ New visit',NEW_VISIT),
    ...sessions.map(group => new Option(group.date ? `${group.name} · ${dayDate(group.date)}` : group.name,group.id)));
  field(artForm,'session').value = artDraft.session;
  // Liked first, as on the Collections page; ticking it is the same as the heart.
  const collections = groups.filter(group => group.type === 'collection').sort((a, b) => a.name.localeCompare(b.name));
  byId('collection-field').hidden = false;
  byId('collection-options').innerHTML = `<label class="check"><input type="checkbox" name="liked" ${artDraft.liked ? 'checked' : ''}>
    ${LIKED.name}</label>` + collections.map(group => `<label class="check">
    <input type="checkbox" name="collections" value="${escapeHtml(group.id)}" ${artDraft.collections.includes(group.id) ? 'checked' : ''}>
    ${escapeHtml(group.name)}</label>`).join('');
  byId('art-heading').textContent = existing ? 'Edit artwork' : 'Add artwork';
  byId('delete-art').hidden = !existing;
  byId('art-delete-panel').hidden = true;
  dropPhotos = new Set();
  closePhotoMenu();
  byId('ocr-status').textContent = '';
  error(byId('art-error'));
  renderPhotos();
  suggestName(field(artForm,'placeName'), artDraft.place);
  refreshCaseFixes();
  artDialog.showModal();
  readLabels();
}
// A year filled in by the app says where it came from, until it is changed: it may be a guess.
function yearNote(source) {
  const note = byId('year-note');
  note.textContent = source ? `Year taken from the ${source}. Check it before saving.` : '';
  note.hidden = !source;
}
function addText(text) {
  const description = field(artForm,'description'), year = field(artForm,'year');
  // The label's year goes into an empty Year field and out of the text; a label already added
  // (with or without its year) is not added again.
  const [made, rest] = takeYear(text);
  const there = textKey(description.value);
  if (there.includes(textKey(text)) || (made && there.includes(textKey(rest)))) return false;
  const moved = made && !year.value.trim();
  if (moved) {
    year.value = made;
    yearNote('label');
  }
  description.value = [description.value.trim(), moved ? rest : text].filter(Boolean).join('\n\n');
  const guess = guessLabel(text);
  const title = field(artForm,'title'), artist = field(artForm,'artist');
  if (!title.value.trim()) title.value = guess.title || fixTitle(firstLine(text));
  if (guess.artist && !artist.value.trim() && !field(artForm,'artistUnknown').checked) artist.value = guess.artist;
  refreshCaseFixes();
  return true;
}
// Reads label photos that have no text yet; with again, reads every label photo.
async function readLabels(again = false) {
  const draft = artDraft;
  const note = byId('ocr-status');
  const labels = draft.photos.filter(photo => photo.kind === 'label' && (again || photo.text === undefined));
  if (ocrBusy || !labels.length) {
    if (again && !ocrBusy) note.textContent = 'Mark a photo as a label first.';
    return;
  }
  if (!globalThis.ArtseenNative) {
    if (again) note.textContent = 'Text recognition works in the Android app.';
    return;
  }
  ocrBusy = true;
  byId('ocr').disabled = true;
  let added = 0, failed = 0;
  try {
    for (const [index, photo] of labels.entries()) {
      note.textContent = `Reading label ${index + 1} of ${labels.length}…`;
      try {
        photo.text = (await recognize(photo.blob)).trim();
      } catch (failure) {
        console.error(failure);
        failed++;
        continue;
      }
      if (draft !== artDraft || !artDialog.open) return;
      if (photo.text && addText(photo.text)) added++;
    }
    note.textContent = failed ? `Could not read ${count(failed,'label')}.`
      : added ? `Added text from ${count(added,'label')}.` : 'No new text found.';
  } finally {
    ocrBusy = false;
    byId('ocr').disabled = false;
  }
}
function addPhotos(input) {
  const files = [...input.files];
  const fromCamera = input.id === 'camera-files';
  input.value = '';
  return importFiles(files, photoTarget, fromCamera);
}
// ---- Adding many photos takes a while (each is opened once to check it is a photo and read its date
// and place), so a progress window shows from the moment they are chosen until they are saved.
const PICK_WAIT_MS = 60000, IMPORT_AT_ONCE = 2;
let importRuns = 0, pickWait = null, skipPicked = 0;
// The Android app says how many photos were picked before the page gets them: the WebView looks each
// one up first, which takes seconds for hundreds.
globalThis.artseenPicked = total => {
  const run = importRuns;
  setTimeout(() => {
    if (importRuns !== run || reading || writing || progressDialog.open) return;
    progress(`Opening ${count(total,'photo')}…`, 0, 0);
    pickWait = setTimeout(() => { if (importRuns === run) endPickWait(); }, PICK_WAIT_MS);
  }, 300);
};
function endPickWait() {
  clearTimeout(pickWait);
  pickWait = null;
  if (progressDialog.open) progressDialog.close();
}
// Photos shared from another app are copied by the Android app first: done of total so far, -1 after Cancel.
let receiving = null, receiveCancelled = false;
globalThis.artseenReceiving = (done, total) => {
  if (done < 0) {
    receiveCancelled = false;
    return;
  }
  if (receiveCancelled || reading || writing) return;
  receiving ||= {started:Date.now()};
  if (progressDialog.open || Date.now() - receiving.started >= 300) {
    progress(total > 1 ? `Receiving photo ${Math.min(done + 1, total)} of ${total}…` : 'Receiving the photo…', done, total);
  }
};
// ---- Duplicates: a photo already in the archive, or twice in one selection, is not added again (the
// Android pickers take ~100 photos at a time, so batches overlap). A photo keeps a SHA-256 of its file as
// it came in (source), also after it is edited; photos from before have none, so those are compared byte
// for byte, and only when the size is exactly the same.
async function sourceHash(buffer) {
  if (!globalThis.crypto?.subtle) return '';
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256', buffer))].map(byte => byte.toString(16).padStart(2, '0')).join('');
}
// In the artwork form, its own photos count as they are in the form (one taken out can be added back).
function archiveIndex(draft = null) {
  const hashes = new Set(), bySize = new Map();
  const saved = [...photos.values()].filter(photo => !draft?.id || photo.work !== draft.id);
  for (const photo of [...saved, ...draft?.photos || []]) {
    if (photo.source) hashes.add(photo.source);
    else if (photo.blob) bySize.set(photo.blob.size, [...bySize.get(photo.blob.size) || [], photo.blob]);
  }
  return {hashes, bySize};
}
function sameBytes(a, b) {
  if (a.byteLength !== b.byteLength) return false;
  const x = new Uint8Array(a), y = new Uint8Array(b);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false;
  return true;
}
// Checks a new photo against the index and adds it there, so a second copy in the same selection counts too.
async function isDuplicate(index, buffer, hash) {
  if (hash) {
    if (index.hashes.has(hash)) return true;
    index.hashes.add(hash);
  }
  for (const blob of index.bySize.get(buffer.byteLength) || []) {
    if (sameBytes(buffer, await blob.arrayBuffer())) return true;
  }
  if (!hash) index.bySize.set(buffer.byteLength, [...index.bySize.get(buffer.byteLength) || [], new Blob([buffer])]);
  return false;
}
const skippedText = (skipped, total) => skipped === total
  ? (total === 1 ? 'This photo is already in your archive' : `All ${total} photos are already in your archive`)
  : `${count(skipped,'photo')} already in your archive ${skipped === 1 ? 'was' : 'were'} skipped`;
// target: 'new' (a new artwork), 'draft' (the open artwork form) or 'pool' (the open visit's photos to sort).
async function importFiles(files, target, fromCamera = false) {
  const waited = !!pickWait;
  importRuns++;
  clearTimeout(pickWait);
  pickWait = null;
  // Cancelled while the WebView was still handing over the picked photos.
  if (skipPicked && Date.now() < skipPicked) {
    skipPicked = 0;
    return;
  }
  skipPicked = 0;
  if (!files.length || reading || writing) {
    if (waited && progressDialog.open) progressDialog.close();
    return;
  }
  if (target === 'new') {
    openArt();
    target = 'draft';
    // The artwork form opened over the progress window: it comes back on top below.
    if (progressDialog.open) progressDialog.close();
  }
  reading = true;
  cancelled = false;
  if (target === 'draft') setBusy(artForm,true);
  error(byId('art-error'));
  const added = [], failed = [];
  const started = Date.now(), showAfter = waited ? 0 : 300;
  try {
    // Two at a time: opening a photo is mostly decoding it, and phones have several cores. Kept in the
    // order they were chosen.
    const results = new Array(files.length);
    const index = archiveIndex(target === 'draft' ? artDraft : null);
    let next = 0, done = 0, skipped = 0;
    const show = () => {
      if (files.length > 1 && (progressDialog.open || Date.now() - started >= showAfter)) {
        progress(`Adding photo ${Math.min(done + 1, files.length)} of ${files.length}…`, done, files.length);
      }
    };
    await Promise.all(Array.from({length:Math.min(IMPORT_AT_ONCE, files.length)}, async () => {
      while (next < files.length && !cancelled) {
        const at = next++, file = files[at];
        show();
        const img = new Image();
        try {
          // Keep photo bytes independent of the picker URI and camera cache.
          const buffer = await file.arrayBuffer();
          const source = await sourceHash(buffer);
          // A duplicate is left out before the slow part, opening it.
          if (await isDuplicate(index, buffer, source)) {
            skipped++;
          } else {
            img.src = photoUrl(file);
            await img.decode();
            results[at] = {id:id(),blob:new Blob([buffer], {type:file.type}),added:Date.now(),work:'',...readExif(buffer),
              ...(source && {source})};
          }
        } catch {
          results[at] = {failed:file.name};
        } finally {
          releasePhoto(file);
        }
        done++;
      }
    }));
    for (const result of results) {
      if (result?.failed) failed.push(result.failed);
      else if (result) added.push(result);
    }
    if (cancelled) {
      status('Cancelled: no photos added');
      return;
    }
    const problem = failed.length ? `Could not open ${failed.join(', ')}. Try JPEG, PNG or WebP.` : '';
    const skipNote = skipped ? skippedText(skipped, files.length - failed.length) : '';
    if (target === 'draft') {
      const session = field(artForm,'session').value;
      added.forEach(photo => artDraft.photos.push({...photo,kind:'art',session}));
      renderPhotos();
      updatePlace(added.length > 0 && (fromCamera || added.some(photo => Date.now() - photo.taken < RECENT_MS)));
      error(byId('art-error'), problem);
      if (skipNote) status(skipNote);
    } else {
      const session = scope;
      const list = added.map(photo => ({...photo,kind:'art',session}));
      const fresh = new Set(list.map(photo => photo.id));
      assignBatches([...unsorted(session), ...list].sort(byTime), fresh);
      if (list.length) {
        if (progressDialog.open) progress(`Saving ${count(list.length,'photo')}…`, 0, 0, false);
        await savePhotos(list);
        intakeOpen = true;
        refreshIntake();
        byId('intake')?.scrollIntoView({behavior:'instant',block:'start'});
      }
      const note = [list.length && `Added ${count(list.length,'photo')}`, skipNote].filter(Boolean).join('; ');
      status([problem, note].filter(Boolean).join(' '));
    }
  } catch (failure) {
    console.error(failure);
    status('Could not save the photos. Check available storage and try again.');
  } finally {
    reading = false;
    cancelled = false;
    if (progressDialog.open) progressDialog.close();
    if (target === 'draft') setBusy(artForm,false);
  }
  if (target === 'draft') readLabels();
}
function setBusy(form,busy) {
  form.querySelectorAll('button').forEach(button => {button.disabled = busy || (button.id === 'ocr' && ocrBusy);});
}
async function write(form, target, save) {
  if (reading || writing) return;
  writing = true;
  setBusy(form,true);
  error(target);
  try { await save(); }
  catch (failure) {
    console.error(failure);
    error(target,'Could not save your changes. Check available browser storage and try again.');
  } finally {
    writing = false;
    setBusy(form,false);
  }
}
artForm.addEventListener('submit', event => {
  event.preventDefault();
  const splitting = splitAfterSave;
  splitAfterSave = false;
  const data = new FormData(artForm);
  const {photos:draft, ...rest} = artDraft;
  const artistUnknown = data.get('artistUnknown') === 'on';
  const before = works.find(work => work.id === artDraft.id);
  const item = {...rest,sample:false,title:data.get('title').trim(),year:data.get('year').trim().slice(0, MAX_YEAR_LENGTH),
    description:data.get('description').trim(),
    artist:artistUnknown ? '' : (field(artForm,'artist').value.trim()),artistUnknown,
    session:data.get('session'),collections:data.getAll('collections'),photos:draft.map(photo => photo.id)};
  item.liked = data.get('liked') === 'on';
  delete item.locating;
  delete item.autoVisit;
  const placeName = data.get('placeName').trim();
  // A new artwork found where its visit is uses the visit's position instead of its own.
  const found = ['device','photo'].includes(artDraft.place?.source);
  const spot = !before && found ? ownSpot(artDraft.place, item.session) : artDraft.place;
  item.place = hasPlace(spot) || placeName ? {...strip(spot),...(placeName && {name:placeName})} : null;
  if (!draft.length && !item.title && !item.description) {
    error(byId('art-error'),before ? 'Nothing is left to save. To remove this artwork, tap Delete artwork.'
      : 'Add a photo, title or description to save this artwork.');
    return;
  }
  // A new visit takes over the artwork's place, as when artworks are moved into a new visit.
  const visit = item.session === NEW_VISIT ? newVisitFor(artDraft, placeName) : null;
  if (visit) {
    item.session = visit.id;
    item.place = null;
  }
  const cover = coverOf(draft);
  const linked = draft.map(photo => ({...photo,work:item.id,session:item.session,cover:photo === cover}));
  const dropped = before ? workPhotos(before).filter(photo => !item.photos.includes(photo.id)) : [];
  // Photos taken out of an artwork in a visit go back to that visit's photos to sort, together as one new group.
  const isVisit = key => !!key && (key === visit?.id || groups.some(group => group.id === key && group.type === 'session'));
  const back = id(), sortVisit = photo => isVisit(item.session) ? item.session : isVisit(photo.session) ? photo.session : '';
  const returned = dropped.filter(photo => sortVisit(photo) && !dropPhotos.has(photo.id))
    .map(photo => ({...photo,work:'',cover:false,session:sortVisit(photo),batch:back}));
  // Photos you chose to delete: the artwork's own, and photos to sort you added here and then deleted.
  const deleted = [...dropped.filter(photo => !returned.some(entry => entry.id === photo.id)), ...droppedToSort(item.photos)];
  write(artForm,byId('art-error'),async () => {
    await commit(['groups','works','photos'],tx => {
      if (visit) tx.objectStore('groups').put(visit);
      tx.objectStore('works').put(item);
      [...linked,...returned].forEach(photo => tx.objectStore('photos').put(photo));
      deleted.forEach(photo => tx.objectStore('photos').delete(photo.id));
    });
    [...linked,...returned].forEach(photo => {
      // An edited photo replaces the original.
      const old = photos.get(photo.id);
      if (old && old.blob !== photo.blob) releasePhoto(old.blob);
      if (old?.thumb && old.thumb !== photo.thumb) releasePhoto(old.thumb);
      photos.set(photo.id, photo);
    });
    deleted.forEach(photo => {
      photos.delete(photo.id);
      releasePhoto(photo.blob);
    });
    if (visit) replace(groups,visit);
    replace(works,item);
    if (splitting) returnTo = '';
    artDialog.close();
    // Open the new visit, so the next artworks you add go into it.
    if (visit) navigate('session',visit.id);
    else render();
    if (splitting) openSplit(item);
    else status([visit ? `Artwork saved in the new visit ${visitLabel(visit)}` : 'Artwork saved',
      returned.length && `${count(returned.length,'photo')} went back to Photos to sort`,
      deleted.length && `${count(deleted.length,'photo')} deleted`].filter(Boolean).join('; '));
  });
});
const renderGroupPlace = () => {
  byId('group-place').innerHTML = placeLine(groupDraft);
  renderArtPlaces();
};
// Your ticks, kept while the visit form is open: artwork id → use the visit's place.
let artPlaceTicks = new Map();
const ownPlaced = visitId => works.filter(work => work.session === visitId && (hasPlace(work.place) || work.place?.name));
function renderArtPlaces() {
  const list = groupDraft.type === 'session' ? ownPlaced(groupDraft.id) : [];
  byId('art-places').hidden = !list.length;
  if (!list.length) return;
  byId('art-places-title').textContent = `${count(list.length,'artwork has','artworks have')} their own location`;
  byId('art-places-list').innerHTML = list.map(work => {
    const metres = hasPlace(work.place) && hasPlace(groupDraft.place) ? distance(work.place, groupDraft.place) : null;
    const ticked = artPlaceTicks.get(work.id) ?? (metres === null || metres <= 500);
    const where = [work.place?.name, metres !== null ? `${formatDistance(metres)} from the visit` : hasPlace(work.place) ? coords(work.place) : '']
      .filter(Boolean).join(' · ');
    return `<label class="check"><input type="checkbox" data-art-place="${escapeHtml(work.id)}" ${ticked ? 'checked' : ''}>
      <span>${escapeHtml(work.title || 'Untitled')} <span class="subtle">· ${escapeHtml(where)}</span></span></label>`;
  }).join('');
}
byId('art-places-list').onchange = event => {
  const key = event.target.dataset.artPlace;
  if (key) artPlaceTicks.set(key, event.target.checked);
};
function groupHere(asked) {
  const draft = groupDraft;
  useHere(draft, asked, () => draft === groupDraft && groupDialog.open, renderGroupPlace, field(groupForm,'venue'));
}
// preset: a new visit for existing artworks or shared photos {name,venue,date,place,move:{works} or {files}}.
let groupMove = null;
function renderCoverOptions() {
  const choices = coverChoices(groupDraft);
  const current = groupCover(groupDraft);
  byId('cover-field').hidden = choices.length < 2;
  byId('cover-options').innerHTML = choices.map(photo => `<button type="button" data-cover-photo="${escapeHtml(photo.id)}"
    aria-pressed="${photo === current}" aria-label="Use this photo as the cover"><img alt="" loading="lazy" ${thumbSrc(photo)}></button>`).join('');
}
byId('cover-options').onclick = event => {
  const key = event.target.closest('[data-cover-photo]')?.dataset.coverPhoto;
  if (!key || writing) return;
  groupDraft.cover = key;
  renderCoverOptions();
};
function openGroup(existing, preset = null) {
  artPlaceTicks = new Map();
  byId('art-places').open = false;
  byId('art-places').hidden = true;
  groupMove = preset?.move || null;
  groupDraft = existing ? {...existing} : preset ? {id:id(),added:Date.now(),type:preset.type || 'session',place:preset.place} : {id:id(),added:Date.now(),type:view};
  // Visits saved before they had a position take one from their photos.
  if (groupDraft.type === 'session' && groupDraft.place === undefined && existing) {
    groupDraft.place = strip(photoPlace([...photos.values()].filter(photo => photo.session === existing.id)));
  }
  groupForm.reset();
  fillPlaceList();
  for (const name of ['name','date','venue']) field(groupForm,name).value = groupDraft[name] || '';
  if (!existing) field(groupForm,'date').value = localDate(Date.now());
  if (preset) for (const name of ['name','date','venue']) if (preset[name]) field(groupForm,name).value = preset[name];
  const label = groupName(groupDraft.type);
  byId('group-heading').textContent = `${existing ? 'Edit' : 'New'} ${label}`;
  byId('session-details').hidden = groupDraft.type !== 'session';
  byId('group-place').hidden = groupDraft.type !== 'session';
  byId('delete-group').hidden = !existing;
  byId('merge-group').hidden = !existing || existing.type !== 'session';
  byId('delete-panel').hidden = true;
  error(byId('group-error'));
  if (groupDraft.type === 'session') renderGroupPlace();
  renderCoverOptions();
  groupDialog.showModal();
  // A new visit is usually started on the spot (but not one made from older photos).
  if (groupDraft.type === 'session' && !existing && !preset) groupHere(false);
}
groupForm.addEventListener('submit', event => {
  event.preventDefault();
  const name = field(groupForm,'name').value.trim();
  if (!name) {error(byId('group-error'),'Enter a name.');return;}
  const item = {...groupDraft,name};
  delete item.locating;
  if (item.type === 'session') {
    item.venue = field(groupForm,'venue').value.trim();
    item.date = field(groupForm,'date').value;
    item.place = strip(groupDraft.place) || null;
  }
  const inherit = item.type === 'session' ? ownPlaced(item.id).filter(work =>
    byId('art-places-list').querySelector(`[data-art-place="${CSS.escape(work.id)}"]`)?.checked).map(work => ({...work,place:null})) : [];
  // Editing from the list stays on the list; a new group (or one edited from inside) opens.
  const stay = !scope && view === item.type && groups.some(group => group.id === item.id);
  const move = item.type === 'session' && !groups.some(group => group.id === item.id) ? groupMove : null;
  write(groupForm,byId('group-error'),async () => {
    await commit(['groups','works'],tx => {
      tx.objectStore('groups').put(item);
      inherit.forEach(work => tx.objectStore('works').put(work));
    });
    replace(groups,item);
    inherit.forEach(work => replace(works,work));
    if (move?.works) await joinVisit(item.id, move.works);
    groupDialog.close();
    navigate(item.type,stay ? '' : item.id);
    // Runs once this save has finished, so the import is not blocked by it.
    if (move?.files) setTimeout(() => importFiles(move.files, 'pool'));
    status(move?.works ? `Added ${count(move.works.length,'artwork')} to ${visitLabel(item)}`
      : inherit.length ? `Saved; ${count(inherit.length,'artwork')} now ${inherit.length === 1 ? 'uses' : 'use'} the visit’s place` : 'Details saved');
  });
});
// ---------- Choosing a visit: one chooser wherever things move into a visit ----------
let pickerResolve = null;
const visitSpot = group => hasPlace(group.place) ? group.place : photoPlace([...photos.values()].filter(photo => photo.session === group.id));
// Resolves with a visit id, 'new', 'none' (no visit) or null (closed). Same-day and nearby visits come first.
function pickVisit({title, exclude = '', date = '', spot, allowNew = true, allowNone = false}) {
  const choices = groups.filter(group => group.type === 'session' && group.id !== exclude).map(group => {
    const where = visitSpot(group);
    const sameDay = !!date && group.date === date;
    const near = hasPlace(spot) && hasPlace(where) && distance(spot, where) <= 1000;
    return {group,sameDay,near,rank:(sameDay ? 2 : 0) + (near ? 1 : 0)};
  }).sort((a, b) => b.rank - a.rank || (b.group.date || '').localeCompare(a.group.date || ''));
  if (!choices.length && allowNew && !allowNone) return Promise.resolve('new');
  byId('picker-heading').textContent = title;
  byId('picker-options').innerHTML = choices.map(({group, sameDay, near}) => {
    const cover = groupCover(group);
    const tag = sameDay && near ? 'Same day, nearby' : sameDay ? 'Same day' : near ? 'Nearby' : '';
    return `<button type="button" class="visit-choice" data-pick-visit="${escapeHtml(group.id)}">
      ${cover ? `<img alt="" ${thumbSrc(cover)}>` : '<span class="no-cover"></span>'}
      <span><strong>${escapeHtml(group.name)}</strong>${tag ? `<em>${tag}</em>` : ''}</span>
      <span class="subtle">${[group.venue,dayDate(group.date),count(works.filter(work => work.session === group.id).length,'artwork')]
        .filter(Boolean).map(escapeHtml).join(' · ')}</span></button>`;
  }).join('')
    + (allowNew ? `<button type="button" data-pick-visit="new" class="${choices.some(choice => choice.rank) ? '' : 'primary'}">${icon('plus')}<span>New visit</span></button>` : '')
    + (allowNone ? '<button type="button" data-pick-visit="none">No visit</button>' : '');
  if (!choices.length && !allowNew && !allowNone) byId('picker-options').innerHTML = '<p class="subtle">There is no other visit yet.</p>';
  visitPicker.showModal();
  return new Promise(resolve => {pickerResolve = resolve;});
}
// Add to artwork…: this visit's artworks first; "Show all artworks" lists every other one too.
async function pickArtwork(chosen, session) {
  const card = work => {
    const cover = coverOf(workPhotos(work));
    return `<button type="button" class="visit-choice" data-pick-visit="${escapeHtml(work.id)}">
      ${cover ? `<img alt="" ${thumbSrc(cover)}>` : '<span class="no-cover"></span>'}
      <span><strong>${escapeHtml(work.title || 'Untitled')}</strong></span>
      <span class="subtle">${[artistOf(work), work.year, count(work.photos.length,'photo')].filter(Boolean).map(escapeHtml).join(' · ')}</span></button>`;
  };
  const byLatest = (a, b) => workTime(b) - workTime(a);
  const here = works.filter(work => work.session === session).sort(byLatest);
  for (let all = !here.length; ;) {
    const others = all ? works.filter(work => work.session !== session).sort(byLatest) : [];
    byId('picker-heading').textContent = `Add ${count(chosen.length,'photo')} to which artwork?`;
    byId('picker-options').innerHTML = (here.length ? '<p class="subtle sheet-where">In this visit</p>' + here.map(card).join('') : '')
      + (all ? (others.length ? '<p class="subtle sheet-where">Other artworks</p>' + others.map(card).join('')
        : here.length ? '' : '<p class="subtle">There are no artworks yet: use New artwork instead.</p>')
        : '<button type="button" data-pick-visit="all">Show all artworks</button>');
    visitPicker.showModal();
    const value = await new Promise(resolve => {pickerResolve = resolve;});
    if (value !== 'all') return works.find(work => work.id === value) || null;
    all = true;
    // The closed picker's close event comes after this; reopen once it has passed.
    await new Promise(resolve => setTimeout(resolve));
  }
}
function finishPick(value) {
  const resolve = pickerResolve;
  pickerResolve = null;
  visitPicker.close();
  resolve?.(value);
}
byId('picker-options').onclick = event => {
  const value = event.target.closest('[data-pick-visit]')?.dataset.pickVisit;
  if (value) finishPick(value);
};
visitPicker.addEventListener('close', () => finishPick(null));
// Runs a change outside a form, with the usual busy guard and error message.
async function act(save, failure = 'Could not save the change.') {
  if (reading || writing) return;
  writing = true;
  try { await save(); }
  catch (problem) {
    console.error(problem);
    status(failure);
  } finally {
    writing = false;
  }
}
const visitLabel = visit => `“${visit.name}”${visit.date ? ` (${dayDate(visit.date)})` : ''}`;
// In the form, Split saves your edits first, then opens the split screen for the saved artwork.
let splitAfterSave = false;
byId('to-visit').onclick = () => {
  if (reading || writing || artDraft.photos.length < 2) return;
  splitAfterSave = true;
  artForm.requestSubmit();
};
// ---------- Splitting one artwork's photos into several artworks ----------
let split = null;
const splitReading = new Set();
// A new artwork starts at each artwork photo, except detail shots within 10 s of the previous photo.
// Labels join the artwork before them, or the one after them if the first photo is a label.
function initialStarts(list) {
  const labelFirst = list[0]?.kind === 'label';
  let hasArt = false;
  return list.map((photo, index) => {
    const prev = list[index - 1];
    const quick = prev?.taken && photo.taken && photo.taken - prev.taken <= 10000;
    const label = photo.kind === 'label';
    const start = index === 0 || (hasArt && (label ? labelFirst : !quick));
    if (start) hasArt = false;
    hasArt ||= photo.kind !== 'label';
    return start;
  });
}
function splitRows() {
  const rows = [];
  split.photos.forEach((photo, index) => {
    if (split.starts[index]) rows.push([]);
    rows.at(-1).push({photo,index});
  });
  return rows;
}
const rowLabelText = row => row.map(({photo}) => photo).filter(photo => photo.kind === 'label' && photo.text).map(photo => photo.text.trim());
// The box whose label matches the artwork's title or artist keeps the artwork's details; otherwise the first box.
function keeperRow(rows) {
  const {work} = split;
  const index = rows.findIndex(row => rowLabelText(row).some(text => {
    const guess = guessLabel(text);
    return (work.title && guess.title && textKey(guess.title) === textKey(work.title))
      || (work.artist && guess.artist && textKey(guess.artist) === textKey(work.artist));
  }));
  return Math.max(0, index);
}
function rowPreview(row, keeper) {
  if (keeper) return `Keeps: ${[split.work.title || 'Untitled', artistOf(split.work)].filter(Boolean).join(' · ')}`;
  if (row.some(({photo}) => splitReading.has(photo.id))) return 'Reading label…';
  const guess = guessLabel(rowLabelText(row)[0]);
  const name = [guess.artist, guess.title].filter(Boolean).join(' · ');
  return name ? `From label: ${name}` : 'Untitled';
}
// Into a visit, only the box that keeps the artwork stays one; the others go back to the visit's
// photos to sort, a group each, to be added to the right artwork or saved as new ones there.
// Outside a visit there are no photos to sort, so every box becomes an artwork.
const splitToSort = () => groups.some(group => group.id === split.visit && group.type === 'session');
function renderSplit() {
  const rows = splitRows(), keeper = keeperRow(rows), toSort = splitToSort();
  byId('split-rows').innerHTML = rows.map((row, r) => `<div class="batch">
    <div class="batch-head"><strong>${toSort ? r === keeper ? 'Stays the artwork' : 'Back to Photos to sort' : `Artwork ${r + 1}`}</strong>
      <span class="subtle">${escapeHtml(rowPreview(row, r === keeper))}</span></div>
    <div class="split-photos">${row.map(({photo, index}, position) => `<figure>
      <button type="button" class="split-thumb" data-split-at="${index}" ${index === 0 ? 'disabled' : ''}
        aria-label="${index === 0 ? 'First photo' : position === 0 ? 'Join to the box above' : `Start a new ${toSort ? 'box' : 'artwork'} from this photo`}">
        <img alt="" ${thumbSrc(photo)}>${photo.kind === 'label' ? '<span class="badge">Label</span>' : ''}</button>
      <figcaption>${index === 0 ? '' : position === 0 ? 'Tap: join above' : toSort ? 'Tap: split off' : 'Tap: new artwork'}</figcaption>
      <button type="button" class="link" data-split-kind="${index}">${photo.kind === 'label' ? 'Not a label' : 'Mark as label'}</button>
      </figure>`).join('')}</div></div>`).join('');
  const visit = groups.find(group => group.id === split.visit);
  byId('split-visit').innerHTML = `All go to: <strong>${split.visit === 'new' ? 'a new visit' : visit ? escapeHtml(visitLabel(visit)) : 'no visit'}</strong>
    · <button type="button" class="link" data-split-visit="1">Change</button><br><span class="subtle">${toSort
      ? 'The other boxes go back to its Photos to sort, each as a group: add them to the right artwork there, or save them as new ones.'
      : 'Outside a visit there are no Photos to sort, so each box becomes its own artwork.'}</span>`;
  byId('split-ok').textContent = rows.length < 2 ? 'Split' : toSort ? `Split off ${count(rows.length - 1,'group')}` : `Split into ${rows.length} artworks`;
  byId('split-ok').disabled = rows.length < 2;
  byId('split-note').textContent = rows.length > 1 ? '' : 'Tap a photo to start a second box.';
}
function openSplit(work) {
  const list = workPhotos(work).map(photo => ({...photo})).sort(byTime);
  if (list.length < 2) return;
  split = {work,photos:list,starts:initialStarts(list),visit:work.session || ''};
  renderSplit();
  splitDialog.showModal();
}
byId('split-rows').onclick = async event => {
  const button = event.target.closest('button');
  if (!button || !split) return;
  if (button.dataset.splitAt) {
    const index = Number(button.dataset.splitAt);
    if (index > 0) split.starts[index] = !split.starts[index];
    renderSplit();
  }
  if (button.dataset.splitKind) {
    const photo = split.photos[Number(button.dataset.splitKind)];
    photo.kind = photo.kind === 'label' ? 'art' : 'label';
    renderSplit();
    if (photo.kind === 'label' && photo.text === undefined && globalThis.ArtseenNative) {
      const current = split;
      splitReading.add(photo.id);
      renderSplit();
      try { photo.text = (await recognize(photo.blob)).trim(); }
      catch (failure) { console.error(failure); }
      splitReading.delete(photo.id);
      if (split === current && splitDialog.open) renderSplit();
    }
  }
};
byId('split-visit').onclick = async event => {
  if (!event.target.closest('[data-split-visit]') || !split) return;
  const current = split;
  const times = current.photos.map(photo => photo.taken).filter(Boolean);
  const choice = await pickVisit({title:'Put the split artworks into which visit?',date:times.length ? localDate(Math.min(...times)) : '',
    spot:strip(photoPlace(current.photos)) || strip(current.work.place),allowNone:true});
  if (!choice || split !== current) return;
  current.visit = choice === 'none' ? '' : choice;
  renderSplit();
};
byId('split-ok').onclick = () => {
  if (!split) return;
  const {work, visit} = split;
  const rows = splitRows(), keeper = keeperRow(rows);
  if (rows.length < 2) return;
  const session = visit === 'new' ? work.session : visit;
  if (splitToSort()) {
    const kept = rows[keeper].map(({photo}) => photo);
    const ordered = [...kept.filter(photo => photo.kind !== 'label'), ...kept.filter(photo => photo.kind === 'label')];
    const item = {...work,session,photos:ordered.map(photo => photo.id)};
    const cover = coverOf(ordered);
    const linked = ordered.map(photo => ({...photo,work:item.id,session,cover:photo === cover}));
    const returned = rows.filter((row, r) => r !== keeper).flatMap(row => {
      const batch = id();
      return row.map(({photo}) => ({...photo,work:'',session,cover:false,batch}));
    });
    act(async () => {
      await commit(['works','photos'], tx => {
        tx.objectStore('works').put(item);
        [...linked,...returned].forEach(photo => tx.objectStore('photos').put(photo));
      });
      replace(works, item);
      [...linked,...returned].forEach(photo => photos.set(photo.id, photo));
      split = null;
      splitDialog.close();
      // Straight to the visit's photos to sort, where the split-off groups now wait.
      if (view !== 'session' || scope !== session) navigate('session', session);
      intakeOpen = true;
      render();
      byId('intake')?.scrollIntoView({behavior:'instant',block:'start'});
      status(`${count(rows.length - 1,'group')} of ${count(returned.length,'photo')} went back to Photos to sort`);
    }, 'Could not split the artwork.');
    return;
  }
  const made = rows.map((row, r) => {
    const list = row.map(({photo}) => photo);
    const ordered = [...list.filter(photo => photo.kind !== 'label'), ...list.filter(photo => photo.kind === 'label')];
    const texts = rowLabelText(row), guess = guessLabel(texts[0]), [year, rest] = takeYear(texts[0]);
    const item = r === keeper ? {...work} : {id:id(),sample:false,title:guess.title || '',year,artist:guess.artist || '',artistUnknown:false,
      description:(year ? [rest, ...texts.slice(1)] : texts).join('\n\n'),collections:[...work.collections],added:work.added - r,
      ...((strip(ownSpot(photoPlace(ordered), session)) || work.place) && {place:strip(ownSpot(photoPlace(ordered), session)) || work.place})};
    item.photos = ordered.map(photo => photo.id);
    item.session = session;
    return [item, ordered.map(photo => ({...photo,work:item.id,session}))];
  });
  act(async () => {
    await commit(['works','photos'], tx => made.forEach(([item, list]) => {
      tx.objectStore('works').put(item);
      list.forEach(photo => tx.objectStore('photos').put(photo));
    }));
    made.forEach(([item, list]) => {
      replace(works, item);
      list.forEach(photo => photos.set(photo.id, photo));
    });
    split = null;
    splitDialog.close();
    render();
    status(`Split into ${count(made.length,'artwork')}`);
    if (visit === 'new') {
      const spot = strip(photoPlace(made.flatMap(([, list]) => list)));
      const times = made.flatMap(([, list]) => list).map(photo => photo.taken).filter(Boolean);
      const venue = work.place?.name || (hasPlace(spot) && nearestPlace(spot)?.name) || '';
      openGroup(null, {name:venue || (times.length ? `Gallery visit, ${shortDate(Math.min(...times))}` : 'Gallery visit'),venue,
        date:times.length ? localDate(Math.min(...times)) : '',place:spot,move:{works:made.map(([item]) => item.id)}});
    }
  }, 'Could not split the artwork.');
};
splitDialog.addEventListener('close', () => {split = null;});
// ---------- Photos shared from another app (Google Photos, a gallery, Files) ----------
// The Android app copies them and serves them at /shared/<name>; it calls artseenShared() when they are ready.
let sharedFiles = [];
globalThis.artseenShared = async () => {
  if (!db || !globalThis.ArtseenNative?.takeShared) return;
  const names = JSON.parse(globalThis.ArtseenNative.takeShared() || '[]');
  const wasReceiving = receiving;
  receiving = null;
  if (receiveCancelled) {
    receiveCancelled = false;
    return;
  }
  if (!names.length) {
    if (wasReceiving && progressDialog.open && !reading && !writing) progressDialog.close();
    return;
  }
  const files = (await Promise.all(names.map(async name => {
    try {
      const response = await fetch(`/shared/${encodeURIComponent(name)}`);
      if (!response.ok) throw new Error(`${response.status}`);
      const blob = await response.blob();
      return new File([blob], name, {type:blob.type || 'image/jpeg'});
    } catch (failure) {
      console.error(failure);
      return null;
    }
  }))).filter(Boolean);
  if (wasReceiving && progressDialog.open && !reading && !writing) progressDialog.close();
  if (!files.length) return;
  // In the photo editor (back from Snapseed, say, with Share → artseen): the shared photo replaces
  // the one being edited, keeping its date, place and role in the artwork.
  if (editDialog.open && ed) {
    replaceFromShare(files[0]);
    if (files.length > 1) status('Only the first shared photo replaces the one being edited.');
    return;
  }
  // In the middle of editing an artwork: the photos join it.
  if (artDialog.open) {
    importFiles(files, 'draft');
    status(`Added ${count(files.length,'shared photo')} to this artwork`);
    return;
  }
  sharedFiles = files;
  byId('share-heading').textContent = `${count(files.length,'photo')} from another app`;
  if (!shareMenu.open) shareMenu.showModal();
};
byId('share-options').onclick = async event => {
  const to = event.target.closest('[data-share-to]')?.dataset.shareTo;
  const files = sharedFiles;
  if (!to || !files.length) return;
  sharedFiles = [];
  shareMenu.close();
  if (to === 'new') {
    importFiles(files, 'new');
    return;
  }
  if (files.length > 20) progress(`Reading the dates of ${count(files.length,'photo')}…`, 0, 0, false);
  let info;
  try {
    info = await Promise.all(files.map(async file => readExif(await file.arrayBuffer())));
  } finally {
    if (progressDialog.open) progressDialog.close();
  }
  const times = info.map(item => item.taken).filter(Boolean);
  const date = times.length ? localDate(Math.min(...times)) : localDate(Date.now());
  const place = strip(photoPlace(info));
  const choice = await pickVisit({title:`Put ${count(files.length,'photo')} into which visit?`,date,spot:place});
  if (!choice) {
    sharedFiles = files;
    shareMenu.showModal();
    return;
  }
  if (choice === 'new') {
    const venue = (hasPlace(place) && nearestPlace(place)?.name) || '';
    openGroup(null, {name:venue || `Gallery visit, ${shortDate(times.length ? Math.min(...times) : Date.now())}`,venue,date,place,move:{files}});
    return;
  }
  navigate('session', choice);
  importFiles(files, 'pool');
};
// Merging: everything in one visit moves into another, and the empty visit is removed.
async function mergeVisits(from, to) {
  const movedWorks = works.filter(work => work.session === from.id).map(work => ({...work,session:to.id}));
  const movedPhotos = [...photos.values()].filter(photo => photo.session === from.id).map(photo => ({...photo,session:to.id}));
  const target = {...to,venue:to.venue || from.venue || '',date:to.date || from.date || '',
    place:hasPlace(to.place) ? to.place : hasPlace(from.place) ? from.place : to.place ?? null};
  const movedNotes = notesFor('session', [from.id]).map(note => ({...note,ref:to.id}));
  await commit(['works','photos','groups','notes'], tx => {
    movedWorks.forEach(work => tx.objectStore('works').put(work));
    movedPhotos.forEach(photo => tx.objectStore('photos').put(photo));
    movedNotes.forEach(note => tx.objectStore('notes').put(note));
    tx.objectStore('groups').put(target);
    tx.objectStore('groups').delete(from.id);
  });
  movedNotes.forEach(note => replace(notes, note));
  movedWorks.forEach(work => replace(works, work));
  movedPhotos.forEach(photo => photos.set(photo.id, photo));
  replace(groups, target);
  groups = groups.filter(group => group.id !== from.id);
}
byId('merge-group').onclick = async () => {
  const from = groups.find(group => group.id === groupDraft.id);
  if (!from || writing) return;
  const members = works.filter(work => work.session === from.id).length, waiting = unsorted(from.id).length;
  const choice = await pickVisit({title:`Merge “${from.name}” into which visit?`,exclude:from.id,date:from.date,spot:visitSpot(from),allowNew:false});
  const to = groups.find(group => group.id === choice);
  if (!to) return;
  const what = [members && count(members,'artwork'), waiting && count(waiting,'photo') + ' to sort'].filter(Boolean).join(' and ') || 'nothing';
  if (!confirm(`Move ${what} from “${from.name}” into ${visitLabel(to)}, then remove “${from.name}”?`)) return;
  write(groupForm, byId('group-error'), async () => {
    await mergeVisits(from, to);
    groupDialog.close();
    navigate('session', to.id);
    status(`Merged “${from.name}” into ${visitLabel(to)}`);
  });
};
// ---------- Suggested visits: loose artworks from the same day and place ----------
const NEAR_M = 300;
let dismissed = new Set();
const workTime = work => coverOf(workPhotos(work))?.taken || work.added;
const workSpot = work => hasPlace(work.place) ? work.place : work.place === null ? undefined : photoPlace(workPhotos(work));
// The visit an artwork from this day and spot most likely belongs to: one on the same day, within
// NEAR_M when both positions are known, the nearest first. Resolves {visit,near} or undefined.
function sameDayVisit(day, spot) {
  let best;
  for (const visit of groups) {
    if (visit.type !== 'session' || visit.date !== day) continue;
    const where = visitSpot(visit);
    const metres = hasPlace(spot) && hasPlace(where) ? distance(spot, where) : null;
    if (metres !== null && metres > NEAR_M) continue;
    if (!best || (metres ?? Infinity) < (best.metres ?? Infinity)) best = {visit,metres,near:metres !== null};
  }
  return best;
}
// Groups artworks outside any visit by day, then joins those within NEAR_M of one another.
// A group is suggested as a new visit (two or more artworks), or for a visit it matches (any number).
function visitSuggestions() {
  const byDay = new Map();
  for (const work of works) {
    if (work.sample || sessionOf(work) || !hasPlace(workSpot(work))) continue;
    const day = localDate(workTime(work));
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(work);
  }
  const found = [];
  for (const [day, list] of byDay) {
    const left = [...list];
    while (left.length) {
      const cluster = [left.shift()];
      for (let i = 0; i < cluster.length; i++) {
        for (let j = left.length - 1; j >= 0; j--) {
          if (distance(workSpot(cluster[i]), workSpot(left[j])) <= NEAR_M) cluster.push(...left.splice(j, 1));
        }
      }
      const key = cluster.map(work => work.id).sort().join(',');
      if (dismissed.has(key)) continue;
      const visit = sameDayVisit(day, suggestionDetails({works:cluster}).place)?.visit;
      if (visit || cluster.length >= 2) found.push({day,works:cluster,key,visit});
    }
  }
  return found.sort((a, b) => b.day.localeCompare(a.day));
}
function suggestionDetails(cluster) {
  const spots = cluster.works.map(workSpot);
  const place = {lat:Number((spots.reduce((sum, spot) => sum + spot.lat, 0) / spots.length).toFixed(6)),
    lon:Number((spots.reduce((sum, spot) => sum + spot.lon, 0) / spots.length).toFixed(6)),source:'photo'};
  const names = cluster.works.map(work => work.place?.name).filter(Boolean);
  const venue = names.find(name => names.filter(other => textKey(other) === textKey(name)).length * 2 >= names.length)
    || nearestPlace(place)?.name || '';
  return {place,venue};
}
function suggestionList() {
  const list = visitSuggestions().slice(0, 3);
  if (!list.length) return '';
  return `<div class="suggestions">${list.map(cluster => {
    if (cluster.visit) {
      const one = cluster.works.length === 1;
      return `<div class="suggestion"><p>${one ? `“${escapeHtml(cluster.works[0].title || 'Untitled')}” was` : `${count(cluster.works.length,'artwork')} were`}
        seen near ${escapeHtml(visitLabel(cluster.visit))} on the same day. Add ${one ? 'it' : 'them'} to that visit?</p>
        <button class="primary" data-suggest="${escapeHtml(cluster.key)}">Add to visit</button>
        <button data-dismiss="${escapeHtml(cluster.key)}">Not now</button></div>`;
    }
    const {venue} = suggestionDetails(cluster);
    return `<div class="suggestion"><p>${count(cluster.works.length,'artwork')} near each other on
      ${escapeHtml(shortDate(workTime(cluster.works[0])))}${venue ? ` (near ${escapeHtml(venue)})` : ''}. Were they one visit?</p>
      <button class="primary" data-suggest="${escapeHtml(cluster.key)}">Make a gallery visit</button>
      <button data-dismiss="${escapeHtml(cluster.key)}">Not now</button></div>`;
  }).join('')}</div>`;
}
async function suggestVisit(key) {
  const cluster = visitSuggestions().find(item => item.key === key);
  if (!cluster || writing) return;
  const {place, venue} = suggestionDetails(cluster);
  const keys = cluster.works.map(work => work.id);
  const choice = cluster.visit?.id || await pickVisit({title:`Put these ${count(keys.length,'artwork')} into which visit?`,date:cluster.day,spot:place});
  if (!choice) return;
  if (choice === 'new') {
    openGroup(null, {name:venue || `Gallery visit, ${shortDate(workTime(cluster.works[0]))}`,venue,date:cluster.day,place,move:{works:keys}});
    return;
  }
  const visit = groups.find(group => group.id === choice);
  act(async () => {
    await joinVisit(visit.id, keys);
    navigate('session', visit.id);
    status(`Added ${count(keys.length,'artwork')} to ${visitLabel(visit)}`);
  });
}
async function dismissSuggestion(key) {
  dismissed.add(key);
  render();
  try {
    await commit(['settings'], tx => tx.objectStore('settings').put({id:'dismissed-visits',keys:[...dismissed]}));
  } catch (failure) {
    console.error(failure);
  }
}
// Puts finished artworks (and their photos) into a visit, or into no visit with ''.
async function joinVisit(visitId, keys) {
  const list = works.filter(work => keys.includes(work.id)).map(work => ({...work,session:visitId}));
  const moved = list.flatMap(work => workPhotos(work)).map(photo => ({...photo,session:visitId}));
  await commit(['works','photos'], tx => {
    list.forEach(work => tx.objectStore('works').put(work));
    moved.forEach(photo => tx.objectStore('photos').put(photo));
  });
  list.forEach(work => replace(works, work));
  moved.forEach(photo => photos.set(photo.id, photo));
}
function forget(list) {
  list.forEach(photo => {
    photos.delete(photo.id);
    releasePhoto(photo.blob);
    if (hasThumb(photo)) releasePhoto(photo.thumb);
  });
}
const viewDialog = byId('view-dialog');
// Cover images decoded ahead of time. A full camera photo takes a moment to decode, and until it
// has, the page lays out without it and then jumps when it arrives. Stepping waits for the next
// cover, and the neighbours of the artwork on screen are decoded in the background.
const covers = new Map();
function preparedCover(photo) {
  let entry = covers.get(photo.blob);
  if (!entry) {
    const img = new Image();
    img.alt = '';
    img.src = photoUrl(photo.blob);
    entry = {img, ready:img.decode().catch(() => {})};
    covers.set(photo.blob, entry);
  }
  return entry;
}
// Keeps only the photo on screen and the covers either side, so memory stays small.
function prepareNeighbours(work) {
  const position = shownWorks.indexOf(work.id);
  const keep = new Map();
  for (const id of [work.id, shownWorks[position - 1], shownWorks[position + 1]]) {
    const near = id && works.find(item => item.id === id);
    const cover = near && coverOf(workPhotos(near));
    if (cover) keep.set(cover.blob, cover);
  }
  const shown = viewList[viewIndex];
  if (shown) keep.set(shown.blob, shown);
  for (const blob of covers.keys()) if (!keep.has(blob)) covers.delete(blob);
  // After this artwork's own image, so the two do not compete.
  setTimeout(() => {if (viewDialog.open) keep.forEach(photo => preparedCover(photo));}, 0);
}
viewDialog.addEventListener('close', () => covers.clear());
function openView(work) {
  // Another artwork starts with its notes folded and its cover showing; redrawing the same one keeps both.
  if (viewing?.id !== work.id || !viewDialog.open) {
    openNotes.clear();
    viewIndex = 0;
  }
  viewing = work;
  const list = workPhotos(work);
  const cover = coverOf(list);
  viewList = cover ? [cover, ...list.filter(photo => photo !== cover)] : [];
  if (viewIndex >= viewList.length) viewIndex = 0;
  const session = sessionOf(work);
  const collections = groups.filter(group => group.type === 'collection' && work.collections.includes(group.id));
  const place = placeOf(work);
  const time = cover?.taken;
  byId('view-body').innerHTML = `${cover ? '<div class="view-cover" id="view-cover"></div>' : ''}
    <div class="view-title"><h2 id="view-heading">${escapeHtml(work.title || 'Untitled')}${work.year ? `<span class="made">, ${escapeHtml(work.year)}</span>` : ''}</h2>
      <button type="button" class="collect" data-collect="1" aria-pressed="${collections.length > 0}" aria-label="Collections"
        title="${collections.length ? `In ${escapeHtml(collections.map(group => group.name).join(', '))} · tap to change` : 'Add to a collection'}">${icon('collections')}</button>
      <button type="button" class="like" data-like="1" aria-pressed="${!!work.liked}" aria-label="Like" title="${work.liked ? 'Liked · tap to unlike' : 'Like'}">${icon('heart')}</button></div>
    ${artistOf(work) ? `<p class="view-artist">${escapeHtml(artistOf(work))}</p>` : ''}
    ${viewList.length > 1 ? `<div class="pool" id="view-photos">${viewList.map((photo, index) => `<button type="button" data-photo="${index}"
      aria-pressed="${index === viewIndex}" aria-label="Show photo ${index + 1} of ${viewList.length}">
      <img alt="" loading="lazy" ${thumbSrc(photo)}>${photo.kind === 'label' ? '<span class="badge">Label</span>' : ''}</button>`).join('')}</div>` : ''}
    <div class="row view-actions">${cover && globalThis.ArtseenNative ? `<button type="button" data-share="1" aria-label="Share this photo" title="Share this photo">${icon('share')}Share</button>
      <button type="button" data-search="1" aria-label="Search the web for this photo" title="Search the web for this photo">${icon('search')}Search</button>` : ''}
      ${noteButton(work)}</div>
    ${work.description ? `<p class="view-text">${linkedText(work.description)}</p>` : '<p class="subtle">No description yet.</p>'}
    ${notesSection({work})}
    <dl class="meta">
      ${artistOf(work) ? '' : '<dt>Artist</dt><dd><span class="subtle">Not filled in</span></dd>'}
      ${place ? `<dt>Place</dt><dd>${escapeHtml(place.name)}${place.name && place.spot ? ' · ' : ''}${place.spot ? `<button type="button" class="link" data-map="1">${place.name ? 'show on map' : coords(place.spot)}</button>` : ''}</dd>` : ''}
      <dt>Gallery visit</dt><dd>${session ? `<button type="button" class="link" data-visit="${escapeHtml(session.id)}">${escapeHtml(session.name)}</button> · ` : '<span class="subtle">None</span> · '}
        <button type="button" class="link" data-change-visit="1">${session ? 'Change' : 'Add to a visit'}</button></dd>
      ${collections.length ? `<dt>Collections</dt><dd>${collections.map(group => escapeHtml(group.name)).join(', ')}</dd>` : ''}
      ${time ? `<dt>Photographed</dt><dd>${escapeHtml(new Date(time).toLocaleString())}</dd>` : ''}
      ${list.length ? `<dt>Photos</dt><dd>${count(list.length,'photo')} · ${formatBytes(workBytes(work))}</dd>` : ''}
    </dl>`;
  byId('visit-cover').hidden = !session || !cover || groupCover(session) === cover;
  const position = shownWorks.indexOf(work.id);
  byId('view-stepper').hidden = position < 0 || shownWorks.length < 2;
  byId('view-position').textContent = position < 0 ? '' : `${position + 1} of ${shownWorks.length}`;
  byId('view-stepper').querySelector('[data-step="-1"]').disabled = position <= 0;
  byId('view-stepper').querySelector('[data-step="1"]').disabled = position >= shownWorks.length - 1;
  coverZoom = null;
  if (cover) putInView(viewList[viewIndex]);
  if (!viewDialog.open) viewDialog.showModal();
  prepareNeighbours(work);
}
// The big image at the top of the artwork view, zoomable where it is.
function putInView(photo) {
  const frame = byId('view-cover'), entry = preparedCover(photo);
  entry.img.alt = `${viewing.title || 'Untitled artwork'}, photo ${viewIndex + 1} of ${viewList.length}`;
  const full = document.createElement('button');
  full.type = 'button';
  full.className = 'cover-full icon-btn';
  full.dataset.full = '1';
  full.setAttribute('aria-label', 'Full screen');
  full.title = 'Full screen';
  full.innerHTML = icon('expand');
  frame.replaceChildren(entry.img, full);
  coverZoom = zoomer(frame, entry.img);
  coverZoom.set(1, 0, 0);
}
// A small photo below takes the big image's place, once it is decoded so the page does not jump.
let viewIndex = 0, viewSwap = 0;
async function showInView(index) {
  const photo = viewList[index];
  if (!photo || index === viewIndex) return;
  viewIndex = index;
  byId('view-photos')?.querySelectorAll('[data-photo]').forEach(button => button.setAttribute('aria-pressed', Number(button.dataset.photo) === index));
  const token = ++viewSwap;
  await Promise.race([preparedCover(photo).ready, new Promise(done => setTimeout(done, 500))]);
  if (token === viewSwap && viewDialog.open && viewList[index] === photo) putInView(photo);
}
// Next or previous artwork in the list the view was opened from (a visit, the archive, search results).
// It appears once its cover is decoded (or after a short wait), so the page changes in one go.
let stepTarget = null, stepCount = 0;
async function stepArtwork(step) {
  const from = stepTarget || viewing?.id;
  const next = works.find(work => work.id === shownWorks[shownWorks.indexOf(from) + step]);
  if (!next) return;
  const token = ++stepCount;
  stepTarget = next.id;
  const cover = coverOf(workPhotos(next));
  if (cover) await Promise.race([preparedCover(cover).ready, new Promise(done => setTimeout(done, 500))]);
  if (token !== stepCount) return;
  stepTarget = null;
  if (!viewDialog.open) return;
  openView(next);
  byId('view-body').scrollTop = 0;
  viewDialog.scrollTop = 0;
  animateSwipe(byId('view-body'), step);
}
byId('view-stepper').onclick = event => {
  const step = Number(event.target.closest('[data-step]')?.dataset.step);
  if (step) stepArtwork(step);
};
let viewTouch = null;
byId('view-body').addEventListener('touchstart', event => {
  const touch = event.touches[0];
  const panning = coverZoom?.scale > 1 && event.target.closest('.view-cover');
  viewTouch = event.touches.length === 1 && !panning ? {x:touch.clientX,y:touch.clientY,time:Date.now()} : null;
}, {passive:true});
byId('view-body').addEventListener('touchend', event => {
  const touch = event.changedTouches[0];
  if (!viewTouch || !touch) return;
  const step = swipeDirection(touch.clientX - viewTouch.x, touch.clientY - viewTouch.y, Date.now() - viewTouch.time);
  viewTouch = null;
  if (step) stepArtwork(step);
}, {passive:true});
// The big image zooms where it is: pinch or double-tap, then drag to look around. A swipe while it
// is not zoomed moves to the next artwork. The button in its corner opens the photo full screen.
let coverZoom = null, coverGesture = null, coverTouch = null, coverLastTap = null, coverTouchedAt = 0;
const touchPoints = event => [...event.touches].map(touch => ({x:touch.clientX,y:touch.clientY}));
function startCoverGesture(event) {
  const [a, b] = touchPoints(event);
  coverGesture = b
    ? {pinch:true,distance:Math.hypot(a.x - b.x, a.y - b.y) || 1,midX:(a.x + b.x) / 2,midY:(a.y + b.y) / 2,
      scale:coverZoom.scale,x:coverZoom.x,y:coverZoom.y}
    : a ? {pinch:false,startX:a.x,startY:a.y,x:coverZoom.x,y:coverZoom.y} : null;
}
byId('view-body').addEventListener('touchstart', event => {
  if (!coverZoom || !(coverTouch || (event.target.closest('.view-cover') && !event.target.closest('button')))) return;
  const touch = event.touches[0];
  if (event.touches.length === 1) coverTouch = {x:touch.clientX,y:touch.clientY,time:Date.now(),pinched:false};
  else if (coverTouch) coverTouch.pinched = true;
  startCoverGesture(event);
}, {passive:false});
byId('view-body').addEventListener('touchmove', event => {
  if (!coverZoom || !coverGesture || !coverTouch) return;
  const points = touchPoints(event), gesture = coverGesture;
  if (gesture.pinch && points.length > 1) {
    event.preventDefault();
    const [a, b] = points;
    coverZoom.at(gesture.scale * Math.hypot(a.x - b.x, a.y - b.y) / gesture.distance, gesture.midX, gesture.midY, gesture);
    coverZoom.set(coverZoom.scale, coverZoom.x + (a.x + b.x) / 2 - gesture.midX, coverZoom.y + (a.y + b.y) / 2 - gesture.midY);
  } else if (!gesture.pinch && coverZoom.scale > 1) {
    event.preventDefault();
    coverZoom.set(coverZoom.scale, gesture.x + points[0].x - gesture.startX, gesture.y + points[0].y - gesture.startY);
  }
}, {passive:false});
function endCoverTouch(event) {
  if (!coverZoom || !coverTouch) return;
  coverTouchedAt = Date.now();
  if (event.touches.length) {
    startCoverGesture(event);
    return;
  }
  const start = coverTouch, end = event.changedTouches[0];
  coverTouch = coverGesture = null;
  if (coverZoom.scale < 1.05) coverZoom.set(1, 0, 0);
  const tap = event.type === 'touchend' && !start.pinched && Date.now() - start.time < 250
    && Math.hypot(end.clientX - start.x, end.clientY - start.y) < 10;
  if (!tap) return;
  // Zoomed in, any tap zooms back out (the second tap of a double-tap then does nothing).
  if (coverZoom.scale > 1) {
    coverZoom.set(1, 0, 0);
    coverLastTap = null;
    return;
  }
  const last = coverLastTap;
  if (last && Date.now() - last.time < 350 && Math.hypot(end.clientX - last.x, end.clientY - last.y) < 40) {
    coverLastTap = null;
    coverZoom.at(2.5, end.clientX, end.clientY);
  } else {
    coverLastTap = {time:Date.now(),x:end.clientX,y:end.clientY};
  }
}
byId('view-body').addEventListener('touchend', endCoverTouch, {passive:false});
byId('view-body').addEventListener('touchcancel', endCoverTouch);
async function changeVisit(work) {
  const choice = await pickVisit({title:`Move “${work.title || 'Untitled'}” to which visit?`,exclude:work.session,
    date:localDate(workTime(work)),spot:workSpot(work),allowNone:!!work.session});
  if (!choice) return;
  if (choice === 'new') {
    const spot = strip(workSpot(work));
    const venue = work.place?.name || (hasPlace(spot) && nearestPlace(spot)?.name) || '';
    viewDialog.close();
    openGroup(null, {name:venue || `Gallery visit, ${shortDate(workTime(work))}`,venue,date:localDate(workTime(work)),place:spot,
      move:{works:[work.id]}});
    return;
  }
  const visit = groups.find(group => group.id === choice);
  act(async () => {
    await joinVisit(visit?.id || '', [work.id]);
    render();
    openView(works.find(item => item.id === work.id));
    status(visit ? `Moved to ${visitLabel(visit)}` : 'Removed from its visit');
  });
}
// A heart saves at once. From the artwork view the page behind is redrawn (Liked loses an unliked
// artwork); on a card only that card's heart changes, so the grid keeps its place and a second tap undoes it.
function toggleLike(work, after) {
  const item = {...work,liked:!work.liked};
  act(async () => {
    await saveWorks([item]);
    after(item);
    status(item.liked ? `Liked “${item.title || 'Untitled'}”` : `“${item.title || 'Untitled'}” no longer liked`);
  });
}
// The bookmark in the artwork view: adds the artwork to a collection, or takes it out of one it is in.
async function collectViewed() {
  if (!viewing || reading || writing) return;
  const choice = await pickCollection(`Collections for “${viewing.title || 'Untitled'}”`, viewing);
  if (!choice) return;
  const collection = choice === 'new' ? await newCollection() : groups.find(group => group.id === choice && group.type === 'collection');
  const work = viewing && works.find(item => item.id === viewing.id);
  if (!collection || !work) return;
  // A new collection only ever adds, even when its name matches one the artwork is in.
  const removing = choice !== 'new' && work.collections.includes(collection.id);
  const item = {...work,collections:removing ? work.collections.filter(key => key !== collection.id)
    : [...new Set([...work.collections, collection.id])]};
  act(async () => {
    await storeCollection(collection);
    await saveWorks([item]);
    render();
    if (viewDialog.open && viewing?.id === item.id) openView(item);
    status(removing ? `Removed from “${collection.name}”` : `Added to “${collection.name}”`);
  });
}
const likeViewed = () => toggleLike(viewing, work => {
  render();
  openView(work);
});
function likeCard(key) {
  const work = works.find(item => item.id === key);
  if (work) toggleLike(work, item => {
    document.querySelectorAll(`[data-like-work="${CSS.escape(key)}"]`).forEach(heart => {heart.outerHTML = likeHeart(item);});
  });
}
byId('visit-cover').onclick = async () => {
  const session = sessionOf(viewing);
  const cover = viewList[0];
  if (!session || !cover || writing) return;
  writing = true;
  try {
    const item = {...session,cover:cover.id};
    await commit(['groups'], tx => tx.objectStore('groups').put(item));
    replace(groups,item);
    byId('visit-cover').hidden = true;
    status(`Cover of ${session.name} changed`);
  } catch (failure) {
    console.error(failure);
    status('Could not change the cover.');
  } finally {
    writing = false;
  }
};
// ---------- Enlarged photo: pinch, drag, double-tap and wheel zoom ----------
const MAX_ZOOM = 6;
// Zoom for one image in a frame that clips it: the enlarged photo, and the cover in the artwork view.
// The image box is centred in the frame and shows the photo with object-fit: contain.
function zoomer(frame, image) {
  const z = {scale:1,x:0,y:0};
  // The photo as drawn at scale 1, without the empty bands that object-fit leaves around it.
  z.content = () => {
    const width = image.clientWidth, height = image.clientHeight;
    const natural = image.naturalWidth && image.naturalHeight ? Math.min(width / image.naturalWidth, height / image.naturalHeight) : 0;
    return natural ? {width:image.naturalWidth * natural,height:image.naturalHeight * natural,fit:natural} : {width,height,fit:0};
  };
  // Far enough in to see every pixel of a big photo: two screen pixels per photo pixel, at least 6×.
  z.max = () => {
    const {fit} = z.content();
    return fit ? Math.max(MAX_ZOOM, 2 / (fit * (globalThis.devicePixelRatio || 1))) : MAX_ZOOM;
  };
  // Keeps the photo covering the frame where it is bigger than the frame, and centred where it is
  // smaller, so it cannot be dragged out of view.
  z.set = (scale, x, y) => {
    z.scale = Math.min(z.max(), Math.max(1, scale));
    const {width, height} = z.content();
    z.drawn = width;
    const spareX = Math.max(0, (z.scale * width - frame.clientWidth) / 2), spareY = Math.max(0, (z.scale * height - frame.clientHeight) / 2);
    z.x = Math.min(spareX, Math.max(-spareX, x || 0));
    z.y = Math.min(spareY, Math.max(-spareY, y || 0));
    image.style.transform = z.scale === 1 ? '' : `translate(${z.x}px,${z.y}px) scale(${z.scale})`;
    image.classList.toggle('zoomed', z.scale > 1);
    frame.classList.toggle('zoomed', z.scale > 1);
  };
  // After the frame or the photo changed size (the phone turned, the photo decoded): the same spot
  // of the photo stays in the middle.
  z.refit = () => {
    const was = z.drawn, now = z.content().width, grow = was && now ? now / was : 1;
    z.set(z.scale, z.x * grow, z.y * grow);
  };
  // Zooms to a new scale while the point under (clientX, clientY) stays put.
  z.at = (scale, clientX, clientY, from = z) => {
    const box = frame.getBoundingClientRect();
    const px = clientX - box.left - box.width / 2, py = clientY - box.top - box.height / 2;
    const next = Math.min(z.max(), Math.max(1, scale));
    z.set(next, px - (px - from.x) * next / from.scale, py - (py - from.y) * next / from.scale);
  };
  return z;
}
const zoom = Object.assign(zoomer(byId('zoom-frame'), byId('full-photo')), {pointers:new Map(),gesture:null,lastTap:null,tapTimer:0});
const setZoom = (scale, x, y) => zoom.set(scale, x, y);
const zoomAt = (scale, clientX, clientY, from) => zoom.at(scale, clientX, clientY, from);
let shownPhoto = null;
// list: the photos you can swipe through (an artwork's photos); index: the one shown.
let photoList = [], photoIndex = 0, photoAlt = '';
// from: a zoomer showing the same photo (the artwork view's cover); the enlarged photo opens on the
// same spot at the same magnification, or as much of it as the screen allows.
let photoToken = 0;
function showPhoto(list, index, alt, direction = 0, from = null) {
  photoList = list;
  photoIndex = index;
  photoAlt = alt;
  shownPhoto = list[index];
  const image = byId('full-photo'), dialog = byId('photo-dialog');
  const token = ++photoToken;
  image.src = photoUrl(shownPhoto.blob);
  image.alt = `${alt}, photo ${index + 1} of ${list.length}`;
  setZoom(1, 0, 0);
  byId('photo-stepper').hidden = list.length < 2;
  byId('photo-position').textContent = `${index + 1} / ${list.length}`;
  // Photos to sort: all of the visit's, across its groups, each with a Select switch.
  const sorting = photoSorting && list === photoSorting.list;
  byId('photo-select').hidden = !sorting;
  for (const key of ['photo-share','photo-search']) byId(key).hidden = sorting || !globalThis.ArtseenNative;
  byId('zoom-hint').textContent = sorting ? SORT_HINT : VIEW_HINT;
  if (sorting) {
    const group = photoSorting.groupOf.get(shownPhoto.id);
    if (photoSorting.groups > 1) byId('photo-position').insertAdjacentHTML('beforeend', `<small>group ${Number(group) + 1} of ${Number(photoSorting.groups)}</small>`);
    showPhotoPicked();
  }
  animateSwipe(image, direction);
  if (!dialog.open) {
    dialog.classList.remove('bare');
    dialog.showModal();
  }
  // Until the photo is decoded its size is unknown, so the zoom limits are set again then.
  image.decode().catch(() => {}).then(() => {
    if (token !== photoToken || !dialog.open) return;
    if (from?.scale > 1) {
      const was = from.content().width * from.scale, now = zoom.content().width;
      const scale = was / now, grow = Math.max(1, scale) * now / was;
      setZoom(scale, from.x * grow, from.y * grow);
    } else {
      zoom.refit();
    }
  });
}
const VIEW_HINT = 'Pinch or double-tap to zoom, drag to look around, swipe for the next photo. Tap to hide the buttons.';
const SORT_HINT = 'Swipe through all the photos to sort, whatever their group. Select the ones that make an artwork.';
let photoSorting = null;
function showSortPhoto(key) {
  const batches = batchesOf(scope), list = batches.flat(), groupOf = new Map();
  batches.forEach((batch, index) => batch.forEach(photo => groupOf.set(photo.id, index)));
  const index = list.findIndex(photo => photo.id === key);
  if (index < 0) return;
  photoSorting = {list, groupOf, groups:batches.length};
  showPhoto(list, index, 'Photo to sort');
}
function showPhotoPicked() {
  const on = selected.includes(shownPhoto?.id), button = byId('photo-select');
  button.setAttribute('aria-pressed', String(on));
  button.querySelector('span').textContent = on ? 'Selected' : 'Select';
}
byId('photo-select').onclick = () => {
  const key = shownPhoto?.id;
  if (!key || !photos.get(key) || photos.get(key).work) return;
  selected = selected.includes(key) ? selected.filter(item => item !== key) : [...selected,key];
  refreshIntake();
  showPhotoPicked();
};
function stepPhoto(step) {
  const next = photoIndex + step;
  if (next >= 0 && next < photoList.length) showPhoto(photoList, next, photoAlt, step);
}
function animateSwipe(el, direction) {
  el.classList.remove('swipe-in-left','swipe-in-right');
  if (!direction) return;
  void el.offsetWidth;
  el.classList.add(direction > 0 ? 'swipe-in-left' : 'swipe-in-right');
}
byId('photo-stepper').onclick = event => {
  const step = Number(event.target.closest('[data-photo-step]')?.dataset.photoStep);
  if (step) stepPhoto(step);
};
// A quick horizontal swipe; vertical movement (scrolling) does not count.
function swipeDirection(dx, dy, ms) {
  return ms < 700 && Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(dy) ? (dx < 0 ? 1 : -1) : 0;
}
function startGesture() {
  const [a, b] = [...zoom.pointers.values()];
  if (b) zoom.pinched = true;
  zoom.gesture = b
    ? {pinch:true,distance:Math.hypot(a.x - b.x, a.y - b.y) || 1,midX:(a.x + b.x) / 2,midY:(a.y + b.y) / 2,scale:zoom.scale,x:zoom.x,y:zoom.y}
    : a ? {pinch:false,startX:a.x,startY:a.y,x:zoom.x,y:zoom.y} : null;
}
const frame = byId('zoom-frame');
// How far the zoomed photo can still be dragged left and right, at the moment: 0 on a side means
// the photo's edge already shows there (dragging left brings in its right edge).
function panRoom() {
  const spare = Math.max(0, (zoom.scale * zoom.content().width - frame.clientWidth) / 2);
  return {left:spare + zoom.x, right:spare - zoom.x};
}
frame.addEventListener('pointerdown', event => {
  // The first finger down: no other finger can still be on the screen, whatever was missed before.
  if (event.isPrimary) {
    zoom.pointers.clear();
    zoom.pinched = false;
  }
  frame.setPointerCapture(event.pointerId);
  zoom.pointers.set(event.pointerId, {x:event.clientX,y:event.clientY,downX:event.clientX,downY:event.clientY,time:Date.now(),room:panRoom()});
  startGesture();
});
frame.addEventListener('pointermove', event => {
  const pointer = zoom.pointers.get(event.pointerId);
  if (!pointer || !zoom.gesture) return;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  const gesture = zoom.gesture;
  if (gesture.pinch) {
    const [a, b] = [...zoom.pointers.values()];
    const scale = gesture.scale * Math.hypot(a.x - b.x, a.y - b.y) / gesture.distance;
    const midX = (a.x + b.x) / 2, midY = (a.y + b.y) / 2;
    zoomAt(scale, gesture.midX, gesture.midY, gesture);
    setZoom(zoom.scale, zoom.x + midX - gesture.midX, zoom.y + midY - gesture.midY);
  } else if (zoom.scale > 1) {
    setZoom(zoom.scale, gesture.x + pointer.x - gesture.startX, gesture.y + pointer.y - gesture.startY);
  }
});
function endPointer(event) {
  const pointer = zoom.pointers.get(event.pointerId);
  if (!pointer) return;
  zoom.pointers.delete(event.pointerId);
  const tap = !zoom.gesture?.pinch && Date.now() - pointer.time < 250
    && Math.hypot(pointer.x - pointer.downX, pointer.y - pointer.downY) < 10;
  // A swipe goes to the next photo when the photo is not zoomed, or, zoomed, when its edge on that side
  // was already showing (nothing more to see that way), as in a phone's gallery.
  // Fingers lifted after a pinch never count as a swipe, however far they moved.
  const step = !zoom.pinched && !zoom.pointers.size && event.type !== 'pointercancel'
    ? swipeDirection(pointer.x - pointer.downX, pointer.y - pointer.downY, Date.now() - pointer.time) : 0;
  const swipe = step && (zoom.scale === 1 || (step > 0 ? pointer.room.left : pointer.room.right) < 2) ? step : 0;
  // A pinch that ends almost back at full view is full view: swipes work again.
  if (!zoom.pointers.size) {
    if (zoom.pinched && zoom.scale < 1.1) setZoom(1, 0, 0);
    zoom.pinched = false;
  }
  startGesture();
  if (swipe) {
    stepPhoto(swipe);
    return;
  }
  if (!tap || event.type === 'pointercancel') return;
  const last = zoom.lastTap;
  clearTimeout(zoom.tapTimer);
  if (last && Date.now() - last.time < 350 && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 40) {
    zoom.lastTap = null;
    if (zoom.scale > 1) setZoom(1, 0, 0);
    else zoomAt(2.5, event.clientX, event.clientY);
  } else {
    zoom.lastTap = {time:Date.now(),x:event.clientX,y:event.clientY};
    // A single tap (no second one following) hides or shows the buttons over the photo.
    zoom.tapTimer = setTimeout(() => byId('photo-dialog').classList.toggle('bare'), 350);
  }
}
frame.addEventListener('pointerup', endPointer);
frame.addEventListener('pointercancel', endPointer);
frame.addEventListener('wheel', event => {
  event.preventDefault();
  zoomAt(zoom.scale * Math.exp(-event.deltaY / 300), event.clientX, event.clientY);
}, {passive:false});
byId('photo-search').onclick = event => searchWeb(shownPhoto, event.currentTarget);
byId('photo-share').onclick = event => sendPhoto(shownPhoto, event.currentTarget);
byId('photo-dialog').addEventListener('close', () => {
  photoSorting = null;
  clearTimeout(zoom.tapTimer);
  zoom.pointers.clear();
  zoom.gesture = null;
  zoom.lastTap = null;
  setZoom(1, 0, 0);
});
// Turning the phone changes the frame: keep the photo inside it.
addEventListener('resize', () => {
  if (byId('photo-dialog').open) zoom.refit();
  coverZoom?.refit();
});
// ---------- Photo editor: crop, rotate, straighten and downsize, or edit in another app ----------
// Works on a copy. Done hands back a new JPEG (or the other app's file as it came), which the
// artwork form keeps as a pending change until the artwork is saved; the photo keeps its date,
// map position and label text. Geometry is in full-size pixels of the "frame": the photo turned
// by the quarter turns. Straightening turns the photo inside that frame, and the crop has to stay
// on the photo.
const editDialog = byId('edit-dialog'), editStage = byId('edit-stage'), editCanvas = byId('edit-canvas'), cropBox = byId('crop-box'), detailCanvas = byId('detail-canvas');
const EDIT_PREVIEW = 1600, EDIT_PAD = 24, EDIT_PAD_TOP = 64;
// Sizes on the Size slider (longer side, px); the right end is full size.
const SIZE_STOPS = [800, 1000, 1200, 1400, 1600, 1800, 2000, 2400, 2800, 3200, 3600, 4000, 4800, 6000];
let ed = null, cropDrag = null, detailToken = 0, settleTimer = null;
// JPEG quality on the Quality slider, lowest first. 0.92 is the usual one; moving the slider counts as a change.
// Every photo opens as it is, at full size and the usual quality: the editor used to start at the
// size and quality chosen last time, which in practice got in the way (their stored keys are cleared).
// 10–50% are there to see on the phone what the quality does (the damage is plain there); for keeping,
// 75–85% is the sensible low end.
const QUALITY_STOPS = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.88, 0.92, 0.95], USUAL_QUALITY = 0.92;
// Below this the slider turns red: the loss starts to show on edges, flat areas and text.
const LOW_QUALITY = 0.75;
byId('quality-range').max = QUALITY_STOPS.length - 1;
try { for (const key of ['size-art', 'size-label', 'quality-art', 'quality-label']) localStorage.removeItem(`artseen-edit-${key}`); } catch {}
// unchanged: what Edit in another app hands over: the photo without any change made in artseen.
// That is the last version that came back from another app, or else the photo as it is in the
// archive (as it came in, for one not saved yet). Changes made here always come last, on top of it.
// savedBytes: the file size the photo has in the archive (as it came in, for one not saved yet), shown
// beside the size it would have now until the artwork is saved.
// Resolves with {blob, unchanged}: blob is null when nothing changed.
function editPhoto(photo, unchanged = photo.blob, savedBytes = photo.blob.size) {
  if (ed) return Promise.resolve({blob:null,unchanged});
  return new Promise(resolve => {
    ed = {photo, original:photo.blob, unchanged, startUnchanged:unchanged, savedBytes, resolve, result:null, busy:false, note:'', view:'fit', full:null, compare:false, estimates:new Map()};
    showView();
    editDialog.showModal();
    const session = ed;
    loadEditSource(photo.blob).catch(failure => {
      console.error(failure);
      if (session === ed) describeEdit('Could not open this photo for editing.');
    });
  });
}
const frameOf = () => ed.quarter % 2 ? [ed.H, ed.W] : [ed.W, ed.H];
const turnOf = () => (ed.quarter * 90 + ed.angle) * Math.PI / 180;
// Decodes a photo once into a small copy to draw the whole photo; the full size is decoded when
// the 1:1 view needs it, and again at Done if it was not.
// outside: the photo came back from another app, and is what the next trip there starts from.
async function loadEditSource(blob, {usual = true, outside = false} = {}) {
  const session = ed;
  setEditBusy(true, 'Opening the photo…');
  try {
    const bitmap = await createImageBitmap(blob);
    if (session !== ed) {
      bitmap.close();
      return;
    }
    const scale = Math.min(1, EDIT_PREVIEW / Math.max(bitmap.width, bitmap.height));
    const preview = document.createElement('canvas');
    preview.width = Math.max(1, Math.round(bitmap.width * scale));
    preview.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = preview.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, preview.width, preview.height);
    // A new version of the photo starts over, with the whole photo in view.
    ed.full?.close();
    ed.jpegShot?.bitmap.close();
    ed.jpegShot = null;
    if (outside) ed.unchanged = blob;
    Object.assign(ed, {source:blob, preview, W:bitmap.width, H:bitmap.height, full:null, fullLoading:null, estimates:new Map(), view:'fit', compare:false});
    bitmap.close();
    showView();
    // A size or quality chosen in this editor stays (back from another app, say); otherwise the photo's own.
    ed.quality = usual && ed.chosenQuality || USUAL_QUALITY;
    resetGeometry(usual && ed.chosenSize || 0);
  } finally {
    if (session === ed) setEditBusy(false);
  }
}
function resetGeometry(size = 0) {
  Object.assign(ed, {quarter:0, angle:0, size:0, note:'', pan:null});
  const [bw, bh] = frameOf();
  // A photo already smaller than that size stays as it is.
  if (size && size < Math.max(bw, bh) - 1) ed.size = size;
  ed.crop = {x:0, y:0, w:bw, h:bh};
  ed.userCrop = {...ed.crop};
  byId('edit-angle').value = 0;
  relayout();
}
function setEditBusy(busy, message = '') {
  if (!ed) return;
  ed.busy = busy;
  editDialog.querySelectorAll('button:not(.close),input,select').forEach(control => {
    control.disabled = busy || (!ed.preview && control.id !== 'edit-replace');
  });
  showWait(busy ? message : '');
  // The file size is not worked out while busy (opening, another app, Replace with…): it is once that ends.
  if (!busy && ed.preview) {
    updateSizeControl();
    settleSize();
  }
}
function showWait(message) {
  byId('edit-wait').hidden = !message;
  byId('edit-wait').textContent = message;
}
const relayout = () => ed.view === 'detail' ? layoutDetail() : layoutEditor();
// ---- Fit: the whole photo, with the crop frame.
function layoutEditor() {
  if (!ed?.preview || ed.view !== 'fit') return;
  const [bw, bh] = frameOf();
  const width = editStage.clientWidth - 2 * EDIT_PAD, height = editStage.clientHeight - EDIT_PAD - EDIT_PAD_TOP;
  if (width <= 0 || height <= 0) return;
  ed.k = Math.min(width / bw, height / bh);
  ed.left = (editStage.clientWidth - bw * ed.k) / 2;
  ed.top = EDIT_PAD_TOP + (height - bh * ed.k) / 2;
  const ratio = globalThis.devicePixelRatio || 1;
  editCanvas.width = Math.max(1, Math.round(bw * ed.k * ratio));
  editCanvas.height = Math.max(1, Math.round(bh * ed.k * ratio));
  editCanvas.style.cssText = `left:${ed.left}px;top:${ed.top}px;width:${bw * ed.k}px;height:${bh * ed.k}px`;
  drawEditor();
  placeCrop();
  describeEdit();
}
// On a phone, a canvas drawn some time after the last touch (the JPEG step once a slider rests, a size
// drawn on the next frame) sometimes stayed as it was on screen until something else over the photo
// changed, such as the Original button lighting up. Changing the canvas's own (hidden) background makes
// the screen take the new drawing.
function presentCanvas(canvas) {
  canvas.style.backgroundColor = canvas.style.backgroundColor === 'rgb(42, 41, 38)' ? 'rgb(42, 41, 39)' : 'rgb(42, 41, 38)';
}
function drawEditor() {
  const [bw, bh] = frameOf();
  const screen = editCanvas.getContext('2d');
  const shown = editCanvas.width / bw;
  // A size smaller than the screen shows is drawn at that size and enlarged, so its loss shows here too.
  const scale = Math.min(sizeScale(), shown);
  // A new canvas each time, as in the close-up (see drawDetail).
  const target = scale < shown ? document.createElement('canvas') : editCanvas;
  if (target !== editCanvas) {
    target.width = Math.max(1, Math.round(bw * scale));
    target.height = Math.max(1, Math.round(bh * scale));
  }
  const context = target.getContext('2d');
  const step = target.width / bw;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.fillStyle = '#2a2926';
  context.fillRect(0, 0, target.width, target.height);
  context.setTransform(step, 0, 0, step, 0, 0);
  context.translate(bw / 2, bh / 2);
  context.rotate(turnOf());
  context.imageSmoothingQuality = 'high';
  context.drawImage(ed.preview, -ed.W / 2, -ed.H / 2, ed.W, ed.H);
  if (target !== editCanvas) {
    screen.setTransform(1, 0, 0, 1, 0, 0);
    screen.imageSmoothingEnabled = true;
    screen.imageSmoothingQuality = 'high';
    screen.drawImage(target, 0, 0, editCanvas.width, editCanvas.height);
  }
  presentCanvas(editCanvas);
}
function placeCrop() {
  const {crop, k} = ed;
  cropBox.hidden = false;
  cropBox.style.cssText = `left:${ed.left + crop.x * k}px;top:${ed.top + crop.y * k}px;width:${crop.w * k}px;height:${crop.h * k}px`;
}
// Whether a crop lies inside the frame and, when straightened, on the photo.
function cropFits({x, y, w, h}) {
  const [bw, bh] = frameOf(), slack = .5;
  if (x < -slack || y < -slack || x + w > bw + slack || y + h > bh + slack) return false;
  if (!ed.angle) return true;
  const turn = -ed.angle * Math.PI / 180, cos = Math.cos(turn), sin = Math.sin(turn);
  return [[x, y], [x + w, y], [x, y + h], [x + w, y + h]].every(([px, py]) => {
    const dx = px - bw / 2, dy = py - bh / 2;
    return Math.abs(dx * cos - dy * sin) <= bw / 2 + slack && Math.abs(dx * sin + dy * cos) <= bh / 2 + slack;
  });
}
// The largest copy of a crop, shrunk towards the middle, that fits. Crops that fit form a convex
// set and a point in the middle always fits, so a binary search finds it.
function fitCrop(rect) {
  if (cropFits(rect)) return {...rect};
  const [bw, bh] = frameOf();
  const at = s => {
    const w = rect.w * s, h = rect.h * s;
    const cx = bw / 2 + (rect.x + rect.w / 2 - bw / 2) * s, cy = bh / 2 + (rect.y + rect.h / 2 - bh / 2) * s;
    return {x:cx - w / 2, y:cy - h / 2, w, h};
  };
  let low = 0, high = 1;
  for (let step = 0; step < 24; step++) {
    const middle = (low + high) / 2;
    if (cropFits(at(middle))) low = middle;
    else high = middle;
  }
  return at(low);
}
// Moving the crop or one of its edges as far as it can go, across and down separately, so it slides along an edge.
function draggedCrop({handle, start}, dx, dy) {
  const least = 48 / ed.k;
  const minW = Math.min(least, start.w), minH = Math.min(least, start.h);
  const apply = (rect, mx, my) => {
    let {x, y, w, h} = rect;
    if (handle === 'move') return {x:x + mx, y:y + my, w, h};
    if (handle.includes('w')) {
      const left = Math.min(x + mx, x + w - minW);
      w += x - left;
      x = left;
    }
    if (handle.includes('e')) w = Math.max(minW, w + mx);
    if (handle.includes('n')) {
      const top = Math.min(y + my, y + h - minH);
      h += y - top;
      y = top;
    }
    if (handle.includes('s')) h = Math.max(minH, h + my);
    return {x, y, w, h};
  };
  const along = (rect, mx, my) => {
    const full = apply(rect, mx, my);
    if (cropFits(full)) return full;
    let low = 0, high = 1;
    for (let step = 0; step < 20; step++) {
      const middle = (low + high) / 2;
      if (cropFits(apply(rect, mx * middle, my * middle))) low = middle;
      else high = middle;
    }
    return apply(rect, mx * low, my * low);
  };
  return along(along(start, dx, 0), 0, dy);
}
// A quarter turn: the frame turns, and the crop with it. step 1 is clockwise.
function rotateEdit(step) {
  const [bw, bh] = frameOf();
  const turn = ({x, y, w, h}) => step > 0 ? {x:bh - y - h, y:x, w:h, h:w} : {x:y, y:bw - x - w, w:h, h:w};
  ed.crop = turn(ed.crop);
  ed.userCrop = turn(ed.userCrop);
  ed.quarter = (ed.quarter + step + 4) % 4;
  layoutEditor();
}
// size: also count the Size and Quality sliders (both are set again after a trip to another app).
const editChanged = ({size = true} = {}) => {
  const [bw, bh] = frameOf(), crop = ed.crop;
  return !!(ed.quarter || ed.angle || (size && (ed.size || ed.quality !== USUAL_QUALITY))
    || crop.x > .5 || crop.y > .5 || bw - crop.w > .5 || bh - crop.h > .5);
};
const editQuality = () => ed.quality || USUAL_QUALITY;
const sizeScale = () => {
  const long = Math.max(ed.crop.w, ed.crop.h);
  return ed.size && ed.size < long ? ed.size / long : 1;
};
const sizeDims = (scale = sizeScale()) => `${Math.round(ed.crop.w * scale)} × ${Math.round(ed.crop.h * scale)}`;
const estimateKey = () => [ed.quarter, ed.angle, ed.size, editQuality(), ...['x','y','w','h'].map(side => Math.round(ed.crop[side]))].join();
// The Size slider follows the crop: its stops go up to the crop's own size.
function updateSizeControl() {
  const long = Math.max(ed.crop.w, ed.crop.h);
  ed.stops = [...SIZE_STOPS.filter(size => size < long - 1), 0];
  if (!ed.stops.includes(ed.size)) ed.size = 0;
  const range = byId('size-range');
  range.max = ed.stops.length - 1;
  range.value = ed.stops.indexOf(ed.size);
  const changed = editChanged();
  byId('size-dims').textContent = sizeDims();
  showFileSize(changed);
  const quality = editQuality();
  byId('quality-range').value = Math.max(0, QUALITY_STOPS.indexOf(quality));
  const low = quality < LOW_QUALITY;
  byId('quality-range').classList.toggle('low', low);
  byId('quality-out').classList.toggle('low', low);
  byId('quality-value').textContent = `${Math.round(quality * 100)}%`;
  byId('quality-note').textContent = quality === USUAL_QUALITY ? 'usual' : '';
}
// The file size in the archive, and what it would be if saved now, as a share of it: worked out (≈)
// after a change here, or the photo's own size after another app or Replace with… with nothing changed
// here since. While a new size is worked out, the last one shown stays, faded, with a turning ring.
function showFileSize(changed = editChanged()) {
  const saved = ed.savedBytes, worked = changed ? ed.estimates.get(estimateKey()) : ed.source.size;
  const out = byId('edit-bytes'), pending = worked === undefined;
  out.closest('.edit-file').classList.toggle('pending', pending);
  out.setAttribute('aria-busy', pending);
  if (!pending) ed.shownBytes = {bytes:worked, changed};
  if (!changed && ed.source.size === saved) {
    out.innerHTML = `${escapeHtml(formatBytes(saved))} <span class="was">· unchanged</span>`;
    return;
  }
  const {bytes, changed:estimated} = pending ? ed.shownBytes || {} : {bytes:worked, changed};
  if (bytes === undefined) {
    out.innerHTML = `<span class="was">${escapeHtml(formatBytes(saved))} →</span>`;
    return;
  }
  const share = saved ? bytes / saved * 100 : 0;
  const percent = share && share < 1 ? '<1%' : `${Math.round(share)}%`;
  out.innerHTML = `<span class="was">${escapeHtml(formatBytes(saved))} →</span> ${estimated ? '≈ ' : ''}${escapeHtml(formatBytes(bytes))}`
    + (saved ? ` <span class="gain">(${percent})</span>` : '');
}
function describeEdit(message = '') {
  if (!ed) return;
  const info = byId('edit-info');
  byId('edit-angle-value').textContent = `${ed.angle > 0 ? '+' : ''}${ed.angle || 0}°`;
  if (!ed.preview) {
    info.textContent = message;
    return;
  }
  updateSizeControl();
  info.textContent = message || ed.note || (inCropped()
    ? 'The photo as it will be saved: cropped, at the chosen size and quality, fitted to the screen. Hold Original to compare.'
    : ed.view === 'detail'
    ? 'The photo at the chosen size and quality, close up. Pinch or double-tap to zoom, drag to look around; hold Original to compare.'
    : 'Drag the corners or edges to crop. To judge the detail a size and quality keep, look closer: 1:1, pinch or double-tap.');
  settleSize();
}
// The edited photo at full size (or the chosen size) as a JPEG at the chosen quality.
// decoded: the full-size photo when it is already decoded (for the 1:1 view).
async function renderEdit(decoded = null, scale = sizeScale()) {
  const {crop, W, H} = ed, [bw, bh] = frameOf();
  const bitmap = decoded || await createImageBitmap(ed.source);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(crop.w * scale));
    canvas.height = Math.max(1, Math.round(crop.h * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.imageSmoothingQuality = 'high';
    context.scale(scale, scale);
    context.translate(bw / 2 - crop.x, bh / 2 - crop.y);
    context.rotate(turnOf());
    context.drawImage(bitmap, -W / 2, -H / 2, W, H);
    return await new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Could not encode the photo')), 'image/jpeg', editQuality()));
  } finally {
    if (!decoded) bitmap.close();
  }
}
// ---- Editing in another app (Snapseed, Google Photos…): the Android app offers the photo through
// Android's Edit action and hands back what the editor saved, at /shared/<name>.
const editJobs = new Map();
globalThis.artseenEdited = (key, name, type, failure) => {
  const job = editJobs.get(key);
  editJobs.delete(key);
  if (job) job({name, type, failure});
  else if (name) globalThis.ArtseenNative?.deleteShared?.(name);
};
async function editElsewhere(blob) {
  const native = globalThis.ArtseenNative;
  const type = ['image/png','image/webp'].includes(blob.type) ? blob.type : 'image/jpeg';
  if (!native.beginEditFile({'image/png':'.png','image/webp':'.webp'}[type] || '.jpg')) throw new Error('Could not prepare the photo');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  for (let at = 0; at < bytes.length; at += 768 * 1024) {
    if (!native.writeEditFile(toBase64(bytes.subarray(at, at + 768 * 1024)))) throw new Error('Could not prepare the photo');
  }
  const {name, type:edited, failure} = await new Promise(resolve => {
    const key = id();
    editJobs.set(key, resolve);
    native.editPhoto(key, type);
  });
  if (failure || !name) return {failure:failure || 'unchanged'};
  try {
    const response = await fetch(`/shared/${encodeURIComponent(name)}`);
    if (!response.ok) throw new Error(`${response.status}`);
    return {blob:new Blob([await response.arrayBuffer()], {type:edited || 'image/jpeg'})};
  } finally {
    native.deleteShared?.(name);
  }
}
const EDIT_FAILURES = {
  shared:'When the other app has saved the edited copy, come back and tap Replace with… to choose it.',
  unchanged:'No edited photo came back. If the app saved a copy among your photos, tap Replace with… and choose it.',
  error:'The edited photo could not be read. If the app saved a copy among your photos, tap Replace with… and choose it.'
};
byId('edit-external').onclick = async () => {
  if (!ed?.preview || ed.busy || !globalThis.ArtseenNative?.editPhoto) return;
  // The other app gets the photo without the changes made in artseen, every pixel: the last version
  // another app made, or the archive's (see editPhoto). Never the crop and turns in this editor, nor
  // ones made earlier and not saved yet. A size chosen here is set again when it comes back; a crop
  // or turn cannot be, as the other app may change the photo's shape.
  if (editChanged({size:false}) && !confirm('The other app gets the photo without the crop and turns made here. Carry on?')) return;
  const session = ed;
  setEditBusy(true, 'Preparing the photo…');
  let note = '';
  try {
    const blob = ed.unchanged;
    setEditBusy(true, 'Waiting for the other app…');
    const result = await editElsewhere(blob);
    if (session !== ed) return;
    if (result.blob) {
      await loadEditSource(result.blob, {outside:true});
      note = 'Edited in the other app. Tap Done to use it, or crop it further.';
    } else {
      note = EDIT_FAILURES[result.failure] || EDIT_FAILURES.unchanged;
    }
  } catch (failure) {
    console.error(failure);
    note = 'Could not hand the photo to another app.';
  } finally {
    if (session === ed) {
      setEditBusy(false);
      ed.note = note;
      describeEdit();
      // A photo shared back while artseen waited for the other app wins over the note.
      const shared = ed.shared;
      ed.shared = null;
      if (shared) replaceFromShare(shared);
    }
  }
};
async function replaceFromShare(file) {
  if (!ed) return;
  // Still waiting for the other app: taken when it has returned.
  if (ed.busy) {
    ed.shared = file;
    return;
  }
  const session = ed;
  try {
    await loadEditSource(new Blob([await file.arrayBuffer()], {type:file.type || 'image/jpeg'}), {outside:true});
    if (session === ed) ed.note = 'Replaced with the photo shared from the other app. Tap Done to use it, or crop it further.';
  } catch (failure) {
    console.error(failure);
    if (session === ed) ed.note = 'Could not open the shared photo. Try JPEG, PNG or WebP.';
  }
  if (session === ed) describeEdit();
}
// Replace with…: a version saved elsewhere (another editor's copy in the gallery, say) takes this photo's place.
byId('edit-replace').onclick = () => {
  if (ed && !ed.busy) byId('replace-file').click();
};
byId('replace-file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file || !ed || ed.busy) return;
  const session = ed;
  try {
    await loadEditSource(new Blob([await file.arrayBuffer()], {type:file.type || 'image/jpeg'}), {outside:true});
    if (session === ed) ed.note = 'Replaced with the photo you chose. Tap Done to use it.';
  } catch (failure) {
    console.error(failure);
    if (session === ed) ed.note = 'Could not open that photo. Try JPEG, PNG or WebP.';
  }
  if (session === ed) describeEdit();
};
// ---- Orientation: quarter turns and straightening work on the whole photo.
editDialog.querySelectorAll('[data-turn]').forEach(button => {
  button.onclick = () => {
    if (!ed?.preview || ed.busy) return;
    setView('fit');
    rotateEdit(Number(button.dataset.turn));
    ed.pan = null;
  };
});
byId('edit-angle').oninput = event => {
  if (!ed?.preview || ed.busy) return;
  setView('fit');
  ed.angle = Number(event.target.value);
  ed.crop = fitCrop(ed.userCrop);
  ed.pan = null;
  drawEditor();
  placeCrop();
  describeEdit();
};
byId('edit-reset').onclick = () => {
  if (!ed?.preview || ed.busy) return;
  setView('fit');
  delete ed.chosenSize;
  delete ed.chosenQuality;
  ed.quality = USUAL_QUALITY;
  // Back to the photo as the editor opened on it, which also undoes a trip to another app.
  ed.unchanged = ed.startUnchanged;
  if (ed.source !== ed.original) loadEditSource(ed.original, {usual:false}).catch(console.error);
  else resetGeometry();
};
// ---- 1:1: a piece of the photo at the chosen size, one photo pixel per screen point (on a phone
// about three of its tiny device pixels; finer than that the eye cannot see what is lost). The
// piece is rendered at the chosen size and enlarged back, so the detail that would be lost shows
// while the Size slider moves; when it stops, JPEG compression is added and the file size estimated.
function ensureFull() {
  if (ed.full) return Promise.resolve(ed.full);
  if (!ed.fullLoading) {
    const session = ed, source = ed.source;
    const loading = createImageBitmap(source).then(bitmap => {
      if (session !== ed || ed.source !== source) {
        bitmap.close();
        throw new Error('stale');
      }
      ed.full = bitmap;
      return bitmap;
    }).finally(() => {
      if (session.fullLoading === loading) session.fullLoading = null;
    });
    ed.fullLoading = loading;
  }
  return ed.fullLoading;
}
// The close-up view: ed.zoom is screen points per photo pixel (1 is 1:1), ed.pan the photo point
// (in full-size pixels of the crop) at the middle of the screen.
// No closer than 1:1: what cannot be seen there does not matter in the saved photo.
const MAX_EDIT_ZOOM = 1;
const stageMiddle = () => ({x:editStage.clientWidth / 2, y:editStage.clientHeight / 2});
// The zoom at which the whole crop fits the screen; zooming out past it goes back to the whole photo.
const fitZoom = () => Math.min(editStage.clientWidth / ed.crop.w, editStage.clientHeight / ed.crop.h);
// Fit (the button with the corner marks; the crop button is the whole photo with its frame): the photo
// as it will be saved (crop, turn, size, quality) and nothing else, fitted to the screen edge to edge,
// as far out as a pinch goes; the buttons lie over it.
const croppedZoom = () => Math.min(MAX_EDIT_ZOOM, fitZoom());
const inCropped = () => ed?.view === 'detail' && Math.abs(ed.zoom - 1) >= .01 && Math.abs(ed.zoom / croppedZoom() - 1) < .01;
const photoAt = point => ({x:ed.pan.x + (point.x - editStage.clientWidth / 2) / ed.zoom, y:ed.pan.y + (point.y - editStage.clientHeight / 2) / ed.zoom});
function enterDetail(zoom, pan) {
  endCompare();
  Object.assign(ed, {view:'detail', wantView:'detail', zoom:Math.min(MAX_EDIT_ZOOM, zoom), pan});
  showView();
  layoutDetail();
  describeEdit();
  // Until the full-size photo is decoded, the small copy stands in.
  if (!ed.full) {
    const session = ed;
    ensureFull().then(() => {
      if (session === ed && ed.view === 'detail') {
        drawDetail(false);
        settleSize();
      }
    }, failure => {
      if (session === ed && failure.message !== 'stale') {
        console.error(failure);
        ed.note = 'The full-size photo does not fit in memory, so the close-up shows a smaller copy.';
        describeEdit();
      }
    });
  }
}
// From the whole photo into the close-up at the same scale and place, for a pinch or the wheel.
function detailFromFit() {
  enterDetail(ed.k, {x:(editStage.clientWidth / 2 - ed.left) / ed.k - ed.crop.x, y:(editStage.clientHeight / 2 - ed.top) / ed.k - ed.crop.y});
}
// Zooms so the photo point under point (stage coordinates) stays there.
function zoomEditAt(zoom, point, settle = true) {
  const spot = photoAt(point);
  ed.zoom = Math.min(MAX_EDIT_ZOOM, zoom);
  ed.pan = {x:spot.x - (point.x - editStage.clientWidth / 2) / ed.zoom, y:spot.y - (point.y - editStage.clientHeight / 2) / ed.zoom};
  clampPan();
  drawDetail(false);
  showView();
  // The hint follows the view (Cropped or close up); it also settles the size.
  if (settle) describeEdit();
}
async function setView(view) {
  if (!ed?.preview) return;
  ed.wantView = view;
  endCompare();
  if (view === 'fit') {
    if (ed.view === 'fit') return;
    clearTimeout(settleTimer);
    detailToken++;
    ed.view = 'fit';
    showView();
    layoutEditor();
    return;
  }
  if (view === 'crop') {
    const pan = {x:ed.crop.w / 2, y:ed.crop.h / 2};
    if (ed.view !== 'detail') enterDetail(croppedZoom(), pan);
    else {
      Object.assign(ed, {zoom:croppedZoom(), pan});
      clampPan();
      drawDetail(false);
      showView();
      describeEdit();
    }
    return;
  }
  if (ed.view === 'detail') {
    if (Math.abs(ed.zoom - 1) > .001) zoomEditAt(1, stageMiddle());
    describeEdit();
    return;
  }
  const session = ed;
  if (!ed.full) {
    showWait('Preparing the 1:1 view…');
    try {
      await ensureFull();
    } catch (failure) {
      if (session === ed && failure.message !== 'stale') {
        console.error(failure);
        ed.note = 'The full-size photo does not fit in memory, so there is no 1:1 view. The Size slider still works.';
        describeEdit();
      }
      return;
    } finally {
      if (session === ed && !ed.busy) showWait('');
    }
  }
  if (session !== ed || ed.wantView !== 'detail' || ed.view === 'detail') return;
  enterDetail(1, ed.pan || {x:ed.crop.w / 2, y:ed.crop.h / 2});
}
// ---- Crop to view: in the close-up, the part of the crop on screen becomes the crop. The picture
// stays where it is; Undo crop puts the crop back until the view moves.
function visibleCrop() {
  const viewW = editStage.clientWidth / ed.zoom, viewH = editStage.clientHeight / ed.zoom, {crop, pan} = ed;
  const left = Math.max(0, Math.round(pan.x - viewW / 2)), top = Math.max(0, Math.round(pan.y - viewH / 2));
  const right = Math.min(crop.w, Math.round(pan.x + viewW / 2)), bottom = Math.min(crop.h, Math.round(pan.y + viewH / 2));
  return {x:crop.x + left, y:crop.y + top, w:right - left, h:bottom - top};
}
function updateCropButton() {
  const button = byId('edit-crop-view');
  const view = ed?.view === 'detail' && ed.pan ? visibleCrop() : null;
  const undo = ed?.cropUndo && view && ed.zoom === ed.cropUndo.atZoom && ed.pan.x === ed.cropUndo.atPan.x && ed.pan.y === ed.cropUndo.atPan.y;
  if (ed && !undo) ed.cropUndo = null;
  // Shown when the screen holds less than the whole crop (and not a sliver).
  button.hidden = !view || !undo && (view.w >= ed.crop.w - 1 && view.h >= ed.crop.h - 1 || view.w < 16 || view.h < 16);
  button.lastElementChild.textContent = undo ? 'Undo crop' : 'Crop to view';
}
byId('edit-crop-view').onclick = () => {
  if (ed?.view !== 'detail' || ed.busy) return;
  if (ed.cropUndo) {
    const {crop, userCrop, pan} = ed.cropUndo;
    Object.assign(ed, {crop, userCrop, pan:{...pan}, cropUndo:null});
  } else {
    const before = {crop:{...ed.crop}, userCrop:{...ed.userCrop}, pan:{...ed.pan}};
    const crop = visibleCrop();
    // The same photo point stays at the middle of the screen.
    const pan = {x:ed.pan.x - (crop.x - ed.crop.x), y:ed.pan.y - (crop.y - ed.crop.y)};
    Object.assign(ed, {crop, userCrop:{...crop}, pan});
    clampPan();
    ed.cropUndo = {...before, atZoom:ed.zoom, atPan:{...ed.pan}};
  }
  clampPan();
  if (ed.cropUndo) ed.cropUndo.atPan = {...ed.pan};
  drawDetail(false);
  describeEdit();
  updateCropButton();
};
function showView() {
  const detail = ed?.view === 'detail';
  if (!detail) setWorking(false);
  editCanvas.hidden = detail;
  cropBox.hidden = detail || !ed?.preview;
  detailCanvas.hidden = !detail;
  byId('edit-compare').hidden = !detail;
  updateCropButton();
  const oneToOne = detail && Math.abs(ed.zoom - 1) < .01, cropped = inCropped();
  editDialog.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed',
    {fit:!detail, crop:cropped, detail:oneToOne}[button.dataset.view]));
}
editDialog.querySelectorAll('[data-view]').forEach(button => {
  button.onclick = () => {
    if (ed && !ed.busy) setView(button.dataset.view);
  };
});
function layoutDetail() {
  if (ed?.view !== 'detail') return;
  const ratio = globalThis.devicePixelRatio || 1;
  detailCanvas.width = Math.max(1, Math.round(editStage.clientWidth * ratio));
  detailCanvas.height = Math.max(1, Math.round(editStage.clientHeight * ratio));
  clampPan();
  drawDetail(false);
  settleSize();
}
// The screen stays on the crop; a crop smaller than the screen sits in the middle.
function clampPan() {
  const viewW = editStage.clientWidth / ed.zoom, viewH = editStage.clientHeight / ed.zoom, {crop, pan} = ed;
  pan.x = viewW >= crop.w ? crop.w / 2 : Math.min(crop.w - viewW / 2, Math.max(viewW / 2, pan.x));
  pan.y = viewH >= crop.h ? crop.h / 2 : Math.min(crop.h - viewH / 2, Math.max(viewH / 2, pan.y));
}
async function drawDetail(jpeg) {
  if (ed?.view !== 'detail' || !ed.preview) return;
  const token = ++detailToken;
  const {crop, W, H, pan} = ed, [bw, bh] = frameOf(), zoom = ed.zoom * (globalThis.devicePixelRatio || 1);
  // The compressed view, once made, is kept: letting go of Original shows it again at once.
  const shotKey = detailShotKey();
  if (jpeg && !ed.compare && haveShot()) {
    showDetail(ed.jpegShot.bitmap, ed.jpegShot.place);
    setWorking(false);
    return;
  }
  const target = ed.compare ? 1 : sizeScale();
  // Rendered no finer than the screen shows it: zoomed out, the screen limits the detail, not the
  // chosen size, and the work stays the size of the screen.
  const scale = Math.min(target, zoom);
  const image = ed.full && scale > ed.preview.width / W ? ed.full : ed.preview;
  const viewW = detailCanvas.width / zoom, viewH = detailCanvas.height / zoom;
  const left = pan.x - viewW / 2, top = pan.y - viewH / 2;
  // Starts on the edge of an 8-pixel JPEG block of the resized photo, as the real file would.
  const ox = Math.floor(left * scale / 8) * 8 / scale, oy = Math.floor(top * scale / 8) * 8 / scale;
  const lowW = Math.ceil((viewW + left - ox) * scale) + 1, lowH = Math.ceil((viewH + top - oy) * scale) + 1;
  // A new canvas for every drawing: on a phone, drawing a reused canvas onto the screen sometimes
  // showed what it held before (the old size), until something drew at another scale.
  const low = document.createElement('canvas');
  low.width = lowW;
  low.height = lowH;
  const context = low.getContext('2d');
  context.fillStyle = '#2a2926';
  context.fillRect(0, 0, lowW, lowH);
  context.save();
  context.beginPath();
  context.rect(-ox * scale, -oy * scale, crop.w * scale, crop.h * scale);
  context.clip();
  context.fillStyle = '#fff';
  context.fill();
  context.imageSmoothingQuality = 'high';
  context.scale(scale, scale);
  context.translate(bw / 2 - crop.x - ox, bh / 2 - crop.y - oy);
  context.rotate(turnOf());
  context.drawImage(image, -W / 2, -H / 2, W, H);
  context.restore();
  const place = [(ox - left) * zoom, (oy - top) * zoom, lowW * zoom / scale, lowH * zoom / scale];
  // JPEG compression shows only where the resized photo's pixels are no smaller than the screen's.
  if (jpeg && !ed.compare && target <= zoom && image === ed.full && editChanged()) {
    const session = ed, source = ed.source;
    setWorking(true);
    const blob = await new Promise(resolve => low.toBlob(resolve, 'image/jpeg', editQuality()));
    const decoded = blob && await createImageBitmap(blob).catch(() => null);
    if (token !== detailToken || ed !== session || ed.view !== 'detail') {
      decoded?.close();
      return;
    }
    setWorking(false);
    if (decoded) {
      // Kept until the next one replaces it (closed then, never right after drawing it).
      ed.jpegShot?.bitmap.close();
      ed.jpegShot = {key:shotKey, source, bitmap:decoded, place};
      showDetail(decoded, place);
      return;
    }
  }
  // In the fit view the saved photo follows (see settleSize); until then the ring stays.
  if (jpeg && !fitWantsSaved()) setWorking(false);
  showDetail(low, place);
}
const detailShotKey = () => [estimateKey(), ed.zoom, ed.pan.x, ed.pan.y, detailCanvas.width, detailCanvas.height].join();
const haveShot = () => ed.jpegShot?.key === detailShotKey() && ed.jpegShot.source === ed.source;
// Whether the close-up will add JPEG compression once things rest (see drawDetail).
const compressesHere = () => ed?.view === 'detail' && !ed.compare && !!ed.full && editChanged()
  && sizeScale() <= ed.zoom * (globalThis.devicePixelRatio || 1);
function setWorking(on) {
  byId('edit-working').hidden = !on;
}
function showDetail(source, [x, y, w, h]) {
  const screen = detailCanvas.getContext('2d');
  screen.setTransform(1, 0, 0, 1, 0, 0);
  screen.fillStyle = '#2a2926';
  screen.fillRect(0, 0, detailCanvas.width, detailCanvas.height);
  screen.imageSmoothingEnabled = true;
  screen.imageSmoothingQuality = 'high';
  screen.drawImage(source, x, y, w, h);
  presentCanvas(detailCanvas);
}
// After a change settles: JPEG compression in the 1:1 view, and the file size at this size.
function settleSize() {
  clearTimeout(settleTimer);
  // The ring shows from now (the wait included) until the compressed picture is drawn.
  setWorking(!!ed?.preview && (compressesHere() && !haveShot() || fitWantsSaved()));
  settleTimer = setTimeout(async () => {
    if (!ed?.preview) return;
    const session = ed;
    if (ed.view === 'detail') await drawDetail(true);
    if (session !== ed || ed.busy || !editChanged()) return;
    const key = estimateKey();
    // The photo as it would be saved: made once per change for its file size, and kept (the latest
    // only) so the fit view can show it.
    let blob = ed.lastRender?.key === key && ed.lastRender.source === ed.source ? ed.lastRender.blob : null;
    if (!blob && (!ed.estimates.has(key) || fitWantsSaved())) {
      try {
        const full = await ensureFull();
        if (session !== ed || key !== estimateKey()) return;
        const source = ed.source;
        blob = await renderEdit(full);
        if (session !== ed) return;
        ed.estimates.set(key, blob.size);
        ed.lastRender = {key, source, blob};
      } catch (failure) {
        // The photo changed under it (another app, Replace with…): try again with the new one.
        if (failure.message !== 'stale') {
          console.error(failure);
          if (ed === session) setWorking(false);
        } else if (ed === session) settleSize();
        return;
      }
      updateSizeControl();
    }
    if (blob && key === estimateKey() && fitWantsSaved()) await showSavedInFit(blob, session);
  }, 250);
}
// The fit view shows the saved photo itself, compression included. Where the screen is finer than
// the saved photo, the close-up's own JPEG step does it instead (compressesHere).
const fitWantsSaved = () => !!ed?.preview && inCropped() && !ed.compare && editChanged() && !compressesHere() && !haveShot();
async function showSavedInFit(blob, session) {
  const zoom = ed.zoom * (globalThis.devicePixelRatio || 1);
  const left = ed.pan.x - detailCanvas.width / zoom / 2, top = ed.pan.y - detailCanvas.height / zoom / 2;
  const place = [-left * zoom, -top * zoom, ed.crop.w * zoom, ed.crop.h * zoom];
  const key = detailShotKey(), source = ed.source;
  // Decoded straight to the size it is drawn at: the full-size photo would take far more memory.
  const bitmap = await createImageBitmap(blob, {resizeWidth:Math.max(1, Math.round(place[2])), resizeHeight:Math.max(1, Math.round(place[3])),
    resizeQuality:'high'}).catch(() => null);
  if (session !== ed) {
    bitmap?.close();
    return;
  }
  if (!bitmap || detailShotKey() !== key || ed.source !== source || ed.view !== 'detail') {
    bitmap?.close();
    if (!bitmap) setWorking(false);
    return;
  }
  ed.jpegShot?.bitmap.close();
  ed.jpegShot = {key, source, bitmap, place};
  setWorking(false);
  if (!ed.compare) showDetail(bitmap, place);
}
// Size changes only the size; the view stays as it is (whole photo, 1:1 or zoomed).
// Drawn once a frame with the latest size: a drag sends more steps than a phone can draw the
// full-size photo for, and drawing each in turn left the picture behind the slider.
let sizeFrame = 0;
byId('size-range').oninput = event => {
  if (!ed?.preview || ed.busy) return;
  ed.size = ed.stops[Number(event.target.value)] || 0;
  ed.chosenSize = ed.size;
  endCompare();
  describeEdit();
  sizeFrame ||= requestAnimationFrame(() => {
    sizeFrame = 0;
    if (!ed?.preview) return;
    if (ed.view === 'detail') drawDetail(false);
    else drawEditor();
  });
};
// Quality changes only the JPEG compression: the close-up shows it once the slider rests.
byId('quality-range').oninput = event => {
  if (!ed?.preview || ed.busy) return;
  ed.quality = QUALITY_STOPS[Number(event.target.value)] || USUAL_QUALITY;
  ed.chosenQuality = ed.quality;
  endCompare();
  describeEdit();
};
// Hold to see the photo as it is now.
const compareButton = byId('edit-compare');
function setCompare(on) {
  if (ed?.view !== 'detail' || ed.compare === on) return;
  ed.compare = on;
  compareButton.setAttribute('aria-pressed', on);
  drawDetail(!on);
}
// Original lets go when the view changes or the size moves, even if its button never saw the finger
// lift (otherwise the close-up kept showing the original until Original was pressed again).
function endCompare() {
  if (!ed?.compare) return;
  ed.compare = false;
  compareButton.setAttribute('aria-pressed', false);
}
compareButton.addEventListener('pointerdown', event => {
  compareButton.setPointerCapture(event.pointerId);
  setCompare(true);
});
for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) compareButton.addEventListener(type, () => setCompare(false));
compareButton.addEventListener('keydown', event => {if (event.key === ' ' || event.key === 'Enter') setCompare(true);});
compareButton.addEventListener('keyup', () => setCompare(false));
compareButton.addEventListener('contextmenu', event => event.preventDefault());
byId('edit-done').onclick = async () => {
  if (!ed?.preview || ed.busy) return;
  const session = ed;
  if (!editChanged()) {
    ed.result = ed.source === ed.original ? null : ed.source;
    editDialog.close();
    return;
  }
  setEditBusy(true, 'Making the edited photo…');
  try {
    const blob = await renderEdit(ed.full);
    if (session !== ed) return;
    ed.result = blob;
    editDialog.close();
  } catch (failure) {
    console.error(failure);
    if (session !== ed) return;
    setEditBusy(false);
    describeEdit('Could not make the edited photo. Try a smaller size.');
  }
};
editDialog.addEventListener('close', () => {
  const session = ed;
  ed = null;
  cropDrag = null;
  pinch = null;
  lastTap = null;
  stagePointers.clear();
  clearTimeout(settleTimer);
  detailToken++;
  session?.full?.close();
  session?.jpegShot?.bitmap.close();
  showView();
  cropBox.hidden = true;
  cropBox.classList.remove('dragging');
  session?.resolve({blob:session.result,unchanged:session.unchanged});
});
new ResizeObserver(() => {if (ed?.preview && editDialog.open) relayout();}).observe(editStage);
// ---- Touch and mouse on the photo. Whole photo: drag the crop frame. Close-up: drag to look
// around. Both: pinch or the wheel to zoom, double-tap to switch between the whole photo and 1:1.
const stagePointers = new Map();
let pinch = null, lastTap = null;
const stagePoint = (x, y) => {
  const box = editStage.getBoundingClientRect();
  return {x:x - box.left, y:y - box.top};
};
function startPinch() {
  // A crop drag the first finger began is undone.
  if (cropDrag && cropDrag.handle !== 'pan') {
    ed.crop = cropDrag.start;
    placeCrop();
    cropBox.classList.remove('dragging');
  }
  cropDrag = null;
  lastTap = null;
  if (ed.view !== 'detail') detailFromFit();
  const [a, b] = [...stagePointers.values()];
  const middle = stagePoint((a.x + b.x) / 2, (a.y + b.y) / 2);
  pinch = {distance:Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom:ed.zoom, spot:photoAt(middle)};
}
editStage.addEventListener('pointerdown', event => {
  if (!ed?.preview || ed.busy || event.target.closest('button')) return;
  editStage.setPointerCapture(event.pointerId);
  stagePointers.set(event.pointerId, {x:event.clientX, y:event.clientY, downX:event.clientX, downY:event.clientY, time:Date.now()});
  if (stagePointers.size === 2) {
    startPinch();
    return;
  }
  if (stagePointers.size > 2 || cropDrag) return;
  if (ed.view === 'detail') {
    cropDrag = {pointer:event.pointerId, handle:'pan', x:event.clientX, y:event.clientY, start:{...ed.pan}};
    return;
  }
  const handle = event.target.closest('[data-handle]')?.dataset.handle || (event.target.closest('#crop-box') ? 'move' : '');
  if (!handle) return;
  event.preventDefault();
  cropDrag = {pointer:event.pointerId, handle, x:event.clientX, y:event.clientY, start:{...ed.crop}};
  cropBox.classList.add('dragging');
});
editStage.addEventListener('pointermove', event => {
  const pointer = stagePointers.get(event.pointerId);
  if (!pointer || !ed) return;
  pointer.x = event.clientX;
  pointer.y = event.clientY;
  if (pinch) {
    const [a, b] = [...stagePointers.values()];
    if (!b) return;
    const middle = stagePoint((a.x + b.x) / 2, (a.y + b.y) / 2);
    // A little past the whole crop, so the pinch can carry on back to the whole photo.
    ed.zoom = Math.min(MAX_EDIT_ZOOM, Math.max(fitZoom() * .6, pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y) / pinch.distance));
    ed.pan = {x:pinch.spot.x - (middle.x - editStage.clientWidth / 2) / ed.zoom, y:pinch.spot.y - (middle.y - editStage.clientHeight / 2) / ed.zoom};
    clampPan();
    drawDetail(false);
    showView();
    return;
  }
  if (!cropDrag || event.pointerId !== cropDrag.pointer) return;
  if (cropDrag.handle === 'pan') {
    ed.pan = {x:cropDrag.start.x - (event.clientX - cropDrag.x) / ed.zoom, y:cropDrag.start.y - (event.clientY - cropDrag.y) / ed.zoom};
    clampPan();
    drawDetail(false);
    updateCropButton();
    return;
  }
  ed.crop = draggedCrop(cropDrag, (event.clientX - cropDrag.x) / ed.k, (event.clientY - cropDrag.y) / ed.k);
  placeCrop();
});
function doubleTap(point) {
  if (ed.view === 'detail' && ed.zoom >= .999) {
    setView('fit');
    return;
  }
  if (ed.view !== 'detail') detailFromFit();
  zoomEditAt(1, point);
}
function endStagePointer(event) {
  const pointer = stagePointers.get(event.pointerId);
  if (!pointer) return;
  stagePointers.delete(event.pointerId);
  if (!ed) return;
  if (pinch) {
    if (stagePointers.size >= 2) return;
    pinch = null;
    // Pinched in past the whole crop: back to the whole photo, with the crop frame.
    if (ed.zoom < fitZoom() * .98) {
      setView('fit');
      return;
    }
    settleSize();
    describeEdit();
    // The finger still down carries on looking around.
    const [rest] = [...stagePointers.entries()];
    if (rest) cropDrag = {pointer:rest[0], handle:'pan', x:rest[1].x, y:rest[1].y, start:{...ed.pan}};
    return;
  }
  const tap = event.type === 'pointerup' && Date.now() - pointer.time < 300
    && Math.hypot(pointer.x - pointer.downX, pointer.y - pointer.downY) < 10;
  endCropDrag(event);
  if (!tap) return;
  const point = stagePoint(event.clientX, event.clientY);
  if (lastTap && Date.now() - lastTap.time < 350 && Math.hypot(point.x - lastTap.x, point.y - lastTap.y) < 40) {
    lastTap = null;
    doubleTap(point);
  } else {
    lastTap = {...point, time:Date.now()};
  }
}
function endCropDrag(event) {
  if (!cropDrag || event.pointerId !== cropDrag.pointer) return;
  const panning = cropDrag.handle === 'pan';
  const moved = cropDrag.handle !== 'pan' && ['x','y','w','h'].some(side => Math.abs(ed.crop[side] - cropDrag.start[side]) > .5);
  cropDrag = null;
  cropBox.classList.remove('dragging');
  if (!ed) return;
  if (panning) {
    settleSize();
    return;
  }
  if (!moved) return;
  ed.userCrop = {...ed.crop};
  ed.pan = null;
  describeEdit();
}
editStage.addEventListener('pointerup', endStagePointer);
editStage.addEventListener('pointercancel', endStagePointer);
// The wheel zooms around the pointer; out past the whole crop, back to the whole photo.
editStage.addEventListener('wheel', event => {
  if (!ed?.preview || ed.busy) return;
  event.preventDefault();
  const point = stagePoint(event.clientX, event.clientY);
  if (ed.view !== 'detail') {
    if (event.deltaY >= 0) return;
    detailFromFit();
  }
  const zoom = ed.zoom * Math.exp(-event.deltaY / 300);
  if (event.deltaY > 0 && zoom < fitZoom() * .98) setView('fit');
  else zoomEditAt(zoom, point);
}, {passive:false});
// A photo in the artwork form: the edit replaces it when the artwork is saved; closing the form
// without saving drops it, another app's changes included. Until then, what the next trip to another
// app starts from is remembered here, not on the photo, which is saved as it is.
const outsideVersions = new WeakMap();
// The size of a new photo (not saved yet) as it came in, before any edit in this form.
const arrivedBytes = new WeakMap();
async function editDraftPhoto(photo) {
  const draft = artDraft;
  const saved = photos.get(photo.id);
  if (!arrivedBytes.has(photo)) arrivedBytes.set(photo, photo.blob.size);
  const {blob, unchanged} = await editPhoto(photo, outsideVersions.get(photo) || saved?.blob || photo.blob,
    saved?.blob?.size ?? arrivedBytes.get(photo));
  if (!blob || draft !== artDraft || !artDialog.open || !draft.photos.includes(photo)) return;
  outsideVersions.set(photo, unchanged);
  if (saved?.blob !== photo.blob) releasePhoto(photo.blob);
  if (photo.thumb && saved?.thumb !== photo.thumb) releasePhoto(photo.thumb);
  photo.blob = blob;
  photo.edited = Date.now();
  photo.thumb = await makeThumb(blob).catch(() => undefined) || undefined;
  if (draft !== artDraft) return;
  renderPhotos();
  status('Photo edited. Save the artwork to keep the change.');
}
byId('view-body').onclick = event => {
  if (event.target.closest('[data-full]')) {
    showPhoto(viewList, viewIndex, viewing.title || 'Untitled artwork', 0, coverZoom);
    return;
  }
  if (event.target.closest('#view-cover') && Date.now() - coverTouchedAt > 700) {
    showPhoto(viewList, viewIndex, viewing.title || 'Untitled artwork', 0, coverZoom);
    return;
  }
  const button = event.target.closest('button');
  if (!button) return;
  if (button.dataset.photo !== undefined) showInView(Number(button.dataset.photo));
  if (button.dataset.visit) {
    viewDialog.close();
    navigate('session', button.dataset.visit);
  }
  if (button.dataset.search) searchWeb(viewList[viewIndex], button);
  if (button.dataset.share) sendPhoto(viewList[viewIndex], button);
  if (button.dataset.changeVisit) changeVisit(viewing);
  if (button.dataset.like) likeViewed();
  if (button.dataset.collect) collectViewed();
  if (button.dataset.map) {
    mapFocus = placeOf(viewing)?.spot;
    viewDialog.close();
    navigate('map');
  }
};
byId('edit-art').onclick = () => {
  const work = viewing;
  returnTo = work.id;
  viewDialog.close();
  openArt(work);
};
// Delete artwork asks inside the form: in a visit, its photos can go back to Photos to sort instead.
// Photos already taken out with the return arrow go back either way; photos added from Photos to sort
// in this form were never part of the artwork and stay where they are. Unsaved edits are dropped.
function artDeletePlan() {
  const saved = works.find(work => work.id === artDraft.id);
  const own = saved ? workPhotos(saved) : [];
  const kept = own.filter(photo => artDraft.photos.some(item => item.id === photo.id));
  const takenOut = own.filter(photo => !kept.includes(photo));
  const chosen = field(artForm,'session').value;
  const isVisit = key => !!key && groups.some(group => group.id === key && group.type === 'session');
  const sortVisit = photo => dropPhotos.has(photo.id) ? ''
    : isVisit(chosen) ? chosen : isVisit(saved?.session) ? saved.session : isVisit(photo.session) ? photo.session : '';
  return {saved, kept, takenOut, sortVisit, extra:droppedToSort(artDraft.photos.map(photo => photo.id)), notes:saved ? notesFor('work', [saved.id]) : []};
}
function askDeleteArt(scroll = true) {
  const {saved, kept, takenOut, sortVisit, extra, notes: written} = artDeletePlan();
  if (!saved) return;
  const back = takenOut.filter(sortVisit).length, canSort = kept.filter(sortVisit).length;
  const binned = takenOut.length - back + extra.length;
  byId('art-delete-question').textContent = `Delete “${saved.title || 'Untitled'}”?`
    + (written.length ? ` Its ${count(written.length,'note')} will be deleted too.` : '')
    + (back ? ` The ${back === 1 ? 'photo' : `${back} photos`} you took out ${back === 1 ? 'goes' : 'go'} back to Photos to sort.` : '')
    + (binned ? ` The ${binned === 1 ? 'photo' : `${binned} photos`} you chose to delete ${binned === 1 ? 'goes' : 'go'} too.` : '');
  byId('art-delete-choices').innerHTML = [
    canSort ? `<button type="button" data-art-delete="sort">Delete, ${count(canSort,'photo')} back to sort</button>` : '',
    `<button type="button" data-art-delete="all">${kept.length ? `Delete with its ${count(kept.length,'photo')}` : 'Delete artwork'}</button>`,
    '<button type="button" data-art-delete="cancel">Cancel</button>'].join('');
  byId('art-delete-panel').hidden = false;
  if (scroll) byId('art-delete-panel').scrollIntoView({block:'nearest'});
}
byId('delete-art').onclick = () => askDeleteArt();
byId('no-photos-left').onclick = event => {
  if (event.target.closest('[data-delete-art]')) askDeleteArt();
};
byId('art-delete-choices').onclick = event => {
  const choice = event.target.closest('[data-art-delete]')?.dataset.artDelete;
  if (!choice) return;
  if (choice === 'cancel') byId('art-delete-panel').hidden = true;
  else deleteArtwork(choice === 'sort');
};
function deleteArtwork(keepPhotos) {
  const {saved, kept, takenOut, sortVisit, extra, notes: goneNotes} = artDeletePlan();
  if (!saved) return;
  const batch = id();
  const returned = [...takenOut, ...(keepPhotos ? kept : [])].filter(sortVisit)
    .map(photo => ({...photo,work:'',cover:false,session:sortVisit(photo),batch}));
  const gone = [...kept, ...takenOut].filter(photo => !returned.some(entry => entry.id === photo.id)).concat(extra);
  write(artForm,byId('art-error'),async () => {
    await commit(['works','photos','notes','noteImages'],tx => {
      tx.objectStore('works').delete(saved.id);
      returned.forEach(photo => tx.objectStore('photos').put(photo));
      gone.forEach(photo => tx.objectStore('photos').delete(photo.id));
      dropNotes(tx, goneNotes);
    });
    forget(gone);
    returned.forEach(photo => photos.set(photo.id, photo));
    forgetNotes(goneNotes);
    works = works.filter(work => work.id !== saved.id);
    artDialog.close();
    // In the visit the photos went back to, Photos to sort opens to show them.
    if (returned.some(photo => photo.session === scope)) intakeOpen = true;
    render();
    status(['Artwork deleted', returned.length && `${count(returned.length,'photo')} went back to Photos to sort`].filter(Boolean).join('; '));
  });
}
// Delete asks inside the dialog: a visit can go with or without its artworks.
byId('delete-group').onclick = () => {
  const group = groupDraft;
  const members = works.filter(work => inGroup(work,group));
  const waiting = group.type === 'session' ? unsorted(group.id) : [];
  const label = groupName(group.type);
  byId('delete-question').textContent = `Delete the ${label} “${group.name}”?`
    + (waiting.length ? ` Its ${count(waiting.length,'unsorted photo')} will be deleted.` : '');
  const choices = [members.length ? `<button type="button" data-delete="keep">Delete, keep its ${count(members.length,'artwork')}</button>`
      : `<button type="button" data-delete="keep">Delete ${label}</button>`,
    members.length && group.type === 'session' ? `<button type="button" data-delete="all">Delete with its ${count(members.length,'artwork')}</button>` : '',
    '<button type="button" data-delete="cancel">Cancel</button>'];
  byId('delete-choices').innerHTML = choices.join('');
  byId('delete-panel').hidden = false;
  byId('delete-panel').scrollIntoView({block:'nearest'});
};
byId('delete-choices').onclick = event => {
  const choice = event.target.closest('[data-delete]')?.dataset.delete;
  if (!choice) return;
  if (choice === 'cancel') byId('delete-panel').hidden = true;
  else deleteGroup(groupDraft, choice === 'all');
};
function deleteGroup(group, withWorks) {
  const members = works.filter(work => inGroup(work,group));
  const waiting = group.type === 'session' ? unsorted(group.id) : [];
  const removed = withWorks ? members : [];
  const gone = [...waiting, ...removed.flatMap(workPhotos)];
  const updated = withWorks ? [] : members.map(work => group.type === 'session'
    ? {...work,session:''} : {...work,collections:work.collections.filter(key => key !== group.id)});
  const goneNotes = [...notesFor('session', [group.id]), ...notesFor('work', removed.map(work => work.id))];
  write(groupForm,byId('group-error'),async () => {
    await commit(['works','groups','photos','notes','noteImages'],tx => {
      tx.objectStore('groups').delete(group.id);
      updated.forEach(work => tx.objectStore('works').put(work));
      removed.forEach(work => tx.objectStore('works').delete(work.id));
      gone.forEach(photo => tx.objectStore('photos').delete(photo.id));
      dropNotes(tx, goneNotes);
    });
    forgetNotes(goneNotes);
    groups = groups.filter(item => item.id !== group.id);
    updated.forEach(work => replace(works,work));
    works = works.filter(work => !removed.includes(work));
    forget(gone);
    groupDialog.close();
    navigate(group.type);
    status(withWorks ? `Deleted with ${count(removed.length,'artwork')}` : 'Deleted');
  });
}
// ---------- Notes: what you want to remember about an artwork, its artist or a visit ----------
// A note is Markdown text, as ChatGPT and other assistants copy their replies. Images linked in it are
// downloaded when you save, kept in noteImages, and the links become note-image:<id>, so the note can be
// reread offline. A note is about one thing: {about:'work'|'artist'|'session', ref}; artist notes are
// keyed by the artist's name, so they show with every artwork by that artist.
let notes = [], noteImages = new Map();
const noteDialog = byId('note-dialog');
const noteForm = byId('note-form');
const NOTE_IMAGE = 'note-image:';
const MAX_IMAGE_BYTES = 15 * 1024 * 1024;
// ![alt](address "title"); an address may hold balanced parentheses, as Wikipedia's do.
// Every repeat is bounded, so text that almost matches (thousands of "![" or "[") stays quick to scan.
const MD_TARGET = String.raw`\(\s*<?((?:[^()\s<>]|\([^()\s]{0,500}\)){1,2048})>?(?:\s+"[^"\n]{0,500}")?\s*\)`;
const imagePattern = () => new RegExp(String.raw`!\[([^\]\n]{0,500})\]` + MD_TARGET, 'g');
const artistKey = name => textKey(name).trim().replace(/\s+/g, ' ');
const byNewest = (a, b) => b.added - a.added;
const notesFor = (about, refs) => notes.filter(note => note.about === about && refs.includes(note.ref));
const workNotes = work => notesFor('work', [work.id]).sort(byNewest);
// A note about the artwork itself; notes about its artist show with all their artworks, so they do not count.
const hasNote = work => notes.some(note => note.about === 'work' && note.ref === work.id);
const artistNotes = work => work.artist && !work.artistUnknown ? notesFor('artist', [artistKey(work.artist)]).sort(byNewest) : [];
const imageLinks = text => [...String(text).matchAll(imagePattern())].map(match => match[2]);
const remoteImages = text => [...new Set(imageLinks(text).filter(address => /^https:\/\//i.test(address)))];
const savedImageIds = text => imageLinks(text).filter(address => address.startsWith(NOTE_IMAGE)).map(address => address.slice(NOTE_IMAGE.length));
const imagesOf = note => [...noteImages.values()].filter(image => image.note === note.id);
// Notes about removed artworks or visits go with them; notes about an artist stay.
function dropNotes(tx, list) {
  for (const note of list) {
    tx.objectStore('notes').delete(note.id);
    imagesOf(note).forEach(image => tx.objectStore('noteImages').delete(image.id));
  }
}
function forgetNotes(list) {
  const keys = new Set(list.map(note => note.id));
  notes = notes.filter(note => !keys.has(note.id));
  for (const [key, image] of noteImages) {
    if (!keys.has(image.note)) continue;
    noteImages.delete(key);
    releasePhoto(image.blob);
  }
}
// ---- Markdown, the subset assistants use: headings, paragraphs, lists, quotes, code, rules,
// bold, italics, links and images. Everything is escaped first; links open outside the app.
function inlineMarkdown(text, refs) {
  const tokens = [];
  const keep = html => `\u0000${tokens.push(html) - 1}\u0000`;
  const safeLink = (address, label) => /^https?:\/\//i.test(address)
    ? `<a href="${escapeHtml(address)}" target="_blank" rel="noopener noreferrer">${label}</a>` : label;
  const pattern = new RegExp([
    String.raw`(\x60{1,20})([\s\S]{1,2000}?)\1`,
    String.raw`!\[([^\]\n]{0,500})\]` + MD_TARGET,
    String.raw`\[([^\]\n]{1,500})\]` + MD_TARGET,
    String.raw`\[([^\]\n]{1,500})\]\[([^\]\n]{0,500})\]`,
    String.raw`(https?:\/\/[^\s<>()]{1,2048}(?:\([^\s<>()]{0,500}\)[^\s<>()]{0,500}){0,10}[^\s<>().,;:!?"'”’])`
  ].join('|'), 'g');
  const marked = text.replace(pattern, (match, ticks, code, alt, image, label, address, refLabel, ref, bare) => {
    if (ticks) return keep(`<code>${escapeHtml(code.trim())}</code>`);
    if (image !== undefined) return keep(noteImageHtml(image, alt));
    if (address !== undefined) return keep(safeLink(address, escapeHtml(label)));
    if (refLabel !== undefined) {
      const target = refs.get((ref || refLabel).toLowerCase());
      return target ? keep(safeLink(target, escapeHtml(refLabel))) : match;
    }
    return keep(safeLink(bare, escapeHtml(bare)));
  });
  return escapeHtml(marked)
    .replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, '<strong>$1</strong>')
    .replace(/__(?=\S)([\s\S]*?\S)__/g, '<strong>$1</strong>')
    .replace(/(?<![\p{L}\d*])\*(?=[^\s*])([\s\S]*?[^\s*])\*(?![\p{L}\d*])/gu, '<em>$1</em>')
    .replace(/(?<![\p{L}\d_])_(?=[^\s_])([\s\S]*?[^\s_])_(?![\p{L}\d_])/gu, '<em>$1</em>')
    .replace(/\u0000(\d+)\u0000/g, (match, index) => tokens[Number(index)]);
}
function noteImageHtml(address, alt) {
  const label = escapeHtml(alt.trim() || 'Image');
  if (!address.startsWith(NOTE_IMAGE)) {
    return /^https:\/\//i.test(address) ? `<span class="note-missing">🖼 ${label} · not saved yet</span>` : '';
  }
  const key = address.slice(NOTE_IMAGE.length);
  const image = noteImages.get(key);
  return image ? `<button type="button" class="note-photo" data-note-photo="${escapeHtml(key)}" aria-label="Enlarge image: ${label}">
    <img src="${photoUrl(image.blob)}" alt="${label}" loading="lazy"></button>` : `<span class="note-missing">🖼 ${label} · missing</span>`;
}
const LONG_LINE = 4000;
function renderMarkdown(text) {
  const refs = new Map(), lines = [];
  for (const line of String(text).replace(/\r\n?/g, '\n').split('\n')) {
    const definition = line.length <= LONG_LINE && line.match(/^\s{0,3}\[([^\]]+)\]:\s*<?(\S+?)>?(?:\s+["'(].*["')])?\s*$/);
    if (definition) refs.set(definition[1].toLowerCase(), definition[2]);
    else lines.push(line);
  }
  let html = '', paragraph = [], list = null;
  // A very long line is shown as plain text: formatting it could take seconds.
  const inline = line => line.length > LONG_LINE ? escapeHtml(line) : inlineMarkdown(line, refs);
  const endParagraph = () => {
    if (paragraph.length) html += `<p>${paragraph.map(inline).join('<br>')}</p>`;
    paragraph = [];
  };
  const endList = () => {
    if (list) html += `<${list.type}${list.start > 1 ? ` start="${list.start}"` : ''}>${list.items.map(item => `<li>${inline(item)}</li>`).join('')}</${list.type}>`;
    list = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(\x60{3,}|~{3,})/.test(line)) {
      endParagraph();
      endList();
      const fence = line.trim().slice(0, 3), code = [];
      while (++i < lines.length && !lines[i].trim().startsWith(fence)) code.push(lines[i]);
      html += `<pre>${escapeHtml(code.join('\n'))}</pre>`;
      continue;
    }
    // Blank lines end a paragraph; assistants also put them between list items.
    if (!line.trim()) {
      endParagraph();
      continue;
    }
    if (/^\s{0,3}([-*_])(\s*\1){2,}\s*$/.test(line)) {
      endParagraph();
      endList();
      html += '<hr>';
      continue;
    }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/);
    if (heading) {
      endParagraph();
      endList();
      const level = Math.min(heading[1].length + 2, 6);
      // "## Title ##": closing hashes are not part of the title.
      const title = heading[2].trimEnd().replace(/(^|\s)#+$/, '').trimEnd();
      html += `<h${level}>${inline(title)}</h${level}>`;
      continue;
    }
    const bullet = line.match(/^\s*[-*+•]\s+(.*)$/), number = line.match(/^\s*(\d{1,9})[.)]\s+(.*)$/);
    if (bullet || number) {
      endParagraph();
      const type = bullet ? 'ul' : 'ol';
      if (list?.type !== type) {
        endList();
        list = {type,start:number ? Number(number[1]) : 1,items:[]};
      }
      list.items.push(bullet ? bullet[1] : number[2]);
      continue;
    }
    if (list && !paragraph.length && /^\s{2,}\S/.test(line)) {
      list.items[list.items.length - 1] += ` ${line.trim()}`;
      continue;
    }
    endList();
    const quote = line.match(/^\s*>\s?(.*)$/);
    if (quote) {
      endParagraph();
      html += `<blockquote>${inline(quote[1])}</blockquote>`;
      continue;
    }
    paragraph.push(line.trim());
  }
  endParagraph();
  endList();
  return html;
}
// The first line of a note, without Markdown, as its title.
function noteTitle(note) {
  const line = (note.text.replace(imagePattern(), ' ').split('\n').map(text => text.trim()).find(Boolean) || 'Note').slice(0, 1000);
  const plain = line.replace(/^#+\s*|^[-*+>]\s+/, '').replace(/\[([^\]]{1,500})\]\([^)]{0,2048}\)/g, '$1').replace(/[*_`]/g, '').trim();
  return plain.length > 90 ? `${plain.slice(0, 88).trim()}…` : plain || 'Note';
}
// ---- Showing notes: folded cards in the artwork view and on a visit's page.
const openNotes = new Set(), noteProgress = new Map();
// Folded, a note shows its first line as plain text; open, the whole text shows below the date line,
// with bold only where the note's own Markdown asks for it. Open, a pen beside the fold arrow edits it
// without scrolling down to the Edit button at the end.
function noteCard(note, about = '') {
  const saved = savedImageIds(note.text).length, waiting = remoteImages(note.text).length;
  const busy = noteProgress.get(note.id);
  const details = [about, shortDate(note.added), saved && count(saved,'image'),
    busy ? `saving images ${busy.done} of ${busy.total}…` : waiting && `${count(waiting,'image')} not saved yet`];
  return `<details class="note" data-note="${escapeHtml(note.id)}" ${openNotes.has(note.id) ? 'open' : ''}>
    <summary><span class="note-title">${escapeHtml(noteTitle(note))}</span><span class="subtle">${details.filter(Boolean).map(escapeHtml).join(' · ')}</span></summary>
    <button type="button" class="note-pen" data-note-edit="${escapeHtml(note.id)}" aria-label="Edit note" title="Edit note">${icon('edit')}</button>
    ${note.text.trim() ? `<div class="note-body">${renderMarkdown(note.text)}</div>` : ''}
    <div class="row"><button type="button" data-note-fold="1">Fold ▴</button>
      ${waiting && !busy ? `<button type="button" data-note-fetch="${escapeHtml(note.id)}">Download images</button>` : ''}
      <button type="button" data-note-edit="${escapeHtml(note.id)}">Edit</button></div></details>`;
}
// The artwork view's note button: "Note" until notes show under it, then "Add note", since each tap starts another.
const noteButton = work => `<button type="button" data-note-add="1" aria-label="Add a note" title="Add a note">${icon('note')}${
  workNotes(work).length || artistNotes(work).length ? 'Add note' : 'Note'}</button>`;
function notesSection({work, visit}) {
  const own = work ? workNotes(work) : notesFor('session', [visit.id]).sort(byNewest);
  const artist = work ? artistNotes(work) : [];
  const target = work ? `data-notes-work="${escapeHtml(work.id)}"` : `data-notes-visit="${escapeHtml(visit.id)}"`;
  if (!own.length && !artist.length) return `<section class="notes" ${visit ? 'id="visit-notes"' : ''} ${target} hidden></section>`;
  // An artwork's Note button sits with Share and Search, so here Add note is only on a visit.
  return `<section ${visit ? 'id="visit-notes"' : ''} class="notes" ${target}><div class="notes-head"><h3>Notes</h3>
    ${visit ? `<button type="button" data-note-add="1">${icon('note')}Add note</button>` : ''}</div>
    ${own.map(note => noteCard(note)).join('')}${artist.map(note => noteCard(note, `About ${artistOf(work)}`)).join('')}</section>`;
}
// Redraws the notes wherever they show, keeping the rest of the screen as it is.
function refreshNotes() {
  for (const section of document.querySelectorAll('[data-notes-work],[data-notes-visit]')) {
    const work = works.find(item => item.id === section.dataset.notesWork);
    const visit = groups.find(item => item.id === section.dataset.notesVisit);
    if (work || visit) section.outerHTML = notesSection(work ? {work} : {visit});
  }
  const viewButton = byId('view-body').querySelector('.view-actions [data-note-add]');
  if (viewButton && viewing) viewButton.outerHTML = noteButton(viewing);
  // Cards whose artwork gained its first note or lost its last show the note mark, or stop showing it.
  for (const button of document.querySelectorAll('#work-grid .card > [data-art]')) {
    const work = works.find(item => item.id === button.dataset.art);
    if (work && hasNote(work) !== !!button.querySelector('.card-note')) button.parentElement.outerHTML = workCard(work);
  }
  refreshJumps();
}
// The jumps beside a visit's artwork count lead down to its photos to sort and its notes.
document.addEventListener('click', event => {
  const target = byId(event.target.closest('[data-jump]')?.dataset.jump || '');
  if (!target) return;
  if (target.id === 'intake') {
    target.open = true;
    intakeOpen = true;
  }
  // Straight there: a smooth scroll past hundreds of photos takes a while and shows nothing useful.
  target.scrollIntoView({behavior:'instant',block:'start'});
});
document.addEventListener('toggle', event => {
  const key = event.target.dataset?.note;
  if (!key) return;
  if (event.target.open) openNotes.add(key);
  else openNotes.delete(key);
}, true);
// Where notes were opened from: the artwork in the view, or the visit on screen.
function noteContext(element) {
  if (element.closest('#view-body')) return {work:viewing};
  return {visit:groups.find(group => group.id === scope && group.type === 'session')};
}
document.addEventListener('click', event => {
  const button = event.target.closest('[data-note-add],[data-note-edit],[data-note-fetch],[data-note-photo],[data-note-fold]');
  if (!button) return;
  const {noteAdd, noteEdit, noteFetch, notePhoto, noteFold} = button.dataset;
  // Fold from the end of a long note, and land back on its title rather than somewhere further down.
  if (noteFold) {
    const card = button.closest('details.note');
    card.open = false;
    card.scrollIntoView({block:'nearest'});
  }
  if (noteAdd) openNote(null, noteContext(button));
  if (noteEdit) openNote(notes.find(note => note.id === noteEdit), noteContext(button));
  if (noteFetch) fetchNoteImages(noteFetch);
  if (notePhoto) {
    const note = notes.find(item => item.id === button.closest('[data-note]')?.dataset.note);
    const list = note ? savedImageIds(note.text).map(key => noteImages.get(key)).filter(Boolean) : [];
    const index = list.findIndex(image => image.id === notePhoto);
    if (index >= 0) showPhoto(list, index, note ? noteTitle(note) : 'Note image');
  }
});
// ---- The note form.
let noteDraft = null;
function openNote(existing, {work, visit} = {}) {
  if (!existing && !work && !visit) return;
  noteDraft = existing ? {...existing,fresh:new Map()} : {id:id(),added:Date.now(),fresh:new Map()};
  const choices = [];
  if (work) {
    choices.push({about:'work',ref:work.id,label:`This artwork, “${work.title || 'Untitled'}”`});
    if (work.artist && !work.artistUnknown) choices.push({about:'artist',ref:artistKey(work.artist),artist:work.artist,label:`The artist, ${work.artist}`});
    const session = sessionOf(work);
    if (session) choices.push({about:'session',ref:session.id,label:`The visit, ${session.name}`});
  } else if (visit) {
    choices.push({about:'session',ref:visit.id,label:`The visit, ${visit.name}`});
  }
  const current = existing && choices.findIndex(choice => choice.about === existing.about && choice.ref === existing.ref);
  // Editing from somewhere the note is not about (an artist note seen in another place) keeps it where it is.
  noteDraft.choices = existing && current < 0 ? [] : choices;
  byId('note-about').hidden = noteDraft.choices.length < 2;
  byId('note-about-options').innerHTML = noteDraft.choices.map((choice, index) => `<label class="check">
    <input type="radio" name="about" value="${index}" ${index === (existing ? current : 0) ? 'checked' : ''}> ${escapeHtml(choice.label)}</label>`).join('');
  field(noteForm,'text').value = existing?.text || '';
  byId('note-heading').textContent = existing ? 'Edit note' : 'New note';
  byId('delete-note').hidden = !existing;
  byId('note-status').textContent = '';
  error(byId('note-error'));
  noteDialog.showModal();
}
// A reply copied from ChatGPT starts with how long it took ("Worked for 16s", "Thought for 1m 5s"):
// not part of the note, so those first lines go.
const TOOK = String.raw`(?:\d+\s*(?:h|hrs?|hours?|m|mins?|minutes?|s|secs?|seconds?)\s*){1,3}|a\s+(?:few\s+|couple\s+of\s+)?(?:seconds?|minutes?)`;
const WORKED_FOR = new RegExp(String.raw`^\s*(?:Worked|Thought|Reasoned|Analy[sz]ed|Researched)\s+for\s+(?:${TOOK})\s*$`, 'i');
function withoutWorkedFor(text) {
  const lines = text.split('\n');
  let start = 0, found = false;
  // Only the first few lines, and each looked at only if short.
  for (; start < Math.min(lines.length, 6); start++) {
    const line = lines[start];
    if (line.length <= 60 && WORKED_FOR.test(line)) found = true;
    else if (line.trim()) break;
  }
  return found ? lines.slice(start).join('\n') : text;
}
function insertNoteText(text) {
  const area = field(noteForm,'text');
  const start = area.selectionStart ?? area.value.length, end = area.selectionEnd ?? start;
  area.setRangeText(text, start, end, 'end');
  area.dispatchEvent(new Event('input', {bubbles:true}));
}
// Paste: the Android app reads the clipboard itself; a browser asks for permission.
byId('note-paste').onclick = async () => {
  let text = '';
  try {
    text = globalThis.ArtseenNative?.clipboardText ? globalThis.ArtseenNative.clipboardText() : await navigator.clipboard.readText();
  } catch {}
  if (!text?.trim()) {
    byId('note-status').textContent = 'Nothing to paste. Copy the reply first, or long-press the box and choose Paste.';
    return;
  }
  insertNoteText(withoutWorkedFor(text));
  byId('note-status').textContent = '';
};
// Pasting from the long-press menu or the keyboard: the same clean-up as the Paste button.
field(noteForm,'text').addEventListener('paste', event => {
  const text = event.clipboardData?.getData('text/plain') || '';
  const cleaned = withoutWorkedFor(text);
  if (cleaned === text) return;
  event.preventDefault();
  insertNoteText(cleaned);
});
// ---- Line breaks in the description and note boxes. In a text box a line ended with Enter looks
// the same as one the box wrapped, so each hard break shows as a faint ↵. Text pasted from an email,
// a PDF or a web page keeps that source's line ends; the breaks that look like such wrapping, or
// that fall in the middle of a sentence, show in blue, and Join lines takes them out so the text
// wraps to the screen. Selected lines are joined instead, where the app suggests none or not the
// right ones. Nothing is joined without that tap, and Undo puts the breaks back.
const WRAP_MIN = 45, WRAP_MAX = 160, QUICK_MARKS = 20000, MARKS_UP_TO = 100000;
// Lines that start something of their own: list items, headings, quotes, tables, code fences.
const OWN_LINE = /^\s*(?:[-*+•]\s|\d{1,9}[.)]\s|#{1,6}\s|>|\||\x60{3}|~{3})/;
// The positions of the line breaks that look like wrapping, or stray. Text wrapped to a width breaks a line
// only where the next word would not have fitted after it; the width is taken from the longest line.
// A break after a full sentence needs that strictly; otherwise a little slack covers PDFs, whose
// lines are as wide as their letters.
function wrappedBreaks(text) {
  const lines = text.split('\n'), starts = [], code = [];
  let at = 0, fence = false;
  for (const line of lines) {
    starts.push(at);
    at += line.length + 1;
    const edge = /^\s*(\x60{3}|~{3})/.test(line);
    code.push(fence || edge);
    if (edge) fence = !fence;
  }
  const width = Math.max(0, ...lines.map(line => line.trim().length).filter((length, index) => !code[index] && length <= WRAP_MAX));
  const breaks = [];
  for (let i = 1; i < lines.length; i++) {
    const before = lines[i - 1].trim(), line = lines[i].trim();
    if (!before || !line || code[i - 1] || code[i] || before.length > WRAP_MAX || line.length > WRAP_MAX) continue;
    // Headings and table rows end where they end; so does a line ended the Markdown way, with two
    // spaces or a backslash, and an indented line carries on a list item on purpose.
    if (OWN_LINE.test(lines[i]) || /^\s{2}/.test(lines[i]) || /^\s{0,3}#{1,6}\s|^\s*\|/.test(lines[i - 1]) || / {2}$|\\$/.test(lines[i - 1])) continue;
    // A break in the middle of a sentence: the line goes on in lower case after one that does not end
    // a sentence, whatever the widths (a stray break in a paragraph). The line before needs four words,
    // so label lines like "120 x 100 cm" or "Oil on canvas" over "private collection" stay.
    const ended = /[.!?:;]["'”’)\]]?$/.test(before);
    if (!ended && /^\p{Ll}/u.test(line) && (before.match(/\p{L}{2,}/gu) || []).length >= 4) {
      breaks.push({at:starts[i] - 1,sentence:false});
      continue;
    }
    if (width < WRAP_MIN) continue;
    const need = before.length + 1 + line.split(/\s/)[0].length;
    const sentence = ended && /^[\p{Lu}\d"“'‘(]/u.test(line);
    if (before.length >= 0.6 * width && need > (sentence ? width : 0.92 * width)) breaks.push({at:starts[i] - 1,sentence});
  }
  // Wrapping ends a line at the end of a sentence only now and then; when most of these breaks
  // come after a full sentence, the text was written a sentence to a line, and those breaks stay.
  const sentences = breaks.filter(item => item.sentence).length;
  return breaks.filter(item => !item.sentence || sentences <= breaks.length / 2).map(item => item.at);
}
// The text with those breaks taken out: a space between the lines, or nothing after a word split with a hyphen.
function joinBreaks(text, breaks) {
  let joined = text;
  for (const at of [...breaks].sort((a, b) => b - a)) {
    const before = joined.slice(0, at).trimEnd(), after = joined.slice(at + 1).trimStart();
    joined = /\p{L}-$/u.test(before) && /^\p{Ll}/u.test(after) ? before.slice(0, -1) + after : `${before} ${after}`;
  }
  return joined;
}
// The line breaks inside a selection, between two lines that both have text: the breaks you pick
// yourself, where the app suggests none or not the ones you want. A blank line between paragraphs
// stays, and so does a break at either end of the selection (selecting whole lines takes in the break
// after the last one).
function selectedBreaks(text, start, end) {
  const breaks = [];
  for (let at = text.indexOf('\n', start); at >= 0 && at < end; at = text.indexOf('\n', at + 1)) {
    const lineStart = text.lastIndexOf('\n', at - 1) + 1, next = text.indexOf('\n', at + 1), lineEnd = next < 0 ? text.length : next;
    if (/\S/.test(text.slice(Math.max(start, lineStart), at)) && /\S/.test(text.slice(at + 1, Math.min(end, lineEnd)))) breaks.push(at);
  }
  return breaks;
}
function watchLineBreaks(area) {
  const box = area.closest('.text-box'), marks = box.querySelector('.text-marks');
  const row = area.closest('label').nextElementSibling, button = row.querySelector('[data-join-lines]'), status = row.querySelector('.subtle');
  // breaks: the ones Join lines takes out now, the selected ones if any, else the suggested (blue) ones.
  let breaks = [], picked = false, undo = null, frame = 0, selection = null;
  const show = () => {
    frame = 0;
    const text = area.value, long = text.length > MARKS_UP_TO;
    const chosen = selection && selection[0] < selection[1] ? selectedBreaks(text, ...selection) : [];
    picked = chosen.length > 0;
    breaks = picked ? chosen : long ? [] : wrappedBreaks(text);
    if (long) marks.textContent = '';
    else {
      // A break beside an empty line needs no mark: the empty line shows it.
      const joining = new Set(breaks), lines = text.split('\n'), blank = index => index < lines.length && !lines[index].trim();
      let html = '', from = 0, index = 0;
      for (let at = text.indexOf('\n'); at >= 0; at = text.indexOf('\n', at + 1), index++) {
        const kind = joining.has(at) ? ' class="join"' : blank(index) || blank(index + 1) ? ' class="blank"' : '';
        html += `${escapeHtml(text.slice(from, at))}<i${kind}></i>\n`;
        from = at + 1;
      }
      // A zero-width space keeps a last empty line as tall as the box's.
      marks.innerHTML = `${html}${escapeHtml(text.slice(from))}\u200b`;
    }
    follow();
    // While you write in the box, a line break with text on both sides gets a hint how to join it.
    const hint = !undo && !breaks.length && document.activeElement === area && /\S[^\S\n]*\n[^\S\n]*\S/.test(text);
    const offer = picked || (!undo && breaks.length);
    row.hidden = !offer && !undo && !hint;
    button.hidden = !offer && !undo;
    button.textContent = picked ? 'Join selected lines' : undo ? 'Undo' : 'Join lines';
    status.textContent = picked ? `${count(breaks.length,'line break')} selected`
      : undo ? `${count(undo.joined,'line break')} taken out.`
      : breaks.length ? `${breaks.length} blue ↵ ${breaks.length === 1 ? 'looks like a stray line break' : 'look like stray line breaks'}; or select lines to join`
      : hint ? 'To join lines, select them' : '';
  };
  // The marks scroll with the text, and leave room for the box's scroll bar where it takes any.
  const follow = () => {
    const bar = area.offsetWidth - area.clientWidth - 2;
    marks.style.paddingRight = bar > 0 ? `calc(.75rem + ${bar}px)` : '';
    marks.scrollTop = area.scrollTop;
  };
  // A long text is looked through again only once typing pauses.
  const later = () => {
    if (area.value.length <= QUICK_MARKS) frame ||= requestAnimationFrame(show);
    else {
      clearTimeout(frame);
      frame = setTimeout(show, 400);
    }
  };
  // The forms fill the box by setting its value, which fires no event.
  const value = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  Object.defineProperty(area, 'value', {configurable:true, get() { return value.get.call(this); },
    set(text) { value.set.call(this, text); undo = null; selection = null; later(); }});
  area.addEventListener('input', () => { undo = null; later(); });
  area.addEventListener('scroll', follow);
  area.form.addEventListener('reset', () => setTimeout(() => { undo = null; selection = null; later(); }));
  new ResizeObserver(follow).observe(area);
  // What is selected in the box (kept while the button is pressed), and whether you are writing in it.
  document.addEventListener('selectionchange', () => {
    if (document.activeElement !== area) return;
    const now = [area.selectionStart, area.selectionEnd];
    if (selection?.[0] === now[0] && selection?.[1] === now[1]) return;
    selection = now;
    later();
  });
  area.addEventListener('focus', later);
  area.addEventListener('blur', event => {
    if (event.relatedTarget === button) return;
    selection = null;
    later();
  });
  // Pressing the button leaves the box focused, so the selection and the keyboard stay.
  button.addEventListener('mousedown', event => { if (document.activeElement === area) event.preventDefault(); });
  button.addEventListener('click', () => {
    if (frame) show();
    if (picked || (!undo && breaks.length)) {
      const text = area.value, joined = breaks.length, chosen = picked && selection;
      const result = joinBreaks(text, breaks);
      area.value = result;
      undo = {text,joined};
      // The joined lines stay selected.
      if (chosen) area.setSelectionRange(chosen[0], Math.max(chosen[0], chosen[1] - (text.length - result.length)));
    } else if (undo) {
      area.value = undo.text;
    } else return;
    show();
  });
  later();
}
watchLineBreaks(field(artForm,'description'));
watchLineBreaks(field(noteForm,'text'));
byId('note-images').onclick = () => byId('note-files').click();
byId('note-files').onchange = async event => {
  const files = [...event.target.files];
  event.target.value = '';
  const added = [];
  for (const file of files) {
    const blob = new Blob([await file.arrayBuffer()], {type:file.type || 'image/jpeg'});
    const image = {id:id(),note:noteDraft.id,blob,added:Date.now()};
    noteDraft.fresh.set(image.id, image);
    added.push(`![](${NOTE_IMAGE}${image.id})`);
  }
  if (added.length) insertNoteText(`\n\n${added.join('\n\n')}\n\n`);
};
noteForm.addEventListener('submit', event => {
  event.preventDefault();
  // A new note loses the ChatGPT header however it got in (a keyboard's clipboard pastes without a paste event).
  const typed = field(noteForm,'text').value;
  const text = (notes.some(note => note.id === noteDraft.id) ? typed : withoutWorkedFor(typed)).trim();
  if (!text) {
    error(byId('note-error'),'Paste or write something first.');
    return;
  }
  if (text.length > MAX_NOTE_LENGTH) {
    error(byId('note-error'),`This note is too long to keep (${text.length.toLocaleString()} characters; at most ${MAX_NOTE_LENGTH.toLocaleString()}). Shorten it or split it into several notes.`);
    return;
  }
  const chosen = noteDraft.choices[Number(noteForm.querySelector('[name=about]:checked')?.value || 0)];
  const {fresh, choices, ...rest} = noteDraft;
  const item = {...rest,...(chosen && {about:chosen.about,ref:chosen.ref}),text,updated:Date.now()};
  if (item.about === 'artist') item.artist = chosen?.artist || item.artist;
  else delete item.artist;
  const used = new Set(savedImageIds(text));
  const added = [...fresh.values()].filter(image => used.has(image.id));
  const dropped = [...noteImages.values()].filter(image => image.note === item.id && !used.has(image.id));
  write(noteForm, byId('note-error'), async () => {
    await commit(['notes','noteImages'], tx => {
      tx.objectStore('notes').put(item);
      added.forEach(image => tx.objectStore('noteImages').put(image));
      dropped.forEach(image => tx.objectStore('noteImages').delete(image.id));
    });
    replace(notes, item);
    added.forEach(image => noteImages.set(image.id, image));
    dropped.forEach(image => {
      noteImages.delete(image.id);
      releasePhoto(image.blob);
    });
    openNotes.add(item.id);
    noteDialog.close();
    refreshNotes();
    if (remoteImages(text).length) fetchNoteImages(item.id);
    else status('Note saved');
  });
});
byId('delete-note').onclick = () => {
  const note = notes.find(item => item.id === noteDraft?.id);
  if (!note || !confirm(`Delete the note “${noteTitle(note)}”${imagesOf(note).length ? ` and its ${count(imagesOf(note).length,'image')}` : ''}?`)) return;
  write(noteForm, byId('note-error'), async () => {
    await commit(['notes','noteImages'], tx => dropNotes(tx, [note]));
    forgetNotes([note]);
    noteDialog.close();
    refreshNotes();
    status('Note deleted');
  });
};
// ---- Saving a note's images: the Android app downloads them (any https address, images only, up to
// 15 MB each) and hands them over at /shared/<name>. A browser can only fetch sites that allow it.
const downloads = new Map();
globalThis.artseenDownloaded = (key, name, type, failure) => {
  const job = downloads.get(key);
  downloads.delete(key);
  if (failure || !name) job?.reject(new Error(failure || 'Download failed'));
  else job?.resolve({name,type});
};
async function downloadImage(address) {
  const native = globalThis.ArtseenNative;
  if (native?.downloadImage) {
    const {name, type} = await new Promise((resolve, reject) => {
      const key = id();
      downloads.set(key, {resolve,reject});
      native.downloadImage(key, address);
    });
    try {
      const response = await fetch(`/shared/${encodeURIComponent(name)}`);
      if (!response.ok) throw new Error(`${response.status}`);
      return new Blob([await response.arrayBuffer()], {type});
    } finally {
      native.deleteShared?.(name);
    }
  }
  // Desktop browser only (for development): the page's Content-Security-Policy lets it connect to
  // nominatim alone, so this fails, and note images stay links there.
  const response = await fetch(address, {credentials:'omit',referrerPolicy:'no-referrer'});
  if (!response.ok) throw new Error(`${response.status}`);
  const blob = await response.blob();
  if (!blob.type.startsWith('image/') || blob.size > MAX_IMAGE_BYTES) throw new Error('Not an image');
  return blob;
}
async function fetchNoteImages(noteId) {
  const note = notes.find(item => item.id === noteId);
  const addresses = note ? remoteImages(note.text) : [];
  if (!addresses.length || noteProgress.has(noteId)) return;
  const busy = {done:0,total:addresses.length};
  noteProgress.set(noteId, busy);
  refreshNotes();
  const saved = new Map();
  try {
    const queue = [...addresses];
    // Three at a time: quick, without flooding a slow connection.
    await Promise.all([0, 1, 2].map(async () => {
      while (queue.length) {
        const address = queue.shift();
        try {
          saved.set(address, {id:id(),note:noteId,blob:await downloadImage(address),source:address,added:Date.now()});
        } catch (failure) {
          console.warn('Could not save a note image', address, failure);
        }
        busy.done++;
        refreshNotes();
      }
    }));
    // The note may have been edited meanwhile: only links still in it are replaced.
    const current = notes.find(item => item.id === noteId);
    if (!current) return;
    const used = new Map();
    const text = current.text.replace(imagePattern(), (match, alt, address) => {
      const image = saved.get(address);
      if (!image) return match;
      used.set(address, image);
      return `![${alt}](${NOTE_IMAGE}${image.id})`;
    });
    const item = {...current,text};
    if (used.size) {
      await commit(['notes','noteImages'], tx => {
        tx.objectStore('notes').put(item);
        used.forEach(image => tx.objectStore('noteImages').put(image));
      });
      replace(notes, item);
      used.forEach(image => noteImages.set(image.id, image));
    }
    const failed = addresses.length - saved.size;
    if (!saved.size) status('Could not download the note’s images. Check the connection, then tap Download images in the note.');
    else status(failed ? `Saved ${count(saved.size,'image')}; ${failed} could not be downloaded. Try Download images in the note later.`
      : `Note saved with its ${count(saved.size,'image')}`);
  } catch (failure) {
    console.error(failure);
    status('Could not save the note’s images. Try Download images in the note later.');
  } finally {
    noteProgress.delete(noteId);
    refreshNotes();
  }
}
// ---------- Backup: Export archive / Restore from backup ----------
// A backup is a plain ZIP: artseen.json (all details) and photos/<id>.jpg, readable without artseen.
const BACKUP_FORMAT = 'artseen-backup';
let lastBackup = 0, lastBackupFolder = '', lastChange = 0, backupSnoozed = 0;
const encoder = new TextEncoder();
const CRC_TABLE = Array.from({length:256}, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
// Stored (uncompressed) entries: photos are already compressed. ZIP64 records are added past 4 GB.
function zipWriter(sink) {
  const central = [];
  let offset = 0;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  // MAX32 marks a field whose value is in the ZIP64 record; LIMIT is where 32-bit fields run out.
  const MAX32 = 0xFFFFFFFF, LIMIT = MAX32;
  async function emit(bytes) {
    await sink.write(bytes);
    offset += bytes.length;
  }
  return {
    async add(name, bytes) {
      const nameBytes = encoder.encode(name), crc = crc32(bytes), start = offset;
      const head = new DataView(new ArrayBuffer(30));
      head.setUint32(0, 0x04034b50, true);
      head.setUint16(4, 20, true);
      head.setUint16(6, 0x0800, true);
      head.setUint16(10, time, true);
      head.setUint16(12, date, true);
      head.setUint32(14, crc, true);
      head.setUint32(18, bytes.length, true);
      head.setUint32(22, bytes.length, true);
      head.setUint16(26, nameBytes.length, true);
      await emit(new Uint8Array(head.buffer));
      await emit(nameBytes);
      await emit(bytes);
      central.push({nameBytes,crc,size:bytes.length,start});
    },
    async finish() {
      const cdStart = offset;
      for (const entry of central) {
        const far = entry.start >= LIMIT;
        const record = new DataView(new ArrayBuffer(46 + (far ? 12 : 0)));
        record.setUint32(0, 0x02014b50, true);
        record.setUint16(4, far ? 45 : 20, true);
        record.setUint16(6, far ? 45 : 20, true);
        record.setUint16(8, 0x0800, true);
        record.setUint16(12, time, true);
        record.setUint16(14, date, true);
        record.setUint32(16, entry.crc, true);
        record.setUint32(20, entry.size, true);
        record.setUint32(24, entry.size, true);
        record.setUint16(28, entry.nameBytes.length, true);
        record.setUint16(30, far ? 12 : 0, true);
        record.setUint32(42, far ? MAX32 : entry.start, true);
        if (far) {
          record.setUint16(46, 0x0001, true);
          record.setUint16(48, 8, true);
          record.setBigUint64(50, BigInt(entry.start), true);
        }
        const bytes = new Uint8Array(record.buffer);
        await emit(bytes.subarray(0, 46));
        await emit(entry.nameBytes);
        if (far) await emit(bytes.subarray(46));
      }
      const cdSize = offset - cdStart, count = central.length;
      const big = cdStart >= LIMIT || cdSize >= LIMIT || count >= 0xFFFF;
      if (big) {
        const zip64At = offset;
        const record = new DataView(new ArrayBuffer(56 + 20));
        record.setUint32(0, 0x06064b50, true);
        record.setBigUint64(4, 44n, true);
        record.setUint16(12, 45, true);
        record.setUint16(14, 45, true);
        record.setBigUint64(24, BigInt(count), true);
        record.setBigUint64(32, BigInt(count), true);
        record.setBigUint64(40, BigInt(cdSize), true);
        record.setBigUint64(48, BigInt(cdStart), true);
        record.setUint32(56, 0x07064b50, true);
        record.setBigUint64(64, BigInt(zip64At), true);
        record.setUint32(72, 1, true);
        await emit(new Uint8Array(record.buffer));
      }
      const end = new DataView(new ArrayBuffer(22));
      end.setUint32(0, 0x06054b50, true);
      end.setUint16(8, big ? 0xFFFF : count, true);
      end.setUint16(10, big ? 0xFFFF : count, true);
      end.setUint32(12, big ? MAX32 : cdSize, true);
      end.setUint32(16, big ? MAX32 : cdStart, true);
      await emit(new Uint8Array(end.buffer));
    }
  };
}
function toBase64(bytes) {
  let text = '';
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(text);
}
// On Android the file goes to where you chose to save it, in pieces; in a browser it downloads.
function nativeSink() {
  let parts = [], size = 0;
  const flush = () => {
    if (!size) return;
    const all = new Uint8Array(size);
    let at = 0;
    for (const part of parts) {
      all.set(part, at);
      at += part.length;
    }
    parts = [];
    size = 0;
    if (!globalThis.ArtseenNative.writeExport(toBase64(all))) throw new Error('Could not write the backup file');
  };
  return {
    async write(bytes) {
      parts.push(bytes);
      size += bytes.length;
      if (size >= 768 * 1024) flush();
    },
    async close() {
      flush();
      if (!globalThis.ArtseenNative.finishExport()) throw new Error('Could not finish the backup file');
    },
    abort() { globalThis.ArtseenNative.cancelExport(); }
  };
}
function downloadSink(name) {
  const parts = [];
  return {
    async write(bytes) { parts.push(bytes); },
    async close() {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob(parts, {type:'application/zip'}));
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    },
    abort() {}
  };
}
let exportReady = null;
globalThis.artseenExportReady = ready => {
  exportReady?.(ready);
  exportReady = null;
};
// Progress window with Cancel; the back gesture cancels too.
let cancelled = false;
const progressDialog = byId('progress-dialog');
// total 0: a moving bar, for work whose length is not known (such as opening a large file).
// cancellable false: a step that cannot be stopped halfway (saving), with Cancel greyed out.
function progress(text, done, total, cancellable = true) {
  byId('progress-text').textContent = text;
  byId('progress-cancel').disabled = !cancellable;
  const bar = byId('progress-bar');
  if (total > 0) {
    bar.max = total;
    bar.value = done;
  } else {
    bar.removeAttribute('value');
  }
  if (!progressDialog.open) {
    cancelled = false;
    progressDialog.showModal();
  }
}
function cancelProgress() {
  if (byId('progress-cancel').disabled) return;
  cancelled = true;
  // Still waiting for picked photos, or for shared ones being copied: nothing else will close the window.
  if (pickWait) {
    skipPicked = Date.now() + PICK_WAIT_MS;
    endPickWait();
  }
  if (receiving) {
    receiving = null;
    receiveCancelled = true;
    globalThis.ArtseenNative?.cancelShared?.();
    progressDialog.close();
    status('Cancelled: no photos added');
  }
}
byId('progress-cancel').onclick = cancelProgress;
progressDialog.addEventListener('close', () => { byId('progress-cancel').disabled = false; });
progressDialog.addEventListener('cancel', event => {
  event.preventDefault();
  cancelProgress();
});
const photoFile = photo => `photos/${photo.id}${{'image/png':'.png','image/webp':'.webp'}[photo.blob.type] || '.jpg'}`;
const exportMenu = byId('export-menu');
const formatBytes = bytes => bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1e3))} kB`
  : bytes < 1e7 ? `${(bytes / 1e6).toFixed(1)} MB` : bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`;
// Photos make up nearly all of a backup.
const backupSize = () => [...photos.values(), ...noteImages.values()].reduce((sum, photo) => sum + (photo.blob?.size || 0), 0) + 200 * 1024;
const noteImageFile = image => `notes/${image.id}${{'image/png':'.png','image/webp':'.webp','image/gif':'.gif','image/avif':'.avif'}[image.blob.type] || '.jpg'}`;
// On the phone, Export asks where the backup goes: shared with an app, or saved as a file.
function exportArchive() {
  if (reading || writing) return;
  if (!globalThis.ArtseenNative?.beginShareExport) {
    writeBackup('file');
    return;
  }
  const folder = backupFolderName();
  byId('export-folder').hidden = !folderSupported();
  byId('export-folder-title').textContent = folder ? `Back up to “${folder}”` : 'Back up to a folder…';
  byId('export-folder-note').textContent = folder ? 'Adds only new and changed photos; the folder stays when artseen is uninstalled'
    : 'Pick a folder once, such as Documents/artseen; later backups add only what changed';
  byId('export-folder-change').hidden = !folder;
  const size = backupSize();
  byId('export-size').textContent = `About ${formatBytes(size)}: ${count(works.length,'artwork')} and ${count(photos.size,'photo')}.`
    + (size > 25e6 ? ' Email and chat apps may refuse a file this large; Drive or a file is safer.' : '');
  exportMenu.showModal();
}
byId('export-options').onclick = event => {
  const how = event.target.closest('[data-export-to]')?.dataset.exportTo;
  if (!how) return;
  exportMenu.close();
  if (how === 'folder' || how === 'change-folder') backupToFolder(how === 'change-folder');
  else writeBackup(how);
};
// artseen.json: everything but the photos and note images, which are files beside it.
async function backupManifest(list, images) {
  const settings = (await read('settings')).filter(item => item.id !== 'initialized');
  return {format:BACKUP_FORMAT,version:1,exported:new Date().toISOString(),works,groups,settings,notes,
    photos:list.map(({blob, thumb, ...meta}) => ({...meta,file:photoFile({id:meta.id,blob}),type:blob.type || 'image/jpeg'})),
    noteImages:images.map(({blob, ...meta}) => ({...meta,file:noteImageFile({id:meta.id,blob}),type:blob.type || 'image/jpeg'}))};
}
const BACKUP_README = 'artseen backup. artseen.json holds artworks, visits, collections and notes '
  + '(note text is Markdown; note-image:<id> refers to notes/<id>.*); the photos folder holds every photo and the notes folder '
  + 'the images saved with notes. Restore it with "Restore from backup" in artseen.\n';
async function writeBackup(how) {
  if (reading || writing) return;
  const name = `artseen-backup-${localDate(Date.now())}.zip`;
  let sink;
  if (how === 'share') {
    const size = backupSize();
    const result = globalThis.ArtseenNative.beginShareExport(name, size);
    if (result !== 'ok') {
      status(result === 'space' ? `Not enough free space on the phone to prepare the backup (about ${formatBytes(size)}). Use Save as a file instead.`
        : 'Could not prepare the backup.');
      return;
    }
    sink = nativeSink();
  } else if (globalThis.ArtseenNative?.beginExport) {
    const ready = new Promise(resolve => {exportReady = resolve;});
    globalThis.ArtseenNative.beginExport(name);
    if (!await ready) return;
    sink = nativeSink();
  } else {
    sink = downloadSink(name);
  }
  writing = true;
  cancelled = false;
  const list = [...photos.values()], images = [...noteImages.values()];
  try {
    const zip = zipWriter(sink);
    await zip.add('artseen.json', encoder.encode(JSON.stringify(await backupManifest(list, images))));
    await zip.add('README.txt', encoder.encode(BACKUP_README));
    for (const [index, photo] of list.entries()) {
      if (cancelled) throw new Error('cancelled');
      progress(`Exporting photo ${index + 1} of ${list.length}…`, index, list.length);
      await zip.add(photoFile(photo), new Uint8Array(await photo.blob.arrayBuffer()));
    }
    for (const [index, image] of images.entries()) {
      if (cancelled) throw new Error('cancelled');
      progress(`Exporting note image ${index + 1} of ${images.length}…`, index, images.length);
      await zip.add(noteImageFile(image), new Uint8Array(await image.blob.arrayBuffer()));
    }
    progress('Finishing…', list.length, list.length);
    await zip.finish();
    await sink.close();
    await backedUp();
    status(how === 'share' ? 'Backup ready. Pick the app to send it to.'
      : `Exported ${count(works.length,'artwork')} and ${count(list.length,'photo')}`);
  } catch (failure) {
    sink.abort();
    console.error(failure);
    status(cancelled ? 'Export cancelled' : how === 'share' ? 'Export failed. Check the phone’s free space and try again.'
      : 'Export failed. Check free space where you saved it, and try again.');
  } finally {
    writing = false;
    progressDialog.close();
    updateStorageNote();
    if (view === 'archive' && !scope) render();
  }
}

// ---------- Back up to folder (on the phone) ----------
// A folder you pick once, say Documents/artseen, holds what a backup ZIP holds: artseen.json,
// README.txt, photos/ and notes/. A backup writes only photos and note images that are not there
// yet, whose file has another size, or that were edited since the last backup to the folder (the
// file is replaced: the folder keeps one file per photo, its current version); then artseen.json,
// last, so the folder always has a complete one. Files of photos deleted since stay
// (a restore reads only what artseen.json lists). The folder stays when artseen is uninstalled;
// copy it off the phone too (USB, Syncthing, a sync app for Drive).
const folderSupported = () => !!globalThis.ArtseenNative?.chooseFolder;
const FOLDER_CHUNK = 768 * 1024;
let folderReply = null;
globalThis.artseenFolderChosen = name => folderReply?.(name);
globalThis.artseenRestoreFolder = listing => folderReply?.(listing);
function askNative(start) {
  return new Promise(resolve => {
    folderReply = value => {
      folderReply = null;
      resolve(value);
    };
    start();
  });
}
// The backup folder's name ('' if none, or if artseen may no longer use it); kept for the reminder.
let knownFolder = '';
function backupFolderName() {
  if (!folderSupported()) return '';
  try { knownFolder = JSON.parse(globalThis.ArtseenNative.backupFolder() || 'null')?.name || ''; } catch { knownFolder = ''; }
  return knownFolder;
}
const chooseBackupFolder = () => askNative(() => globalThis.ArtseenNative.chooseFolder(true));
async function folderWrite(path, bytes) {
  const native = globalThis.ArtseenNative;
  if (!native.beginFolderFile(path)) throw new Error(`Could not write ${path}`);
  try {
    for (let at = 0; at < bytes.length; at += FOLDER_CHUNK) {
      if (!native.writeFolder(toBase64(bytes.subarray(at, at + FOLDER_CHUNK)))) throw new Error(`Could not write ${path}`);
    }
    if (!native.finishFolderFile()) throw new Error(`Could not finish ${path}`);
  } catch (failure) {
    native.cancelFolderFile();
    throw failure;
  }
}
async function backupToFolder(change = false) {
  if (reading || writing) return;
  let name = change ? '' : backupFolderName();
  if (!name) name = await chooseBackupFolder() || '';
  if (!name) return;
  writing = true;
  cancelled = false;
  try {
    progress(`Looking at the folder “${name}”…`, 0, 0);
    const listed = globalThis.ArtseenNative.folderList();
    if (!listed) throw new Error('unreachable');
    const files = JSON.parse(listed);
    const since = (await read('settings', 'folder-backup'))?.time || 0;
    const stale = (path, blob, edited = 0) => !(path in files) || (files[path] >= 0 && files[path] !== blob.size) || edited > since;
    const list = [...photos.values()], images = [...noteImages.values()];
    const due = [...list.filter(photo => stale(photoFile(photo), photo.blob, photo.edited)).map(photo => [photoFile(photo), photo.blob]),
      ...images.filter(image => stale(noteImageFile(image), image.blob)).map(image => [noteImageFile(image), image.blob])];
    for (const [index, [path, blob]] of due.entries()) {
      if (cancelled) throw new Error('cancelled');
      progress(`Backing up photo ${index + 1} of ${due.length}…`, index, due.length);
      await folderWrite(path, new Uint8Array(await blob.arrayBuffer()));
    }
    // An edited PNG or WebP is saved as JPEG: its file under the old name goes, so the folder keeps one per photo.
    const current = new Set(list.map(photoFile));
    for (const photo of list) for (const path of Object.keys(files)) {
      if (path.startsWith(`photos/${photo.id}.`) && !current.has(path)) globalThis.ArtseenNative.deleteFolderFile(path);
    }
    progress('Finishing…', due.length, due.length);
    if (!('README.txt' in files)) await folderWrite('README.txt', encoder.encode(BACKUP_README));
    await folderWrite('artseen-new.json', encoder.encode(JSON.stringify(await backupManifest(list, images))));
    if (!globalThis.ArtseenNative.replaceFolderFile('artseen-new.json', 'artseen.json')) throw new Error('Could not finish artseen.json');
    knownFolder = name;
    const time = await backedUp(name);
    await commit(['settings'], tx => tx.objectStore('settings').put({id:'folder-backup',time}), false);
    status(due.length ? `Backed up to “${name}”: ${count(due.length,'new or changed photo')}; the rest were there already.`
      : `Backed up to “${name}”: no new photos, details updated.`);
  } catch (failure) {
    console.error(failure);
    status(cancelled ? 'Backup stopped. Photos written so far stay in the folder; the next backup goes on from there.'
      : failure.message === 'unreachable' ? (knownFolder = '', 'The backup folder cannot be reached (moved, deleted, or permission taken away). Choose it again: Export archive → Change backup folder.')
      : 'Backup to the folder failed. Check free space and try again; photos written so far stay.');
  } finally {
    writing = false;
    progressDialog.close();
    updateStorageNote();
    if (view === 'archive' && !scope) render();
  }
}
// Restore from a folder: the folder's files, read through the app, as the entries of a ZIP would be.
async function restoreFromFolder() {
  if (reading || writing) return;
  const reply = await askNative(() => globalThis.ArtseenNative.chooseFolder(false));
  let listing;
  try { listing = reply && JSON.parse(reply); } catch { listing = null; }
  if (!isRecord(listing) || !isRecord(listing.files)) {
    if (reply !== null) status('That folder could not be read.');
    return;
  }
  const entries = new Map(Object.entries(listing.files).map(([path, size]) => [path, {path, size:Number(size)}]));
  return restoreArchive({folder:textOf(listing.name) || 'folder', entries});
}
async function folderBlob(entry, type) {
  if (entry.size > MAX_ENTRY_BYTES) throw new Error('Backup entry too large');
  const response = await fetch(`/folder/${entry.path.split('/').map(encodeURIComponent).join('/')}`);
  if (!response.ok || !response.body) throw new Error('Missing from the folder');
  const reader = response.body.getReader(), parts = [];
  for (let total = 0; ;) {
    const {done, value} = await reader.read();
    if (done) break;
    total += value.length;
    if (total > MAX_ENTRY_BYTES) {
      reader.cancel().catch(() => {});
      throw new Error('Backup entry too large');
    }
    parts.push(value);
  }
  return new Blob(parts, {type});
}
// After a backup is written: when, and to which folder (none for a ZIP).
async function backedUp(folder = '') {
  lastBackup = Date.now();
  lastBackupFolder = folder;
  await commit(['settings'], tx => tx.objectStore('settings').put({id:'last-backup',time:lastBackup,...(folder && {folder})}));
  return lastBackup;
}
// Reads the ZIP's table of contents (including ZIP64) without loading the whole file.
async function readZip(file) {
  const bytesAt = async (start, length) => new DataView(await file.slice(start, start + length).arrayBuffer());
  const tailLength = Math.min(file.size, 65557);
  const tail = await bytesAt(file.size - tailLength, tailLength);
  let end = -1;
  for (let i = tailLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('Not a ZIP file');
  let total = tail.getUint16(end + 10, true), cdSize = tail.getUint32(end + 12, true), cdStart = tail.getUint32(end + 16, true);
  if ((total === 0xFFFF || cdSize === 0xFFFFFFFF || cdStart === 0xFFFFFFFF) && end >= 20
      && tail.getUint32(end - 20, true) === 0x07064b50) {
    const record = await bytesAt(Number(tail.getBigUint64(end - 12, true)), 56);
    total = Number(record.getBigUint64(32, true));
    cdSize = Number(record.getBigUint64(40, true));
    cdStart = Number(record.getBigUint64(48, true));
  }
  const cd = await bytesAt(cdStart, cdSize);
  const decoder = new TextDecoder();
  const entries = new Map();
  for (let at = 0, n = 0; n < total && at + 46 <= cd.byteLength; n++) {
    if (cd.getUint32(at, true) !== 0x02014b50) break;
    const method = cd.getUint16(at + 10, true);
    let size = cd.getUint32(at + 20, true), plain = cd.getUint32(at + 24, true), start = cd.getUint32(at + 42, true);
    const nameLength = cd.getUint16(at + 28, true), extraLength = cd.getUint16(at + 30, true), commentLength = cd.getUint16(at + 32, true);
    const name = decoder.decode(new Uint8Array(cd.buffer, at + 46, nameLength));
    for (let x = at + 46 + nameLength; x + 4 <= at + 46 + nameLength + extraLength;) {
      const id = cd.getUint16(x, true), length = cd.getUint16(x + 2, true);
      if (id === 0x0001) {
        let y = x + 4;
        if (plain === 0xFFFFFFFF) { plain = Number(cd.getBigUint64(y, true)); y += 8; }
        if (size === 0xFFFFFFFF) { size = Number(cd.getBigUint64(y, true)); y += 8; }
        if (start === 0xFFFFFFFF) start = Number(cd.getBigUint64(y, true));
      }
      x += 4 + length;
    }
    entries.set(name, {method,size,start});
    at += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
const MAX_ENTRY_BYTES = 300 * 1024 * 1024;
async function entryBlob(file, entry, type = '') {
  if (file.folder) return folderBlob(entry, type);
  const head = new DataView(await file.slice(entry.start, entry.start + 30).arrayBuffer());
  const from = entry.start + 30 + head.getUint16(26, true) + head.getUint16(28, true);
  const raw = file.slice(from, from + entry.size, type);
  if (entry.method === 0) return raw;
  if (entry.method === 8 && globalThis.DecompressionStream) {
    // A few compressed bytes can expand without limit; stop well beyond any real photo.
    const reader = raw.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
    const parts = [];
    for (let total = 0; ;) {
      const {done, value} = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_ENTRY_BYTES) {
        reader.cancel().catch(() => {});
        throw new Error('Backup entry too large');
      }
      parts.push(value);
    }
    return new Blob(parts, {type});
  }
  throw new Error('Unsupported compression');
}
// ---------- Records are checked when they come from a backup and when the archive is loaded ----------
// A backup may have been edited or made by someone else: a record of the wrong shape must neither
// carry markup into the page nor stop the app from starting. Unknown fields are kept; the fields
// the app uses get the right type, and records that cannot be used are left out.
const ID_PATTERN = /^[\w-]{1,100}$/;
const IMAGE_TYPES = new Set(['image/jpeg','image/png','image/webp','image/gif','image/avif']);
const MAX_NOTE_LENGTH = 100000;
const isRecord = value => !!value && typeof value === 'object' && !Array.isArray(value);
const validId = value => typeof value === 'string' && ID_PATTERN.test(value);
const textOf = value => typeof value === 'string' ? value : '';
const idOrBlank = value => validId(value) ? value : '';
const idList = value => Array.isArray(value) ? [...new Set(value.filter(validId))] : [];
const timeOf = value => Number.isFinite(value) && Math.abs(value) < 8.64e15 ? value : undefined;
const inRange = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
// undefined (not known yet) and null (removed) keep their meaning; a place keeps only plain values.
function cleanPlace(place) {
  if (place === undefined || place === null) return place;
  if (!isRecord(place)) return null;
  const clean = Object.fromEntries(Object.entries(place).filter(([, value]) =>
    typeof value === 'string' || typeof value === 'boolean' || Number.isFinite(value)));
  if (!inRange(clean.lat, clean.lon)) {
    delete clean.lat;
    delete clean.lon;
  }
  return Object.keys(clean).length ? clean : null;
}
function withTimes(record, ...keys) {
  for (const key of keys) {
    const time = timeOf(record[key]);
    if (time === undefined) delete record[key];
    else record[key] = time;
  }
  return record;
}
function cleanWork(work) {
  if (!isRecord(work) || !validId(work.id)) return null;
  const clean = {...work,title:textOf(work.title),description:textOf(work.description),artist:textOf(work.artist),
    year:textOf(work.year).trim().slice(0, MAX_YEAR_LENGTH),
    artistUnknown:work.artistUnknown === true,sample:work.sample === true,liked:work.liked === true,
    session:idOrBlank(work.session),collections:idList(work.collections),photos:idList(work.photos),
    added:timeOf(work.added) ?? 0};
  if ('place' in work) clean.place = cleanPlace(work.place);
  return withTimes(clean, 'changed');
}
function cleanPhoto(photo) {
  if (!isRecord(photo) || !validId(photo.id) || !(photo.blob instanceof Blob)) return null;
  const clean = withTimes({...photo,kind:photo.kind === 'label' ? 'label' : 'art',work:idOrBlank(photo.work),
    session:idOrBlank(photo.session),cover:photo.cover === true,added:timeOf(photo.added) ?? 0}, 'taken', 'changed', 'edited');
  if (!inRange(clean.lat, clean.lon)) {
    delete clean.lat;
    delete clean.lon;
  }
  if ('batch' in clean && !validId(clean.batch)) delete clean.batch;
  if ('thumb' in clean && !(clean.thumb instanceof Blob)) delete clean.thumb;
  if ('source' in clean && !/^[0-9a-f]{64}$/.test(clean.source)) delete clean.source;
  return clean;
}
function cleanGroup(group) {
  if (!isRecord(group) || !validId(group.id) || !['session','collection'].includes(group.type)) return null;
  const clean = {...group,name:textOf(group.name) || (group.type === 'session' ? 'Gallery visit' : 'Collection'),
    venue:textOf(group.venue),date:/^\d{4}-\d{2}-\d{2}$/.test(group.date) ? group.date : ''};
  if ('place' in group) clean.place = cleanPlace(group.place);
  if ('cover' in clean && !validId(clean.cover)) delete clean.cover;
  return withTimes(clean, 'added', 'changed');
}
function cleanNote(note) {
  if (!isRecord(note) || !validId(note.id) || !['work','artist','session'].includes(note.about)
    || typeof note.ref !== 'string' || !note.ref) return null;
  const clean = withTimes({...note,text:textOf(note.text).slice(0, MAX_NOTE_LENGTH),added:timeOf(note.added) ?? 0}, 'updated');
  if ('artist' in clean) clean.artist = textOf(clean.artist);
  return clean;
}
function cleanNoteImage(image) {
  if (!isRecord(image) || !validId(image.id) || !validId(image.note) || !(image.blob instanceof Blob)) return null;
  return {...image,added:timeOf(image.added) ?? 0};
}
const cleanList = (list, clean) => (Array.isArray(list) ? list : []).map(clean).filter(Boolean);
// An image from the backup as a blob of its own, with an image type whatever the backup says.
async function copiedEntry(file, entry, type) {
  const safe = IMAGE_TYPES.has(type) ? type : 'image/jpeg';
  return new Blob([await (await entryBlob(file, entry, safe)).arrayBuffer()], {type:safe});
}
// What a restore writes. An item in both the backup and here (same id) is the same item when both
// say when it was made (`added`) and agree; the newer version stays (`changed`, for notes `updated`;
// a version without a time is the older one, so a backup from before times were kept behaves as it
// always did: its version replaces yours, unless you changed yours since). Made at different times,
// the ids clash, by chance or because the file was made that way: the backup's item is added beside
// yours under a new id, with everything in the backup that refers to it. Nothing in a backup changed
// after it was made: later times count as the backup's own time (or now, if that is later than now),
// so a file cannot make its version win over the changes you make after it.
function planRestore(manifest) {
  const made = Date.parse(manifest.exported);
  const now = Number.isFinite(made) ? Math.min(made, Date.now()) : Date.now();
  const local = {works:new Map(works.map(work => [work.id, work])), groups:new Map(groups.map(group => [group.id, group])),
    photos, notes:new Map(notes.map(note => [note.id, note])), noteImages};
  const lists = {works:manifest.works, groups:manifest.groups, photos:manifest.photos, notes:manifest.notes, noteImages:manifest.noteImages};
  const TIME = {works:'changed', groups:'changed', photos:'changed', notes:'updated'};
  for (const [type, key] of Object.entries(TIME)) lists[type].forEach(item => {
    if (timeOf(item[key]) > now) item[key] = now;
  });
  const renamed = Object.fromEntries(Object.keys(lists).map(type => [type, new Map()]));
  for (const [type, list] of Object.entries(lists)) for (const item of list) {
    const mine = typeof item.id === 'string' ? local[type].get(item.id) : undefined;
    const [ours, theirs] = [timeOf(mine?.added), timeOf(item.added)];
    if (mine && ours && theirs && ours !== theirs && !renamed[type].has(item.id)) renamed[type].set(item.id, id());
  }
  const to = (type, key) => renamed[type].get(key) ?? key;
  const ids = (type, list) => Array.isArray(list) ? list.map(key => to(type, key)) : list;
  const moved = {
    works: manifest.works.map(work => ({...work, id:to('works', work.id), session:to('groups', work.session),
      collections:ids('groups', work.collections), photos:ids('photos', work.photos)})),
    groups: manifest.groups.map(group => ({...group, id:to('groups', group.id), ...('cover' in group && {cover:to('photos', group.cover)})})),
    photos: manifest.photos.map(photo => ({...photo, id:to('photos', photo.id), work:to('works', photo.work), session:to('groups', photo.session)})),
    notes: manifest.notes.map(note => ({...note, id:to('notes', note.id),
      ref:note.about === 'work' ? to('works', note.ref) : note.about === 'session' ? to('groups', note.ref) : note.ref,
      text:renamed.noteImages.size ? note.text.replace(/note-image:([\w-]{1,100})/g, (match, key) => NOTE_IMAGE + to('noteImages', key)) : note.text})),
    noteImages: manifest.noteImages.map(image => ({...image, id:to('noteImages', image.id), note:to('notes', image.note)})),
  };
  // Yours stays when it is newer; a note image never changes, so one you have stays too.
  let kept = 0;
  const plan = {};
  for (const [type, list] of Object.entries(moved)) plan[type] = list.filter(item => {
    const mine = typeof item.id === 'string' ? local[type].get(item.id) : undefined;
    const stays = !!mine && (type === 'noteImages' || (timeOf(mine[TIME[type]]) ?? 0) > (timeOf(item[TIME[type]]) ?? 0));
    if (stays && type !== 'noteImages') kept++;
    return !stays;
  });
  // An artwork of yours that stays still gets the backup's photos you do not have (restoring never deletes).
  const arriving = new Set(plan.photos.filter(photo => !photos.has(photo.id)).map(photo => photo.id));
  for (const work of moved.works) {
    const mine = local.works.get(work.id);
    if (!mine || plan.works.some(item => item.id === work.id) || !Array.isArray(work.photos)) continue;
    const extra = work.photos.filter(key => arriving.has(key) && !mine.photos.includes(key));
    if (extra.length) plan.works.push({...mine, photos:[...mine.photos, ...extra]});
  }
  return {...plan, kept, clashes:Object.values(renamed).reduce((sum, map) => sum + map.size, 0)};
}
// Adds everything from a backup; nothing is deleted. Items in both: see planRestore.
async function restoreArchive(file) {
  if (reading || writing) return;
  let manifest, entries;
  // A large backup takes a while to open, and one on Drive is first downloaded whole by Android:
  // say so at once instead of showing nothing until it is read.
  progress(file.folder ? `Opening the folder “${file.folder}”…`
    : `Opening the backup${file.size ? ` (${formatBytes(file.size)})` : ''}… A file on Drive or another cloud is downloaded first, which can take a few minutes.`, 0, 0);
  try {
    entries = file.folder ? file.entries : await readZip(file);
    // A folder backup stopped while finishing may have only the new artseen.json.
    const index = entries.get('artseen.json') || (file.folder && entries.get('artseen-new.json'));
    if (!index) throw new Error('No artseen.json');
    manifest = JSON.parse(await (await entryBlob(file, index, 'application/json')).text());
    if (!isRecord(manifest) || manifest.format !== BACKUP_FORMAT) throw new Error('Not an artseen backup');
    // Photos and note images are checked once their data is read; the rest now.
    const files = list => (Array.isArray(list) ? list : []).filter(item => isRecord(item) && typeof item.file === 'string');
    manifest = {...manifest,works:cleanList(manifest.works, cleanWork),groups:cleanList(manifest.groups, cleanGroup),
      notes:cleanList(manifest.notes, cleanNote),photos:files(manifest.photos),noteImages:files(manifest.noteImages),
      settings:Array.isArray(manifest.settings) ? manifest.settings.filter(isRecord) : []};
  } catch (failure) {
    console.error(failure);
    progressDialog.close();
    if (!cancelled) status('This file is not an artseen backup.');
    return;
  }
  progressDialog.close();
  if (cancelled) return;
  const visits = manifest.groups.filter(group => group.type === 'session').length;
  const exported = Date.parse(manifest.exported);
  if (!confirm(`Restore the backup${Number.isFinite(exported) ? ` from ${shortDate(exported)}` : ''}? It has ${count(manifest.works.length,'artwork')}, `
    + `${count(visits,'visit')}, ${count(manifest.groups.length - visits,'collection')} and ${count(manifest.photos.length,'photo')}. `
    + 'Anything not in the backup stays; of items in both, the newer version stays.')) return;
  writing = true;
  cancelled = false;
  let missing = 0;
  try {
    const plan = planRestore(manifest);
    const list = plan.photos;
    for (let i = 0; i < list.length; i += 20) {
      if (cancelled) throw new Error('cancelled');
      progress(`Restoring photo ${Math.min(i + 20, list.length)} of ${list.length}…`, i, list.length);
      const batch = [];
      for (const {file:name, type, ...meta} of list.slice(i, i + 20)) {
        const entry = entries.get(name);
        if (!entry) { missing++; continue; }
        delete meta.thumb;
        // Only image types: the data is shown in <img>, and nowhere else.
        const blob = await copiedEntry(file, entry, type);
        const photo = cleanPhoto({...meta,blob});
        if (photo) batch.push(photo);
        else missing++;
      }
      await commit(['photos'], tx => batch.forEach(photo => tx.objectStore('photos').put(photo)), 'restore');
    }
    // Backups made before notes existed have none.
    const images = plan.noteImages;
    for (let i = 0; i < images.length; i += 20) {
      if (cancelled) throw new Error('cancelled');
      progress(`Restoring note image ${Math.min(i + 20, images.length)} of ${images.length}…`, i, images.length);
      const batch = [];
      for (const {file:name, type, ...meta} of images.slice(i, i + 20)) {
        const entry = entries.get(name);
        if (!entry) { missing++; continue; }
        const image = cleanNoteImage({...meta,blob:await copiedEntry(file, entry, type)});
        if (image) batch.push(image);
        else missing++;
      }
      await commit(['noteImages'], tx => batch.forEach(image => tx.objectStore('noteImages').put(image)), 'restore');
    }
    await commit(['works','groups','settings','notes'], tx => {
      plan.works.forEach(work => tx.objectStore('works').put(work));
      plan.groups.forEach(group => tx.objectStore('groups').put(group));
      plan.notes.forEach(note => tx.objectStore('notes').put(note));
      (manifest.settings || []).filter(item => item.id === 'dismissed-visits').forEach(item => {
        const keys = [...new Set([...dismissed, ...(Array.isArray(item.keys) ? item.keys.filter(key => typeof key === 'string') : [])])];
        tx.objectStore('settings').put({id:'dismissed-visits',keys});
      });
    }, 'restore');
    await loadArchive();
    navigate('archive');
    status(`Restored ${count(plan.works.length,'artwork')} and ${count(plan.photos.length - missing,'photo')}`
      + (plan.kept ? `; kept ${count(plan.kept,'newer item')} from this phone` : '')
      + (plan.clashes ? `; ${count(plan.clashes,'item')} with an id already in use added as new` : '')
      + (missing ? `; ${count(missing,'photo')} missing from the file` : ''));
  } catch (failure) {
    console.error(failure);
    await loadArchive();
    render();
    status(cancelled ? 'Restore stopped; what was restored so far is kept.' : 'Restore failed partway; what was restored so far is kept.');
  } finally {
    writing = false;
    progressDialog.close();
  }
}
function updateStorageNote() {
  byId('storage-note').textContent = `Stored only on this device. Last backup: ${lastBackup ? shortDate(lastBackup) : 'never'}`
    + (lastBackup && lastChange > lastBackup ? ' (changes since)' : '')
    + (lastBackup && lastBackupFolder ? `, to the folder “${lastBackupFolder}” on this phone; copy it off the phone too.` : '.');
}
// After a month without a backup (and with some artworks to lose), the archive reminds you.
// It appears only when something changed since the last backup: after a week, or after a day
// when many photos were added at once (say, a gallery visit). Later hides it for three days.
const DAY_MS = 24 * 3600 * 1000;
const SNOOZE_MS = 3 * DAY_MS;
function backupDue() {
  if (lastChange <= lastBackup || Date.now() < backupSnoozed) return null;
  const samples = new Set(works.filter(work => work.sample).map(work => work.id));
  const own = works.filter(work => !work.sample);
  const ownPhotos = [...photos.values()].filter(photo => !samples.has(photo.work));
  const newWorks = own.filter(work => work.added > lastBackup).length;
  const newPhotos = ownPhotos.filter(photo => photo.added > lastBackup).length;
  const age = Date.now() - lastBackup;
  const due = lastBackup ? age >= 7 * DAY_MS || (newPhotos >= 30 && age >= DAY_MS)
    : own.length >= 3 || ownPhotos.length >= 10;
  return due ? {newWorks,newPhotos,own:own.length,ownPhotos:ownPhotos.length} : null;
}
function backupReminder() {
  const due = backupDue();
  if (!due) return '';
  const fresh = [due.newWorks && count(due.newWorks,'new artwork'), due.newPhotos && count(due.newPhotos,'new photo')].filter(Boolean);
  const text = !lastBackup
    ? `Your archive has never been backed up: ${count(due.own,'artwork')} and ${count(due.ownPhotos,'photo')} are only on this phone.`
    : fresh.length ? `${fresh.join(' and ')} since your last backup on ${escapeHtml(shortDate(lastBackup))}.`
    : `You’ve made changes since your last backup on ${escapeHtml(shortDate(lastBackup))}.`;
  // With a backup folder, one tap backs up there; Export archive still offers the other ways.
  const button = knownFolder ? `<button class="primary" data-action="backup-now">${icon('folder')}Back up to “${escapeHtml(knownFolder)}”</button>
    <button data-action="export">Other ways…</button>` : '<button class="primary" data-action="export">Export archive</button>';
  return `<div class="suggestions"><div class="suggestion"><p>${text} Photos here may be the only copy.</p>
    ${button}<button data-action="later">Later</button></div></div>`;
}
// A new install, with only the examples and nothing of yours yet, offers to restore a backup first.
let restoreOfferDismissed = false;
const SAMPLE_GROUPS = ['sample-collection', 'sample-session'];
function restoreOffer() {
  const samples = new Set(works.filter(work => work.sample).map(work => work.id));
  if (restoreOfferDismissed || lastBackup || works.some(work => !work.sample)
    || groups.some(group => !SAMPLE_GROUPS.includes(group.id)) || [...photos.values()].some(photo => !samples.has(photo.work))) return '';
  return `<div class="suggestions"><div class="suggestion"><p>New phone, or reinstalled artseen? Restore your archive from a backup file or folder before adding anything.</p>
    <button class="primary" data-action="restore">Restore from backup</button><button data-action="no-restore">Not now</button></div></div>`;
}
byId('export').onclick = () => exportArchive();
// ---------- About artseen: version, the archive in numbers, privacy, links, licences ----------
const SITE = 'https://adfdb.github.io/artseen/', SOURCE = 'https://github.com/adfdb/artseen';
function appInfo() {
  try {
    const info = JSON.parse(globalThis.ArtseenNative?.appInfo?.() || '{}');
    return info && typeof info === 'object' ? info : {};
  } catch {
    return {};
  }
}
// The examples a new archive starts with are not counted as yours.
const isExample = item => !!item.sample || String(item.id).startsWith('sample-');
const infoText = value => typeof value === 'string' || typeof value === 'number' ? String(value) : '';
// The git commit the app was built from; "-dirty" when the build had uncommitted changes.
const infoCommit = info => /^[0-9a-f]{7,40}(-dirty)?$/.test(infoText(info.commit)) ? info.commit : '';
// What a problem report needs, as plain text to copy. Nothing about the archive's contents.
function aboutDetails(info) {
  const lines = [`artseen ${infoText(info.version) || '(browser)'}${info.code ? ` (${infoText(info.code)})` : ''}`
    + (infoCommit(info) ? `, commit ${infoCommit(info)}` : '')];
  if (info.android) lines.push(`Android ${infoText(info.android)} (API ${infoText(info.sdk)})`);
  if (info.device) lines.push(`Phone: ${infoText(info.device)}`);
  if (info.webview) lines.push(`WebView: ${infoText(info.webview)}`);
  if (!globalThis.ArtseenNative) lines.push(`Browser: ${navigator.userAgent}`);
  lines.push(`Archive: ${count(works.filter(work => !isExample(work)).length, 'artwork')}, ${count([...photos.values()].filter(photo => !isExample(photo)).length, 'photo')}`);
  return lines.join('\n');
}
async function openAbout() {
  const info = appInfo(), dialog = byId('about-dialog');
  const link = (href, label) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${label}</a>`;
  const own = works.filter(work => !isExample(work)), ownPhotos = [...photos.values()].filter(photo => !isExample(photo));
  const photoBytes = ownPhotos.reduce((sum, photo) => sum + (photo.blob?.size || 0), 0);
  const visits = groups.filter(group => group.type === 'session' && !isExample(group)).length;
  const collections = groups.filter(group => group.type === 'collection' && !isExample(group)).length;
  const version = info.version
    ? `Version <strong>${escapeHtml(infoText(info.version))}</strong>${info.code ? ` <span class="subtle">(build ${escapeHtml(infoText(info.code))}${
      infoCommit(info) ? `, commit ${escapeHtml(infoCommit(info))}` : ''})</span>` : ''}`
      + (info.updated ? ` · installed ${escapeHtml(shortDate(Number(info.updated)))}` : '')
    : 'Running in a browser: this archive is separate from the app’s.';
  byId('about-body').innerHTML = `<p class="about-version">${version}</p>
    <p>Remember the art you see: photos, labels, notes and where you saw it, kept on this phone.</p>
    <div class="about-links">${link(SITE, 'Website')}${link(`${SOURCE}/releases`, 'Updates')}${link(`${SOURCE}/issues`, 'Report a problem')}${link(SOURCE, 'Source code')}</div>
    <h3>Your archive</h3>
    <dl class="meta">
      <dt>Artworks</dt><dd>${own.length}${own.length !== works.length ? ` <span class="subtle">+ ${works.length - own.length} examples</span>` : ''}</dd>
      <dt>Photos</dt><dd>${ownPhotos.length}${ownPhotos.length ? ` · ${formatBytes(photoBytes)}` : ''}</dd>
      <dt>Visits</dt><dd>${visits}</dd>
      <dt>Collections</dt><dd>${collections}</dd>
      <dt>Notes</dt><dd>${notes.length}</dd>
      <dt>Storage</dt><dd id="about-storage">…</dd>
      <dt>Last backup</dt><dd>${lastBackup ? escapeHtml(shortDate(lastBackup)) + (lastBackupFolder ? ` · folder “${escapeHtml(lastBackupFolder)}”` : '') : 'never'}</dd>
    </dl>
    <h3>Privacy</h3>
    <p class="about-small">No account, no ads, no tracking. Your archive is stored only on this device and leaves it only when you export, back up or share. The app goes online for the map (OpenStreetMap), place search (Nominatim), and to save images linked in your notes. Label text is read on the phone.</p>
    <h3>Licences</h3>
    <p class="about-small">artseen © 2026 adfdb, ${link(`${SOURCE}/blob/master/LICENSE`, 'MIT License')}. Map by ${link('https://leafletjs.com/', 'Leaflet')} 1.9.4 (BSD-2-Clause); map data © ${link('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors')}. Text recognition: Google ML Kit.</p>
    <h3>For a problem report</h3>
    <pre class="about-details" id="about-details"></pre>
    <div class="row"><button type="button" id="about-copy">Copy details</button></div>`;
  byId('about-details').textContent = aboutDetails(info);
  byId('about-copy').onclick = async () => {
    const text = byId('about-details').textContent;
    let copied = false;
    try {
      copied = globalThis.ArtseenNative?.copyText ? globalThis.ArtseenNative.copyText(text) : (await navigator.clipboard.writeText(text), true);
    } catch {}
    status(copied ? 'Details copied' : 'Could not copy; select the text and copy it instead.');
  };
  if (!dialog.open) dialog.showModal();
  // How much the archive takes, and whether the system keeps it when space runs low.
  const [estimate, kept] = await Promise.all([navigator.storage?.estimate?.().catch(() => null), navigator.storage?.persisted?.().catch(() => null)]);
  const cell = byId('about-storage');
  // In the app the archive is the app's own data; a browser may clear a site's data under pressure.
  if (cell) cell.textContent = (estimate?.usage ? `${formatBytes(estimate.usage)} used` : 'unknown')
    + (globalThis.ArtseenNative ? ' · removed only if you uninstall artseen or clear its data'
      : kept === true ? ' · kept when space runs low' : kept === false ? ' · the browser may clear it when space runs low: back up' : '');
}
byId('about').onclick = openAbout;
// ---------- The logo's menu: the footer's about, export and restore, without scrolling down to them ----------
const brandButton = byId('brand'), appMenu = byId('app-menu');
const menuItems = () => [...appMenu.querySelectorAll('[role=menuitem]:not([hidden])')];
function openAppMenu() {
  byId('app-menu-note').textContent = `Last backup: ${lastBackup ? shortDate(lastBackup) : 'never'}`;
  appMenu.hidden = false;
  brandButton.setAttribute('aria-expanded', 'true');
  menuItems()[0]?.focus();
}
function closeAppMenu(refocus = false) {
  if (appMenu.hidden) return false;
  appMenu.hidden = true;
  brandButton.setAttribute('aria-expanded', 'false');
  if (refocus) brandButton.focus();
  return true;
}
brandButton.onclick = () => appMenu.hidden ? openAppMenu() : closeAppMenu(true);
// Each item does what its footer button does.
appMenu.onclick = event => {
  const key = event.target.closest('[data-menu]')?.dataset.menu;
  if (!key) return;
  closeAppMenu();
  byId(key).click();
};
document.addEventListener('pointerdown', event => {
  if (!appMenu.hidden && !event.target.closest('.brand-wrap')) closeAppMenu();
});
document.addEventListener('focusin', event => {
  if (!appMenu.hidden && !event.target.closest?.('.brand-wrap')) closeAppMenu();
});
appMenu.addEventListener('keydown', event => {
  const items = menuItems(), at = items.indexOf(document.activeElement);
  const step = {ArrowDown:1, ArrowUp:-1}[event.key];
  if (step) items[(at + step + items.length) % items.length]?.focus();
  else if (event.key === 'Home') items[0]?.focus();
  else if (event.key === 'End') items.at(-1)?.focus();
  else if (event.key === 'Escape') closeAppMenu(true);
  else {
    // Tab moves on out of the menu, which closes behind it.
    if (event.key === 'Tab') closeAppMenu();
    return;
  }
  event.preventDefault();
});
byId('restore').onclick = () => {
  if (reading || writing) return;
  if (folderSupported()) byId('restore-menu').showModal();
  else byId('restore-file').click();
};
byId('restore-options').onclick = event => {
  const from = event.target.closest('[data-restore-from]')?.dataset.restoreFrom;
  if (!from) return;
  byId('restore-menu').close();
  if (from === 'folder') restoreFromFolder();
  else byId('restore-file').click();
};
byId('restore-file').onchange = event => {
  const [file] = event.target.files;
  event.target.value = '';
  if (file) restoreArchive(file);
};
byId('samples').onclick = async () => {
  if (writing || !confirm('Remove the example artworks?')) return;
  writing = true;
  byId('samples').disabled = true;
  try {
    const samples = works.filter(work => work.sample);
    const list = samples.flatMap(workPhotos);
    await commit(['works','photos'], tx => {
      samples.forEach(work => tx.objectStore('works').delete(work.id));
      list.forEach(photo => tx.objectStore('photos').delete(photo.id));
    });
    forget(list);
    works = works.filter(work => !work.sample);
    render();
    status('Sample artworks removed');
  } catch {
    status('Could not remove the sample artworks.');
  } finally {
    writing = false;
    byId('samples').disabled = false;
  }
};
// apps: let the Android app show a list of photo apps instead of the system file picker.
function choosePhotos(target, input, apps = false) {
  if (reading || writing) return;
  photoTarget = target;
  if (apps) globalThis.ArtseenNative?.useAppChooser();
  byId(input).click();
}
byId('camera').onclick = () => choosePhotos('draft','camera-files');
byId('import').onclick = () => choosePhotos('draft','import-files');
byId('import-apps').onclick = () => choosePhotos('draft','import-files',true);
// "From another app" needs the Android app; a desktop browser has only its own file dialog.
document.querySelectorAll('[data-apps],[data-native]').forEach(button => {button.hidden = !globalThis.ArtseenNative;});
for (const name of ['camera-files','import-files']) byId(name).onchange = event => addPhotos(event.target);
byId('photos').onclick = event => {
  const button = event.target.closest('button');
  if (!button || reading || writing) return;
  // The click that ends a hold or a drag does not also enlarge the photo.
  if (photoDrag.justMoved) return;
  if (button.dataset.takeOut !== undefined) {
    if (photoMenu.hidden || photoMenu.dataset.index !== button.dataset.takeOut) openPhotoMenu(button);
    else closePhotoMenu(true);
    return;
  }
  const {preview, kind, cover, remove, edit} = button.dataset;
  const index = Number(preview ?? kind ?? cover ?? remove ?? edit);
  const photo = artDraft.photos[index];
  if (edit !== undefined) {
    editDraftPhoto(photo);
    return;
  }
  if (preview !== undefined) {
    showPhoto(artDraft.photos, index, 'Artwork');
    return;
  }
  if (cover !== undefined) {
    // Exactly one cover, chosen where it is: the photos keep their order. The cover's own star stays on.
    artDraft.photos.forEach(item => {item.cover = item === photo;});
    renderPhotos();
    return;
  }
  if (kind !== undefined) {
    // A cover you chose stays; until then the cover is the first photo that is not a label.
    photo.kind = photo.kind === 'label' ? 'art' : 'label';
  } else if (remove !== undefined) takeOut(index, true);
  else return;
  renderPhotos();
  updatePlace();
  if (kind !== undefined) readLabels();
};
function takeOut(index, remove) {
  const photo = artDraft.photos[index];
  if (!photo) return;
  artDraft.photos.splice(index,1);
  if (photos.get(photo.id)?.blob !== photo.blob) releasePhoto(photo.blob);
  if (remove && photos.has(photo.id)) dropPhotos.add(photo.id);
  else dropPhotos.delete(photo.id);
}
// Reordering the form's photos: press and hold a photo (a mouse can just drag it), then drag it into place.
// The held photo stays in the grid, faded, and moves as you go; a copy follows your finger.
const HOLD_TO_MOVE_MS = 450;
const photoDrag = {timer:0, start:null, figure:null, ghost:null, offset:null, pointer:0, justMoved:false, scroll:0, y:0};
function startPhotoDrag(event) {
  const {figure} = photoDrag;
  closePhotoMenu();
  const box = figure.querySelector('.photo-preview').getBoundingClientRect();
  const ghost = document.createElement('figure');
  ghost.className = 'photo-ghost';
  ghost.style.width = `${box.width}px`;
  ghost.append(figure.querySelector('img').cloneNode());
  artDialog.append(ghost);
  Object.assign(photoDrag, {ghost, offset:{x:event.clientX - box.left, y:event.clientY - box.top}, justMoved:true});
  figure.classList.add('moving');
  document.body.classList.add('dragging-photo');
  navigator.vibrate?.(30);
  movePhotoDrag(event);
}
function movePhotoDrag(event) {
  const {ghost, offset, figure} = photoDrag;
  ghost.style.left = `${event.clientX - offset.x}px`;
  ghost.style.top = `${event.clientY - offset.y}px`;
  photoDrag.y = event.clientY;
  // Over another photo: the held one takes its place, and the rest shift along.
  const over = document.elementFromPoint(event.clientX, event.clientY)?.closest('#photos figure');
  if (over && over !== figure) {
    const all = [...byId('photos').children];
    over.before(figure);
    if (all.indexOf(figure) < all.indexOf(over)) over.after(figure);
  }
  // Near the top or bottom of the form, it scrolls.
  if (!photoDrag.scroll) photoDrag.scroll = requestAnimationFrame(edgeScroll);
}
function edgeScroll() {
  photoDrag.scroll = 0;
  if (!photoDrag.ghost) return;
  const frame = artDialog.getBoundingClientRect(), edge = 60;
  const step = photoDrag.y < frame.top + edge ? -8 : photoDrag.y > frame.bottom - edge ? 8 : 0;
  if (!step) return;
  artDialog.scrollTop += step;
  photoDrag.scroll = requestAnimationFrame(edgeScroll);
}
function endPhotoDrag(keep) {
  clearTimeout(photoDrag.timer);
  cancelAnimationFrame(photoDrag.scroll);
  const {ghost, figure} = photoDrag;
  Object.assign(photoDrag, {timer:0, start:null, figure:null, ghost:null, scroll:0});
  if (!ghost) return;
  ghost.remove();
  document.body.classList.remove('dragging-photo');
  figure.classList.remove('moving');
  // The photos in their new order; the cover stays the one you chose (or the first that is not a label).
  const order = [...byId('photos').children].map(item => artDraft.photos[Number(item.dataset.at)]);
  if (keep && order.length === artDraft.photos.length && order.every(Boolean)) artDraft.photos = order;
  renderPhotos();
  setTimeout(() => {photoDrag.justMoved = false;}, 0);
}
byId('photos').addEventListener('pointerdown', event => {
  const figure = event.target.closest('.photo-preview')?.closest('figure');
  if (!figure || event.button > 0 || reading || writing || artDraft.photos.length < 2) return;
  endPhotoDrag(false);
  Object.assign(photoDrag, {figure, start:{x:event.clientX, y:event.clientY}, pointer:event.pointerId, justMoved:false});
  if (event.pointerType !== 'mouse') photoDrag.timer = setTimeout(() => startPhotoDrag(event), HOLD_TO_MOVE_MS);
});
addEventListener('pointermove', event => {
  if (!photoDrag.start || event.pointerId !== photoDrag.pointer) return;
  if (photoDrag.ghost) return movePhotoDrag(event);
  const moved = Math.hypot(event.clientX - photoDrag.start.x, event.clientY - photoDrag.start.y);
  // A finger that moves before the hold is scrolling; a mouse that moves is dragging.
  if (moved > 8) {
    if (event.pointerType === 'mouse') startPhotoDrag(event);
    else endPhotoDrag(false);
  }
});
addEventListener('pointerup', event => {
  if (event.pointerId === photoDrag.pointer) endPhotoDrag(true);
});
addEventListener('pointercancel', event => {
  if (event.pointerId === photoDrag.pointer) endPhotoDrag(true);
});
// While dragging, the finger moves the photo, not the form.
addEventListener('touchmove', event => {
  if (photoDrag.ghost) event.preventDefault();
}, {passive:false});
byId('photos').addEventListener('dragstart', event => event.preventDefault());
byId('photos').addEventListener('contextmenu', event => {
  if (event.target.closest('.photo-preview')) event.preventDefault();
});
artDialog.addEventListener('close', () => endPhotoDrag(false));
// Photos to sort added in this form and then deleted; never another artwork's photos.
const droppedToSort = keep => [...dropPhotos].filter(key => !keep.includes(key))
  .map(key => photos.get(key)).filter(photo => photo && !photo.work);
// The take-out menu under a photo of an artwork in a visit: Back to Photos to sort, or Delete photo.
const photoMenu = byId('photo-menu');
function openPhotoMenu(button) {
  closePhotoMenu();
  photoMenu.dataset.index = button.dataset.takeOut;
  photoMenu.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  placePhotoMenu();
  photoMenu.querySelector('[role=menuitem]').focus({preventScroll:true});
}
const photoMenuButton = () => byId('photos').querySelector(`[data-take-out="${CSS.escape(photoMenu.dataset.index || '')}"]`);
// Below the button, or above it near the bottom of the screen; kept inside the screen. Scrolling the
// form moves it along with its button, and closes it once the button is out of sight.
function placePhotoMenu() {
  const button = photoMenuButton();
  const spot = button?.getBoundingClientRect(), frame = artDialog.getBoundingClientRect();
  if (!spot || spot.bottom < frame.top || spot.top > frame.bottom) {
    closePhotoMenu();
    return;
  }
  const size = photoMenu.getBoundingClientRect();
  const below = spot.bottom + 4 + size.height <= innerHeight - 8;
  photoMenu.style.top = `${below ? spot.bottom + 4 : Math.max(8, spot.top - 4 - size.height)}px`;
  photoMenu.style.left = `${Math.min(Math.max(8, spot.right - size.width), innerWidth - size.width - 8)}px`;
}
function closePhotoMenu(refocus = false) {
  if (photoMenu.hidden) return false;
  photoMenu.hidden = true;
  const button = photoMenuButton();
  button?.setAttribute('aria-expanded', 'false');
  if (refocus) button?.focus();
  return true;
}
photoMenu.onclick = event => {
  const choice = event.target.closest('[data-out]')?.dataset.out;
  if (!choice || reading || writing) return;
  const index = Number(photoMenu.dataset.index);
  closePhotoMenu();
  takeOut(index, choice === 'delete');
  renderPhotos();
  updatePlace();
};
photoMenu.addEventListener('keydown', event => {
  const items = [...photoMenu.querySelectorAll('[role=menuitem]')], at = items.indexOf(document.activeElement);
  const step = {ArrowDown:1, ArrowUp:-1}[event.key];
  if (step) items[(at + step + items.length) % items.length].focus();
  else if (event.key === 'Tab') closePhotoMenu();
  else return;
  event.preventDefault();
});
// Escape or a tap elsewhere closes the menu; Escape leaves the form open.
artDialog.addEventListener('cancel', event => {
  if (closePhotoMenu(true)) event.preventDefault();
});
artDialog.addEventListener('pointerdown', event => {
  if (!event.target.closest('#photo-menu,[data-take-out]')) closePhotoMenu();
});
artDialog.addEventListener('scroll', () => {if (!photoMenu.hidden) placePhotoMenu();}, true);
addEventListener('resize', () => {if (!photoMenu.hidden) placePhotoMenu();});
artDialog.addEventListener('close', () => closePhotoMenu());
byId('draft-pool-photos').onclick = event => {
  const photo = photos.get(event.target.closest('[data-add]')?.dataset.add);
  if (!photo || reading || writing) return;
  dropPhotos.delete(photo.id);
  artDraft.photos.push({...photo,kind:photo.kind || 'art'});
  renderPhotos();
  updatePlace();
  readLabels();
};
byId('ocr').onclick = () => readLabels(true);
addCaseFix(field(artForm,'artist'), fixArtist);
addCaseFix(field(artForm,'title'), fixTitle);
field(artForm,'year').addEventListener('input', () => yearNote());
field(artForm,'artistUnknown').onchange = event => {
  field(artForm,'artist').disabled = event.target.checked;
  refreshCaseFixes();
  if (!event.target.checked) field(artForm,'artist').focus();
};
byId('place').onclick = event => {
  const action = event.target.closest('[data-place]')?.dataset.place;
  if (!action || reading || writing) return;
  if (action === 'here') artHere(true);
  if (action === 'map') {
    const draft = artDraft;
    const session = groups.find(group => group.id === field(artForm,'session').value);
    pickOnMap(hasPlace(draft.place) ? draft.place : session?.place, (spot, name) => {
      if (draft !== artDraft) return;
      draft.place = {...spot,source:'manual'};
      const input = field(artForm,'placeName');
      if (name && !input.value.trim()) input.value = name;
      suggestName(input, draft.place);
      renderPlace();
    });
  }
  if (action === 'clear') {
    artDraft.place = null;
    renderPlace();
  }
};
field(artForm,'placeName').onchange = event => adoptNamed(artDraft, event.target, renderPlace);
suggestAsYouType(field(artForm,'artist'), byId('artist-chips'), knownArtists);
suggestAsYouType(field(artForm,'placeName'), byId('place-chips'), placeNames);
suggestAsYouType(field(groupForm,'venue'), byId('venue-chips'), placeNames);
byId('group-place').onclick = event => {
  const action = event.target.closest('[data-place]')?.dataset.place;
  if (!action || writing) return;
  if (action === 'here') groupHere(true);
  if (action === 'map') {
    const draft = groupDraft;
    pickOnMap(draft.place, (spot, name) => {
      if (draft !== groupDraft) return;
      draft.place = {...spot,source:'manual'};
      const input = field(groupForm,'venue');
      if (name && !input.value.trim()) input.value = name;
      suggestName(input, draft.place);
      renderGroupPlace();
    });
  }
  if (action === 'clear') {
    groupDraft.place = null;
    renderGroupPlace();
  }
};
field(groupForm,'venue').onchange = event => adoptNamed(groupDraft, event.target, renderGroupPlace);
field(artForm,'session').onchange = () => {
  artDraft.autoVisit = false;
  renderPhotos();
};
for (const type of ['input','change']) field(artForm,'placeName').addEventListener(type, renderNewVisit);
for (const dialog of [artDialog,groupDialog,viewDialog,addMenu,visitPicker,splitDialog,shareMenu,sendDialog,nameDialog,exportMenu,byId('restore-menu'),byId('about-dialog'),noteDialog,byId('photo-dialog'),byId('map-dialog'),editDialog]) {
  dialog.querySelector('.close').onclick = () => dialog.close();
  dialog.addEventListener('cancel',event => {if (reading || writing) event.preventDefault();});
}
artDialog.addEventListener('close', () => {
  // New photos, and edited copies that were not saved.
  artDraft.photos.forEach(photo => {
    const saved = photos.get(photo.id);
    if (saved?.blob !== photo.blob) releasePhoto(photo.blob);
    if (photo.thumb && saved?.thumb !== photo.thumb) releasePhoto(photo.thumb);
  });
  // Editing from the view goes back to the (updated) view; a deleted artwork has none.
  const work = works.find(item => item.id === returnTo);
  returnTo = '';
  if (work) openView(work);
});
// Add artwork asks where the photos come from.
// Inside a visit, photos go to its Photos to sort and a note is about the visit; elsewhere each photo
// choice starts a new artwork.
const openVisit = () => groups.find(group => group.id === scope && group.type === 'session');
byId('capture').onclick = () => {
  if (!db || reading || writing) return;
  const visit = openVisit();
  byId('add-heading').textContent = visit ? `Add to ${visit.name}` : 'Add';
  byId('add-where').hidden = !visit;
  addMenu.querySelectorAll('[data-in-visit]').forEach(button => {button.hidden = !visit;});
  addMenu.showModal();
};
byId('add-options').onclick = event => {
  const from = event.target.closest('[data-add-from]')?.dataset.addFrom;
  if (!from) return;
  addMenu.close();
  const visit = openVisit();
  if (from === 'visit' || from === 'collection') openGroup(null, {type:from === 'visit' ? 'session' : 'collection'});
  else if (from === 'none') openArt();
  else if (from === 'note') openNote(null, {visit});
  else choosePhotos(visit ? 'pool' : 'new', from === 'camera' ? 'camera-files' : 'import-files', from === 'apps');
};
document.querySelector('nav').onclick = event => {
  const button = event.target.closest('[data-view]');
  if (!button || !db) return;
  // Tapping Visits, Collections or Archive again while its list is showing moves on to the next layout.
  const again = button.dataset.view === view && !scope && !selecting;
  if (again && (view === 'session' || view === 'collection')) cycleGroupLayout();
  else if (again && view === 'archive' && byId('layout')) toggleLayout();
  else navigate(button.dataset.view);
};
async function updatePhotos(list, message) {
  if (writing || labelling || !list.length) return;
  writing = true;
  try {
    await savePhotos(list);
    selected = [];
    refreshIntake();
    if (message) status(message);
  } catch (failure) {
    console.error(failure);
    status('Could not save the change.');
  } finally {
    writing = false;
  }
}
function splitSelected() {
  const batch = id();
  updatePhotos(selected.map(key => photos.get(key)).filter(Boolean).map(photo => ({...photo,batch})), 'Moved into a new group');
}
async function labelSelected() {
  const list = selected.map(key => photos.get(key)).filter(Boolean);
  const kind = list.every(photo => photo.kind === 'label') ? 'art' : 'label';
  await updatePhotos(list.map(photo => ({...photo,kind})));
  if (kind === 'label') readLabelTexts(list.map(photo => photo.id));
}
function mergeBatch(index) {
  const batches = batchesOf(scope);
  const [above, below] = [batches[index - 1], batches[index]];
  if (!above || !below) return;
  const batch = above[0].batch || above[0].id;
  updatePhotos([...above, ...below].map(photo => ({...photo,batch})));
}
// Saves every group as an artwork: label text becomes the title and description, unlabelled groups stay untitled.
async function saveAllBatches() {
  const batches = batchesOf(scope);
  if (!batches.length || writing || labelling) return;
  const named = batches.filter(batch => batch.some(photo => photo.kind === 'label' && photo.text)).length;
  if (!confirm(`Save ${count(batches.length,'artwork')}? ${named} have label text for a title; the others stay untitled until you edit them.`)) return;
  writing = true;
  try {
    const now = Date.now();
    const made = batches.map((batch, index) => {
      const ordered = [...batch.filter(photo => photo.kind !== 'label'), ...batch.filter(photo => photo.kind === 'label')];
      const texts = ordered.filter(photo => photo.kind === 'label' && photo.text).map(photo => photo.text.trim());
      const guess = guessLabel(texts[0]), [year, rest] = takeYear(texts[0]);
      const work = {id:id(),sample:false,title:guess.title || fixTitle(firstLine(texts[0])),year,artist:guess.artist || '',artistUnknown:false,
        description:(year ? [rest, ...texts.slice(1)] : texts).join('\n\n'),session:scope,
        collections:[],added:now - index,photos:ordered.map(photo => photo.id)};
      const spot = strip(ownSpot(photoPlace(ordered), scope));
      if (spot) work.place = spot;
      return [work, ordered.map(photo => ({...photo,work:work.id}))];
    });
    await commit(['works','photos'], tx => made.forEach(([work, list]) => {
      tx.objectStore('works').put(work);
      list.forEach(photo => tx.objectStore('photos').put(photo));
    }));
    made.forEach(([work, list]) => {
      works.push(work);
      list.forEach(photo => photos.set(photo.id, photo));
    });
    selected = [];
    render();
    status(`Saved ${count(made.length,'artwork')}`);
  } catch (failure) {
    console.error(failure);
    status('Could not save the artworks. Check available storage and try again.');
  } finally {
    writing = false;
  }
}
const deleteSelected = () => deletePhotos(selected.map(key => photos.get(key)).filter(Boolean));
// A whole group of photos to sort, from the bin beside the pencil.
function deleteBatch(index) {
  const session = groups.find(group => group.id === scope && group.type === 'session');
  const batch = session && batchesOf(session.id)[index];
  if (batch) deletePhotos(batch, batch.length === 1 ? 'Delete this photo?' : `Delete these ${batch.length} photos?`);
}
async function deletePhotos(list, question = `Delete ${count(list.length,'photo')}?`) {
  if (!list.length || writing || labelling || !confirm(question)) return;
  writing = true;
  try {
    await commit(['photos'],tx => list.forEach(photo => tx.objectStore('photos').delete(photo.id)));
    forget(list);
    const gone = new Set(list.map(photo => photo.id));
    selected = selected.filter(key => !gone.has(key));
    refreshIntake();
    status('Photos deleted');
  } catch (failure) {
    console.error(failure);
    status('Could not delete the photos.');
  } finally {
    writing = false;
  }
}
byId('main').onclick = event => {
  // The pin on a visit card sits inside the card's button: it opens the map, not the visit.
  const pin = event.target.closest('.group-map');
  if (pin) {
    showVisitOnMap(pin.dataset.visitMap);
    return;
  }
  // The heart in a card's details line likes the artwork instead of opening it (while selecting, it selects).
  const heart = event.target.closest('[data-like-work]');
  if (heart && !selecting && !pressedLong) {
    likeCard(heart.dataset.likeWork);
    return;
  }
  const button = event.target.closest('button');
  if (!button) return;
  const {art,group,action,pick,merge,make,drop,editGroup,visitMap,suggest,dismiss} = button.dataset;
  if (suggest) suggestVisit(suggest);
  if (dismiss) dismissSuggestion(dismiss);
  if (editGroup) openGroup(groups.find(item => item.id === editGroup));
  if (visitMap) showVisitOnMap(visitMap);
  if (art) {
    if (pressedLong) pressedLong = false;
    else if (selecting) toggleMarked(art);
    else openView(works.find(work => work.id === art));
  }
  // The select button is a switch: tapping it again leaves selecting, as Cancel does.
  if (action === 'select') {
    if (selecting) endSelecting();
    else startSelecting();
  }
  if (action === 'tools') {
    toolsOpen = !toolsOpen;
    byId('tool-panel').hidden = !toolsOpen;
    button.setAttribute('aria-expanded', toolsOpen);
  }
  if (action === 'sort-direction') toggleSortDirection();
  if (action === 'layout') toggleLayout();
  if (merge !== undefined) mergeBatch(Number(merge));
  if (drop !== undefined) deleteBatch(Number(drop));
  if (make !== undefined) {
    const chosen = batchesOf(scope)[Number(make)];
    selected = [];
    refreshIntake();
    if (chosen) openArt(null, [...chosen.filter(photo => photo.kind !== 'label'), ...chosen.filter(photo => photo.kind === 'label')]);
  }
  if (action === 'split') splitSelected();
  if (action === 'locate') locateOnMap(button);
  if (action === 'export') exportArchive();
  if (action === 'backup-now') backupToFolder();
  if (action === 'restore') byId('restore').click();
  if (action === 'no-restore') {
    restoreOfferDismissed = true;
    render();
    commit(['settings'], tx => tx.objectStore('settings').put({id:'restore-offer',dismissed:true}), false).catch(console.error);
  }
  if (action === 'later') {
    backupSnoozed = Date.now() + SNOOZE_MS;
    render();
    commit(['settings'], tx => tx.objectStore('settings').put({id:'backup-snooze',until:backupSnoozed})).catch(console.error);
  }
  if (action === 'label') labelSelected();
  if (action === 'save-all') saveAllBatches();
  if (group) navigate(view,group);
  if (pick) {
    if (pressedLong === pick) pressedLong = false;
    else if (selected.length) {
      selected = selected.includes(pick) ? selected.filter(key => key !== pick) : [...selected,pick];
      refreshIntake();
    } else showSortPhoto(pick);
  }
  if (action === 'back') navigate(view);
  if (action === 'group') openGroup(groups.find(item => item.id === scope));
  if (action === 'clear') {
    selected = [];
    refreshIntake();
  }
  if (action === 'delete-photos') deleteSelected();
  if (action === 'new-from-selected' || action === 'add-to-artwork') useSelected(action === 'add-to-artwork');
};
// The selected photos to sort, in the order taken (labels after the art), as a new artwork or added to one.
async function useSelected(toExisting) {
  if (reading || writing || labelling) return;
  const chosen = selected.map(key => photos.get(key)).filter(Boolean).sort(byTime);
  if (!chosen.length) return;
  const ordered = [...chosen.filter(photo => photo.kind !== 'label'), ...chosen.filter(photo => photo.kind === 'label')];
  const work = toExisting ? await pickArtwork(ordered, scope) : null;
  if (toExisting && !work) return;
  selected = [];
  refreshIntake();
  openArt(work, ordered);
}
byId('main').addEventListener('toggle', event => {
  if (event.target.id === 'intake') intakeOpen = event.target.open;
}, true);
function refreshFilters() {
  byId('filters').outerHTML = filterBar();
  byId('tools-toggle')?.classList.toggle('active', filtering());
  renderWorks();
}
byId('main').addEventListener('click', event => {
  const key = event.target.closest('[data-filter]')?.dataset.filter;
  if (!key) return;
  if (key === 'clear') Object.assign(shownFilters(), NO_FILTERS);
  else shownFilters()[key] = !shownFilters()[key];
  refreshFilters();
});
byId('main').addEventListener('change', event => {
  if (event.target.id === 'sort') {
    // A new kind of order starts the natural way round (newest first, A–Z).
    sortBy = event.target.value;
    sortReversed = false;
    try {
      localStorage.setItem('artseen-sort', sortBy);
      localStorage.setItem('artseen-sort-reversed', '0');
    } catch {}
    byId('sort-direction').outerHTML = directionButton();
    renderWorks();
    return;
  }
  if (event.target.id !== 'filter-collection') return;
  shownFilters().collection = event.target.value;
  refreshFilters();
});
// While typing, the keyboard takes the bottom of the screen: the tab bar and the add button make way.
document.addEventListener('focusin', event => document.body.classList.toggle('typing', event.target.matches?.('input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea') ?? false));
document.addEventListener('focusout', () => document.body.classList.remove('typing'));
byId('main').oninput = event => {
  if (event.target.id !== 'search') return;
  query = event.target.value;
  renderWorks();
};
async function loadArchive() {
  let stored, hidden, backup, change, snooze, images;
  let offer;
  [works,groups,stored,hidden,backup,change,snooze,notes,images,offer] = await Promise.all([read('works'),read('groups'),read('photos'),
    read('settings','dismissed-visits'),read('settings','last-backup'),
    read('settings','last-change'),read('settings','backup-snooze'),read('notes'),read('noteImages'),read('settings','restore-offer')]);
  restoreOfferDismissed = offer?.dismissed === true;
  works = cleanList(works, cleanWork);
  groups = cleanList(groups, cleanGroup);
  notes = cleanList(notes, cleanNote);
  stored = cleanList(stored, cleanPhoto);
  noteImages = new Map(cleanList(images, cleanNoteImage).map(image => [image.id, image]));
  // Archives from before changes were recorded: the newest artwork or photo is the last known change.
  lastChange = [...works, ...stored].reduce((latest, item) => Math.max(latest, item.added || 0), change?.time || 0);
  backupSnoozed = snooze?.until || 0;
  dismissed = new Set(Array.isArray(hidden?.keys) ? hidden.keys.filter(key => typeof key === 'string') : []);
  photos = new Map(stored.map(photo => [photo.id, photo]));
  lastBackup = backup?.time || 0;
  lastBackupFolder = typeof backup?.folder === 'string' ? backup.folder : '';
  updateStorageNote();
}
async function start() {
  byId('capture').disabled = true;
  try {
    db = await openDatabase();
    await seedExamples();
    await loadArchive();
    // Ask the browser engine not to clear the archive when the phone runs low on space.
    navigator.storage?.persist?.().catch(() => {});
    backupFolderName();
    render();
    byId('capture').disabled = false;
    globalThis.artseenShared();
    // Photos stored before thumbnails existed get theirs in the background, newest first.
    setTimeout(() => [...photos.values()].sort((a, b) => (b.added || 0) - (a.added || 0))
      .forEach(photo => queueThumb(photo)), 3000);
  } catch (failure) {
    db = null;
    console.error(failure);
    byId('main').setAttribute('aria-busy','false');
    byId('main').innerHTML = '<div class="lead"><h1>Your archive</h1></div><p class="error">Browser storage is unavailable. Try opening the file in a regular browser tab or serving it from localhost.</p>';
  }
}
start();
