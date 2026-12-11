import { getFruitSprite } from './fruit-art.mjs';

// All three guides use one set of labels and the same fruit artwork as the arena.
const fruitGuide = document.getElementById('fruitGuide');
for (const copy of document.querySelectorAll('[data-fruit-guide-copy]')) {
  copy.replaceChildren(...Array.from(fruitGuide.children, item => item.cloneNode(true)));
}
for (const canvas of document.querySelectorAll('canvas[data-fruit]')) {
  const sprite = getFruitSprite(document, canvas.dataset.fruit, canvas.hasAttribute('data-dropped'));
  canvas.getContext('2d')?.drawImage(sprite, 0, 0, canvas.width, canvas.height);
}

// Small interface glyphs inherit their contrast and color from the game's theme.
const glyphs = {
  bolt: '<path d="M13.8 2 4 13.8h6.4L9.8 22 20 10.1h-6.6L13.8 2Z" fill="currentColor" stroke-width=".7"/>',
  leaf: '<path d="M4 20C6 10 9 4 21 3c0 12-6 16-13 14M5 20l10-11M9 16l-1-4m3 2h5"/>',
  podium: '<path d="M3 20V11h6v9m0-13h6v13m0-8h6v8M2 20h20"/><path d="m12 2 .7 1.4 1.6.2-1.1 1.1.2 1.5-1.4-.7-1.4.7.2-1.5-1.1-1.1 1.6-.2Z" fill="currentColor" stroke="none"/>',
  coil: '<path d="M4 17c0 2.2 2.1 3.8 4.7 3.8h5c3.5 0 5.2-1.6 5.2-4 0-2.2-1.9-3.8-4.9-3.8h-4c-2.3 0-3.8-1.5-3.8-3.5S7.9 6 10.3 6H14l1.2-2h3.2L21 6.7l-1 2.2h-4.2L14 8.4"/><path d="M17.7 5.9h.1"/>',
  serpent: '<path d="M3 17c.6 2.1 2.1 3 4.7 3h4.9c3.1 0 4.6-1.3 4.6-3.4s-1.5-3.5-4.5-3.5H9.2c-2.4 0-3.8-1.2-3.8-3.2 0-2.1 1.7-3.7 4-3.7H14l1.4-1.9h3.1l2.4 2.4-.9 2.4h-4.4l-1.5-.8"/><circle cx="18" cy="6.3" r=".7" fill="currentColor" stroke="none"/>',
  sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9c1.7 1.7 1.7 4.3 0 6m2.6-8c2.8 2.7 2.8 7.3 0 10"/>',
  book: '<path d="M12 6.2c-3.3-2-6.4-2.3-9-1v13c2.8-1.2 5.6-1 9 1 3.4-2 6.2-2.2 9-1v-13c-2.9-1.2-5.8-.8-9 1Zm0 0v13"/>',
  spark:'<path d="m12 2 2.3 7.7L22 12l-7.7 2.3L12 22l-2.3-7.7L2 12l7.7-2.3z"/>',
  infinity:'<path d="M12 12c-2.1-3.1-3.1-4.8-5.8-4.8a4.8 4.8 0 0 0 0 9.6c2.7 0 3.7-1.7 5.8-4.8s3.1-4.8 5.8-4.8a4.8 4.8 0 0 1 0 9.6c-2.7 0-3.7-1.7-5.8-4.8Z"/>',
  players:'<circle cx="9" cy="8" r="3"/><path d="M3 19v-1a6 6 0 0 1 12 0v1M16 5.5a3 3 0 0 1 0 5.5m2 3c2.2.8 3.6 2.7 3.6 5"/>',
  focus:'<path d="M4 9V5h4m8 0h4v4m0 6v4h-4m-8 0H4v-4"/><circle cx="12" cy="12" r="3"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  touch:'<path d="M9 14V5.6a1.7 1.7 0 0 1 3.4 0v6.2l1-.6c.7-.5 1.5-.3 2.2.1l3.3 1.9c1.1.6 1.5 1.5 1.1 2.8l-1.1 4.1c-.2.8-.8 1.4-1.8 1.4h-4.3c-1.1 0-1.8-.4-2.4-1.1l-4.6-5.1c-1.3-1.5.6-3.3 2-2.2L9 14Z"/><path d="M5 7a5 5 0 0 1 4-5"/>',
  gamepad:'<path d="M7.7 6.5c-2.1 0-3.3 1.1-4 3.3l-1.6 5.9c-.9 3.5 2 5.2 4.2 2.7l2.2-2.6h7l2.2 2.6c2.2 2.5 5.1.8 4.2-2.7l-1.6-5.9c-.7-2.2-1.9-3.3-4-3.3h-2.1L12 7.3l-2.2-.8Z"/><path d="M7.8 9.3v4M5.8 11.3h4M16.1 11h.1m2.3 1.8h.1"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',compass:'<circle cx="12" cy="12" r="9"/><path d="m15.7 8.3-2.1 5.3-5.3 2.1 2.1-5.3Z"/>',
  berry:'<path d="M9.4 8c-2-1.3-5.3-.3-5.5 3.8-.1 4 3.1 8.7 6.5 9.1 3.9.4 8.5-5.2 8.4-9.2-.1-2.8-2.6-4.8-5.5-4"/><path d="M11.5 9c.2-4 3.3-6.5 7.8-6.2-.8 3.4-3.5 5-7.8 6.2ZM11 8.7l-2-4.3M8 13h.1m4.4 3h.1m2-4h.1"/>',
  refresh:'<path d="M19 9a7.5 7.5 0 1 0 .3 6M19.7 4.5v5.4h-5.4"/>',
  keyboard:'<rect x="2.5" y="5.5" width="19" height="13" rx="2.2"/><path d="M6 9h.1m3.8 0h.1m3.8 0h.1m3.8 0h.1M6 12h.1m3.8 0h.1m3.8 0h.1m3.8 0h.1M8 15h8"/>',
  up:'<path d="m5 14 7-7 7 7"/>',down:'<path d="m5 10 7 7 7-7"/>',left:'<path d="m14 5-7 7 7 7"/>',right:'<path d="m10 5 7 7-7 7"/>'
};
for (const element of document.querySelectorAll('[data-icon]')) {
  const shape = glyphs[element.dataset.icon];
  if (!shape) continue;
  element.setAttribute('aria-hidden', 'true');
  element.innerHTML = '<svg viewBox="0 0 24 24" focusable="false">' + shape + '</svg>';
}

