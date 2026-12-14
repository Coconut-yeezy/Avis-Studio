import { STAR_COLORS } from './star-palette.js';

const subject = 'A message from the star jar';

export function starMessageHref(recipient, { name, email, message }) {
  const sender = name.trim().replace(/[\r\n]+/g, ' ');
  const note = message.trim().replace(/\r\n?|\n/g, '\r\n');
  const body = `${note}\r\n\r\nFrom: ${sender} <${email.trim()}>`;
  return `mailto:${recipient}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function createStarCard({ dialog, trigger, emailLink, onOpenChange }) {
  const form = dialog.querySelector('form');
  const star = dialog.querySelector('.star-card-star');
  const dismiss = dialog.querySelector('.star-card-close');
  const status = dialog.querySelector('.star-card-status');
  const draft = dialog.querySelector('.star-card-draft');
  const { name, email, message } = form.elements;
  let pressedBackdrop = false;
  let activeColor = 11;

  const recipient = emailLink.getAttribute('href').slice('mailto:'.length);
  const spriteFor = index => new URL(`./assets/star-cards/star-${String(index).padStart(2, '0')}.webp`, import.meta.url).href;
  // Decoded artwork can appear immediately on the very first click.
  function preload() {
    for (const index of STAR_COLORS.keys()) { const image = new Image(); image.src = spriteFor(index); }
  }
  function open(index = activeColor) {
    const tone = STAR_COLORS[index];
    if (!tone || dialog.open) return false;
    activeColor = index;
    dialog.style.setProperty('--star-tone', tone);
    star.src = spriteFor(index);
    pressedBackdrop = false;
    dialog.showModal();
    onOpenChange(true);
    return true;
  }
  dismiss.addEventListener('click', () => dialog.close());
  dialog.addEventListener('pointerdown', event => { pressedBackdrop = event.target === dialog; });
  dialog.addEventListener('click', event => {
    if (pressedBackdrop && event.target === dialog) dialog.close();
    pressedBackdrop = false;
  });
  dialog.addEventListener('close', () => {
    onOpenChange(false);
    if (!trigger.hidden && !trigger.closest('[inert]')) trigger.focus({ preventScroll: true });
  });
  form.addEventListener('input', () => {
    name.setCustomValidity('');
    message.setCustomValidity('');
    status.hidden = true;
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    name.setCustomValidity(name.value.trim() ? '' : 'Please enter your name.');
    message.setCustomValidity(message.value.trim() ? '' : 'Please enter a message.');
    if (!form.reportValidity()) return;
    draft.href = starMessageHref(recipient, { name: name.value, email: email.value, message: message.value });
    status.hidden = false;
    // A draft is handed off to the visitor’s mail app, never sent by the site.
    draft.click();
  });
  trigger.addEventListener('click', () => open());
  return { open, preload };
}
