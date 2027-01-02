// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// A camera inside the page, for browsers that open a file window when asked for the camera (the MIDIWeb app).
import { h } from './ui.js?v=0.2.4';

export const cameraAllowed = () => window.isSecureContext && !!navigator.mediaDevices?.getUserMedia;

// Shows the back camera until Done. onPhoto(file) is called for each picture; its promise is waited for.
export async function openCamera({ onPhoto, onError }) {
  let stream = null, closed = false, taken = 0, busy = false;
  const video = h('video', { muted: true, playsinline: true, autoplay: true, 'aria-label': 'What the camera sees' });
  const say = h('p', { role: 'status' }, 'Starting the camera…');
  const shoot = h('button', { class: 'shutter', type: 'button', 'aria-label': 'Take the photo', disabled: true, onclick: take });
  const done = h('button', { class: 'btn', type: 'button', onclick: () => box.close() }, 'Cancel');
  const box = h('dialog', { class: 'camera', 'aria-label': 'Camera' }, video, h('div', { class: 'camera-bar' }, say, shoot, done));
  box.addEventListener('close', () => { closed = true; stop(); document.removeEventListener('visibilitychange', hidden); box.remove(); });
  const stop = () => { stream?.getTracks().forEach(t => t.stop()); stream = null; video.srcObject = null; };
  // the tablet cuts the picture when the app is put away, so don't come back to a frozen one
  const hidden = () => { if (document.hidden && stream) box.close(); };
  document.addEventListener('visibilitychange', hidden);
  document.body.append(box); box.showModal();
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
    if (closed) { s.getTracks().forEach(t => t.stop()); return; }
    stream = s; video.srcObject = s; await video.play();
    if (closed) return;
    say.textContent = 'Fill the picture with one page'; shoot.disabled = false; shoot.focus();
  } catch (e) {
    if (closed) return;
    console.warn('camera', e); box.close(); onError(e);
  }

  async function take() {
    if (busy || !video.videoWidth) return;
    busy = shoot.disabled = done.disabled = true;
    try {
      const c = document.createElement('canvas'); c.width = video.videoWidth; c.height = video.videoHeight; c.getContext('2d').drawImage(video, 0, 0);
      video.classList.remove('flash'); void video.offsetWidth; video.classList.add('flash');
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .95)); c.width = c.height = 0;
      if (!blob) throw new Error('no picture');
      await onPhoto(new File([blob], 'photo.jpg', { type: 'image/jpeg' }));
      taken++; say.textContent = taken > 1 ? `${taken} pages taken` : '1 page taken'; done.textContent = 'Done'; done.classList.add('primary');
    } catch (e) { console.warn('camera', e); say.textContent = 'That one didn’t work. Try again.'; }
    finally { busy = shoot.disabled = done.disabled = false; }
  }
}