// Original field-guide portraits. The crest and halo distinguish all three forms at small sizes.
const forms = [
  {skin:'#7cddad', dark:'#1f736b', leaf:'#c8eca5'},
  {skin:'#b5a4df', dark:'#6b5993', leaf:'#eab1cd'},
  {skin:'#86cebe', dark:'#367f86', leaf:'#efc47d'}
];
for (const element of document.querySelectorAll('[data-form]')) {
  const stage = Number(element.dataset.form);
  const {skin,dark,leaf} = forms[stage-1];
  const crest = stage === 1 ? '' : '<path d="M31 26Q17 22 16 13q13 0 20 10Q27 8 32 4q11 7 10 19" fill="'+leaf+'" stroke="'+dark+'" stroke-width="1.4"/>';
  const halo = stage < 3 ? '' : '<g fill="#f3d499"><path d="m59 5 1 4 4 1-4 1-1 4-1-4-4-1 4-1z"/><circle cx="16" cy="6" r="1.1"/><circle cx="65" cy="21" r="1.3"/></g>';
  element.setAttribute('aria-hidden','true');
  element.innerHTML = '<svg viewBox="0 0 80 54" focusable="false"><ellipse cx="38" cy="44" rx="29" ry="6" fill="#0d171c" opacity=".7"/>'+halo+
    '<path d="M7 43q11 6 24-3t-4-11q-7-2-5-8 4-9 18-5" fill="none" stroke="'+dark+'" stroke-width="8" stroke-linecap="round"/>'+
    '<path d="M7 42q11 6 24-3t-4-11q-7-2-5-8 4-9 18-5" fill="none" stroke="'+skin+'" stroke-width="5.6" stroke-linecap="round"/>'+crest+
    '<path d="M32 15q3-8 12-8 7 0 12 6l7 4q3 5-2 8-9 5-20 0-7-1-9-10Z" fill="'+skin+'" stroke="'+dark+'" stroke-width="1.7"/>'+
    '<path d="M36 17q5 9 14 9 9 1 13-4-11 2-15-3" fill="'+dark+'" opacity=".57"/>'+
    '<path d="m39 12 3-2 2 2-3 2zm-4 4 3-2 2 2-3 2z" fill="'+dark+'" opacity=".65"/>'+
    '<ellipse cx="52" cy="15" rx="3.9" ry="3.6" fill="#ffe7a8"/><ellipse cx="53" cy="15" rx="1.2" ry="2.8" fill="#25363a"/><circle cx="52" cy="13.7" r=".8" fill="#fff"/><circle cx="60.3" cy="18" r=".8" fill="'+dark+'"/>'+
    '<path d="M61 23q4 2 7 0l2-1m-2 1 2 2" fill="none" stroke="#ec98a0" stroke-width="1.3" stroke-linecap="round"/></svg>';
}
