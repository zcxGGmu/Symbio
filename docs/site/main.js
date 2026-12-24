'use strict';

const one = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];

// Keep both languages in the HTML so the page also works from a local file.
const translations = [
  ...all('[data-en]').map(el => [el, 'textContent', el.dataset.en]),
  ...all('[data-label]').map(el => [el, 'aria-label', el.dataset.label]),
  ...all('[data-alt]').map(el => [el, 'alt', el.dataset.alt]),
  [one('title'), 'textContent', 'Symbio · Personal AI workspace for Mac'],
  [one('meta[name="description"]'), 'content', 'Turn AI conversations into tasks. Explore the workspaces, try a sample handoff, and download Symbio for Apple Silicon.'],
  [one('#verify a:last-child'), 'href', 'https://support.apple.com/en-us/102445'],
  [one('footer a[href$="README.en.md"]'), 'href', 'https://github.com/zcxGGmu/Symbio/blob/main/README.md'],
  [one('#faq a[href$="#readme"]'), 'href', 'https://github.com/zcxGGmu/Symbio/blob/main/README.en.md'],
].map(([el, key, en]) => ({
  el, key, en, zh: key === 'textContent' ? el.textContent : el.getAttribute(key),
}));

function setLanguage(english) {
  document.documentElement.lang = english ? 'en' : 'zh-CN';
  for (const { el, key, en, zh } of translations) {
    const text = english ? en : zh;
    if (key === 'textContent') el.textContent = text;
    else el.setAttribute(key, text);
  }
}
const requested = new URLSearchParams(location.search).get('lang');
setLanguage(requested === 'en');
one('#language').addEventListener('click', () => {
  const english = document.documentElement.lang !== 'en';
  setLanguage(english);
  const url = new URL(location.href);
  url.searchParams.set('lang', english ? 'en' : 'zh');
  // Some browsers restrict history changes on file URLs.
  if (location.protocol !== 'file:') history.replaceState(null, '', url);
});

const nav = one('#nav');
const menu = one('#menu');
function toggleMenu(open) {
  nav.classList.toggle('visible', open);
  menu.setAttribute('aria-expanded', String(open));
}
menu.addEventListener('click', () => {
  const open = !nav.classList.contains('visible');
  toggleMenu(open);
  if (open) nav.querySelector('a').focus({ preventScroll: true });
});
document.addEventListener('click', event => {
  if (!menu.contains(event.target)) toggleMenu(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && nav.classList.contains('visible')) {
    toggleMenu(false);
    menu.focus();
  }
});
document.addEventListener('focusin', event => {
  if (!event.target.closest('header')) toggleMenu(false);
});

const tabs = all('[role="tab"]');
function selectTab(active) {
  for (const tab of tabs) {
    const selected = tab === active;
    tab.setAttribute('aria-selected', String(selected));
    tab.tabIndex = selected ? 0 : -1;
    document.getElementById(tab.getAttribute('aria-controls')).hidden = !selected;
  }
}
tabs.forEach((tab, i) => {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', event => {
    const directions = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 };
    if (!(event.key in directions)) return;
    event.preventDefault();
    const next = tabs[(directions[event.key] + tabs.length) % tabs.length];
    selectTab(next);
    next.focus();
  });
});

const dialog = one('dialog');
const viewer = one('.viewer');
const full = one('.viewer img');
for (const screen of all('.screen')) {
  screen.addEventListener('click', event => {
    if (!dialog.showModal || event.metaKey || event.ctrlKey || event.shiftKey) return;
    event.preventDefault();
    full.src = screen.href;
    full.alt = screen.querySelector('img').alt;
    viewer.classList.remove('expanded');
    dialog.showModal();
    viewer.scrollTo((full.clientWidth - viewer.clientWidth) / 2, 0);
  });
}
dialog.addEventListener('click', event => {
  if (event.target === dialog) dialog.close();
});
full.addEventListener('click', event => {
  const x = event.offsetX / full.clientWidth;
  const y = event.offsetY / full.clientHeight;
  viewer.classList.toggle('expanded');
  viewer.scrollTo(x * full.clientWidth - viewer.clientWidth / 2, y * full.clientHeight - viewer.clientHeight / 2);
});

// This is a closed, fictional example. No form, storage or model requests.
const steps = all('.steps button');
const screens = all('#example article');
const labels = all('#next span');
const choices = all('.choices button');
let stage = 0;
function showStage(index) {
  stage = index;
  steps.forEach((step, i) => {
    step.setAttribute('aria-pressed', String(i === stage));
    screens[i].hidden = labels[i].hidden = i !== stage;
  });
}
function choose(index) {
  choices.forEach((option, i) => option.setAttribute('aria-pressed', String(index === i)));
  for (const quote of all('[data-option]')) quote.hidden = Number(quote.dataset.option) !== index;
}
choose(0);
choices.forEach((option, i) => option.addEventListener('click', () => choose(i)));
steps.forEach((step, i) => step.addEventListener('click', () => showStage(i)));
one('#next').addEventListener('click', () => showStage(stage === steps.length - 1 ? 1 : stage + 1));
one('.reset').addEventListener('click', () => {
  choose(0);
  showStage(0);
});

function openInstallation() {
  if (location.hash === '#verify') one('#verify').open = true;
}
window.addEventListener('hashchange', openInstallation);
one('a[href="#verify"]').addEventListener('click', () => { one('#verify').open = true; });
openInstallation();
